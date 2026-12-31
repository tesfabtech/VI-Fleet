import { Prisma, type MaintenanceType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { OperationalLifecycleError } from "./types";

export interface BuildCycleKeyInput {
  scheduleId: string;
  cycleSequence: number;
}

/**
 * Deterministic schedule-cycle identity builder for preventive maintenance occurrences.
 *
 * Uses `scheduleId` + positive integer `cycleSequence` as the stable cycle identity.
 * Mutable `dueDate` and `dueOdometer` values are intentionally NOT used as the primary
 * identity; they remain occurrence attributes/snapshots.
 */
export function buildPreventiveCycleKey(input: BuildCycleKeyInput): string {
  const scheduleId = input.scheduleId?.trim();
  if (!scheduleId) {
    throw new OperationalLifecycleError(
      "scheduleId is required to build a preventive cycle key.",
      "INVALID_CYCLE_KEY_INPUT",
      400,
    );
  }

  if (!Number.isInteger(input.cycleSequence) || input.cycleSequence < 1) {
    throw new OperationalLifecycleError(
      "cycleSequence must be a positive integer.",
      "INVALID_CYCLE_KEY_INPUT",
      400,
    );
  }

  return `schedule:${scheduleId}:cycle:${input.cycleSequence}`;
}

export interface CreateOccurrenceFoundationInput {
  organizationId: string;
  scheduleId: string;
  cycleSequence: number;
  cycleKey?: string;
  dueDate?: Date | null;
  dueOdometer?: number | string | null;
  /**
   * Explicitly resolved current driver at due time.
   * Deliberately NEVER copied from `MaintenanceSchedule.driverId`.
   * Must be active, in the same organization, and assigned to the schedule's vehicle.
   */
  resolvedDriverId?: string | null;
  driverResolvedAt?: Date | null;
  scheduleSnapshot?: Prisma.InputJsonValue;
  tx?: Prisma.TransactionClient;
}

function assertExistingOccurrenceMatches(params: {
  existing: {
    id: string;
    organizationId: string;
    scheduleId: string;
    vehicleId: string;
    maintenanceType: MaintenanceType;
    cycleKey: string;
    cycleSequence: number;
  };
  expected: {
    organizationId: string;
    scheduleId: string;
    vehicleId: string;
    maintenanceType: MaintenanceType;
    cycleKey: string;
    cycleSequence: number;
  };
}) {
  const { existing, expected } = params;
  if (
    existing.organizationId !== expected.organizationId ||
    existing.scheduleId !== expected.scheduleId ||
    existing.vehicleId !== expected.vehicleId ||
    existing.maintenanceType !== expected.maintenanceType ||
    existing.cycleSequence !== expected.cycleSequence ||
    existing.cycleKey !== expected.cycleKey
  ) {
    throw new OperationalLifecycleError(
      `Existing occurrence "${existing.id}" for cycle "${expected.cycleKey}" has conflicting immutable cycle data.`,
      "OCCURRENCE_CYCLE_CONFLICT",
      409,
    );
  }
}

/**
 * Idempotent, concurrency-safe foundation helper to create (or return the existing)
 * individually identifiable preventive occurrence linked to its parent MaintenanceSchedule.
 *
 * Guarantees:
 * - Organization-scoped schedule lookup.
 * - Parent schedule must have `maintenanceType === "PREVENTIVE"`.
 * - Positive integer `cycleSequence` is always validated.
 * - Stable cycle identity derived from `scheduleId` + `cycleSequence` (not mutable due date/odometer).
 * - Never inherits stale `schedule.driverId`.
 * - Validates supplied `resolvedDriverId` is ACTIVE, same-org, and assigned to the schedule's vehicle.
 * - Repeated/concurrent calls for the same cycle return the existing occurrence if immutable cycle
 *   data matches, or throw `OCCURRENCE_CYCLE_CONFLICT` if immutable cycle data conflicts.
 * - Database unique constraint `(organizationId, scheduleId, cycleKey)` remains the final guard.
 *
 * NOTE: If called inside a multi-statement interactive PostgreSQL transaction where concurrent
 * duplicate inserts may happen, callers should guard with a savepoint before calling.
 */
export async function createScheduleOccurrenceFoundation(
  input: CreateOccurrenceFoundationInput,
) {
  const {
    organizationId,
    scheduleId,
    cycleSequence,
    dueDate = null,
    dueOdometer = null,
    resolvedDriverId = null,
    driverResolvedAt = null,
    scheduleSnapshot,
    tx = prisma,
  } = input;

  if (!Number.isInteger(cycleSequence) || cycleSequence < 1) {
    throw new OperationalLifecycleError(
      "cycleSequence must be a positive integer.",
      "INVALID_OCCURRENCE_INPUT",
      400,
    );
  }

  if (resolvedDriverId && !driverResolvedAt) {
    throw new OperationalLifecycleError(
      "driverResolvedAt timestamp is required when resolvedDriverId is provided.",
      "INVALID_OCCURRENCE_INPUT",
      400,
    );
  }

  const schedule = await tx.maintenanceSchedule.findFirst({
    where: {
      id: scheduleId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      vehicleId: true,
      maintenanceType: true,
      intervalKm: true,
      intervalDays: true,
      nextServiceDate: true,
      nextServiceOdometer: true,
      title: true,
      // Deliberately NOT selecting `driverId` so stale schedule assignment is never copied.
    },
  });

  if (!schedule) {
    throw new OperationalLifecycleError(
      "Maintenance schedule not found in this organization.",
      "SCHEDULE_NOT_FOUND",
      404,
    );
  }

  if (schedule.maintenanceType !== "PREVENTIVE") {
    throw new OperationalLifecycleError(
      `Only PREVENTIVE maintenance schedules can generate preventive occurrences (received "${schedule.maintenanceType}").`,
      "INVALID_SCHEDULE_TYPE",
      422,
    );
  }

  if (resolvedDriverId) {
    const driver = await tx.driver.findFirst({
      where: {
        id: resolvedDriverId,
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: {
        id: true,
        preferredVehicleId: true,
      },
    });
    if (!driver) {
      throw new OperationalLifecycleError(
        "Resolved driver is inactive, deleted, or not found in this organization.",
        "DRIVER_NOT_ELIGIBLE",
        422,
      );
    }
    if (driver.preferredVehicleId !== schedule.vehicleId) {
      const activeTrip = await tx.trip.findFirst({
        where: {
          organizationId,
          vehicleId: schedule.vehicleId,
          driverId: resolvedDriverId,
          status: "IN_PROGRESS",
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!activeTrip) {
        throw new OperationalLifecycleError(
          "Resolved driver is not assigned to this schedule's vehicle.",
          "DRIVER_VEHICLE_MISMATCH",
          422,
        );
      }
    }
  }

  const effectiveCycleKey =
    input.cycleKey?.trim() ||
    buildPreventiveCycleKey({
      scheduleId: schedule.id,
      cycleSequence,
    });

  const expectedImmutable = {
    organizationId,
    scheduleId: schedule.id,
    vehicleId: schedule.vehicleId,
    maintenanceType: schedule.maintenanceType,
    cycleKey: effectiveCycleKey,
    cycleSequence,
  };

  const existing = await tx.maintenanceScheduleOccurrence.findUnique({
    where: {
      organizationId_scheduleId_cycleKey: {
        organizationId,
        scheduleId: schedule.id,
        cycleKey: effectiveCycleKey,
      },
    },
  });

  if (existing) {
    assertExistingOccurrenceMatches({ existing, expected: expectedImmutable });
    return existing;
  }

  const snapshot: Prisma.InputJsonValue =
    scheduleSnapshot ?? {
      title: schedule.title,
      maintenanceType: schedule.maintenanceType satisfies MaintenanceType,
      intervalKm: schedule.intervalKm?.toString() ?? null,
      intervalDays: schedule.intervalDays ?? null,
    };

  try {
    return await tx.maintenanceScheduleOccurrence.create({
      data: {
        organizationId,
        scheduleId: schedule.id,
        vehicleId: schedule.vehicleId,
        maintenanceType: schedule.maintenanceType,
        cycleKey: effectiveCycleKey,
        cycleSequence,
        status: "DUE",
        dueDate: dueDate ?? schedule.nextServiceDate,
        dueOdometer:
          dueOdometer !== null
            ? dueOdometer.toString()
            : schedule.nextServiceOdometer,
        resolvedDriverId,
        driverResolvedAt: resolvedDriverId ? driverResolvedAt : null,
        scheduleSnapshot: snapshot,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const concurrentExisting =
        await tx.maintenanceScheduleOccurrence.findUnique({
          where: {
            organizationId_scheduleId_cycleKey: {
              organizationId,
              scheduleId: schedule.id,
              cycleKey: effectiveCycleKey,
            },
          },
        });
      if (concurrentExisting) {
        assertExistingOccurrenceMatches({
          existing: concurrentExisting,
          expected: expectedImmutable,
        });
        return concurrentExisting;
      }
    }
    throw error;
  }
}
