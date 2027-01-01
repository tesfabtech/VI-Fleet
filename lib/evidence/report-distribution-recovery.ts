import "server-only";

import { prisma } from "@/lib/prisma";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import { upsertOperationalResponsibilityConfig } from "@/lib/operational-lifecycle/responsibilities";
import {
  BUILT_IN_ROLES,
  PERMISSIONS,
  type ActiveAssignment,
} from "@/lib/rbac";
import {
  enqueueReportDistributionsInTx,
  resolveReportRecipientsInTx,
} from "./report-distribution-service";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export interface RecoveryAuthInput {
  userId: string | null;
  organizationId: string | null;
  isSystemAdministrator: boolean;
  assignments: ReadonlyArray<ActiveAssignment>;
  hasPermission: (code: string, ctx?: { organizationId: string }) => boolean;
}

export interface AuthCheckResult {
  allowed: boolean;
  code?: string;
  reason?: string;
}

function hasActiveBuiltInOrgAdmin(
  assignments: ReadonlyArray<ActiveAssignment>,
): boolean {
  return assignments.some(
    (a) =>
      a.roleType === "BUILT_IN" &&
      (a.roleSlug === BUILT_IN_ROLES.ORG_ADMIN ||
        a.roleSlug === BUILT_IN_ROLES.VICE_ORG_ADMIN) &&
      a.scope.type === "ORGANIZATION",
  );
}

/**
 * Authorization evaluator for configuring the organization's `REPORT_RECIPIENT` role.
 * Matches `/organization/settings` policy: active org membership, NOT system admin,
 * active built-in org-scoped admin assignment, and `PERMISSIONS.ORG_UPDATE`.
 * Never trusts `legacyRole`.
 */
export function evaluateReportRecipientConfigAuth(
  ctx: RecoveryAuthInput,
): AuthCheckResult {
  if (!ctx.userId) {
    return { allowed: false, code: "UNAUTHENTICATED", reason: "Authentication required." };
  }
  if (!ctx.organizationId) {
    return {
      allowed: false,
      code: "ORGANIZATION_REQUIRED",
      reason: "An active organization membership is required.",
    };
  }
  if (ctx.isSystemAdministrator) {
    return {
      allowed: false,
      code: "SYSTEM_ADMIN_NOT_ALLOWED",
      reason: "System administrators cannot modify organization recipient configuration here.",
    };
  }
  if (!hasActiveBuiltInOrgAdmin(ctx.assignments)) {
    return {
      allowed: false,
      code: "ORG_ADMIN_REQUIRED",
      reason: "An active organization administrator role assignment is required.",
    };
  }
  if (!ctx.hasPermission(PERMISSIONS.ORG_UPDATE, { organizationId: ctx.organizationId })) {
    return {
      allowed: false,
      code: "PERMISSION_DENIED",
      reason: "Missing organization settings update permission (ORG_UPDATE).",
    };
  }
  return { allowed: true };
}

/**
 * Authorization evaluator for manual retry and missing-recipient recovery actions.
 * Requires active organization membership and an active built-in org-scoped
 * administrator assignment. Never trusts `legacyRole`.
 */
export function evaluateDistributionRecoveryAuth(
  ctx: RecoveryAuthInput,
): AuthCheckResult {
  if (!ctx.userId) {
    return { allowed: false, code: "UNAUTHENTICATED", reason: "Authentication required." };
  }
  if (!ctx.organizationId) {
    return {
      allowed: false,
      code: "ORGANIZATION_REQUIRED",
      reason: "An active organization membership is required.",
    };
  }
  if (!hasActiveBuiltInOrgAdmin(ctx.assignments)) {
    return {
      allowed: false,
      code: "ORG_ADMIN_REQUIRED",
      reason: "An active organization administrator role assignment is required.",
    };
  }
  return { allowed: true };
}

export interface ManualRetryEligibilityInput {
  organizationId: string;
  distributionOrganizationId: string;
  distributionStatus: string;
  recipientOrganizationId: string | null;
  recipientStatus: string | null;
  recipientDeletedAt: Date | null;
}

/**
 * Pure eligibility validator for manual retry of a verification report distribution.
 * Only `FAILED_PERMANENT` distributions belonging to the caller's organization
 * with an active, non-deleted recipient in the same organization are eligible.
 */
