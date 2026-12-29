import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPreventiveCycleKey,
  createScheduleOccurrenceFoundation,
  OperationalLifecycleError,
} from "@/lib/operational-lifecycle";
import {
  getEligibleUsersForRoleAndPermission,
  resolvePreventiveAuthorizationRole,
} from "@/lib/operational-lifecycle/responsibilities";
import { PERMISSIONS } from "@/lib/rbac";
import { createIdempotentAlert } from "@/lib/workflow/notifications";
import {
  getMaintenanceScheduleAlert,
  isPreventiveMaintenanceEligible,
} from "./business-logic";
import { resolveCurrentVehicleDriverInTx } from "./driver-resolution";

export interface ScheduleDueEvaluation {
  isDue: boolean;
  reason: "DATE_DUE" | "DATE_OVERDUE" | "MILEAGE_DUE" | "MILEAGE_OVERDUE" | null;
}

/**
 * Pure helper evaluating whether an active preventive schedule is due
 * using existing repository calendar and mileage rules.
 */
export function evaluateScheduleDueState(params: {
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
  maintenanceType: string;
  deletedAt: Date | null;
  nextServiceDate: Date | null;
  nextServiceOdometer: Prisma.Decimal | number | string | null;
  currentOdometer: Prisma.Decimal | number | string | null;
  serviceMileage: Prisma.Decimal | number | string | null;
  now?: Date;
}): ScheduleDueEvaluation {
  if (
    params.deletedAt ||
    params.status !== "SCHEDULED" ||
    params.maintenanceType !== "PREVENTIVE"
  ) {
    return { isDue: false, reason: null };
  }

  const now = params.now ?? new Date();
  const alert = getMaintenanceScheduleAlert(
    {
      status: params.status,
      deletedAt: params.deletedAt,
      nextServiceDate: params.nextServiceDate,
      nextServiceOdometer: params.nextServiceOdometer,
      currentOdometer: params.currentOdometer,
    },
    now,
  );

  if (alert === "OVERDUE") {
    const odoDue =
      params.nextServiceOdometer !== null &&
      params.currentOdometer !== null &&
      Number(params.currentOdometer) >= Number(params.nextServiceOdometer);
    return { isDue: true, reason: odoDue ? "MILEAGE_OVERDUE" : "DATE_OVERDUE" };
  }

  if (alert === "UPCOMING") {
    const dateKey = params.nextServiceDate?.toISOString().slice(0, 10) ?? null;
    const todayKey = now.toISOString().slice(0, 10);
    if (dateKey && dateKey <= todayKey) {
      return { isDue: true, reason: "DATE_DUE" };
    }
    if (
      isPreventiveMaintenanceEligible({
        currentOdometer: params.currentOdometer,
        nextServiceOdometer: params.nextServiceOdometer,
        serviceMileage: params.serviceMileage,
      })
    ) {
      return { isDue: true, reason: "MILEAGE_DUE" };
    }
  }

  return { isDue: false, reason: null };
}

/**
 * Pure helper computing the next recurring schedule targets from the ACTUAL
 * completed service date and odometer (never from a due notification).
 */
export function computeNextRecurringTargets(params: {
  isRecurring: boolean;
  intervalDays: number | null;
  intervalKm: Prisma.Decimal | number | string | null;
  completedDate: Date;
  completedOdometer: Prisma.Decimal | number | string | null;
  currentCycleSequence: number;
}): {
  advance: boolean;
  nextCycleSequence: number;
  nextServiceDate: Date | null;
  nextServiceOdometer: Prisma.Decimal | null;
} {
  const hasInterval =
    (params.intervalDays !== null && params.intervalDays > 0) ||
    (params.intervalKm !== null && Number(params.intervalKm) > 0);

  if (!params.isRecurring || !hasInterval) {
    return {
      advance: false,
      nextCycleSequence: params.currentCycleSequence,
      nextServiceDate: null,
      nextServiceOdometer: null,
    };
  }

  let nextServiceDate: Date | null = null;
  if (params.intervalDays !== null && params.intervalDays > 0) {
    nextServiceDate = new Date(params.completedDate.getTime());
    nextServiceDate.setUTCDate(nextServiceDate.getUTCDate() + params.intervalDays);
  }

  let nextServiceOdometer: Prisma.Decimal | null = null;
  if (
    params.intervalKm !== null &&
    Number(params.intervalKm) > 0 &&
    params.completedOdometer !== null
  ) {
    nextServiceOdometer = new Prisma.Decimal(params.completedOdometer).add(
      new Prisma.Decimal(params.intervalKm),
    );
  }

  return {
    advance: true,
    nextCycleSequence: params.currentCycleSequence + 1,
    nextServiceDate,
    nextServiceOdometer,
  };
}

