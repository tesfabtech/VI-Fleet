import "server-only";

import { randomUUID } from "node:crypto";
import type { Prisma, SmartphoneTrackingEndReason } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ConflictError,
  ForbiddenError,
  type AuthContext,
} from "@/lib/driver-trip/types";
import { requireDriverRole } from "@/lib/driver-trip/role-guards";

/**
 * Closes any active/paused SmartphoneTrackingSession records for a trip inside
 * the caller's transaction (used on trip completion, cancellation, or reassignment).
 */
export async function closeSmartphoneSessionsForTripInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    tripId: string;
    endReason: SmartphoneTrackingEndReason;
    onlyDriverId?: string;
    now?: Date;
  },
): Promise<number> {
  const now = params.now ?? new Date();
  const res = await tx.smartphoneTrackingSession.updateMany({
    where: {
      organizationId: params.organizationId,
      tripId: params.tripId,
      status: { in: ["ACTIVE", "PAUSED"] },
      ...(params.onlyDriverId ? { driverId: params.onlyDriverId } : {}),
    },
    data: {
      status: "ENDED",
      endedAt: now,
      endReason: params.endReason,
    },
  });
  return res.count;
}

/**
 * Ensures an ACTIVE SmartphoneTrackingSession exists for an IN_PROGRESS trip and
 * its assigned driver. Safely supersedes an older device session if `clientSessionKey`
 * changes (e.g., driver switches phone or browser tab).
 */
export async function ensureActiveSmartphoneSessionInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    tripId: string;
    driverId: string;
    vehicleId: string;
    userId: string;
    clientSessionKey?: string | null;
    clientDeviceLabel?: string | null;
    now?: Date;
  },
) {
  const now = params.now ?? new Date();
  const cleanSessionKey = params.clientSessionKey?.trim().slice(0, 100) || null;
  const cleanDeviceLabel = params.clientDeviceLabel?.trim().slice(0, 150) || null;

  const existing = await tx.smartphoneTrackingSession.findFirst({
    where: {
      organizationId: params.organizationId,
      tripId: params.tripId,
      status: "ACTIVE",
    },
  });

  if (existing) {
    const sameDriver =
      existing.driverId === params.driverId && existing.userId === params.userId;
    const sameClientSession =
      !cleanSessionKey ||
      !existing.clientSessionKey ||
      existing.clientSessionKey === cleanSessionKey;

    if (sameDriver && sameClientSession) {
      if (cleanSessionKey && !existing.clientSessionKey) {
        return tx.smartphoneTrackingSession.update({
          where: { id: existing.id },
          data: {
            clientSessionKey: cleanSessionKey,
            ...(cleanDeviceLabel ? { clientDeviceLabel: cleanDeviceLabel } : {}),
          },
        });
      }
      return existing;
    }

    // Driver switched devices or driver changed: end prior session first
    await tx.smartphoneTrackingSession.update({
      where: { id: existing.id },
      data: {
        status: "ENDED",
        endedAt: now,
        endReason: sameDriver ? "SUPERSEDED_BY_NEW_DEVICE" : "TRIP_REASSIGNED",
      },
    });
  }

  return tx.smartphoneTrackingSession.create({
    data: {
      id: randomUUID(),
      organizationId: params.organizationId,
      tripId: params.tripId,
      driverId: params.driverId,
      vehicleId: params.vehicleId,
      userId: params.userId,
      clientSessionKey: cleanSessionKey,
      clientDeviceLabel: cleanDeviceLabel,
      status: "ACTIVE",
      startedAt: now,
    },
  });
}

/**
 * Derives the authenticated driver, their single active IN_PROGRESS trip,
 * associated vehicle, and SmartphoneTrackingSession strictly on the server.
 */
export async function resolveDriverActiveTrackingSession(
  authContext: AuthContext,
  options?: {
    clientSessionKey?: string | null;
    clientDeviceLabel?: string | null;
    statusHint?: "ACTIVE" | "PAUSED";
  },
) {
  const driver = requireDriverRole(authContext);

  const activeTrip = await prisma.trip.findFirst({
    where: {
      organizationId: authContext.organizationId,
      driverId: driver.id,
      status: "IN_PROGRESS",
      deletedAt: null,
    },
    orderBy: { actualStart: "desc" },
    select: {
      id: true,
      organizationId: true,
      vehicleId: true,
      driverId: true,
      actualStart: true,
      vehicle: {
        select: { id: true, status: true, deletedAt: true },
      },
    },
  });

  if (!activeTrip) {
    throw new ConflictError(
      "No active IN_PROGRESS trip is currently assigned to you.",
    );
  }

  if (activeTrip.vehicle.deletedAt !== null) {
    throw new ForbiddenError("Assigned vehicle is no longer active.");
  }

  const session = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      SELECT id FROM trips
      WHERE id = ${activeTrip.id}::uuid
        AND organization_id = ${authContext.organizationId}::uuid
      FOR UPDATE
    `;

    const freshTrip = await tx.trip.findFirst({
      where: {
        id: activeTrip.id,
        organizationId: authContext.organizationId,
        driverId: driver.id,
        status: "IN_PROGRESS",
        deletedAt: null,
      },
      select: { id: true, vehicleId: true, driverId: true },
    });

    if (!freshTrip) {
      throw new ConflictError("Active trip is no longer IN_PROGRESS.");
    }

    const activeSession = await ensureActiveSmartphoneSessionInTx(tx, {
      organizationId: authContext.organizationId,
      tripId: freshTrip.id,
      driverId: freshTrip.driverId,
      vehicleId: freshTrip.vehicleId,
      userId: authContext.userId,
      clientSessionKey: options?.clientSessionKey,
      clientDeviceLabel: options?.clientDeviceLabel,
    });

    if (options?.statusHint === "PAUSED") {
      return tx.smartphoneTrackingSession.update({
        where: { id: activeSession.id },
        data: { status: "PAUSED", lastPingAt: new Date() },
      });
    }

    return activeSession;
  });

  return {
    driver,
    trip: activeTrip,
    session,
  };
}