export function validateManualRetryEligibility(
  input: ManualRetryEligibilityInput,
): AuthCheckResult {
  if (input.distributionOrganizationId !== input.organizationId) {
    return {
      allowed: false,
      code: "DISTRIBUTION_NOT_FOUND",
      reason: "Distribution record not found in this organization.",
    };
  }
  if (input.distributionStatus !== "FAILED_PERMANENT") {
    return {
      allowed: false,
      code: "INVALID_DISTRIBUTION_STATUS",
      reason: `Only FAILED_PERMANENT distributions can be manually retried (current status: ${input.distributionStatus}).`,
    };
  }
  if (
    !input.recipientOrganizationId ||
    input.recipientOrganizationId !== input.organizationId ||
    input.recipientStatus !== "ACTIVE" ||
    input.recipientDeletedAt !== null
  ) {
    return {
      allowed: false,
      code: "RECIPIENT_INACTIVE",
      reason:
        "The original recipient is no longer active in this organization. Configure an eligible REPORT_RECIPIENT role and use missing-recipient recovery where applicable.",
    };
  }
  return { allowed: true };
}

export interface ConfigureReportRecipientRoleParams {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  isActive?: boolean;
  notes?: string | null;
}

export interface ConfigureReportRecipientRoleResult {
  configId: string;
  roleId: string;
  isActive: boolean;
  eligibleRecipientCount: number;
}

/**
 * Configures the organization's `REPORT_RECIPIENT` operational responsibility
 * role using the existing `upsertOperationalResponsibilityConfig` helper.
 *
 * SECURITY: Caller MUST have already passed `evaluateReportRecipientConfigAuth`.
 */
export async function configureReportRecipientRole(
  params: ConfigureReportRecipientRoleParams,
): Promise<ConfigureReportRecipientRoleResult> {
  if (!isValidUuid(params.roleId)) {
    throw new OperationalLifecycleError(
      "A valid role ID is required.",
      "INVALID_ROLE_ID",
      400,
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const config = await upsertOperationalResponsibilityConfig({
      organizationId: params.organizationId,
      responsibilityType: "REPORT_RECIPIENT",
      roleId: params.roleId,
      isActive: params.isActive ?? true,
      updatedById: params.actorUserId,
      notes: params.notes?.trim() ? params.notes.trim().slice(0, 500) : null,
      tx,
    });

    const eligibleRecipients = config.isActive
      ? await resolveReportRecipientsInTx({
          tx,
          organizationId: params.organizationId,
        })
      : [];

    return {
      configId: config.id,
      roleId: config.roleId,
      isActive: config.isActive,
      eligibleRecipientCount: eligibleRecipients.length,
    };
  });

  console.info(
    JSON.stringify({
      event: "REPORT_RECIPIENT_ROLE_CONFIGURED",
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      roleId: result.roleId,
      isActive: result.isActive,
      eligibleRecipientCount: result.eligibleRecipientCount,
    }),
  );

  return result;
}

export interface RetryFailedDistributionResult {
  distributionId: string;
  reportId: string;
  status: "PENDING";
  attemptCount: number;
  maxAttempts: number;
  alertIdempotencyKey: string;
}

/**
 * Grants exactly ONE additional delivery attempt to a `FAILED_PERMANENT`
 * distribution WITHOUT resetting `attempt_count` or modifying append-only
 * delivery-attempt history.
 *
 * Uses an atomic conditional `UPDATE` scoped by `id`, `organization_id`,
 * `status = 'FAILED_PERMANENT'`, and current `attempt_count` so concurrent
 * manual retries cannot both succeed and active `PROCESSING` leases are never
 * overridden.
 *
 * SECURITY: Caller MUST have already passed `evaluateDistributionRecoveryAuth`.
 */
