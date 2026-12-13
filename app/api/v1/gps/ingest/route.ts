import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { authenticatePersistentGpsDevice } from "@/lib/gps/device-service";
import { processNormalizedGpsBatch } from "@/lib/gps/ingestion-service";
import { checkSlidingWindowRateLimit } from "@/lib/gps/rate-limit";
import { GPS_CONFIG } from "@/lib/gps/validation";

export const dynamic = "force-dynamic";

const DEVICE_RATE_LIMIT_MAX = 120;
const DEVICE_RATE_LIMIT_WINDOW_MS = 60_000;

function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization");
  if (!header || !header.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export async function POST(req: NextRequest) {
  try {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      return NextResponse.json(
        {
          ok: false,
          error: "Missing Bearer GPS device authentication token.",
          code: "UNAUTHORIZED",
        },
        { status: 401 },
      );
    }

    const device = await authenticatePersistentGpsDevice(rawToken);
    if (!device || !device.vehicleId) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Invalid, inactive, or unbound GPS device token. Verify device registration and vehicle binding.",
          code: "UNAUTHORIZED",
        },
        { status: 401 },
      );
    }

    const rate = checkSlidingWindowRateLimit(`gps-device:${device.id}`, {
      maxRequests: DEVICE_RATE_LIMIT_MAX,
      windowMs: DEVICE_RATE_LIMIT_WINDOW_MS,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "GPS device ingestion rate limit exceeded.",
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        },
      );
    }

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
        "Request body must be a GPS ping object or { pings: [...] }.",
      );
    }

    const record = body as Record<string, unknown>;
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
      throw new ValidationError("At least one GPS ping must be provided.");
    }
    if (rawPings.length > GPS_CONFIG.DEFAULT_MAX_BATCH_SIZE) {
      throw new ValidationError(
        `Batch exceeds maximum allowed size of ${GPS_CONFIG.DEFAULT_MAX_BATCH_SIZE} pings.`,
      );
    }

    const result = await processNormalizedGpsBatch(
      {
        organizationId: device.organizationId,
        vehicleId: device.vehicleId,
        sourceId: device.id,
        sourceType: device.sourceType,
        gpsDeviceId: device.id,
        trackingSessionId: null,
        driverId: null,
        expectedTripId: null,
        receivedAt: new Date(),
      },
      rawPings,
    );

    const statusCode =
      result.rejected === result.total && result.total > 0 ? 422 : 200;
    return jsonSuccess(
      {
        ...result,
        sourceId: device.id,
        sourceType: device.sourceType,
        vehicleId: device.vehicleId,
      },
      undefined,
      statusCode,
    );
  } catch (err) {
    return jsonError(err);
  }
}
