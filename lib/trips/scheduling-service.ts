import "server-only";

import type { Prisma, TripStatus, VehicleAvailability } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { VehiclePreferenceOption } from "@/lib/department-auth";
import { formatAddisDateTime } from "@/lib/date-format";
import { formatVehicleLabel } from "@/lib/drivers/preferred-vehicle";
import { getMaintenanceScheduleAlert } from "@/lib/maintenance/business-logic";
import { lockOrInitVehicleTrackingStateInTx } from "@/lib/gps/failover-service";
import {
  computeNextVehicleAvailability,
  doesTripOverlapWindowWithBuffer,
  evaluateDriverCandidate,
  evaluateVehicleCandidate,
  getAddisDateKey,
  getAddisDateRangeForWindow,
  getBufferedWindow,
  TURNAROUND_BUFFER_MINUTES,
  windowsOverlap,
  type EvaluatedDriverCandidate,
  type EvaluatedVehicleCandidate,
} from "@/lib/trip-scheduling";

type DbClient = Prisma.TransactionClient | typeof prisma;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dedupeSortedUuids(ids: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(ids.filter((id): id is string => Boolean(id && UUID_RE.test(id)))),
  ).sort();
}

/**
 * Deterministic row-locking helpers.
 * Global lock order across all transactions to prevent deadlocks:
 *   1. transportation_requests
 *   2. trip_interruption_reports
 *   3. approval_workflow_instances
 *   4. trips
 *   5. vehicles (sorted by UUID)
 *   6. drivers (sorted by UUID)
 */
export async function lockTransportationRequestRow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  requestId: string,
): Promise<boolean> {
  if (!UUID_RE.test(organizationId) || !UUID_RE.test(requestId)) return false;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM transportation_requests
    WHERE id = ${requestId}::uuid AND organization_id = ${organizationId}::uuid
    FOR UPDATE
  `;
  return rows.length > 0;
}

export async function lockInterruptionReportRow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  reportId: string,
): Promise<boolean> {
  if (!UUID_RE.test(organizationId) || !UUID_RE.test(reportId)) return false;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM trip_interruption_reports
    WHERE id = ${reportId}::uuid AND organization_id = ${organizationId}::uuid
    FOR UPDATE
  `;
  return rows.length > 0;
}

