import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { prisma } from "@/lib/prisma";
import {
  closeSmartphoneSessionsForTripInTx,
  resolveDriverActiveTrackingSession,
} from "@/lib/gps/smartphone-session-service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);

    let body: Record<string, unknown> = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = {};
    }

    const action = typeof body.action === "string" ? body.action : "HEARTBEAT";
    const clientSessionKey =
      typeof body.clientSessionKey === "string" ? body.clientSessionKey : null;
    const clientDeviceLabel =
      typeof body.clientDeviceLabel === "string"
        ? body.clientDeviceLabel
        : req.headers.get("user-agent")?.slice(0, 150) ?? null;

    if (action === "PERMISSION_DENIED" || action === "PAUSE") {
      const { driver, trip, session } = await resolveDriverActiveTrackingSession(
        authContext,
        {
          clientSessionKey,
          clientDeviceLabel,
          statusHint: "PAUSED",
        },
      );
      return jsonSuccess({
        sessionId: session.id,
        tripId: trip.id,
        vehicleId: trip.vehicleId,
        driverId: driver.id,
        status: session.status,
      });
    }

    if (action === "STOP") {
      const { driver, trip } = await resolveDriverActiveTrackingSession(
        authContext,
        {
          clientSessionKey,
          clientDeviceLabel,
        },
      );
      await prisma.$transaction((tx) =>
        closeSmartphoneSessionsForTripInTx(tx, {
          organizationId: authContext.organizationId,
          tripId: trip.id,
          onlyDriverId: driver.id,
          endReason: "DRIVER_STOPPED",
        }),
      );
      return jsonSuccess({
        tripId: trip.id,
        vehicleId: trip.vehicleId,
        status: "ENDED",
      });
    }

    const { driver, trip, session } = await resolveDriverActiveTrackingSession(
      authContext,
      {
        clientSessionKey,
        clientDeviceLabel,
        statusHint: "ACTIVE",
      },
    );

    await prisma.smartphoneTrackingSession.update({
      where: { id: session.id },
      data: {
        status: "ACTIVE",
        lastPingAt: new Date(),
      },
    });

    return NextResponse.json({
      ok: true,
      data: {
        sessionId: session.id,
        tripId: trip.id,
        vehicleId: trip.vehicleId,
        driverId: driver.id,
        status: "ACTIVE",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
