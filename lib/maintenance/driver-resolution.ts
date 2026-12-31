import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type DriverResolutionStatus =
  | "RESOLVED_ACTIVE_TRIP"
  | "RESOLVED_PREFERRED_VEHICLE"
  | "NONE"
  | "AMBIGUOUS";

export interface ResolvedDriverInfo {
  id: string;
  userId: string | null;
  fullName: string;
}

export interface DriverResolutionResult {
  status: DriverResolutionStatus;
  driver: ResolvedDriverInfo | null;
  note: string | null;
  candidateDriverIds: string[];
}

/**
 * Pure precedence resolver for current vehicle driver assignment.
 *
 * Agreed precedence:
 * 1. Active trip assignment (`IN_PROGRESS`) takes precedence.
 * 2. Otherwise, valid active preferred-vehicle assignment.
 * 3. Multiple distinct active-trip drivers or multiple preferred drivers
 *    (when no single active-trip driver exists) -> AMBIGUOUS (never pick arbitrarily).
 * 4. Stale `MaintenanceSchedule.driverId` is NEVER an input to this function.
 */
export function resolveCurrentDriverFromCandidates(params: {
  activeTripDrivers: ResolvedDriverInfo[];
  preferredDrivers: ResolvedDriverInfo[];
}): DriverResolutionResult {
  const dedupe = (list: ResolvedDriverInfo[]) => {
    const map = new Map<string, ResolvedDriverInfo>();
    for (const d of list) {
      if (!map.has(d.id)) map.set(d.id, d);
    }
    return Array.from(map.values());
  };

  const tripDrivers = dedupe(params.activeTripDrivers);
  if (tripDrivers.length === 1) {
    return {
      status: "RESOLVED_ACTIVE_TRIP",
      driver: tripDrivers[0],
      note: `Resolved via active trip assignment (${tripDrivers[0].fullName}).`,
      candidateDriverIds: [tripDrivers[0].id],
    };
  }
  if (tripDrivers.length > 1) {
    return {
      status: "AMBIGUOUS",
      driver: null,
      note: `Multiple active trip drivers (${tripDrivers.length}) found for this vehicle.`,
      candidateDriverIds: tripDrivers.map((d) => d.id),
    };
  }

  const prefDrivers = dedupe(params.preferredDrivers);
  if (prefDrivers.length === 1) {
    return {
      status: "RESOLVED_PREFERRED_VEHICLE",
      driver: prefDrivers[0],
      note: `Resolved via preferred vehicle assignment (${prefDrivers[0].fullName}).`,
      candidateDriverIds: [prefDrivers[0].id],
    };
  }
  if (prefDrivers.length > 1) {
    return {
      status: "AMBIGUOUS",
      driver: null,
      note: `Multiple active preferred drivers (${prefDrivers.length}) found for this vehicle.`,
      candidateDriverIds: prefDrivers.map((d) => d.id),
    };
  }

  return {
    status: "NONE",
    driver: null,
    note: "No active trip or preferred vehicle driver assignment found for this vehicle.",
    candidateDriverIds: [],
  };
}

/**
 * Queries the authoritative current driver for a vehicle inside the organization.
 * Never reads or trusts `MaintenanceSchedule.driverId`.
 */
export async function resolveCurrentVehicleDriverInTx(
  tx: Prisma.TransactionClient | typeof prisma,
  organizationId: string,
  vehicleId: string,
): Promise<DriverResolutionResult> {
  const [activeTrips, preferredDrivers] = await Promise.all([
    tx.trip.findMany({
      where: {
        organizationId,
        vehicleId,
        status: "IN_PROGRESS",
        deletedAt: null,
        driver: {
          organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
      },
      select: {
        driver: {
          select: {
            id: true,
            userId: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    }),
    tx.driver.findMany({
      where: {
        organizationId,
        preferredVehicleId: vehicleId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: {
        id: true,
        userId: true,
        firstName: true,
        lastName: true,
      },
    }),
  ]);

  return resolveCurrentDriverFromCandidates({
    activeTripDrivers: activeTrips.map((t) => ({
      id: t.driver.id,
      userId: t.driver.userId,
      fullName: `${t.driver.firstName} ${t.driver.lastName}`.trim(),
    })),
    preferredDrivers: preferredDrivers.map((d) => ({
      id: d.id,
      userId: d.userId,
      fullName: `${d.firstName} ${d.lastName}`.trim(),
    })),
  });
}