export async function retryFailedReportDistribution(params: {
  organizationId: string;
  actorUserId: string;
  distributionId: string;
  now?: Date;
}): Promise<RetryFailedDistributionResult> {
  if (!isValidUuid(params.distributionId)) {
    throw new OperationalLifecycleError(
      "A valid distribution ID is required.",
      "INVALID_DISTRIBUTION_ID",
      400,
    );
  }
  const now = params.now ?? new Date();

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.expenditureReportDistribution.findFirst({
      where: {
        id: params.distributionId,
        organizationId: params.organizationId,
      },
      select: {
        id: true,
        organizationId: true,
        reportId: true,
        status: true,
        attemptCount: true,
        maxAttempts: true,
        alertIdempotencyKey: true,
        recipientUser: {
          select: {
            organizationId: true,
            status: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!existing) {
      throw new OperationalLifecycleError(
        "Distribution record not found in this organization.",
        "DISTRIBUTION_NOT_FOUND",
        404,
      );
    }

    const eligibility = validateManualRetryEligibility({
      organizationId: params.organizationId,
      distributionOrganizationId: existing.organizationId,
      distributionStatus: existing.status,
      recipientOrganizationId: existing.recipientUser.organizationId,
      recipientStatus: existing.recipientUser.status,
      recipientDeletedAt: existing.recipientUser.deletedAt,
    });

    if (!eligibility.allowed) {
      throw new OperationalLifecycleError(
        eligibility.reason ?? "Distribution cannot be retried.",
        eligibility.code ?? "RETRY_NOT_ALLOWED",
        eligibility.code === "DISTRIBUTION_NOT_FOUND" ? 404 : 409,
      );
    }

    // Never reset attempt_count! Increment max_attempts by exactly 1 so the
    // existing CHECK (attempt_count <= max_attempts) and UNIQUE attempt_number
    // constraints remain satisfied and historical attempts stay append-only.
    const updatedRows = await tx.$queryRaw<
      Array<{
        id: string;
        report_id: string;
        attempt_count: number;
        max_attempts: number;
        alert_idempotency_key: string;
      }>
    >`
      UPDATE expenditure_report_distributions
      SET status = 'PENDING',
          max_attempts = max_attempts + 1,
          next_retry_at = ${now},
          lease_until = NULL,
          updated_at = ${now}
      WHERE id = ${params.distributionId}::uuid
        AND organization_id = ${params.organizationId}::uuid
        AND status = 'FAILED_PERMANENT'
        AND attempt_count = ${existing.attemptCount}
      RETURNING id, report_id, attempt_count, max_attempts, alert_idempotency_key
    `;

    const updated = updatedRows[0];
    if (!updated) {
      throw new OperationalLifecycleError(
        "Distribution state changed concurrently; retry was not applied.",
        "RETRY_CONFLICT",
        409,
      );
    }

    return {
      distributionId: updated.id,
      reportId: updated.report_id,
      status: "PENDING" as const,
      attemptCount: updated.attempt_count,
      maxAttempts: updated.max_attempts,
      alertIdempotencyKey: updated.alert_idempotency_key,
    };
  });

  console.info(
    JSON.stringify({
      event: "REPORT_DISTRIBUTION_MANUAL_RETRY",
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      distributionId: result.distributionId,
      reportId: result.reportId,
      attemptCount: result.attemptCount,
      newMaxAttempts: result.maxAttempts,
    }),
  );

  return result;
}

export interface EnqueueMissingDistributionsResult {
  reportId: string;
  enqueuedCount: number;
}

/**
 * Recovers a verification report that currently has ZERO distribution rows
 * (created when no active organization-wide `REPORT_RECIPIENT` users existed).
 *
 * - Locks the report row with PostgreSQL `FOR UPDATE` so concurrent recovery
 *   calls are serialized cleanly.
 * - Never overwrites existing distribution rows or history.
 * - Reuses `resolveReportRecipientsInTx` and `enqueueReportDistributionsInTx`
 *   verbatim (`skipDuplicates: true`).
 *
 * SECURITY: Caller MUST have already passed `evaluateDistributionRecoveryAuth`.
 */
export async function enqueueMissingReportDistributions(params: {
  organizationId: string;
  actorUserId: string;
  reportId: string;
  now?: Date;
}): Promise<EnqueueMissingDistributionsResult> {
  if (!isValidUuid(params.reportId)) {
    throw new OperationalLifecycleError(
      "A valid verification report ID is required.",
      "INVALID_REPORT_ID",
      400,
    );
  }
  const now = params.now ?? new Date();

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT id FROM expenditure_verification_reports WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      params.reportId,
      params.organizationId,
    );

    const report = await tx.expenditureVerificationReport.findFirst({
      where: {
        id: params.reportId,
        organizationId: params.organizationId,
      },
      select: { id: true },
    });

    if (!report) {
      throw new OperationalLifecycleError(
        "Verification report not found in this organization.",
        "REPORT_NOT_FOUND",
        404,
      );
    }

    const existingCount = await tx.expenditureReportDistribution.count({
      where: {
        organizationId: params.organizationId,
        reportId: report.id,
      },
    });

    if (existingCount > 0) {
      throw new OperationalLifecycleError(
        "This verification report already has distribution records. Existing distribution history cannot be overwritten.",
        "DISTRIBUTIONS_ALREADY_EXIST",
        409,
      );
    }

    const recipients = await resolveReportRecipientsInTx({
      tx,
      organizationId: params.organizationId,
    });

    if (recipients.length === 0) {
      throw new OperationalLifecycleError(
        "No active organization-wide REPORT_RECIPIENT users are configured. Assign at least one active user (organization-wide, not department-specific) to the configured REPORT_RECIPIENT role in Organization Settings first.",
        "NO_ELIGIBLE_RECIPIENTS",
        422,
      );
    }

    const enqueueRes = await enqueueReportDistributionsInTx({
      tx,
      organizationId: params.organizationId,
      reportId: report.id,
      now,
    });

    return {
      reportId: report.id,
      enqueuedCount: enqueueRes.enqueuedCount,
    };
  });

  console.info(
    JSON.stringify({
      event: "REPORT_DISTRIBUTION_MISSING_RECIPIENTS_ENQUEUED",
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      reportId: result.reportId,
      enqueuedCount: result.enqueuedCount,
    }),
  );

  return result;
}