export async function lockTripRow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  tripId: string,
): Promise<boolean> {
  if (!UUID_RE.test(organizationId) || !UUID_RE.test(tripId)) return false;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM trips
    WHERE id = ${tripId}::uuid AND organization_id = ${organizationId}::uuid
    FOR UPDATE
  `;
  return rows.length > 0;
}

export async function lockVehicleRows(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleIds: Array<string | null | undefined>,
): Promise<void> {
  if (!UUID_RE.test(organizationId)) return;
  for (const vehicleId of dedupeSortedUuids(vehicleIds)) {
    await tx.$executeRaw`
      SELECT id FROM vehicles
      WHERE id = ${vehicleId}::uuid AND organization_id = ${organizationId}::uuid
      FOR UPDATE
    `;
  }
}

export async function lockDriverRows(
  tx: Prisma.TransactionClient,
  organizationId: string,
  driverIds: Array<string | null | undefined>,
): Promise<void> {
  if (!UUID_RE.test(organizationId)) return;
  for (const driverId of dedupeSortedUuids(driverIds)) {
    await tx.$executeRaw`
      SELECT id FROM drivers
      WHERE id = ${driverId}::uuid AND organization_id = ${organizationId}::uuid
      FOR UPDATE
    `;
  }
}

export function buildOverlappingTripsWhere(params: {
  organizationId: string;
  bufferedStart: Date;
  bufferedEnd: Date;
  excludeTripId?: string | null;
  vehicleId?: string;
  driverId?: string;
}): Prisma.TripWhereInput {
  return {
    organizationId: params.organizationId,
    deletedAt: null,
    ...(params.vehicleId ? { vehicleId: params.vehicleId } : {}),
    ...(params.driverId ? { driverId: params.driverId } : {}),
    ...(params.excludeTripId ? { id: { not: params.excludeTripId } } : {}),
    OR: [
      {
        status: "SCHEDULED",
        scheduledStart: { lt: params.bufferedEnd },
        scheduledEnd: { gt: params.bufferedStart },
      },
      {
        status: "IN_PROGRESS",
        scheduledStart: { lt: params.bufferedEnd },
        OR: [
          { actualEnd: null },
          { scheduledEnd: { gt: params.bufferedStart } },
        ],
      },
    ],
  };
}

export async function findActiveOrScheduledTripsForDriver(
  db: DbClient,
  organizationId: string,
  driverId: string,
) {
  return db.trip.findMany({
    where: {
      organizationId,
      driverId,
      deletedAt: null,
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
    },
    orderBy: { scheduledStart: "asc" },
    select: {
      id: true,
      status: true,
      scheduledStart: true,
      scheduledEnd: true,
      actualStart: true,
      actualEnd: true,
      transportationRequest: {
        select: { id: true, purpose: true, destination: true },
      },
    },
  });
}

export async function findActiveOrScheduledTripsForVehicle(
  db: DbClient,
  organizationId: string,
  vehicleId: string,
) {
  return db.trip.findMany({
    where: {
      organizationId,
      vehicleId,
      deletedAt: null,
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
    },
    orderBy: { scheduledStart: "asc" },
    select: {
      id: true,
      status: true,
      scheduledStart: true,
      scheduledEnd: true,
      actualStart: true,
      actualEnd: true,
      transportationRequest: {
        select: {
          id: true,
          purpose: true,
          destination: true,
          passengerCount: true,
          specialRequirements: true,
        },
      },
    },
  });
}

export async function findConflictingTripsForWindow(
  db: DbClient,
  params: {
    organizationId: string;
    vehicleId?: string;
    driverId?: string;
    windowStart: Date;
    windowEnd: Date;
    excludeTripId?: string | null;
    useTurnaroundBuffer?: boolean;
    now?: Date;
  },
) {
  const now = params.now ?? new Date();
  const buffer = params.useTurnaroundBuffer ? TURNAROUND_BUFFER_MINUTES : 0;
  const { bufferedStart, bufferedEnd } = getBufferedWindow(
    params.windowStart,
    params.windowEnd,
    buffer,
  );

  const candidates = await db.trip.findMany({
    where: buildOverlappingTripsWhere({
      organizationId: params.organizationId,
      vehicleId: params.vehicleId,
      driverId: params.driverId,
      bufferedStart,
      bufferedEnd,
      excludeTripId: params.excludeTripId,
    }),
    orderBy: { scheduledStart: "asc" },
    select: {
      id: true,
      status: true,
      scheduledStart: true,
      scheduledEnd: true,
      actualStart: true,
      actualEnd: true,
      transportationRequest: {
        select: { id: true, purpose: true, destination: true },
      },
    },
  });

  return candidates.filter((t) =>
    doesTripOverlapWindowWithBuffer(
      t,
      params.windowStart,
      params.windowEnd,
      now,
      buffer,
    ),
  );
}

/**
 * Recalculates and persists `Vehicle.availability` from authoritative database state.
 * Never overwrites a deliberate `UNAVAILABLE` state with `AVAILABLE`.
 */
export async function recalculateVehicleAvailabilityInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleId: string,
  now: Date = new Date(),
): Promise<VehicleAvailability | null> {
  const todayKey = getAddisDateKey(now);
  const todayDbDate = new Date(`${todayKey}T00:00:00.000Z`);

  const vehicle = await tx.vehicle.findFirst({
    where: { id: vehicleId, organizationId, deletedAt: null },
    select: {
      id: true,
      status: true,
      availability: true,
      currentOdometer: true,
      trips: {
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ["SCHEDULED", "IN_PROGRESS"] },
        },
        select: { id: true },
      },
      maintenanceRecords: {
        where: {
          organizationId,
          deletedAt: null,
          status: "SCHEDULED",
          maintenanceDate: todayDbDate,
        },
        select: { id: true },
      },
      maintenanceSchedules: {
        where: {
          organizationId,
          deletedAt: null,
          status: "SCHEDULED",
        },
        select: {
          status: true,
          deletedAt: true,
          nextServiceDate: true,
          nextServiceOdometer: true,
        },
      },
    },
  });

  if (!vehicle) return null;

  const currentOdo = vehicle.currentOdometer
    ? Number(vehicle.currentOdometer)
    : null;
  const hasOverdueSchedule = vehicle.maintenanceSchedules.some(
    (s) =>
      getMaintenanceScheduleAlert(
        {
          status: s.status,
          deletedAt: s.deletedAt,
          nextServiceDate: s.nextServiceDate,
          nextServiceOdometer: s.nextServiceOdometer,
          currentOdometer: currentOdo,
        },
        now,
      ) === "OVERDUE",
  );

  const nextAvailability = computeNextVehicleAvailability({
    status: vehicle.status,
    currentAvailability: vehicle.availability,
    activeScheduledOrInProgressTripCount: vehicle.trips.length,
    hasActiveMaintenanceRestrictionNow:
      vehicle.maintenanceRecords.length > 0 || hasOverdueSchedule,
  });

  if (nextAvailability !== vehicle.availability) {
    await tx.vehicle.update({
      where: { id: vehicle.id },
      data: { availability: nextAvailability },
    });
  }

  return nextAvailability;
}

export type ValidateTripAssignmentParams = {
  organizationId: string;
  vehicleId: string;
  driverId: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  passengerCount: number;
  vehiclePreference: VehiclePreferenceOption;
  excludeTripId?: string | null;
  now?: Date;
};

export type ValidateTripAssignmentResult =
  | {
      ok: true;
      vehicle: {
        id: string;
        registrationNumber: string;
        status: string;
        availability: VehicleAvailability;
      };
      driver: {
        id: string;
        firstName: string;
        lastName: string;
        licenseNumber: string;
      };
      vehicleEvaluation: EvaluatedVehicleCandidate;
      driverEvaluation: EvaluatedDriverCandidate;
    }
  | {
      ok: false;
      error: string;
      code: "NOT_FOUND" | "CONFLICT" | "VALIDATION";
    };

/**
 * Authoritative server-side scheduling validation used by initial scheduling,
 * normal reassignment, and interruption reassignment.
 * Caller should already hold row locks in deterministic global order.
 */
export async function validateTripAssignmentInTx(
  tx: Prisma.TransactionClient,
  params: ValidateTripAssignmentParams,
): Promise<ValidateTripAssignmentResult> {
  const now = params.now ?? new Date();
  const { startDbDate, endDbDate } = getAddisDateRangeForWindow(
    params.scheduledStart,
    params.scheduledEnd,
  );
  const { bufferedStart, bufferedEnd } = getBufferedWindow(
    params.scheduledStart,
    params.scheduledEnd,
    TURNAROUND_BUFFER_MINUTES,
  );

  const [vehicle, driver] = await Promise.all([
    tx.vehicle.findFirst({
      where: {
        id: params.vehicleId,
        organizationId: params.organizationId,
        deletedAt: null,
      },
      include: {
        maintenanceRecords: {
          where: {
            organizationId: params.organizationId,
            deletedAt: null,
            status: "SCHEDULED",
            maintenanceDate: {
              gte: startDbDate,
              lte: endDbDate,
            },
          },
          select: { title: true, maintenanceDate: true, status: true },
        },
        maintenanceSchedules: {
          where: {
            organizationId: params.organizationId,
            deletedAt: null,
            status: "SCHEDULED",
          },
          select: {
            title: true,
            status: true,
            nextServiceDate: true,
            nextServiceOdometer: true,
          },
        },
        trips: {
          where: buildOverlappingTripsWhere({
            organizationId: params.organizationId,
            bufferedStart,
            bufferedEnd,
            excludeTripId: params.excludeTripId,
          }),
          select: {
            id: true,
            status: true,
            scheduledStart: true,
            scheduledEnd: true,
            actualStart: true,
            actualEnd: true,
            transportationRequest: {
              select: { purpose: true, destination: true },
            },
          },
        },
      },
    }),
    tx.driver.findFirst({
      where: {
        id: params.driverId,
        organizationId: params.organizationId,
        deletedAt: null,
      },
      include: {
        user: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
          },
        },
        unavailabilities: {
          where: {
            organizationId: params.organizationId,
            deletedAt: null,
            startAt: { lt: params.scheduledEnd },
            endAt: { gt: params.scheduledStart },
          },
          select: {
            id: true,
            type: true,
            startAt: true,
            endAt: true,
            reason: true,
          },
        },
        trips: {
          where: buildOverlappingTripsWhere({
            organizationId: params.organizationId,
            bufferedStart,
            bufferedEnd,
            excludeTripId: params.excludeTripId,
          }),
          select: {
            id: true,
            status: true,
            scheduledStart: true,
            scheduledEnd: true,
            actualStart: true,
            actualEnd: true,
            transportationRequest: {
              select: { purpose: true, destination: true },
            },
          },
        },
      },
    }),
  ]);

  if (!vehicle) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected vehicle was not found in your organization.",
    };
  }

  if (!driver) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Selected driver was not found in your organization.",
    };
  }

  const vehicleOverlaps = vehicle.trips.filter((t) =>
    doesTripOverlapWindowWithBuffer(
      t,
      params.scheduledStart,
      params.scheduledEnd,
      now,
      TURNAROUND_BUFFER_MINUTES,
    ),
  );

  const driverOverlaps = driver.trips.filter((t) =>
    doesTripOverlapWindowWithBuffer(
      t,
      params.scheduledStart,
      params.scheduledEnd,
      now,
      TURNAROUND_BUFFER_MINUTES,
    ),
  );

  const driverUnavailabilities = driver.unavailabilities.filter((u) =>
    windowsOverlap(u.startAt, u.endAt, params.scheduledStart, params.scheduledEnd),
  );

  const vehicleEval = evaluateVehicleCandidate(
    {
      id: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      make: vehicle.make,
      model: vehicle.model,
      vehicleType: vehicle.vehicleType,
      status: vehicle.status,
      availability: vehicle.availability,
      seatingCapacity: vehicle.seatingCapacity,
      currentOdometer: vehicle.currentOdometer
        ? Number(vehicle.currentOdometer)
        : null,
      overlappingTrips: vehicleOverlaps.map((t) => ({
        id: t.id,
        scheduledStart: t.scheduledStart,
        scheduledEnd: t.scheduledEnd,
        destination: t.transportationRequest.destination,
        status: t.status,
      })),
      scheduledMaintenances: [
        ...vehicle.maintenanceRecords.map((m) => ({
          title: m.title,
          date: m.maintenanceDate,
          status: m.status,
          nextOdometer: null,
        })),
        ...vehicle.maintenanceSchedules.map((s) => ({
          title: s.title,
          date: null,
          status: s.status,
          nextServiceDate: s.nextServiceDate,
          nextOdometer: s.nextServiceOdometer
            ? Number(s.nextServiceOdometer)
            : null,
        })),
      ],
      weeklyTripCount: 0,
    },
    params.passengerCount,
    params.vehiclePreference,
    {
      windowStart: params.scheduledStart,
      windowEnd: params.scheduledEnd,
      now,
    },
  );

  if (!vehicleEval.eligible) {
    if (vehicleOverlaps.length > 0) {
      const c = vehicleOverlaps[0];
      return {
        ok: false,
        code: "CONFLICT",
        error: `Vehicle ${vehicle.registrationNumber} is already booked on "${c.transportationRequest.purpose}" (${formatAddisDateTime(c.scheduledStart)} – ${formatAddisDateTime(c.scheduledEnd)}, status: ${c.status}, including 30m turnaround buffer).`,
      };
    }
    return {
      ok: false,
      code: "CONFLICT",
      error: `Vehicle ${vehicle.registrationNumber} cannot be assigned: ${vehicleEval.reasons.join("; ")}.`,
    };
  }

  const driverEval = evaluateDriverCandidate(
    {
      id: driver.id,
      firstName: driver.firstName,
      lastName: driver.lastName,
      phone: driver.phone,
      licenseNumber: driver.licenseNumber,
      licenseExpiryDate: driver.licenseExpiryDate,
      status: driver.status,
      userId: driver.userId,
      user: driver.user,
      overlappingTrips: driverOverlaps.map((t) => ({
        id: t.id,
        scheduledStart: t.scheduledStart,
        scheduledEnd: t.scheduledEnd,
        destination: t.transportationRequest.destination,
        status: t.status,
      })),
      overlappingUnavailabilities: driverUnavailabilities,
      weeklyTripCount: 0,
    },
    params.scheduledEnd,
    now,
  );

  if (!driverEval.eligible) {
    if (driverOverlaps.length > 0) {
      const c = driverOverlaps[0];
      return {
        ok: false,
        code: "CONFLICT",
        error: `Driver ${driver.firstName} ${driver.lastName} is already assigned to "${c.transportationRequest.purpose}" (${formatAddisDateTime(c.scheduledStart)} – ${formatAddisDateTime(c.scheduledEnd)}, status: ${c.status}, including 30m turnaround buffer).`,
      };
    }
    return {
      ok: false,
      code: "CONFLICT",
      error: `Driver ${driver.firstName} ${driver.lastName} cannot be assigned: ${driverEval.reasons.join("; ")}.`,
    };
  }

  return {
    ok: true,
    vehicle: {
      id: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      status: vehicle.status,
      availability: vehicle.availability,
    },
    driver: {
      id: driver.id,
      firstName: driver.firstName,
      lastName: driver.lastName,
      licenseNumber: driver.licenseNumber,
    },
    vehicleEvaluation: vehicleEval,
    driverEvaluation: driverEval,
  };
}

/**
 * Evaluates all organization vehicles and drivers for a target schedule window.
 * Used by scheduling UI, dynamic eligibility refresh, interruption review options,
 * and the advisory feasibility panel.
 */
export async function getSchedulingCandidatesForWindow(params: {
  organizationId: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  passengerCount: number;
  vehiclePreference: VehiclePreferenceOption;
  excludeTripId?: string | null;
  now?: Date;
}): Promise<{
  vehicles: EvaluatedVehicleCandidate[];
  drivers: EvaluatedDriverCandidate[];
}> {
  const now = params.now ?? new Date();
  const weekStart = new Date(now.getTime() - 7 * 86_400_000);
  const { startDbDate, endDbDate } = getAddisDateRangeForWindow(
    params.scheduledStart,
    params.scheduledEnd,
  );

  const [rawVehicles, rawDrivers] = await Promise.all([
    prisma.vehicle.findMany({
      where: { organizationId: params.organizationId, deletedAt: null },
      include: {
        trips: {
          where: {
            ...(params.excludeTripId
              ? { id: { not: params.excludeTripId } }
              : {}),
            deletedAt: null,
            OR: [
              { status: "IN_PROGRESS", actualEnd: null },
              {
                status: { in: ["SCHEDULED", "IN_PROGRESS", "COMPLETED"] },
                scheduledEnd: { gte: weekStart },
              },
            ],
          },
          select: {
            id: true,
            status: true,
            scheduledStart: true,
            scheduledEnd: true,
            actualStart: true,
            actualEnd: true,
            transportationRequest: { select: { destination: true } },
          },
        },
        maintenanceRecords: {
          where: {
            deletedAt: null,
            status: "SCHEDULED",
            maintenanceDate: {
              gte: startDbDate,
              lte: endDbDate,
            },
          },
          select: { title: true, maintenanceDate: true, status: true },
        },
        maintenanceSchedules: {
          where: { deletedAt: null, status: "SCHEDULED" },
          select: {
            title: true,
            status: true,
            nextServiceDate: true,
            nextServiceOdometer: true,
          },
        },
      },
      orderBy: { registrationNumber: "asc" },
    }),
    prisma.driver.findMany({
      where: { organizationId: params.organizationId, deletedAt: null },
      include: {
        user: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
          },
        },
        preferredVehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
            vehicleType: true,
          },
        },
        unavailabilities: {
          where: {
            deletedAt: null,
            startAt: { lt: params.scheduledEnd },
            endAt: { gt: params.scheduledStart },
          },
          select: {
            id: true,
            type: true,
            startAt: true,
            endAt: true,
            reason: true,
          },
        },
        trips: {
          where: {
            ...(params.excludeTripId
              ? { id: { not: params.excludeTripId } }
              : {}),
            deletedAt: null,
            OR: [
              { status: "IN_PROGRESS", actualEnd: null },
              {
                status: { in: ["SCHEDULED", "IN_PROGRESS", "COMPLETED"] },
                scheduledEnd: { gte: weekStart },
              },
            ],
          },
          select: {
            id: true,
            status: true,
            scheduledStart: true,
            scheduledEnd: true,
            actualStart: true,
            actualEnd: true,
            transportationRequest: { select: { destination: true } },
          },
        },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);

  const vehicles = rawVehicles
    .map((v) => {
      const overlappingTrips = v.trips
        .filter(
          (t) =>
            (t.status === "SCHEDULED" || t.status === "IN_PROGRESS") &&
            doesTripOverlapWindowWithBuffer(
              t,
              params.scheduledStart,
              params.scheduledEnd,
              now,
              TURNAROUND_BUFFER_MINUTES,
            ),
        )
        .map((t) => ({
          id: t.id,
          scheduledStart: t.scheduledStart,
          scheduledEnd: t.scheduledEnd,
          destination: t.transportationRequest.destination,
          status: t.status,
        }));

      const scheduledMaintenances = [
        ...v.maintenanceRecords.map((m) => ({
          title: m.title,
          date: m.maintenanceDate,
          status: m.status,
          nextOdometer: null,
        })),
        ...v.maintenanceSchedules.map((s) => ({
          title: s.title,
          date: null,
          status: s.status,
          nextServiceDate: s.nextServiceDate,
          nextOdometer: s.nextServiceOdometer
            ? Number(s.nextServiceOdometer)
            : null,
        })),
      ];

      return evaluateVehicleCandidate(
        {
          id: v.id,
          registrationNumber: v.registrationNumber,
          make: v.make,
          model: v.model,
          vehicleType: v.vehicleType,
          status: v.status,
          availability: v.availability,
          seatingCapacity: v.seatingCapacity,
          currentOdometer: v.currentOdometer
            ? Number(v.currentOdometer)
            : null,
          overlappingTrips,
          scheduledMaintenances,
          weeklyTripCount: v.trips.filter(
            (t) => t.scheduledEnd.getTime() >= weekStart.getTime(),
          ).length,
        },
        params.passengerCount,
        params.vehiclePreference,
        {
          windowStart: params.scheduledStart,
          windowEnd: params.scheduledEnd,
          now,
        },
      );
    })
    .sort((a, b) => a.score - b.score);

  const drivers = rawDrivers
    .map((d) => {
      const overlappingTrips = d.trips
        .filter(
          (t) =>
            (t.status === "SCHEDULED" || t.status === "IN_PROGRESS") &&
            doesTripOverlapWindowWithBuffer(
              t,
              params.scheduledStart,
              params.scheduledEnd,
              now,
              TURNAROUND_BUFFER_MINUTES,
            ),
        )
        .map((t) => ({
          id: t.id,
          scheduledStart: t.scheduledStart,
          scheduledEnd: t.scheduledEnd,
          destination: t.transportationRequest.destination,
          status: t.status,
        }));

      return evaluateDriverCandidate(
        {
          id: d.id,
          firstName: d.firstName,
          lastName: d.lastName,
          phone: d.phone,
          licenseNumber: d.licenseNumber,
          licenseExpiryDate: d.licenseExpiryDate,
          status: d.status,
          userId: d.userId,
          user: d.user,
          preferredVehicleId: d.preferredVehicleId,
          preferredVehicleLabel: d.preferredVehicle
            ? formatVehicleLabel(d.preferredVehicle)
            : null,
          overlappingTrips,
          overlappingUnavailabilities: d.unavailabilities.filter((u) =>
            windowsOverlap(
              u.startAt,
              u.endAt,
              params.scheduledStart,
              params.scheduledEnd,
            ),
          ),
          weeklyTripCount: d.trips.filter(
            (t) => t.scheduledEnd.getTime() >= weekStart.getTime(),
          ).length,
        },
        params.scheduledEnd,
        now,
      );
    })
    .sort((a, b) => a.score - b.score);

  return { vehicles, drivers };
}

export function formatConflictingTripSummary(
  trips: Array<{
    status: TripStatus;
    scheduledStart: Date;
    scheduledEnd: Date;
    transportationRequest: { purpose: string };
  }>,
): string {
  const preview = trips
    .slice(0, 2)
    .map(
      (t) =>
        `"${t.transportationRequest.purpose}" (${t.status}, ${formatAddisDateTime(t.scheduledStart)} – ${formatAddisDateTime(t.scheduledEnd)})`,
    )
    .join("; ");
  return trips.length > 2 ? `${preview} (+${trips.length - 2} more)` : preview;
}

/**
 * Verifies that neither the target vehicle nor driver currently has another
 * active IN_PROGRESS trip. Caller should hold row locks on vehicles and drivers.
 */
export async function assertNoOtherActiveTripInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    vehicleId: string;
    driverId: string;
    excludeTripId?: string | null;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [activeVehicleTrip, activeDriverTrip] = await Promise.all([
    tx.trip.findFirst({
      where: {
        organizationId: params.organizationId,
        vehicleId: params.vehicleId,
        status: "IN_PROGRESS",
        deletedAt: null,
        ...(params.excludeTripId ? { id: { not: params.excludeTripId } } : {}),
      },
      select: {
        id: true,
        transportationRequest: { select: { purpose: true } },
      },
    }),
    tx.trip.findFirst({
      where: {
        organizationId: params.organizationId,
        driverId: params.driverId,
        status: "IN_PROGRESS",
        deletedAt: null,
        ...(params.excludeTripId ? { id: { not: params.excludeTripId } } : {}),
      },
      select: {
        id: true,
        transportationRequest: { select: { purpose: true } },
      },
    }),
  ]);

  if (activeVehicleTrip) {
    return {
      ok: false,
      error: `This vehicle already has an active IN_PROGRESS trip ("${activeVehicleTrip.transportationRequest.purpose}"). Complete or cancel it before starting another trip.`,
    };
  }

  if (activeDriverTrip) {
    return {
      ok: false,
      error: `This driver already has an active IN_PROGRESS trip ("${activeDriverTrip.transportationRequest.purpose}"). Complete or cancel it before starting another trip.`,
    };
  }

  return { ok: true };
}

/**
 * Synchronizes `VehicleTrackingState.activeTripId` when a trip starts, ends,
 * cancels, or is reassigned. Must be called after `lockVehicleRows`.
 */
export async function syncVehicleTrackingActiveTripInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    vehicleId: string;
    activeTripId: string | null;
  },
): Promise<void> {
  const state = await lockOrInitVehicleTrackingStateInTx(
    tx,
    params.organizationId,
    params.vehicleId,
  );
  if (state.activeTripId !== params.activeTripId) {
    await tx.vehicleTrackingState.update({
      where: { id: state.id },
      data: { activeTripId: params.activeTripId },
    });
  }
}