export interface ProcessDueSchedulesResult {
  schedulesEvaluated: number;
  occurrencesCreated: number;
  occurrencesExisting: number;
  notificationsSent: number;
  missingAuthorizerAlerts: number;
  driverIssueAlerts: number;
  skippedInactiveVehicles: number;
  errors: number;
}

/**
 * Processes due preventive maintenance schedules for an organization.
 *
 * Safety guarantees:
 * - Calls `createScheduleOccurrenceFoundation` on the top-level `prisma` client
 *   (outside any multi-statement interactive transaction) so PostgreSQL P2002
 *   recovery is 100% safe under concurrent invocations.
 * - Uses deterministic `buildPreventiveCycleKey(scheduleId, currentCycleSequence)`.
 * - Never trusts stale `MaintenanceSchedule.driverId`.
 * - Never auto-authorizes an occurrence; missing eligible authorizers raise an
 *   admin alert while leaving the occurrence in `AWAITING_AUTHORIZATION`.
 * - Uses idempotent alert keys so retries never send duplicate notifications.
 */
export async function processPreventiveDueSchedulesForOrganization(
  organizationId: string,
  options: { now?: Date } = {},
): Promise<ProcessDueSchedulesResult> {
  const now = options.now ?? new Date();
  const result: ProcessDueSchedulesResult = {
    schedulesEvaluated: 0,
    occurrencesCreated: 0,
    occurrencesExisting: 0,
    notificationsSent: 0,
    missingAuthorizerAlerts: 0,
    driverIssueAlerts: 0,
    skippedInactiveVehicles: 0,
    errors: 0,
  };

  const schedules = await prisma.maintenanceSchedule.findMany({
    where: {
      organizationId,
      maintenanceType: "PREVENTIVE",
      status: "SCHEDULED",
      deletedAt: null,
    },
    select: {
      id: true,
      vehicleId: true,
      maintenanceType: true,
      title: true,
      status: true,
      deletedAt: true,
      intervalKm: true,
      intervalDays: true,
      nextServiceDate: true,
      nextServiceOdometer: true,
      currentCycleSequence: true,
      isRecurring: true,
      vehicle: {
        select: {
          id: true,
          registrationNumber: true,
          status: true,
          deletedAt: true,
          currentOdometer: true,
          serviceMileage: true,
        },
      },
    },
  });

  // Resolve configured authorizer role once per org
  const authRoleResult = await resolvePreventiveAuthorizationRole({
    organizationId,
  });
  const eligibleAuthorizerIds =
    authRoleResult.allowed && authRoleResult.roleId
      ? await getEligibleUsersForRoleAndPermission({
          organizationId,
          roleId: authRoleResult.roleId,
          requiredPermission: PERMISSIONS.MAINTENANCE_UPDATE,
        })
      : [];

  for (const schedule of schedules) {
    result.schedulesEvaluated += 1;
    try {
      if (schedule.vehicle.deletedAt || schedule.vehicle.status === "INACTIVE") {
        result.skippedInactiveVehicles += 1;
        continue;
      }

      const evaluation = evaluateScheduleDueState({
        status: schedule.status,
        maintenanceType: schedule.maintenanceType,
        deletedAt: schedule.deletedAt,
        nextServiceDate: schedule.nextServiceDate,
        nextServiceOdometer: schedule.nextServiceOdometer,
        currentOdometer: schedule.vehicle.currentOdometer,
        serviceMileage: schedule.vehicle.serviceMileage ?? schedule.intervalKm,
        now,
      });

      if (!evaluation.isDue) continue;

      const cycleSequence = schedule.currentCycleSequence;
      const cycleKey = buildPreventiveCycleKey({
        scheduleId: schedule.id,
        cycleSequence,
      });

      const existingBefore = await prisma.maintenanceScheduleOccurrence.findUnique({
        where: {
          organizationId_scheduleId_cycleKey: {
            organizationId,
            scheduleId: schedule.id,
            cycleKey,
          },
        },
        include: {
          resolvedDriver: {
            select: {
              id: true,
              userId: true,
            },
          },
        },
      });

      let occurrence;
      let newlyClaimed = false;
      let effectiveDriverId: string | null = null;
      let effectiveDriverUserId: string | null = null;
      let effectiveDriverStatus: string | null = null;
      let effectiveDriverNote: string | null = null;

      if (existingBefore) {
        // Existing occurrence: preserve persisted driver resolution; never recalculate or overwrite.
        result.occurrencesExisting += 1;
        occurrence = existingBefore;
        effectiveDriverId = existingBefore.resolvedDriverId;
        effectiveDriverUserId = existingBefore.resolvedDriver?.userId ?? null;
        effectiveDriverStatus = existingBefore.driverResolutionStatus;
        effectiveDriverNote = existingBefore.driverResolutionNote;
      } else {
        // New occurrence: resolve current driver at due time (never using stale schedule.driverId)
        const driverRes = await resolveCurrentVehicleDriverInTx(
          prisma,
          organizationId,
          schedule.vehicleId,
        );

        // Called outside interactive tx so P2002 recovery is safe under concurrency
        occurrence = await createScheduleOccurrenceFoundation({
          organizationId,
          scheduleId: schedule.id,
          cycleSequence,
          dueDate: schedule.nextServiceDate,
          dueOdometer: schedule.nextServiceOdometer
            ? schedule.nextServiceOdometer.toString()
            : null,
          resolvedDriverId: driverRes.driver?.id ?? null,
          driverResolvedAt: driverRes.driver ? now : null,
          scheduleSnapshot: {
            title: schedule.title,
            maintenanceType: schedule.maintenanceType,
            isRecurring: schedule.isRecurring,
            intervalKm: schedule.intervalKm?.toString() ?? null,
            intervalDays: schedule.intervalDays ?? null,
            dueReason: evaluation.reason,
            vehicleRegistration: schedule.vehicle.registrationNumber,
          },
        });

        // Atomically transition DUE -> AWAITING_AUTHORIZATION and record driver resolution audit.
        // Only the single winner of this transition counts as newly created under concurrency.
        if (occurrence.status === "DUE") {
          const claim = await prisma.maintenanceScheduleOccurrence.updateMany({
            where: {
              id: occurrence.id,
              organizationId,
              status: "DUE",
            },
            data: {
              status: "AWAITING_AUTHORIZATION",
              driverResolutionStatus: driverRes.status,
              driverResolutionNote: driverRes.note,
            },
          });
          newlyClaimed = claim.count === 1;
        }

        if (newlyClaimed) {
          result.occurrencesCreated += 1;
          effectiveDriverId = driverRes.driver?.id ?? null;
          effectiveDriverUserId = driverRes.driver?.userId ?? null;
          effectiveDriverStatus = driverRes.status;
          effectiveDriverNote = driverRes.note;
          occurrence = {
            ...occurrence,
            status: "AWAITING_AUTHORIZATION" as const,
            driverResolutionStatus: driverRes.status,
            driverResolutionNote: driverRes.note,
          };
        } else {
          // Another concurrent processor created/claimed this occurrence: reload its persisted state.
          result.occurrencesExisting += 1;
          const persisted =
            await prisma.maintenanceScheduleOccurrence.findUniqueOrThrow({
              where: { id: occurrence.id },
              include: {
                resolvedDriver: {
                  select: { id: true, userId: true },
                },
              },
            });
          occurrence = persisted;
          effectiveDriverId = persisted.resolvedDriverId;
          effectiveDriverUserId = persisted.resolvedDriver?.userId ?? null;
          effectiveDriverStatus = persisted.driverResolutionStatus;
          effectiveDriverNote = persisted.driverResolutionNote;
        }
      }

      // Only send initial due/authorization notifications for actionable states.
      // Never notify for AUTHORIZED, DEFERRED, IN_EXECUTION, COMPLETED, or CANCELLED occurrences.
      if (
        occurrence.status !== "DUE" &&
        occurrence.status !== "AWAITING_AUTHORIZATION"
      ) {
        continue;
      }

      // Notify eligible preventive authorizers (or admins if missing)
      if (eligibleAuthorizerIds.length > 0) {
        for (const recipientId of eligibleAuthorizerIds) {
          await createIdempotentAlert({
            tx: prisma,
            organizationId,
            recipientUserId: recipientId,
            alertType: "PREVENTIVE_MAINTENANCE_DUE_AUTH_REQUIRED",
            severity:
              evaluation.reason === "DATE_OVERDUE" ||
              evaluation.reason === "MILEAGE_OVERDUE"
                ? "WARNING"
                : "INFO",
            title: `Preventive Maintenance Due: ${schedule.vehicle.registrationNumber}`,
            message: `${schedule.title} (Cycle ${cycleSequence}) is due and requires Transport Manager authorization before execution.`,
            entityType: "MAINTENANCE_SCHEDULE_OCCURRENCE",
            entityId: occurrence.id,
            actionUrl: `/transport/maintenance/scheduled`,
            idempotencyKey: `pm-occ:${occurrence.id}:auth-req:${recipientId}`,
          });
          result.notificationsSent += 1;
        }
      } else {
        // No eligible authorizer: leave pending and alert org admins
        const admins = await prisma.user.findMany({
          where: {
            organizationId,
            role: {
              in: [
                "ORGANIZATION_ADMINISTRATOR",
                "VICE_ORGANIZATION_ADMINISTRATOR",
              ],
            },
            status: "ACTIVE",
            deletedAt: null,
          },
          select: { id: true },
        });
        for (const admin of admins) {
          await createIdempotentAlert({
            tx: prisma,
            organizationId,
            recipientUserId: admin.id,
            alertType: "PREVENTIVE_AUTHORIZER_MISSING",
            severity: "CRITICAL",
            title: `No Eligible Preventive Maintenance Authorizer`,
            message: `Occurrence ${cycleKey} for ${schedule.vehicle.registrationNumber} is awaiting authorization, but no active eligible user holds the configured PREVENTIVE_AUTHORIZATION role with maintenance:update permission.`,
            entityType: "MAINTENANCE_SCHEDULE_OCCURRENCE",
            entityId: occurrence.id,
            actionUrl: `/transport/maintenance/scheduled`,
            idempotencyKey: `pm-occ:${occurrence.id}:no-authorizer:${admin.id}`,
          });
          result.missingAuthorizerAlerts += 1;
        }
      }

      // Notify persisted resolved driver or raise missing/ambiguous driver alert
      if (effectiveDriverUserId && effectiveDriverId) {
        await createIdempotentAlert({
          tx: prisma,
          organizationId,
          recipientUserId: effectiveDriverUserId,
          alertType: "PREVENTIVE_MAINTENANCE_DUE_DRIVER",
          severity: "INFO",
          title: `Scheduled Maintenance Due: ${schedule.vehicle.registrationNumber}`,
          message: `${schedule.title} is due for your vehicle. Execution awaits Transport Manager authorization.`,
          entityType: "MAINTENANCE_SCHEDULE_OCCURRENCE",
          entityId: occurrence.id,
          actionUrl: `/dashboard/maintenance`,
          idempotencyKey: `pm-occ:${occurrence.id}:driver-due:${effectiveDriverId}`,
        });
        result.notificationsSent += 1;
      } else if (
        effectiveDriverStatus === "NONE" ||
        effectiveDriverStatus === "AMBIGUOUS"
      ) {
        const recipients = eligibleAuthorizerIds;
        for (const recipientId of recipients) {
          await createIdempotentAlert({
            tx: prisma,
            organizationId,
            recipientUserId: recipientId,
            alertType: "PREVENTIVE_DRIVER_ASSIGNMENT_ISSUE",
            severity: "WARNING",
            title:
              effectiveDriverStatus === "AMBIGUOUS"
                ? `Ambiguous Driver Assignment: ${schedule.vehicle.registrationNumber}`
                : `No Assigned Driver: ${schedule.vehicle.registrationNumber}`,
            message:
              effectiveDriverNote ??
              "Unable to resolve a single current driver for this preventive occurrence.",
            entityType: "MAINTENANCE_SCHEDULE_OCCURRENCE",
            entityId: occurrence.id,
            actionUrl: `/transport/maintenance/scheduled`,
            idempotencyKey: `pm-occ:${occurrence.id}:driver-issue:${recipientId}`,
          });
          result.driverIssueAlerts += 1;
        }
      }
    } catch (error) {
      if (
        error instanceof OperationalLifecycleError &&
        error.code === "OCCURRENCE_CYCLE_CONFLICT"
      ) {
        result.errors += 1;
        continue;
      }
      console.error(
        `[preventive-due-processor] Failed for schedule ${schedule.id}:`,
        error,
      );
      result.errors += 1;
    }
  }

  return result;
}
