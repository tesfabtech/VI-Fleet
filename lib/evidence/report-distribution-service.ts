import "server-only";

import {
  Prisma,
  type ReportDeliveryAttemptOutcome,
  type ReportDistributionStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createIdempotentAlert } from "@/lib/workflow/notifications";
import {
  sweepReadyReportsForClosure,
  tryCloseExpenditureRequest,
} from "./expenditure-closure-service";

export const MAX_DISTRIBUTION_ATTEMPTS = 5;
export const BASE_BACKOFF_SECONDS = 30;
export const MAX_BACKOFF_SECONDS = 3600; // 1 hour
export const DISTRIBUTION_LEASE_MS = 2 * 60_000; // 2 minutes

export interface ResolvedReportRecipient {
  userId: string;
  name: string;
  roleId: string;
  roleName: string;
}

export type DistributionReadinessStatus =
  | "DELIVERED"
  | "MISSING_RECIPIENTS"
  | "PENDING"
  | "PROCESSING"
  | "FAILED_RETRYABLE"
  | "FAILED_PERMANENT";

export interface ReportDistributionReadiness {
  status: DistributionReadinessStatus;
  readyForClosure: boolean;
  requiredTotal: number;
  requiredDelivered: number;
  pendingCount: number;
  processingCount: number;
  failedRetryableCount: number;
  failedPermanentCount: number;
  missingRecipients: boolean;
}

/**
 * Pure exponential backoff calculator: 30s * 2^(attempt-1), capped at 1 hour.
 */
export function computeDistributionNextRetryAt(
  attemptCount: number,
  now: Date,
): Date {
  const exponent = Math.max(0, attemptCount - 1);
  const seconds = Math.min(
    BASE_BACKOFF_SECONDS * 2 ** exponent,
    MAX_BACKOFF_SECONDS,
  );
  return new Date(now.getTime() + seconds * 1000);
}

/**
 * Pure readiness truth table for Task 4.3 closure gating.
 * - Never counts missing recipients, pending, processing, retryable, or permanent failures as delivered.
 */
export function evaluateReportDistributionReadiness(counts: {
  requiredTotal: number;
  requiredDelivered: number;
  pendingCount: number;
  processingCount: number;
  failedRetryableCount: number;
  failedPermanentCount: number;
}): ReportDistributionReadiness {
  const missingRecipients = counts.requiredTotal === 0;
  const readyForClosure =
    !missingRecipients && counts.requiredDelivered === counts.requiredTotal;

  let status: DistributionReadinessStatus;
  if (missingRecipients) {
    status = "MISSING_RECIPIENTS";
  } else if (readyForClosure) {
    status = "DELIVERED";
  } else if (counts.failedPermanentCount > 0) {
    status = "FAILED_PERMANENT";
  } else if (counts.failedRetryableCount > 0) {
    status = "FAILED_RETRYABLE";
  } else if (counts.processingCount > 0) {
    status = "PROCESSING";
  } else {
    status = "PENDING";
  }

  return {
    status,
    readyForClosure,
    ...counts,
    missingRecipients,
  };
}

function buildAlertIdempotencyKey(reportId: string, recipientUserId: string): string {
  return `exp-ver-report:${reportId}:recipient:${recipientUserId}:in-app`;
}

function truncateError(raw: unknown): string {
  const msg =
    raw instanceof Error
      ? raw.message
      : typeof raw === "string"
        ? raw
        : "In-app alert delivery failed.";
  return msg.trim().slice(0, 1000) || "In-app alert delivery failed.";
}

/**
 * Resolves eligible active recipients holding the organization's configured
 * `REPORT_RECIPIENT` responsibility role.
 *
 * - Strictly organization-scoped and deduplicated by `userId`.
 * - Never falls back to org admins, requesters, approvers, or verifiers.
 */
