import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { ValidationError } from "@/lib/driver-trip/types";
import { processNormalizedGpsBatch } from "@/lib/gps/ingestion-service";
import { checkSlidingWindowRateLimit } from "@/lib/gps/rate-limit";
import { resolveDriverActiveTrackingSession } from "@/lib/gps/smartphone-session-service";

export const dynamic = "force-dynamic";

const DRIVER_MAX_BATCH_SIZE = 50;
const DRIVER_RATE_LIMIT_MAX = 60;
const DRIVER_RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: "Malformed JSON request body.",
          code: "BAD_REQUEST",
        },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ValidationError(
        "Request body must be a JSON object containing coordinates or pings.",
      );
    }

    const record = body as Record<string, unknown>;
    const clientSessionKey =
      typeof record.clientSessionKey === "string" ? record.clientSessionKey : null;
    const clientDeviceLabel =
      typeof record.clientDeviceLabel === "string"
        ? record.clientDeviceLabel
        : req.headers.get("user-agent")?.slice(0, 150) ?? null;

    let rawPings: unknown[];
    if ("pings" in record) {
      if (!Array.isArray(record.pings)) {
        throw new ValidationError("pings must be a JSON array.");
      }
      rawPings = record.pings;
    } else {
      rawPings = [body];
    }

    if (rawPings.length === 0) {
      throw new ValidationError("At least one GPS coordinate sample is required.");
    }
    if (rawPings.length > DRIVER_MAX_BATCH_SIZE) {
      throw new ValidationError(
        `Driver batch exceeds maximum allowed size of ${DRIVER_MAX_BATCH_SIZE} pings.`,
      );
    }

    // Server strictly derives driver, active IN_PROGRESS trip, vehicle, and session.
    // Client-supplied vehicleId, tripId, driverId, or organizationId are never trusted.
    const { driver, trip, session } = await resolveDriverActiveTrackingSession(
      authContext,
      {
        clientSessionKey,
        clientDeviceLabel,
        statusHint: "ACTIVE",
      },
    );

    const rate = checkSlidingWindowRateLimit(`driver-gps:${driver.id}`, {
      maxRequests: DRIVER_RATE_LIMIT_MAX,
      windowMs: DRIVER_RATE_LIMIT_WINDOW_MS,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "Driver GPS reporting rate limit exceeded.",
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        },
      );
    }

    const result = await processNormalizedGpsBatch(
      {
        organizationId: authContext.organizationId,
        vehicleId: trip.vehicleId,
        sourceId: session.id,
        sourceType: "SMARTPHONE",
        gpsDeviceId: null,
        trackingSessionId: session.id,
        driverId: driver.id,
        expectedTripId: trip.id,
        receivedAt: new Date(),
      },
      rawPings,
    );

    const statusCode =
      result.rejected === result.total && result.total > 0 ? 422 : 200;

    return jsonSuccess(
      {
        ...result,
        sessionId: session.id,
        tripId: trip.id,
        vehicleId: trip.vehicleId,
        sourceType: "SMARTPHONE" as const,
      },
      undefined,
      statusCode,
    );
  } catch (err) {
    return jsonError(err);
  }
}
