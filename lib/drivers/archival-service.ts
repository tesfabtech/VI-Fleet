import "server-only";

import { prisma } from "@/lib/prisma";
import { lockDriverRows } from "@/lib/trips/scheduling-service";
import {
  acquireOrganizationRbacLock,
  assertOrganizationContinuityAfterMutation,
  AuthorizationError,
  BUILT_IN_ROLES,
  ForbiddenError,
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";

export interface DriverArchivalDependencies {
  activeTrips: number;
  openFuelRequests: number;
  openMaintenanceRequests: number;
  activeMaintenanceSchedules: number;
}

export class DriverArchivalBlockedError extends AuthorizationError {
  readonly blockers: string[];

  constructor(blockers: string[]) {
    super(
      `Driver cannot be archived because active dependencies remain: ${blockers.join(", ")}.`,
      409,
      "DRIVER_ARCHIVAL_BLOCKED",
    );
    this.name = "DriverArchivalBlockedError";
    this.blockers = blockers;
  }
}

/**
 * Pure operational dependency evaluator for safe driver archival.
 * Historical records (completed/cancelled trips, verified reports, past records)
 * do NOT block archival and are preserved intact.
 */
export function evaluateDriverArchivalBlockers(
  deps: DriverArchivalDependencies,
): string[] {
  const blockers: string[] = [];
  if (deps.activeTrips > 0) {
    blockers.push(`${deps.activeTrips} active or scheduled trip(s)`);
  }
  if (deps.openFuelRequests > 0) {
    blockers.push(`${deps.openFuelRequests} open fuel request(s)`);
  }
  if (deps.openMaintenanceRequests > 0) {
    blockers.push(`${deps.openMaintenanceRequests} open maintenance request(s)`);
  }
  if (deps.activeMaintenanceSchedules > 0) {
    blockers.push(`${deps.activeMaintenanceSchedules} active maintenance schedule(s)`);
  }
  return blockers;
}

/**
 * Safely archives (soft-deletes) a driver profile in the authenticated user's organization.
 *
 * Security & Integrity Guarantees:
 * - Enforces PERMISSIONS.DRIVERS_DELETE server-side at organization scope.
 * - Never trusts client-supplied organization IDs.
 * - Acquires the shared `lockDriverRows` (`SELECT ... FROM drivers ... FOR UPDATE`)
 *   row lock used by trip dispatch, execution, and driver management.
 * - Blocks archival when active trips, open fuel/maintenance requests, or active
 *   maintenance schedules depend on the driver.
 * - Soft-deletes the driver (deletedAt, status INACTIVE), never destroys historical data
 *   or blocks reviewers/submitters on existing financial reports and evidence.
 * - Deactivates any linked active built-in `driver` role assignment while preserving
 *   other active role assignments and enforcing Phase 1 continuity safeguards.
 */
export async function archiveDriver(driverId: string): Promise<{
  id: string;
  firstName: string;
  lastName: string;
}> {
  const context = await requireAuthorizationContext();
  if (context.isSystemAdministrator || !context.organizationId) {
    throw new ForbiddenError(
      "Driver archival requires an active organization membership.",
    );
  }

  const organizationId = context.organizationId;
  context.requirePermission(PERMISSIONS.DRIVERS_DELETE, { organizationId });

  return prisma.$transaction(async (tx) => {
    // Shared row lock matching global lock order used by trip/execution/driver services
    await lockDriverRows(tx, organizationId, [driverId]);

    const driver = await tx.driver.findFirst({
      where: {
        id: driverId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        userId: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!driver) {
      throw new ForbiddenError(
        "Driver not found or does not belong to your organization.",
      );
    }

    const [
      activeTrips,
      openFuelRequests,
      openMaintenanceRequests,
      activeMaintenanceSchedules,
    ] = await Promise.all([
      tx.trip.count({
        where: {
          organizationId,
          driverId,
          deletedAt: null,
          status: { in: ["SCHEDULED", "IN_PROGRESS"] },
        },
      }),
      tx.fuelRequest.count({
        where: {
          organizationId,
          driverId,
          deletedAt: null,
          status: { in: ["PENDING", "CHANGES_REQUESTED", "APPROVED", "PURCHASED"] },
        },
      }),
      tx.maintenanceRequest.count({
        where: {
          organizationId,
          driverId,
          deletedAt: null,
          status: { in: ["PENDING", "CHANGES_REQUESTED", "APPROVED"] },
        },
      }),
      tx.maintenanceSchedule.count({
        where: {
          organizationId,
          driverId,
          deletedAt: null,
          status: "SCHEDULED",
        },
      }),
    ]);

    const blockers = evaluateDriverArchivalBlockers({
      activeTrips,
      openFuelRequests,
      openMaintenanceRequests,
      activeMaintenanceSchedules,
    });

    if (blockers.length > 0) {
      throw new DriverArchivalBlockedError(blockers);
    }

    await tx.driver.update({
      where: {
        organizationId_id: {
          organizationId,
          id: driverId,
        },
      },
      data: {
        deletedAt: new Date(),
        status: "INACTIVE",
      },
    });

    // Deactivate linked active built-in driver role assignment without affecting other roles
    if (driver.userId) {
      await acquireOrganizationRbacLock(tx, organizationId);
      const deactivated = await tx.userRoleAssignment.updateMany({
        where: {
          organizationId,
          userId: driver.userId,
          status: "ACTIVE",
          role: {
            slug: BUILT_IN_ROLES.DRIVER,
            roleType: "BUILT_IN",
          },
        },
        data: {
          status: "INACTIVE",
          revokedById: null,
          revokedAt: null,
          revocationReason: null,
        },
      });
      if (deactivated.count > 0) {
        await assertOrganizationContinuityAfterMutation(tx, organizationId);
      }
    }

    return {
      id: driver.id,
      firstName: driver.firstName,
      lastName: driver.lastName,
    };
  });
}