export async function resolveReportRecipientsInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
}): Promise<ResolvedReportRecipient[]> {
  const { tx, organizationId } = params;

  const config = await tx.operationalResponsibilityConfig.findFirst({
    where: {
      organizationId,
      responsibilityType: "REPORT_RECIPIENT",
      isActive: true,
    },
    select: { roleId: true },
  });

  if (!config?.roleId) {
    return [];
  }

  const role = await tx.organizationRole.findFirst({
    where: {
      id: config.roleId,
      organizationId,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true, name: true },
  });

  if (!role) {
    return [];
  }

  const assignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      roleId: role.id,
      departmentId: null, // M1: organization-wide responsibility scope only
      status: "ACTIVE",
      user: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
      },
      organization: {
        status: "ACTIVE",
        deletedAt: null,
      },
    },
    orderBy: { createdAt: "asc" },
    select: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });

  const seen = new Set<string>();
  const resolved: ResolvedReportRecipient[] = [];
  for (const a of assignments) {
    if (seen.has(a.user.id)) continue;
    seen.add(a.user.id);
    const fullName = `${a.user.firstName} ${a.user.lastName}`.trim() || a.user.email;
    resolved.push({
      userId: a.user.id,
      name: fullName.slice(0, 200),
      roleId: role.id,
      roleName: role.name.slice(0, 150),
    });
  }

  return resolved;
}

/**
 * Enqueues durable `IN_APP` distribution rows atomically inside the `VERIFY`
 * transaction. Performs ZERO external notification or Alert creation inside
 * the transaction.
 */
export async function enqueueReportDistributionsInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  reportId: string;
  now?: Date;
}): Promise<{ enqueuedCount: number; missingRecipients: boolean }> {
  const { tx, organizationId, reportId, now = new Date() } = params;

  const recipients = await resolveReportRecipientsInTx({ tx, organizationId });
  if (recipients.length === 0) {
    return { enqueuedCount: 0, missingRecipients: true };
  }

  const data = recipients.map((r) => ({
    organizationId,
    reportId,
    recipientUserId: r.userId,
    recipientNameSnapshot: r.name,
    recipientRoleId: r.roleId,
    recipientRoleNameSnapshot: r.roleName,
    channel: "IN_APP" as const,
    isRequired: true,
    status: "PENDING" as const,
    attemptCount: 0,
    maxAttempts: MAX_DISTRIBUTION_ATTEMPTS,
    nextRetryAt: now,
    alertIdempotencyKey: buildAlertIdempotencyKey(reportId, r.userId),
  }));

  const created = await tx.expenditureReportDistribution.createMany({
    data,
    skipDuplicates: true,
  });

  return { enqueuedCount: created.count, missingRecipients: false };
}

export function buildDistributionFailedAdminAlertIdempotencyKey(
  reportId: string,
  distributionId: string,
  adminUserId: string,
): string {
  return `exp-ver-report:${reportId}:dist-failed:${distributionId}:${adminUserId}`;
}

/**
 * Emits targeted administrative WARNING/CRITICAL Alerts to active org admins
 * for operational visibility (missing REPORT_RECIPIENT configuration or
 * permanently failed required delivery). Does NOT distribute the report itself.
 */
