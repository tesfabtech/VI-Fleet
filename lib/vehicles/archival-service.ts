import "server-only";

import { prisma } from "@/lib/prisma";
import { lockVehicleRows } from "@/lib/trips/scheduling-service";
import {
  AuthorizationError,
  ForbiddenError,
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";

export interface VehicleArchivalDependencies {
  activeTrips: number;
  openMaintenanceRequests: number;
  activeMaintenanceSchedules: number;
  openFuelRequests: number;
  pendingFuelPurchaseReports: number;
  pendingMaintenanceCostReports: number;
}

export class VehicleArchivalBlockedError extends AuthorizationError {
  readonly blockers: string[];

  constructor(blockers: string[]) {
    super(
      `Vehicle cannot be archived because active dependencies remain: ${blockers.join(", ")}.`,
      409,
      "VEHICLE_ARCHIVAL_BLOCKED",
    );
    this.name = "VehicleArchivalBlockedError";
    this.blockers = blockers;
  }
}

/**
 * Pure operational dependency evaluator for safe vehicle archival.
 * Historical records (completed/cancelled trips, verified/rejected reports, past service records)
 * do NOT block archival and are preserved intact.
 */
export function evaluateVehicleArchivalBlockers(
  deps: VehicleArchivalDependencies,
): string[] {
  const blockers: string[] = [];
  if (deps.activeTrips > 0) {
    blockers.push(`${deps.activeTrips} active or scheduled trip(s)`);
  }
  if (deps.openMaintenanceRequests > 0) {
    blockers.push(`${deps.openMaintenanceRequests} open maintenance request(s)`);
  }
  if (deps.activeMaintenanceSchedules > 0) {
    blockers.push(`${deps.activeMaintenanceSchedules} active maintenance schedule(s)`);
  }
  if (deps.openFuelRequests > 0) {
    blockers.push(`${deps.openFuelRequests} open fuel request(s)`);
  }
  if (deps.pendingFuelPurchaseReports > 0) {
    blockers.push(
      `${deps.pendingFuelPurchaseReports} unverified fuel purchase report(s)`,
    );
  }
  if (deps.pendingMaintenanceCostReports > 0) {
    blockers.push(
      `${deps.pendingMaintenanceCostReports} unverified maintenance cost report(s)`,
    );
  }
  return blockers;
}

/**
 * Safely archives (soft-deletes) a vehicle in the authenticated user's organization.
 *
 * Security & Integrity Guarantees:
 * - Enforces PERMISSIONS.VEHICLES_DELETE server-side at organization scope.
 * - Never trusts client-supplied organization IDs.
 * - Acquires the shared `lockVehicleRows` (`SELECT ... FROM vehicles ... FOR UPDATE`)
 *   row lock used by trip dispatch, maintenance, GPS, and vehicle updates.
 * - Blocks archival when active trips, open maintenance/fuel requests, active schedules,
 *   or unverified expenditure reports depend on the vehicle.
 * - Preserves all historical records (sets deletedAt, status INACTIVE, availability UNAVAILABLE).
 */
export async function archiveVehicle(vehicleId: string): Promise<{
  id: string;
  registrationNumber: string;
}> {
  const context = await requireAuthorizationContext();
  if (context.isSystemAdministrator || !context.organizationId) {
    throw new ForbiddenError(
      "Vehicle archival requires an active organization membership.",
    );
  }

  const organizationId = context.organizationId;
  context.requirePermission(PERMISSIONS.VEHICLES_DELETE, { organizationId });

  return prisma.$transaction(async (tx) => {
    // Shared row lock matching global lock order used by trip/maintenance/GPS services
    await lockVehicleRows(tx, organizationId, [vehicleId]);

    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: vehicleId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        registrationNumber: true,
      },
    });

    if (!vehicle) {
      throw new ForbiddenError(
        "Vehicle not found or does not belong to your organization.",
      );
    }

    const [
      activeTrips,
      openMaintenanceRequests,
      activeMaintenanceSchedules,
      openFuelRequests,
      pendingFuelPurchaseReports,
      pendingMaintenanceCostReports,
    ] = await Promise.all([
      tx.trip.count({
        where: {
          organizationId,
          vehicleId,
          deletedAt: null,
          status: { in: ["SCHEDULED", "IN_PROGRESS"] },
        },
      }),
      tx.maintenanceRequest.count({
        where: {
          organizationId,
          vehicleId,
          deletedAt: null,
          status: { in: ["PENDING", "CHANGES_REQUESTED", "APPROVED"] },
        },
      }),
      tx.maintenanceSchedule.count({
        where: {
          organizationId,
          vehicleId,
          deletedAt: null,
          status: "SCHEDULED",
        },
      }),
      tx.fuelRequest.count({
        where: {
          organizationId,
          vehicleId,
          deletedAt: null,
          status: { in: ["PENDING", "CHANGES_REQUESTED", "APPROVED", "PURCHASED"] },
        },
      }),
      tx.fuelPurchaseReport.count({
        where: {
          organizationId,
          vehicleId,
          deletedAt: null,
          verificationStatus: { in: ["PENDING", "RETURNED"] },
        },
      }),
      tx.maintenanceCostReport.count({
        where: {
          organizationId,
          vehicleId,
          deletedAt: null,
          verificationStatus: { in: ["PENDING", "RETURNED"] },
        },
      }),
    ]);

    const blockers = evaluateVehicleArchivalBlockers({
      activeTrips,
      openMaintenanceRequests,
      activeMaintenanceSchedules,
      openFuelRequests,
      pendingFuelPurchaseReports,
      pendingMaintenanceCostReports,
    });

    if (blockers.length > 0) {
      throw new VehicleArchivalBlockedError(blockers);
    }

    await tx.vehicle.update({
      where: {
        organizationId_id: {
          organizationId,
          id: vehicleId,
        },
      },
      data: {
        deletedAt: new Date(),
        status: "INACTIVE",
        availability: "UNAVAILABLE",
      },
    });

    return vehicle;
  });
}
