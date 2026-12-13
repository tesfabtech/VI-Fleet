#!/usr/bin/env node
/**
 * Development-only external bridge for the Moveet GPS simulator (`ivannovazzi/moveet`).
 *
 * Moveet runs externally (in its own workspace / Node >= 26 runtime) and broadcasts
 * simulated fleet updates over WebSocket (default: ws://localhost:5010).
 * This script translates Moveet WebSocket frames into VI-Fleet's standard
 * external device ingestion contract (POST /api/v1/gps/ingest) using standard
 * registered `SIMULATOR` GPSDevice Bearer tokens.
 *
 * VI-Fleet's core application contains NO simulator-specific tracking or
 * business logic — this bridge behaves identically to an external hardware/OEM gateway.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Extracts `VehicleDTO`-like objects from a decoded Moveet WebSocket JSON frame.
 * Supports Moveet `vehicles`, `vehicle`, and `reset` message types.
 */
export function extractMoveetVehiclesFromFrame(frame) {
  if (!frame || typeof frame !== "object") return [];
  const data = frame.data ?? frame.payload;
  if (!data) return [];

  if (frame.type === "vehicles" && Array.isArray(data)) {
    return data;
  }
  if (frame.type === "vehicle" && typeof data === "object" && !Array.isArray(data)) {
    return [data];
  }
  if (frame.type === "reset" && data && Array.isArray(data.vehicles)) {
    return data.vehicles;
  }
  return [];
}

/**
 * Normalizes a single Moveet VehicleDTO into a standard VI-Fleet GPS ingestion payload.
 * Returns null if coordinates are missing or malformed.
 */
export function convertMoveetVehicleToViFleetPing(vehicle, nowMs = Date.now()) {
  if (!vehicle || typeof vehicle !== "object") return null;
  if (!Array.isArray(vehicle.position) || vehicle.position.length < 2) return null;

  const latitude = Number(vehicle.position[0]);
  const longitude = Number(vehicle.position[1]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const rawTsMs =
    typeof vehicle.timestamp === "number" && Number.isFinite(vehicle.timestamp)
      ? vehicle.timestamp
      : nowMs;

  const rawHeading =
    typeof vehicle.heading === "number" && Number.isFinite(vehicle.heading)
      ? ((vehicle.heading % 360) + 360) % 360
      : null;
  const headingDeg =
    rawHeading !== null && rawHeading >= 360 ? 0 : rawHeading;

  const speedKmh =
    typeof vehicle.speed === "number" &&
    Number.isFinite(vehicle.speed) &&
    vehicle.speed >= 0
      ? Math.round(vehicle.speed * 100) / 100
      : null;

  const externalIdSeed = `${vehicle.id ?? vehicle.name ?? "unknown"}:${rawTsMs}`;

  return {
    latitude,
    longitude,
    timestamp: new Date(rawTsMs).toISOString(),
    speedKmh,
    headingDeg,
    externalEventId: `moveet:${externalIdSeed}`,
  };
}

/**
 * Translates a Moveet WebSocket frame and forwards any mapped vehicles to VI-Fleet's
 * public `/api/v1/gps/ingest` HTTP endpoint using per-device Bearer tokens.
 */
export async function forwardMoveetFrameToViFleet(
  frame,
  {
    tokenMap,
    ingestUrl,
    fetchImpl = fetch,
    lastSentByVehicle = new Map(),
    minIntervalMs = 2000,
    nowMs = Date.now(),
  },
) {
  const vehicles = extractMoveetVehiclesFromFrame(frame);
  const deliveries = [];

  for (const v of vehicles) {
    const token = tokenMap[v.id] ?? (v.name ? tokenMap[v.name] : undefined);
    if (!token) continue;

    const mapKey = String(v.id ?? v.name);
    const prevSent = lastSentByVehicle.get(mapKey) ?? 0;
    if (nowMs - prevSent < minIntervalMs) {
      continue;
    }

    const ping = convertMoveetVehicleToViFleetPing(v, nowMs);
    if (!ping) continue;

    lastSentByVehicle.set(mapKey, nowMs);

    const res = await fetchImpl(ingestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(ping),
    });

    const json = await res.json().catch(() => null);
    deliveries.push({
      moveetVehicleId: mapKey,
      status: res.status,
      ok: res.ok,
      response: json,
    });
  }

  return deliveries;
}

function loadTokenMap() {
  if (process.env.MOVEET_TOKEN_MAP_JSON) {
    return JSON.parse(process.env.MOVEET_TOKEN_MAP_JSON);
  }
  const mapPath =
    process.env.MOVEET_TOKEN_MAP_PATH ||
    path.resolve(process.cwd(), "moveet-tokens.local.json");

  if (!fs.existsSync(mapPath)) {
    throw new Error(
      `Moveet token map not found at '${mapPath}'. Provide MOVEET_TOKEN_MAP_JSON or create '${mapPath}' mapping Moveet vehicle IDs/names to VI-Fleet SIMULATOR device tokens (never commit token files).`,
    );
  }
  return JSON.parse(fs.readFileSync(mapPath, "utf8"));
}

async function main() {
  const wsUrl = process.env.MOVEET_WS_URL || "ws://localhost:5010";
  const baseUrl = (process.env.VI_FLEET_BASE_URL || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const ingestUrl = `${baseUrl}/api/v1/gps/ingest`;
  const minIntervalMs = Number(process.env.MOVEET_MIN_INTERVAL_MS || 2000);
  const tokenMap = loadTokenMap();
  const lastSentByVehicle = new Map();

  console.log(`[moveet-bridge] Connecting to ${wsUrl} -> ${ingestUrl}`);
  console.log(
    `[moveet-bridge] Mapped ${Object.keys(tokenMap).length} simulator vehicle(s), min interval ${minIntervalMs}ms`,
  );

  const ws = new WebSocket(wsUrl);

  ws.addEventListener("open", () => {
    console.log("[moveet-bridge] WebSocket connected to Moveet simulator.");
  });

  ws.addEventListener("message", async (event) => {
    try {
      const parsed = JSON.parse(String(event.data));
      const results = await forwardMoveetFrameToViFleet(parsed, {
        tokenMap,
        ingestUrl,
        lastSentByVehicle,
        minIntervalMs,
      });
      for (const r of results) {
        if (!r.ok) {
          console.warn(
            `[moveet-bridge] Delivery failed for '${r.moveetVehicleId}' (HTTP ${r.status}):`,
            r.response?.error ?? "unknown error",
          );
        }
      }
    } catch (err) {
      console.error("[moveet-bridge] Error handling frame:", err);
    }
  });

  ws.addEventListener("close", (ev) => {
    console.log(
      `[moveet-bridge] WebSocket closed (code ${ev.code}). Reconnect or restart when Moveet simulator is running.`,
    );
  });

  ws.addEventListener("error", (err) => {
    console.error("[moveet-bridge] WebSocket error:", err);
  });
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectExecution) {
  main().catch((err) => {
    console.error("[moveet-bridge] Fatal:", err.message);
    process.exit(1);
  });
}