async function notifyOrgAdminsOfDistributionIssue(params: {
  organizationId: string;
  alertType: "REPORT_RECIPIENT_MISSING" | "REPORT_DISTRIBUTION_FAILED";
  severity: "WARNING" | "CRITICAL";
  title: string;
  message: string;
  reportId: string;
  idempotencySuffix: string;
  now: Date;
}): Promise<number> {
  const admins = await prisma.user.findMany({
    where: {
      organizationId: params.organizationId,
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

  let sent = 0;
  for (const admin of admins) {
    await createIdempotentAlert({
      tx: prisma,
      organizationId: params.organizationId,
      recipientUserId: admin.id,
      alertType: params.alertType,
      severity: params.severity,
      title: params.title,
      message: params.message,
      entityType: "EXPENDITURE_VERIFICATION_REPORT",
      entityId: params.reportId,
      actionUrl: `/transport/verification-reports/${params.reportId}`,
      idempotencyKey: `exp-ver-report:${params.reportId}:${params.idempotencySuffix}:${admin.id}`,
      occurredAt: params.now,
    });
    sent += 1;
  }
  return sent;
}

/**
 * Read-only readiness evaluator for Task 4.3 automatic closure.
 * Never mutates records, never closes requests, never changes vehicle status.
 */
export async function getReportDistributionReadiness(params: {
  organizationId: string;
  reportId: string;
  tx?: Prisma.TransactionClient;
}): Promise<ReportDistributionReadiness> {
  const db = params.tx ?? prisma;

  const rows = await db.expenditureReportDistribution.findMany({
    where: {
      organizationId: params.organizationId,
      reportId: params.reportId,
      isRequired: true,
    },
    select: { status: true },
  });

  let requiredDelivered = 0;
  let pendingCount = 0;
  let processingCount = 0;
  let failedRetryableCount = 0;
  let failedPermanentCount = 0;

  for (const r of rows) {
    if (r.status === "DELIVERED") requiredDelivered += 1;
    else if (r.status === "PENDING") pendingCount += 1;
    else if (r.status === "PROCESSING") processingCount += 1;
    else if (r.status === "FAILED_RETRYABLE") failedRetryableCount += 1;
    else if (r.status === "FAILED_PERMANENT") failedPermanentCount += 1;
  }

  return evaluateReportDistributionReadiness({
    requiredTotal: rows.length,
    requiredDelivered,
    pendingCount,
    processingCount,
    failedRetryableCount,
    failedPermanentCount,
  });
}

interface ClaimedDistributionRow {
  id: string;
  organization_id: string;
  report_id: string;
  recipient_user_id: string;
  attempt_count: number;
  max_attempts: number;
  alert_idempotency_key: string;
  report_number: string;
  domain: string;
}

export interface ProcessDistributionsResult {
  claimed: number;
  delivered: number;
  failedRetryable: number;
  failedPermanent: number;
  fenced: number;
  expiredFinalized: number;
  recoveredFailureAlerts: number;
  missingRecipientAlerts: number;
  closedRequests: number;
  closureErrors: number;
}

export interface PermanentFailureDistributionRecord {
  id: string;
  organizationId: string;
  reportId: string;
  reportNumber: string;
  attemptCount: number;
  maxAttempts: number;
  lastError: string | null;
}

/**
 * Cursor-paginated, idempotent recovery for `FAILED_PERMANENT` distributions
 * whose targeted administrative `REPORT_DISTRIBUTION_FAILED` Alert has not
 * yet been persisted (e.g., process crashed after committing `FAILED_PERMANENT`
 * and before calling `notifyOrgAdminsOfDistributionIssue`).
 *
 * - Never modifies distribution status, attemptCount, lease, or attempt history.
 * - Reuses the exact stable idempotency key `exp-ver-report:<reportId>:dist-failed:<distId>:<adminId>`.
 * - Isolates per-distribution errors so one failure never blocks other rows.
 */
export async function recoverMissingPermanentFailureAlertsCore(params: {
  fetchPage: (
    cursorId: string | null,
    batchSize: number,
  ) => Promise<PermanentFailureDistributionRecord[]>;
  findActiveAdmins: (organizationId: string) => Promise<Array<{ id: string }>>;
  findExistingAlertKeys: (
    organizationId: string,
    keys: string[],
  ) => Promise<Set<string>>;
  createAdminAlert: (input: {
    distribution: PermanentFailureDistributionRecord;
    adminUserId: string;
    idempotencyKey: string;
  }) => Promise<void>;
  onError?: (
    distribution: PermanentFailureDistributionRecord,
    err: unknown,
  ) => void;
  batchSize?: number;
}): Promise<{ alertsCreated: number; errors: number }> {
  const batchSize = params.batchSize ?? MISSING_REPORTS_BATCH_SIZE;
  const adminCache = new Map<string, Array<{ id: string }>>();
  let cursorId: string | null = null;
  let alertsCreated = 0;
  let errors = 0;

  while (true) {
    const page = await params.fetchPage(cursorId, batchSize);
    if (page.length === 0) break;

    for (const dist of page) {
      try {
        let admins = adminCache.get(dist.organizationId);
        if (!admins) {
          admins = await params.findActiveAdmins(dist.organizationId);
          adminCache.set(dist.organizationId, admins);
        }
        if (admins.length === 0) continue;

        const keyEntries = admins.map((admin) => ({
          adminUserId: admin.id,
          idempotencyKey: buildDistributionFailedAdminAlertIdempotencyKey(
            dist.reportId,
            dist.id,
            admin.id,
          ),
        }));
        const existingKeys = await params.findExistingAlertKeys(
          dist.organizationId,
          keyEntries.map((k) => k.idempotencyKey),
        );

        for (const entry of keyEntries) {
          if (existingKeys.has(entry.idempotencyKey)) continue;
          await params.createAdminAlert({
            distribution: dist,
            adminUserId: entry.adminUserId,
            idempotencyKey: entry.idempotencyKey,
          });
          alertsCreated += 1;
        }
      } catch (err) {
        errors += 1;
        params.onError?.(dist, err);
      }
    }

    if (page.length < batchSize) break;
    cursorId = page[page.length - 1].id;
  }

  return { alertsCreated, errors };
}

async function recoverMissingPermanentFailureAlerts(params: {
  organizationId?: string;
  now: Date;
}): Promise<number> {
  const { alertsCreated } = await recoverMissingPermanentFailureAlertsCore({
    fetchPage: async (cursorId, batchSize) => {
      const rows = await prisma.expenditureReportDistribution.findMany({
        where: {
          status: "FAILED_PERMANENT",
          ...(params.organizationId ? { organizationId: params.organizationId } : {}),
        },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        take: batchSize,
        select: {
          id: true,
          organizationId: true,
          reportId: true,
          attemptCount: true,
          maxAttempts: true,
          lastError: true,
          report: { select: { reportNumber: true } },
        },
      });
      return rows.map((r) => ({
        id: r.id,
        organizationId: r.organizationId,
        reportId: r.reportId,
        reportNumber: r.report.reportNumber,
        attemptCount: r.attemptCount,
        maxAttempts: r.maxAttempts,
        lastError: r.lastError,
      }));
    },
    findActiveAdmins: async (organizationId) =>
      prisma.user.findMany({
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
      }),
    findExistingAlertKeys: async (organizationId, keys) => {
      if (keys.length === 0) return new Set();
      const rows = await prisma.alert.findMany({
        where: {
          organizationId,
          idempotencyKey: { in: keys },
        },
        select: { idempotencyKey: true },
      });
      return new Set(
        rows
          .map((r) => r.idempotencyKey)
          .filter((k): k is string => typeof k === "string"),
      );
    },
    createAdminAlert: async ({ distribution, adminUserId, idempotencyKey }) => {
      await createIdempotentAlert({
        tx: prisma,
        organizationId: distribution.organizationId,
        recipientUserId: adminUserId,
        alertType: "REPORT_DISTRIBUTION_FAILED",
        severity: "CRITICAL",
        title: `Verification Report Distribution Failed: ${distribution.reportNumber}`,
        message: `Required in-app delivery of verification report ${distribution.reportNumber} failed permanently after ${distribution.attemptCount}/${distribution.maxAttempts} attempt(s): ${distribution.lastError ?? "Unknown permanent failure."}`,
        entityType: "EXPENDITURE_VERIFICATION_REPORT",
        entityId: distribution.reportId,
        actionUrl: `/transport/verification-reports/${distribution.reportId}`,
        idempotencyKey,
        occurredAt: params.now,
      });
    },
    onError: (dist, err) => {
      console.error(
        `[report-distribution] Failed to recover admin alert for distribution ${dist.id}:`,
        err instanceof Error ? err.message : "Unknown error",
      );
    },
  });
  return alertsCreated;
}

export const MISSING_REPORTS_BATCH_SIZE = 50;

/**
 * Cursor-paginated traversal helper so large backlogs of reports with missing
 * `REPORT_RECIPIENT` configuration (>50 rows) are processed completely without
 * starving later reports or loading the entire table into memory at once.
 */
export async function processAllMissingRecipientReports<
  T extends { id: string },
>(
  fetchPage: (cursorId: string | null, batchSize: number) => Promise<T[]>,
  handleReport: (report: T) => Promise<void>,
  batchSize = MISSING_REPORTS_BATCH_SIZE,
): Promise<number> {
  let cursorId: string | null = null;
  let processed = 0;

  while (true) {
    const page = await fetchPage(cursorId, batchSize);
    if (page.length === 0) break;

    for (const item of page) {
      await handleReport(item);
      processed += 1;
    }

    if (page.length < batchSize) break;
    cursorId = page[page.length - 1].id;
  }

  return processed;
}

/**
 * Claims and finalizes expired `PROCESSING` rows whose `attempt_count >= max_attempts`
 * using PostgreSQL `FOR UPDATE SKIP LOCKED`, preventing rows from remaining stuck in
 * `PROCESSING` forever if a worker crashes during its final attempt (H2).
 */
async function finalizeExpiredFinalAttemptDistributions(params: {
  now: Date;
  limit: number;
  organizationId?: string;
}): Promise<number> {
  const { now, limit, organizationId } = params;
  const orgFilter = organizationId
    ? Prisma.sql`AND d.organization_id = ${organizationId}::uuid`
    : Prisma.empty;
  const expiryReason = "Worker lease expired on final delivery attempt.";

  const finalized = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<ClaimedDistributionRow[]>(Prisma.sql`
      WITH candidates AS (
        SELECT d.id
        FROM expenditure_report_distributions d
        WHERE d.status = 'PROCESSING'
          AND d.lease_until IS NOT NULL
          AND d.lease_until < ${now}
          AND d.attempt_count >= d.max_attempts
          ${orgFilter}
        ORDER BY d.created_at ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE expenditure_report_distributions d
      SET status = 'FAILED_PERMANENT',
          lease_until = NULL,
          next_retry_at = NULL,
          last_error = COALESCE(d.last_error, ${expiryReason}),
          updated_at = ${now}
      FROM candidates c, expenditure_verification_reports r
      WHERE d.id = c.id
        AND r.id = d.report_id
        AND r.organization_id = d.organization_id
      RETURNING
        d.id,
        d.organization_id,
        d.report_id,
        d.recipient_user_id,
        d.attempt_count,
        d.max_attempts,
        d.alert_idempotency_key,
        r.report_number,
        r.domain::text AS domain
    `);

    if (rows.length > 0) {
      // skipDuplicates ensures we never duplicate an already-recorded final attempt row
      // and never invent attempt number maxAttempts + 1.
      await tx.expenditureReportDeliveryAttempt.createMany({
        data: rows.map((row) => ({
          organizationId: row.organization_id,
          distributionId: row.id,
          attemptNumber: row.attempt_count,
          outcome: "FAILED_PERMANENT" as const,
          errorMessage: expiryReason,
          attemptedAt: now,
        })),
        skipDuplicates: true,
      });
    }

    return rows;
  });

  for (const row of finalized) {
    await notifyOrgAdminsOfDistributionIssue({
      organizationId: row.organization_id,
      alertType: "REPORT_DISTRIBUTION_FAILED",
      severity: "CRITICAL",
      title: `Verification Report Distribution Failed: ${row.report_number}`,
      message: `Required in-app delivery of verification report ${row.report_number} failed permanently after its final attempt (${row.attempt_count}/${row.max_attempts}) lease expired.`,
      reportId: row.report_id,
      idempotencySuffix: `dist-failed:${row.id}`,
      now,
    });
  }

  return finalized.length;
}

export interface ProcessDistributionsOptions {
  organizationId?: string;
  limit?: number;
  now?: Date;
  /**
   * Optional override for deterministic integration testing of retryable /
   * permanent failures and crash recovery between Alert creation and status update.
   */
  deliverAlert?: (row: ClaimedDistributionRow) => Promise<{ alertId: string }>;
}

/**
 * Claims due `PENDING`, retryable `FAILED_RETRYABLE`, or stale `PROCESSING`
 * distributions using PostgreSQL `FOR UPDATE SKIP LOCKED`, persists durable
 * in-app Alerts idempotently, appends immutable delivery-attempt history, and
 * emits admin alerts on missing recipients or permanent failures.
 */
export async function processPendingReportDistributions(
  options: ProcessDistributionsOptions = {},
): Promise<ProcessDistributionsResult> {
  const now = options.now ?? new Date();
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const leaseUntil = new Date(now.getTime() + DISTRIBUTION_LEASE_MS);
  const orgFilter = options.organizationId
    ? Prisma.sql`AND d.organization_id = ${options.organizationId}::uuid`
    : Prisma.empty;

  // H2: finalize expired final-attempt PROCESSING rows before claiming retryable ones.
  const expiredFinalized = await finalizeExpiredFinalAttemptDistributions({
    now,
    limit,
    organizationId: options.organizationId,
  });

  const claimed = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<ClaimedDistributionRow[]>(Prisma.sql`
      WITH candidates AS (
        SELECT d.id
        FROM expenditure_report_distributions d
        WHERE d.attempt_count < d.max_attempts
          ${orgFilter}
          AND (
            (d.status = 'PENDING' AND (d.next_retry_at IS NULL OR d.next_retry_at <= ${now}))
            OR (d.status = 'FAILED_RETRYABLE' AND (d.next_retry_at IS NULL OR d.next_retry_at <= ${now}))
            OR (d.status = 'PROCESSING' AND d.lease_until IS NOT NULL AND d.lease_until < ${now})
          )
        ORDER BY d.created_at ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE expenditure_report_distributions d
      SET status = 'PROCESSING',
          attempt_count = d.attempt_count + 1,
          lease_until = ${leaseUntil},
          updated_at = ${now}
      FROM candidates c, expenditure_verification_reports r
      WHERE d.id = c.id
        AND r.id = d.report_id
        AND r.organization_id = d.organization_id
      RETURNING
        d.id,
        d.organization_id,
        d.report_id,
        d.recipient_user_id,
        d.attempt_count,
        d.max_attempts,
        d.alert_idempotency_key,
        r.report_number,
        r.domain::text AS domain
    `);
    return rows;
  });

  const result: ProcessDistributionsResult = {
    claimed: claimed.length,
    delivered: 0,
    failedRetryable: 0,
    failedPermanent: 0,
    fenced: 0,
    expiredFinalized,
    recoveredFailureAlerts: 0,
    missingRecipientAlerts: 0,
    closedRequests: 0,
    closureErrors: 0,
  };

  for (const row of claimed) {
    try {
      let alertId: string;
      if (options.deliverAlert) {
        const res = await options.deliverAlert(row);
        alertId = res.alertId;
      } else {
        await createIdempotentAlert({
          tx: prisma,
          organizationId: row.organization_id,
          recipientUserId: row.recipient_user_id,
          alertType: "EXPENDITURE_VERIFICATION_REPORT_DISTRIBUTED",
          severity: "INFO",
          title: `Verification Report Available: ${row.report_number}`,
          message: `An immutable ${row.domain === "FUEL_PURCHASE_REPORT" ? "fuel" : "maintenance"} verification report (${row.report_number}) is available for your information. No approval action is required.`,
          entityType: "EXPENDITURE_VERIFICATION_REPORT",
          entityId: row.report_id,
          actionUrl: `/transport/verification-reports/${row.report_id}`,
          idempotencyKey: row.alert_idempotency_key,
          occurredAt: now,
        });

        const persistedAlert = await prisma.alert.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId: row.organization_id,
              idempotencyKey: row.alert_idempotency_key,
            },
          },
          select: { id: true },
        });
        if (!persistedAlert) {
          throw new Error("Alert could not be confirmed after idempotent insert.");
        }
        alertId = persistedAlert.id;
      }

      // H1: Fence completion write to exact claimed status & attemptCount.
      // Only append delivery-attempt history if this worker still owns the lease.
      const completed = await prisma.$transaction(async (tx) => {
        const updated = await tx.expenditureReportDistribution.updateMany({
          where: {
            id: row.id,
            organizationId: row.organization_id,
            status: "PROCESSING",
            attemptCount: row.attempt_count,
          },
          data: {
            status: "DELIVERED",
            alertId,
            deliveredAt: now,
            leaseUntil: null,
            nextRetryAt: null,
            lastError: null,
          },
        });
        if (updated.count === 0) {
          return false;
        }
        await tx.expenditureReportDeliveryAttempt.create({
          data: {
            organizationId: row.organization_id,
            distributionId: row.id,
            attemptNumber: row.attempt_count,
            outcome: "SUCCEEDED",
            alertId,
            attemptedAt: now,
          },
        });
        return true;
      });

      if (completed) {
        result.delivered += 1;
        // Task 4.3: Attempt automatic closure strictly outside the delivery-state
        // transaction. A closure failure must never roll back a persisted Alert,
        // and a stale worker (completed === false) never triggers closure.
        try {
          const closureRes = await tryCloseExpenditureRequest({
            organizationId: row.organization_id,
            reportId: row.report_id,
          });
          if (closureRes.outcome === "CLOSED") {
            result.closedRequests += 1;
          }
        } catch (err) {
          result.closureErrors += 1;
          console.error(
            JSON.stringify({
              event: "EXPENDITURE_CLOSURE_AFTER_DELIVERY_FAILED",
              organizationId: row.organization_id,
              reportId: row.report_id,
              domain: row.domain,
              errorCode:
                err && typeof err === "object" && "code" in err
                  ? String((err as { code?: unknown }).code)
                  : undefined,
              message:
                err instanceof Error
                  ? err.message.slice(0, 300)
                  : "Unknown closure error",
            }),
          );
        }
      } else {
        result.fenced += 1;
      }
    } catch (err) {
      const errorMessage = truncateError(err);
      const isPermanent =
        row.attempt_count >= row.max_attempts ||
        (err instanceof Error &&
          (err as { permanent?: boolean }).permanent === true);

      const nextStatus: ReportDistributionStatus = isPermanent
        ? "FAILED_PERMANENT"
        : "FAILED_RETRYABLE";
      const outcome: ReportDeliveryAttemptOutcome = isPermanent
        ? "FAILED_PERMANENT"
        : "FAILED_RETRYABLE";
      const nextRetryAt = isPermanent
        ? null
        : computeDistributionNextRetryAt(row.attempt_count, now);

      // H1: Fence failure write to exact claimed status & attemptCount.
      // A stale worker whose lease was reclaimed must NEVER overwrite DELIVERED
      // or emit a bogus CRITICAL admin alert.
      const recorded = await prisma.$transaction(async (tx) => {
        const updated = await tx.expenditureReportDistribution.updateMany({
          where: {
            id: row.id,
            organizationId: row.organization_id,
            status: "PROCESSING",
            attemptCount: row.attempt_count,
          },
          data: {
            status: nextStatus,
            leaseUntil: null,
            nextRetryAt,
            lastError: errorMessage,
          },
        });
        if (updated.count === 0) {
          return false;
        }
        await tx.expenditureReportDeliveryAttempt.create({
          data: {
            organizationId: row.organization_id,
            distributionId: row.id,
            attemptNumber: row.attempt_count,
            outcome,
            errorMessage,
            attemptedAt: now,
          },
        });
        return true;
      });

      if (!recorded) {
        result.fenced += 1;
      } else if (isPermanent) {
        result.failedPermanent += 1;
        await notifyOrgAdminsOfDistributionIssue({
          organizationId: row.organization_id,
          alertType: "REPORT_DISTRIBUTION_FAILED",
          severity: "CRITICAL",
          title: `Verification Report Distribution Failed: ${row.report_number}`,
          message: `Required in-app delivery of verification report ${row.report_number} failed permanently after ${row.attempt_count} attempt(s): ${errorMessage}`,
          reportId: row.report_id,
          idempotencySuffix: `dist-failed:${row.id}`,
          now,
        });
      } else {
        result.failedRetryable += 1;
      }
    }
  }

  // Recover any FAILED_PERMANENT admin alerts missed due to a crash between
  // DB finalization and post-commit Alert creation (same stable idempotency key).
  result.recoveredFailureAlerts = await recoverMissingPermanentFailureAlerts({
    organizationId: options.organizationId,
    now,
  });

  // M2: Cursor-paginated sweep across all verification reports missing distribution
  // rows so large backlogs (>50 reports) never starve later reports.
  await processAllMissingRecipientReports(
    async (cursorId, batchSize) =>
      prisma.expenditureVerificationReport.findMany({
        where: {
          ...(options.organizationId ? { organizationId: options.organizationId } : {}),
          distributions: { none: {} },
        },
        orderBy: [{ generatedAt: "asc" }, { id: "asc" }],
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        take: batchSize,
        select: {
          id: true,
          organizationId: true,
          reportNumber: true,
        },
      }),
    async (r) => {
      result.missingRecipientAlerts += await notifyOrgAdminsOfDistributionIssue({
        organizationId: r.organizationId,
        alertType: "REPORT_RECIPIENT_MISSING",
        severity: "WARNING",
        title: `No Report Recipient Configured: ${r.reportNumber}`,
        message: `Verification report ${r.reportNumber} has no configured active REPORT_RECIPIENT users. Distribution cannot complete until a recipient role with active users is configured.`,
        reportId: r.id,
        idempotencySuffix: "no-recipients",
        now,
      });
    },
  );

  // Task 4.3: Keyset-paginated recovery sweep for requests whose distributions
  // are already DELIVERED but whose closure previously failed or was interrupted.
  try {
    const sweepRes = await sweepReadyReportsForClosure({
      organizationId: options.organizationId,
    });
    result.closedRequests += sweepRes.closedFuel + sweepRes.closedMaintenance;
    result.closureErrors += sweepRes.errors;
  } catch (err) {
    result.closureErrors += 1;
    console.error(
      JSON.stringify({
        event: "EXPENDITURE_CLOSURE_SWEEP_FAILED",
        organizationId: options.organizationId ?? null,
        errorCode:
          err && typeof err === "object" && "code" in err
            ? String((err as { code?: unknown }).code)
            : undefined,
        message:
          err instanceof Error
            ? err.message.slice(0, 300)
            : "Unknown sweep error",
      }),
    );
  }

  return result;
}
