import type { Prisma, VehicleStatus } from "@prisma/client";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import {
  lockVehicleRows,
  recalculateVehicleAvailabilityInTx,
} from "@/lib/trips/scheduling-service";

export type VehicleMaintenanceTransitionAction = "START" | "FINISH";

export interface VehicleMaintenanceStatusDecision {
  changed: boolean;
  nextStatus: VehicleStatus;
  reason: string;
}

/**
 * Pure vehicle status transition guard for confirmed maintenance execution events.
 *
 * Rules:
 * - On confirmed START:
 *   - `ACTIVE` -> `MAINTENANCE`
 *   - `MAINTENANCE` -> stays `MAINTENANCE` (no duplicate transition)
 *   - `INACTIVE` -> rejected (cannot silently reactivate or start maintenance on an inactive vehicle)
 * - On confirmed FINISH:
 *   - Does NOT blindly set `ACTIVE`.
 *   - If vehicle is `INACTIVE`, preserve `INACTIVE`.
 *   - If other active `IN_PROGRESS` maintenance requests exist on the vehicle, keep `MAINTENANCE`.
 *   - Otherwise, `MAINTENANCE` -> `ACTIVE`.
 *   - If already `ACTIVE`, stays `ACTIVE`.
 */
export function computeVehicleStatusOnMaintenanceEvent(params: {
  currentStatus: VehicleStatus;
  action: VehicleMaintenanceTransitionAction;
  otherActiveMaintenanceCount: number;
}): VehicleMaintenanceStatusDecision {
  const { currentStatus, action, otherActiveMaintenanceCount } = params;

  if (action === "START") {
    if (currentStatus === "INACTIVE") {
      throw new OperationalLifecycleError(
        "Cannot transition an INACTIVE vehicle into MAINTENANCE.",
        "INVALID_VEHICLE_STATUS_TRANSITION",
        409,
      );
    }
    if (currentStatus === "MAINTENANCE") {
      return {
        changed: false,
        nextStatus: "MAINTENANCE",
        reason: "Vehicle is already in MAINTENANCE status.",
      };
    }
    return {
      changed: true,
      nextStatus: "MAINTENANCE",
      reason: "Confirmed maintenance start transitioned vehicle to MAINTENANCE.",
    };
  }

  // FINISH
  if (currentStatus === "INACTIVE") {
    return {
      changed: false,
      nextStatus: "INACTIVE",
      reason: "Vehicle is INACTIVE; preserved without automatic reactivation.",
    };
  }
  if (otherActiveMaintenanceCount > 0) {
    return {
      changed: false,
      nextStatus: currentStatus,
      reason: `${otherActiveMaintenanceCount} other active maintenance operation(s) remain on this vehicle.`,
    };
  }
  if (currentStatus === "MAINTENANCE") {
    return {
      changed: true,
      nextStatus: "ACTIVE",
      reason:
        "No other active maintenance operations remain; vehicle returned to ACTIVE.",
    };
  }
  return {
    changed: false,
    nextStatus: currentStatus,
    reason: `Vehicle status remains ${currentStatus}.`,
  };
}

/**
 * Centralized, row-locked official vehicle status transition + availability recalculation
 * for confirmed maintenance start/finish events.
 */
export async function transitionVehicleMaintenanceStatusInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  vehicleId: string;
  maintenanceRequestId: string;
  action: VehicleMaintenanceTransitionAction;
  now?: Date;
}): Promise<VehicleMaintenanceStatusDecision & { availability: string | null }> {
  const {
    tx,
    organizationId,
    vehicleId,
    maintenanceRequestId,
    action,
    now = new Date(),
  } = params;

  await lockVehicleRows(tx, organizationId, [vehicleId]);

  const vehicle = await tx.vehicle.findFirst({
    where: {
      id: vehicleId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      status: true,
      availability: true,
    },
  });

  if (!vehicle) {
    throw new OperationalLifecycleError(
      "Vehicle not found in this organization.",
      "VEHICLE_NOT_FOUND",
      404,
    );
  }

  const otherActiveMaintenanceCount = await tx.maintenanceRequest.count({
    where: {
      organizationId,
      vehicleId,
      id: { not: maintenanceRequestId },
      executionStatus: "IN_PROGRESS",
      deletedAt: null,
    },
  });

  if (action === "START" && otherActiveMaintenanceCount > 0) {
    throw new OperationalLifecycleError(
      "Another maintenance operation is currently in progress for this vehicle.",
      "VEHICLE_MAINTENANCE_CONFLICT",
      409,
    );
  }

  const decision = computeVehicleStatusOnMaintenanceEvent({
    currentStatus: vehicle.status,
    action,
    otherActiveMaintenanceCount,
  });

  if (decision.changed) {
    await tx.vehicle.update({
      where: { id: vehicle.id },
      data: { status: decision.nextStatus },
    });
  }

  const availability = await recalculateVehicleAvailabilityInTx(
    tx,
    organizationId,
    vehicle.id,
    now,
  );

  return { ...decision, availability };
}
