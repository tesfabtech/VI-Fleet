#!/usr/bin/env node
/**
 * Lightweight standalone CLI GPS simulator for VI-Fleet.
 *
 * Sends authenticated WGS84 telemetry pings directly to VI-Fleet's unified
 * ingestion API (`POST /api/v1/gps/ingest`) without requiring Moveet or extra dependencies.
 *
 * Usage:
 *   $env:VI_FLEET_BASE_URL = "http://localhost:3000"
 *   $env:GPS_SIMULATOR_TOKEN = "vf_gps_<your-device-token>"
 *   node .\scripts\gps-simulator.mjs --lat 9.0108 --lng 38.7613 --speed 35 --heading 90 --interval 2000
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_ADDIS_ROUTE = [
  [9.0108, 38.7613], // Meskel Square
  [9.0124, 38.7642],
  [9.0141, 38.7675], // Kazanchis
  [9.0168, 38.7664],
  [9.0205, 38.7632],
  [9.0238, 38.7614], // Arat Kilo
];

export function printUsage() {
  console.log(`VI-Fleet Lightweight GPS Simulator

Options:
  --url <baseUrl>          VI-Fleet base URL (env: VI_FLEET_BASE_URL, default: http://localhost:3000)
  --token <token>          Device Bearer token (env: GPS_SIMULATOR_TOKEN, required)
  --lat <number>           Latitude in decimal degrees [-90, 90]
  --lng <number>           Longitude in decimal degrees [-180, 180] (alias: --lon)
  --speed <kmh>            Speed in km/h (default: 35)
  --heading <deg>          Heading in degrees [0, 359] (default: 90, or computed along route)
  --accuracy <meters>      Optional accuracy in meters
  --altitude <meters>      Optional altitude in meters
  --ignition <true|false>  Optional ignition status (default: true)
  --interval <ms>          Interval between updates in ms (default: 2000, min: 250)
  --count <n>              Number of updates to send (default: 10; use 0 with --continuous for infinite)
  --continuous             Run continuously until Ctrl+C / SIGTERM
  --move                   Advance --lat/--lng along --heading at --speed on each step
  --route "<lat,lng;...>"  Semicolon-separated coordinate sequence (defaults to central Addis Ababa route if no --lat/--lng given)
  --route-file <path>      JSON file containing [[lat, lng], ...] or [{ "lat": ..., "lng": ... }, ...]
  -h, --help               Show this help text

Examples:
  node ./scripts/gps-simulator.mjs --lat 9.0108 --lng 38.7613 --speed 40 --count 5
  node ./scripts/gps-simulator.mjs --continuous --interval 2000
  node ./scripts/gps-simulator.mjs --route "9.0108,38.7613;9.0141,38.7675;9.0238,38.7614" --continuous
`);
}

function parseOptionalNumber(raw, name) {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric value for ${name}: '${raw}'`);
  }
  return num;
}

export function parseRouteString(raw) {
  const pairs = raw
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  if (pairs.length === 0) {
    throw new Error("--route must contain at least one 'lat,lng' pair.");
  }
  return pairs.map((pair) => {
    const parts = pair.split(",").map((p) => p.trim());
    if (parts.length !== 2) {
      throw new Error(`Invalid route coordinate '${pair}'. Expected 'lat,lng'.`);
    }
    const lat = parseOptionalNumber(parts[0], "route lat");
    const lng = parseOptionalNumber(parts[1], "route lng");
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new Error(`Out-of-bounds coordinate in route: '${pair}'.`);
    }
    return [lat, lng];
  });
}

export function parseRouteFile(filePath) {
  const abs = path.resolve(filePath);
  const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("Route JSON file must contain a non-empty array.");
  }
  return parsed.map((item) => {
    if (Array.isArray(item) && item.length >= 2) {
      return [
        parseOptionalNumber(item[0], "route lat"),
        parseOptionalNumber(item[1], "route lng"),
      ];
    }
    if (item && typeof item === "object") {
      const lat = item.lat ?? item.latitude;
      const lng = item.lng ?? item.lon ?? item.longitude;
      return [
        parseOptionalNumber(lat, "route lat"),
        parseOptionalNumber(lng, "route lng"),
      ];
    }
    throw new Error("Unsupported route item format in route file.");
  });
}

export function parseCliArgs(argv, env = process.env) {
  const opts = {
    help: false,
    baseUrl: (env.VI_FLEET_BASE_URL || "http://localhost:3000").replace(/\/+$/, ""),
    token: (env.GPS_SIMULATOR_TOKEN || "").trim(),
    lat: null,
    lng: null,
    speedKmh: 35,
    headingDeg: null,
    accuracyM: null,
    altitudeM: null,
    ignitionStatus: true,
    intervalMs: 2000,
    count: 10,
    continuous: false,
    move: false,
    route: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value after option '${arg}'.`);
      }
      return argv[++i];
    };

    switch (arg) {
      case "-h":
      case "--help":
        opts.help = true;
        break;
      case "--url":
        opts.baseUrl = next().replace(/\/+$/, "");
        break;
      case "--token":
        opts.token = next().trim();
        break;
      case "--lat":
        opts.lat = parseOptionalNumber(next(), "--lat");
        break;
      case "--lng":
      case "--lon":
        opts.lng = parseOptionalNumber(next(), arg);
        break;
      case "--speed":
        opts.speedKmh = parseOptionalNumber(next(), "--speed");
        break;
      case "--heading":
        opts.headingDeg = parseOptionalNumber(next(), "--heading");
        break;
      case "--accuracy":
        opts.accuracyM = parseOptionalNumber(next(), "--accuracy");
        break;
      case "--altitude":
        opts.altitudeM = parseOptionalNumber(next(), "--altitude");
        break;
      case "--ignition": {
        const val = next().toLowerCase();
        if (val !== "true" && val !== "false") {
          throw new Error("--ignition must be 'true' or 'false'.");
        }
        opts.ignitionStatus = val === "true";
        break;
      }
      case "--interval":
        opts.intervalMs = Math.max(250, Math.round(parseOptionalNumber(next(), "--interval")));
        break;
      case "--count":
        opts.count = Math.max(0, Math.round(parseOptionalNumber(next(), "--count")));
        break;
      case "--continuous":
        opts.continuous = true;
        break;
      case "--move":
        opts.move = true;
        break;
      case "--route":
        opts.route = parseRouteString(next());
        break;
      case "--route-file":
        opts.route = parseRouteFile(next());
        break;
      default:
        throw new Error(`Unknown option: '${arg}'. Run with --help for usage.`);
    }
  }

  if (opts.lat !== null && (opts.lat < -90 || opts.lat > 90)) {
    throw new Error("--lat must be between -90 and 90.");
  }
  if (opts.lng !== null && (opts.lng < -180 || opts.lng > 180)) {
    throw new Error("--lng must be between -180 and 180.");
  }
  if ((opts.lat !== null) !== (opts.lng !== null)) {
    throw new Error("Both --lat and --lng must be provided together.");
  }
  if (opts.speedKmh < 0 || opts.speedKmh > 260) {
    throw new Error("--speed must be between 0 and 260 km/h.");
  }
  if (opts.headingDeg !== null) {
    opts.headingDeg = ((opts.headingDeg % 360) + 360) % 360;
    if (opts.headingDeg >= 360) opts.headingDeg = 0;
  }

  return opts;
}

export function computeBearingDeg(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

export function advanceCoordinate(lat, lng, speedKmh, headingDeg, elapsedMs) {
  if (speedKmh <= 0 || elapsedMs <= 0) return [lat, lng];
  const distanceMeters = (speedKmh * 1000 * elapsedMs) / 3_600_000;
  const earthRadiusM = 6_371_000;
  const angularDist = distanceMeters / earthRadiusM;
  const bearingRad = (headingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lng1 = (lng * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDist) +
      Math.cos(lat1) * Math.sin(angularDist) * Math.cos(bearingRad),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angularDist) * Math.cos(lat1),
      Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2),
    );

  return [
    Number(((lat2 * 180) / Math.PI).toFixed(7)),
    Number((((((lng2 * 180) / Math.PI) + 540) % 360) - 180).toFixed(7)),
  ];
}

function maskToken(token) {
  if (!token) return "[missing]";
  if (token.length <= 12) return "[redacted]";
  return `${token.slice(0, 10)}...`;
}

export function buildPingPayload({
  lat,
  lng,
  speedKmh,
  headingDeg,
  accuracyM,
  altitudeM,
  ignitionStatus,
  stepIndex,
}) {
  const payload = {
    latitude: lat,
    longitude: lng,
    timestamp: new Date().toISOString(),
    speedKmh,
    headingDeg,
    ignitionStatus,
    externalEventId: `cli-sim:${process.pid}:${Date.now()}:${stepIndex}`,
  };
  if (accuracyM !== null) payload.accuracyM = accuracyM;
  if (altitudeM !== null) payload.altitudeM = altitudeM;
  return payload;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  if (!opts.token) {
    console.error(
      "[gps-sim] Error: Missing device Bearer token. Set GPS_SIMULATOR_TOKEN or pass --token.",
    );
    process.exit(1);
  }

  const ingestUrl = `${opts.baseUrl}/api/v1/gps/ingest`;
  const route = opts.route ?? (opts.lat !== null && opts.lng !== null ? null : DEFAULT_ADDIS_ROUTE);
  const totalUpdates = opts.continuous && opts.count === 10 ? 0 : opts.count;

  console.log(`[gps-sim] Target: ${ingestUrl}`);
  console.log(`[gps-sim] Token prefix: ${maskToken(opts.token)}`);
  console.log(
    `[gps-sim] Mode: ${route ? `route (${route.length} waypoints)` : opts.move ? "dead-reckoning move" : "fixed/stepped coordinate"} • interval=${opts.intervalMs}ms • count=${totalUpdates === 0 ? "continuous" : totalUpdates}`,
  );

  let stopRequested = false;
  const abortController = new AbortController();

  const handleSignal = (signal) => {
    if (stopRequested) return;
    stopRequested = true;
    console.log(`\n[gps-sim] Received ${signal}, shutting down gracefully...`);
    abortController.abort();
  };

  process.on("SIGINT", () => handleSignal("SIGINT"));
  process.on("SIGTERM", () => handleSignal("SIGTERM"));

  let currentLat = opts.lat ?? route[0][0];
  let currentLng = opts.lng ?? route[0][1];
  let sentOk = 0;
  let sentFailed = 0;
  let step = 0;

  while (!stopRequested && (totalUpdates === 0 || step < totalUpdates)) {
    let headingDeg = opts.headingDeg ?? 90;

    if (route) {
      const idx = step % route.length;
      const nextIdx = (step + 1) % route.length;
      currentLat = route[idx][0];
      currentLng = route[idx][1];
      if (opts.headingDeg === null && route.length > 1) {
        headingDeg = Math.round(
          computeBearingDeg(
            route[idx][0],
            route[idx][1],
            route[nextIdx][0],
            route[nextIdx][1],
          ),
        );
      }
    } else if (opts.move && step > 0) {
      [currentLat, currentLng] = advanceCoordinate(
        currentLat,
        currentLng,
        opts.speedKmh,
        headingDeg,
        opts.intervalMs,
      );
    }

    const ping = buildPingPayload({
      lat: currentLat,
      lng: currentLng,
      speedKmh: opts.speedKmh,
      headingDeg,
      accuracyM: opts.accuracyM,
      altitudeM: opts.altitudeM,
      ignitionStatus: opts.ignitionStatus,
      stepIndex: step,
    });

    try {
      const res = await fetch(ingestUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opts.token}`,
        },
        body: JSON.stringify(ping),
        signal: abortController.signal,
      });

      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        sentFailed++;
        console.error(
          `[gps-sim] #${step + 1} FAILED (HTTP ${res.status}): ${body?.error ?? res.statusText}`,
        );
      } else {
        const d = body.data ?? {};
        if (d.rejected > 0 && d.accepted === 0) {
          sentFailed++;
          const reason = d.results?.[0]?.reason ?? "Rejected by validation pipeline";
          console.error(`[gps-sim] #${step + 1} REJECTED: ${reason}`);
        } else {
          sentOk++;
          const tripNote = d.results?.[0]?.tripId ? ` trip=${d.results[0].tripId}` : " trip=none";
          console.log(
            `[gps-sim] #${step + 1} OK lat=${ping.latitude.toFixed(5)} lng=${ping.longitude.toFixed(5)} speed=${ping.speedKmh} heading=${ping.headingDeg} accepted=${d.accepted} dedup=${d.deduplicated}${tripNote}`,
          );
        }
      }
    } catch (err) {
      if (abortController.signal.aborted) break;
      sentFailed++;
      console.error(`[gps-sim] #${step + 1} NETWORK ERROR: ${err.message}`);
    }

    step++;
    if (stopRequested || (totalUpdates !== 0 && step >= totalUpdates)) break;

    await new Promise((resolve) => {
      const timer = setTimeout(resolve, opts.intervalMs);
      abortController.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }

  console.log(`[gps-sim] Stopped. Delivered=${sentOk}, Failed=${sentFailed}`);
  if (sentOk === 0 && sentFailed > 0) {
    process.exitCode = 1;
  }
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectExecution) {
  main().catch((err) => {
    console.error("[gps-sim] Fatal:", err.message);
    process.exit(1);
  });
}
