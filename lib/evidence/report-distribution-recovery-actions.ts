"use server";

import { revalidatePath } from "next/cache";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  configureReportRecipientRole,
  enqueueMissingReportDistributions,
  evaluateDistributionRecoveryAuth,
  evaluateReportRecipientConfigAuth,
  retryFailedReportDistribution,
  type ConfigureReportRecipientRoleResult,
  type EnqueueMissingDistributionsResult,
  type RetryFailedDistributionResult,
} from "./report-distribution-recovery";

export type RecoveryActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; error: string };

function mapError<T>(err: unknown): RecoveryActionResult<T> {
  if (err instanceof OperationalLifecycleError) {
    return { ok: false, code: err.code, error: err.message };
  }
  return {
    ok: false,
    code: "INTERNAL_ERROR",
    error: "Unable to complete this operation. Please try again.",
  };
}

/**
 * Authorized server action to configure the organization's `REPORT_RECIPIENT`
 * operational responsibility role.
 * Never accepts `organizationId` or `actorUserId` from the client.
 */
export async function configureReportRecipientRoleAction(input: {
  roleId: string;
  isActive?: boolean;
  notes?: string | null;
}): Promise<RecoveryActionResult<ConfigureReportRecipientRoleResult>> {
  try {
    const context = await requireAuthorizationContext();
    const auth = evaluateReportRecipientConfigAuth(context);
    if (!auth.allowed || !context.organizationId) {
      return {
        ok: false,
        code: auth.code ?? "FORBIDDEN",
        error: auth.reason ?? "You are not authorized to configure report recipients.",
      };
    }

    const data = await configureReportRecipientRole({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      roleId: input.roleId,
      isActive: input.isActive,
      notes: input.notes,
    });

    revalidatePath("/organization/settings");
    return { ok: true, data };
  } catch (err) {
    return mapError(err);
  }
}

/**
 * Authorized server action to grant exactly one additional delivery attempt to
 * a `FAILED_PERMANENT` verification report distribution.
 * Never accepts `organizationId` or `actorUserId` from the client.
 */
export async function retryFailedReportDistributionAction(input: {
  distributionId: string;
}): Promise<RecoveryActionResult<RetryFailedDistributionResult>> {
  try {
    const context = await requireAuthorizationContext();
    const auth = evaluateDistributionRecoveryAuth(context);
    if (!auth.allowed || !context.organizationId) {
      return {
        ok: false,
        code: auth.code ?? "FORBIDDEN",
        error: auth.reason ?? "You are not authorized to retry report distributions.",
      };
    }

    const data = await retryFailedReportDistribution({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      distributionId: input.distributionId,
    });

    revalidatePath("/transport/verification-reports");
    revalidatePath(`/transport/verification-reports/${data.reportId}`);
    return { ok: true, data };
  } catch (err) {
    return mapError(err);
  }
}

/**
 * Authorized server action to enqueue initial in-app distributions for a
 * verification report that previously had `MISSING_RECIPIENTS`.
 * Never accepts `organizationId` or `actorUserId` from the client.
 */
export async function enqueueMissingReportDistributionsAction(input: {
  reportId: string;
}): Promise<RecoveryActionResult<EnqueueMissingDistributionsResult>> {
  try {
    const context = await requireAuthorizationContext();
    const auth = evaluateDistributionRecoveryAuth(context);
    if (!auth.allowed || !context.organizationId) {
      return {
        ok: false,
        code: auth.code ?? "FORBIDDEN",
        error: auth.reason ?? "You are not authorized to recover report distributions.",
      };
    }

    const data = await enqueueMissingReportDistributions({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      reportId: input.reportId,
    });

    revalidatePath("/transport/verification-reports");
    revalidatePath(`/transport/verification-reports/${data.reportId}`);
    return { ok: true, data };
  } catch (err) {
    return mapError(err);
  }
}
