import "server-only";

import type {
  ExpenditureReportDomain,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BUILT_IN_ROLES, type ActiveAssignment } from "@/lib/rbac";
import {
  evaluateReportDistributionReadiness,
  getReportDistributionReadiness,
  type ReportDistributionReadiness,
} from "./report-distribution-service";
import type { VerificationReportSnapshot } from "./verification-report-service";

/**
 * Authoritative active RBAC check for built-in organization administrator roles.
 * Never trusts `legacyRole` because a revoked/deactivated assignment must not
 * preserve administrative access.
 */
export function isActiveOrganizationAdministrator(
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

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidVerificationReportUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Sanitizes operational distribution error text for UI display so credentials,
 * URLs, tokens, or connection strings are never exposed.
 */
export function sanitizeDistributionError(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const scrubbed = trimmed
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-db-url]")
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/(password|secret|token|apikey|api_key)\s*[:=]\s*\S+/gi, "$1=[redacted]");
  return scrubbed.length > 300 ? `${scrubbed.slice(0, 297)}...` : scrubbed;
}

export interface ReportAccessCheckInput {
  userId: string;
  isSystemAdministrator: boolean;
  isOrganizationAdministrator: boolean;
  hasFuelViewPermission: boolean;
  hasMaintenanceViewPermission: boolean;
  domain: ExpenditureReportDomain;
  originalRequesterId: string | null;
  isReportRecipient: boolean;
}

/**
 * Authoritative access decision for reading a single immutable verification report.
 * Always evaluated within the authenticated user's active organization scope.
 */
export function canUserAccessVerificationReport(
  input: ReportAccessCheckInput,
): boolean {
  if (input.isSystemAdministrator || input.isOrganizationAdministrator) {
    return true;
  }
  if (
    input.domain === "FUEL_PURCHASE_REPORT" &&
    input.hasFuelViewPermission
  ) {
    return true;
  }
  if (
    input.domain === "MAINTENANCE_COST_REPORT" &&
    input.hasMaintenanceViewPermission
  ) {
    return true;
  }
  if (input.originalRequesterId && input.originalRequesterId === input.userId) {
    return true;
  }
  if (input.isReportRecipient) {
    return true;
  }
  return false;
}

/**
 * Fast tenant-scoped check determining whether a user is an actual recipient
 * on at least one verification report distribution in their active organization.
 * Does NOT grant access to any other report.
 */
export async function userHasAssignedVerificationReport(
  organizationId: string,
  userId: string,
): Promise<boolean> {
  const row = await prisma.expenditureReportDistribution.findFirst({
    where: {
      organizationId,
      recipientUserId: userId,
    },
    select: { id: true },
  });
  return row !== null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isIdentityProvenance(
  value: unknown,
): value is "SNAPSHOT" | "CURRENT_RECORD_SUPPLEMENTAL" {
  return value === "SNAPSHOT" || value === "CURRENT_RECORD_SUPPLEMENTAL";
}

function isHistoricalApprovalSource(
  value: unknown,
): value is VerificationReportSnapshot["historicalApprovalSource"] {
  return (
    value === "WORKFLOW_CYCLE_SNAPSHOT" ||
    value === "PREVENTIVE_WORK_ORDER_SNAPSHOT" ||
    value === "LEGACY_UNAVAILABLE"
  );
}

export interface ParsedVerificationReportSnapshot {
  snapshot: VerificationReportSnapshot | null;
  malformedSections: string[];
}

/**
 * Defensive runtime validator for immutable v1 verification report snapshots.
 *
 * - Never substitutes mutable current database values for missing or malformed fields.
 * - Accepts absent/null optional legacy sections without rejecting the report.
 * - Filters out malformed nested entries while recording their section names in
 *   `malformedSections` so the UI displays an explicit warning instead of crashing
 *   or silently hiding corruption.
 */
export function parseVerificationReportSnapshotWithDiagnostics(
  raw: unknown,
): ParsedVerificationReportSnapshot {
  const malformedSections: string[] = [];

  if (!isPlainRecord(raw)) {
    return { snapshot: null, malformedSections: ["snapshotRoot"] };
  }
  if (raw.schemaVersion !== 1) {
    return { snapshot: null, malformedSections: ["schemaVersion"] };
  }
  if (
    !isNonEmptyString(raw.reportNumber) ||
    !isNonEmptyString(raw.generatedAt) ||
    !isNonEmptyString(raw.organizationId) ||
    !isNonEmptyString(raw.requestId) ||
    !isNonEmptyString(raw.parentReportId) ||
    (raw.domain !== "FUEL_PURCHASE_REPORT" &&
      raw.domain !== "MAINTENANCE_COST_REPORT")
  ) {
    return { snapshot: null, malformedSections: ["header"] };
  }

  // historicalApprovalSource
  let historicalApprovalSource: VerificationReportSnapshot["historicalApprovalSource"] =
    "LEGACY_UNAVAILABLE";
  if (isHistoricalApprovalSource(raw.historicalApprovalSource)) {
    historicalApprovalSource = raw.historicalApprovalSource;
  } else if (raw.historicalApprovalSource !== undefined) {
    malformedSections.push("historicalApprovalSource");
  }

  // optional approvedScopeSnapshot
  let approvedScopeSnapshot: Record<string, unknown> | null = null;
  if (raw.approvedScopeSnapshot === null || raw.approvedScopeSnapshot === undefined) {
    approvedScopeSnapshot = null;
  } else if (isPlainRecord(raw.approvedScopeSnapshot)) {
    approvedScopeSnapshot = raw.approvedScopeSnapshot;
  } else {
    malformedSections.push("approvedScopeSnapshot");
  }

  // optional preventiveAuthorizationSnapshot
  let preventiveAuthorizationSnapshot: Record<string, unknown> | null = null;
  if (
    raw.preventiveAuthorizationSnapshot === null ||
    raw.preventiveAuthorizationSnapshot === undefined
  ) {
    preventiveAuthorizationSnapshot = null;
  } else if (isPlainRecord(raw.preventiveAuthorizationSnapshot)) {
    preventiveAuthorizationSnapshot = raw.preventiveAuthorizationSnapshot;
  } else {
    malformedSections.push("preventiveAuthorizationSnapshot");
  }

  // verificationDecision (required)
  const vd = raw.verificationDecision;
  if (
    !isPlainRecord(vd) ||
    !isNonEmptyString(vd.decisionId) ||
    !isNonEmptyString(vd.action) ||
    !isNonEmptyString(vd.decidedById) ||
    typeof vd.decidedByName !== "string" ||
    !isNonEmptyString(vd.decidedAt) ||
    !isNullableString(vd.reason)
  ) {
    return {
      snapshot: null,
      malformedSections: [...malformedSections, "verificationDecision"],
    };
  }
  const verificationDecision: VerificationReportSnapshot["verificationDecision"] = {
    decisionId: vd.decisionId,
    action: vd.action,
    decidedById: vd.decidedById,
    decidedByName: vd.decidedByName,
    decidedAt: vd.decidedAt,
    reason: vd.reason,
  };

  // acceptedRevision (required)
  const ar = raw.acceptedRevision;
  if (
    !isPlainRecord(ar) ||
    !isNonEmptyString(ar.revisionId) ||
    typeof ar.revisionNumber !== "number" ||
    !Number.isInteger(ar.revisionNumber) ||
    !isNonEmptyString(ar.submittedAt) ||
    !isNonEmptyString(ar.submittedById)
  ) {
    return {
      snapshot: null,
      malformedSections: [...malformedSections, "acceptedRevision"],
    };
  }

  let payloadSnapshot: Record<string, unknown> = {};
  if (isPlainRecord(ar.payloadSnapshot)) {
    payloadSnapshot = ar.payloadSnapshot;
  } else if (ar.payloadSnapshot !== undefined && ar.payloadSnapshot !== null) {
    malformedSections.push("acceptedRevision.payloadSnapshot");
  }

  const parts: VerificationReportSnapshot["acceptedRevision"]["parts"] = [];
  if (ar.parts !== undefined) {
    if (!Array.isArray(ar.parts)) {
      malformedSections.push("acceptedRevision.parts");
    } else {
      let badPart = false;
      for (const p of ar.parts) {
        if (
          isPlainRecord(p) &&
          isNonEmptyString(p.id) &&
          typeof p.partName === "string" &&
          isNullableString(p.partNumber) &&
          typeof p.quantity === "string" &&
          typeof p.unitPrice === "string" &&
          typeof p.totalPrice === "string" &&
          isNullableString(p.notes)
        ) {
          parts.push({
            id: p.id,
            partName: p.partName,
            partNumber: p.partNumber,
            quantity: p.quantity,
            unitPrice: p.unitPrice,
            totalPrice: p.totalPrice,
            notes: p.notes,
          });
        } else {
          badPart = true;
        }
      }
      if (badPart) malformedSections.push("acceptedRevision.parts");
    }
  }

  const evidence: VerificationReportSnapshot["acceptedRevision"]["evidence"] = [];
  if (ar.evidence !== undefined) {
    if (!Array.isArray(ar.evidence)) {
      malformedSections.push("acceptedRevision.evidence");
    } else {
      let badEvidence = false;
      for (const e of ar.evidence) {
        if (
          isPlainRecord(e) &&
          isNonEmptyString(e.id) &&
          typeof e.category === "string" &&
          typeof e.fileName === "string" &&
          typeof e.mimeType === "string" &&
          typeof e.sizeBytes === "number" &&
          Number.isFinite(e.sizeBytes) &&
          e.sizeBytes >= 0 &&
          isNonEmptyString(e.uploadedById) &&
          isNonEmptyString(e.uploadedAt)
        ) {
          evidence.push({
            id: e.id,
            category: e.category,
            fileName: e.fileName,
            mimeType: e.mimeType,
            sizeBytes: e.sizeBytes,
            uploadedById: e.uploadedById,
            uploadedAt: e.uploadedAt,
          });
        } else {
          badEvidence = true;
        }
      }
      if (badEvidence) malformedSections.push("acceptedRevision.evidence");
    }
  }

  // approvalChain
  const approvalChain: VerificationReportSnapshot["approvalChain"] = [];
  if (raw.approvalChain !== undefined) {
    if (!Array.isArray(raw.approvalChain)) {
      malformedSections.push("approvalChain");
    } else {
      let badApproval = false;
      for (const item of raw.approvalChain) {
        if (
          isPlainRecord(item) &&
          isNonEmptyString(item.decisionId) &&
          typeof item.cycleNumber === "number" &&
          Number.isInteger(item.cycleNumber) &&
          isNonEmptyString(item.stageInstanceId) &&
          typeof item.decisionType === "string" &&
          isNullableString(item.comment) &&
          isNonEmptyString(item.decidedAt) &&
          isNonEmptyString(item.approverId) &&
          isNullableString(item.approverName) &&
          isIdentityProvenance(item.approverNameProvenance) &&
          isNullableString(item.matchedRoleId) &&
          isNullableString(item.matchedRoleName) &&
          isIdentityProvenance(item.matchedRoleNameProvenance)
        ) {
          approvalChain.push({
            decisionId: item.decisionId,
            cycleNumber: item.cycleNumber,
            stageInstanceId: item.stageInstanceId,
            decisionType: item.decisionType,
            comment: item.comment,
            decidedAt: item.decidedAt,
            approverId: item.approverId,
            approverName: item.approverName,
            approverNameProvenance: item.approverNameProvenance,
            matchedRoleId: item.matchedRoleId,
            matchedRoleName: item.matchedRoleName,
            matchedRoleNameProvenance: item.matchedRoleNameProvenance,
          });
        } else {
          badApproval = true;
        }
      }
      if (badApproval) malformedSections.push("approvalChain");
    }
  }

  // amendmentHistory
  const workflowCycles: VerificationReportSnapshot["amendmentHistory"]["workflowCycles"] = [];
  const evidenceRevisions: VerificationReportSnapshot["amendmentHistory"]["evidenceRevisions"] = [];
  if (!isPlainRecord(raw.amendmentHistory)) {
    if (raw.amendmentHistory !== undefined) {
      malformedSections.push("amendmentHistory");
    }
  } else {
    const ah = raw.amendmentHistory;
    if (ah.workflowCycles !== undefined) {
      if (!Array.isArray(ah.workflowCycles)) {
        malformedSections.push("amendmentHistory.workflowCycles");
      } else {
        let badCycle = false;
        for (const c of ah.workflowCycles) {
          if (
            isPlainRecord(c) &&
            typeof c.cycleNumber === "number" &&
            Number.isInteger(c.cycleNumber) &&
            typeof c.status === "string" &&
            isNonEmptyString(c.startedAt) &&
            isNullableString(c.completedAt) &&
            isNullableString(c.resubmissionComment) &&
            typeof c.hasRequestSnapshot === "boolean"
          ) {
            workflowCycles.push({
              cycleNumber: c.cycleNumber,
              status: c.status,
              startedAt: c.startedAt,
              completedAt: c.completedAt,
              resubmissionComment: c.resubmissionComment,
              hasRequestSnapshot: c.hasRequestSnapshot,
            });
          } else {
            badCycle = true;
          }
        }
        if (badCycle) malformedSections.push("amendmentHistory.workflowCycles");
      }
    }

    if (ah.evidenceRevisions !== undefined) {
      if (!Array.isArray(ah.evidenceRevisions)) {
        malformedSections.push("amendmentHistory.evidenceRevisions");
      } else {
        let badRev = false;
        for (const r of ah.evidenceRevisions) {
          if (
            isPlainRecord(r) &&
            isNonEmptyString(r.revisionId) &&
            typeof r.revisionNumber === "number" &&
            Number.isInteger(r.revisionNumber) &&
            isNonEmptyString(r.submittedAt) &&
            isNonEmptyString(r.submittedById) &&
            isNullableString(r.decisionAction) &&
            isNullableString(r.decisionReason) &&
            isNullableString(r.decidedAt)
          ) {
            evidenceRevisions.push({
              revisionId: r.revisionId,
              revisionNumber: r.revisionNumber,
              submittedAt: r.submittedAt,
              submittedById: r.submittedById,
              decisionAction: r.decisionAction,
              decisionReason: r.decisionReason,
              decidedAt: r.decidedAt,
            });
          } else {
            badRev = true;
          }
        }
        if (badRev) malformedSections.push("amendmentHistory.evidenceRevisions");
      }
    }
  }

  let legacyContextNotice: string | null = null;
  if (raw.legacyContextNotice === null || raw.legacyContextNotice === undefined) {
    legacyContextNotice = null;
  } else if (typeof raw.legacyContextNotice === "string") {
    legacyContextNotice = raw.legacyContextNotice;
  } else {
    malformedSections.push("legacyContextNotice");
  }

  return {
    snapshot: {
      schemaVersion: 1,
      reportNumber: raw.reportNumber,
      generatedAt: raw.generatedAt,
      organizationId: raw.organizationId,
      domain: raw.domain,
      requestId: raw.requestId,
      parentReportId: raw.parentReportId,
      historicalApprovalSource,
      approvedScopeSnapshot,
      preventiveAuthorizationSnapshot,
      approvalChain,
      amendmentHistory: {
        workflowCycles,
        evidenceRevisions,
      },
      acceptedRevision: {
        revisionId: ar.revisionId,
        revisionNumber: ar.revisionNumber,
        submittedAt: ar.submittedAt,
        submittedById: ar.submittedById,
        payloadSnapshot,
        parts,
        evidence,
      },
      verificationDecision,
      legacyContextNotice,
    },
    malformedSections,
  };
}

/**
 * Safely validates the stored JSONB snapshot structure without unsafe casts.
 */
export function parseVerificationReportSnapshot(
  raw: unknown,
): VerificationReportSnapshot | null {
  return parseVerificationReportSnapshotWithDiagnostics(raw).snapshot;
}

export interface VerificationReportListItem {
  id: string;
  reportNumber: string;
  domain: ExpenditureReportDomain;
  generatedAt: Date;
  requestId: string | null;
  referenceLabel: string;
  vehicleLabel: string | null;
  requestStatus: string | null;
  executionStatus: string | null;
  lifecycleStage: string | null;
  readiness: ReportDistributionReadiness;
}

export interface VerificationReportListParams {
  organizationId: string;
  userId: string;
  isSystemAdministrator: boolean;
  isOrganizationAdministrator: boolean;
  hasFuelViewPermission: boolean;
  hasMaintenanceViewPermission: boolean;
  domain?: ExpenditureReportDomain;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface VerificationReportListResult {
  items: VerificationReportListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Computes readiness from a report's selected distribution statuses without
 * issuing an extra query per row.
 */
export function computeReadinessFromStatuses(
  distributions: ReadonlyArray<{ status: string; isRequired: boolean }>,
): ReportDistributionReadiness {
  let requiredTotal = 0;
  let requiredDelivered = 0;
  let pendingCount = 0;
  let processingCount = 0;
  let failedRetryableCount = 0;
  let failedPermanentCount = 0;

  for (const d of distributions) {
    if (!d.isRequired) continue;
    requiredTotal += 1;
    if (d.status === "DELIVERED") requiredDelivered += 1;
    else if (d.status === "PENDING") pendingCount += 1;
    else if (d.status === "PROCESSING") processingCount += 1;
    else if (d.status === "FAILED_RETRYABLE") failedRetryableCount += 1;
    else if (d.status === "FAILED_PERMANENT") failedPermanentCount += 1;
  }

  return evaluateReportDistributionReadiness({
    requiredTotal,
    requiredDelivered,
    pendingCount,
    processingCount,
    failedRetryableCount,
    failedPermanentCount,
  });
}

/**
 * Organization-scoped, bounded paginated list of immutable verification reports.
 * Avoids N+1 queries and never loads delivery-attempt history for list rendering.
 */
export async function getVerificationReportList(
  params: VerificationReportListParams,
): Promise<VerificationReportListResult> {
  const page = Math.max(1, Math.min(Math.floor(params.page ?? 1), 10_000));
  const pageSize = Math.max(1, Math.min(Math.floor(params.pageSize ?? 20), 50));
  const search = params.search?.trim().slice(0, 80) ?? "";

  const baseWhere: Prisma.ExpenditureVerificationReportWhereInput = {
    organizationId: params.organizationId,
    ...(params.domain ? { domain: params.domain } : {}),
    ...(search
      ? {
          reportNumber: {
            contains: search,
            mode: "insensitive",
          },
        }
      : {}),
  };

  // Scope visibility directly in the query so unauthorized reports are never fetched
  const isUnrestrictedOrgViewer =
    params.isSystemAdministrator || params.isOrganizationAdministrator;

  const accessOr: Prisma.ExpenditureVerificationReportWhereInput[] = [];
  if (!isUnrestrictedOrgViewer) {
    if (params.hasFuelViewPermission) {
      accessOr.push({ domain: "FUEL_PURCHASE_REPORT" });
    }
    if (params.hasMaintenanceViewPermission) {
      accessOr.push({ domain: "MAINTENANCE_COST_REPORT" });
    }
    accessOr.push({
      fuelPurchaseReport: {
        fuelRequest: { requestedById: params.userId },
      },
    });
    accessOr.push({
      maintenanceCostReport: {
        maintenanceRequest: { requestedById: params.userId },
      },
    });
    accessOr.push({
      distributions: {
        some: {
          organizationId: params.organizationId,
          recipientUserId: params.userId,
        },
      },
    });
  }

  const where: Prisma.ExpenditureVerificationReportWhereInput = isUnrestrictedOrgViewer
    ? baseWhere
    : { AND: [baseWhere, { OR: accessOr }] };

  const [total, rows] = await Promise.all([
    prisma.expenditureVerificationReport.count({ where }),
    prisma.expenditureVerificationReport.findMany({
      where,
      orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        reportNumber: true,
        domain: true,
        generatedAt: true,
        fuelPurchaseReport: {
          select: {
            fuelRequestId: true,
            vehicle: { select: { registrationNumber: true } },
            fuelRequest: {
              select: {
                id: true,
                purpose: true,
                status: true,
                lifecycleStage: true,
              },
            },
          },
        },
        maintenanceCostReport: {
          select: {
            maintenanceRequestId: true,
            vehicle: { select: { registrationNumber: true } },
            maintenanceRequest: {
              select: {
                id: true,
                title: true,
                status: true,
                executionStatus: true,
                lifecycleStage: true,
              },
            },
          },
        },
        distributions: {
          where: { organizationId: params.organizationId },
          select: {
            status: true,
            isRequired: true,
          },
        },
      },
    }),
  ]);

  const items: VerificationReportListItem[] = rows.map((row) => {
    const isFuel = row.domain === "FUEL_PURCHASE_REPORT";
    const fuelReq = row.fuelPurchaseReport?.fuelRequest ?? null;
    const maintReq = row.maintenanceCostReport?.maintenanceRequest ?? null;
    return {
      id: row.id,
      reportNumber: row.reportNumber,
      domain: row.domain,
      generatedAt: row.generatedAt,
      requestId: isFuel
        ? (fuelReq?.id ?? null)
        : (maintReq?.id ?? null),
      referenceLabel: isFuel
        ? (fuelReq?.purpose ?? "Fuel Request")
        : (maintReq?.title ?? "Maintenance Request"),
      vehicleLabel: isFuel
        ? (row.fuelPurchaseReport?.vehicle.registrationNumber ?? null)
        : (row.maintenanceCostReport?.vehicle.registrationNumber ?? null),
      requestStatus: isFuel
        ? (fuelReq?.status ?? null)
        : (maintReq?.status ?? null),
      executionStatus: isFuel ? null : (maintReq?.executionStatus ?? null),
      lifecycleStage: isFuel
        ? (fuelReq?.lifecycleStage ?? null)
        : (maintReq?.lifecycleStage ?? null),
      readiness: computeReadinessFromStatuses(row.distributions),
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export interface VerificationReportLinkSummary {
  id: string;
  reportNumber: string;
  generatedAt: Date;
  readiness: ReportDistributionReadiness;
}

/**
 * Single-query tenant-scoped lookup returning all immutable verification report
 * summaries linked to a parent FuelPurchaseReport or MaintenanceCostReport.
 * Never loads delivery-attempt history, storage keys, or raw error details.
 */
export async function getVerificationReportSummariesForParent(params: {
  organizationId: string;
  domain: ExpenditureReportDomain;
  parentReportId: string;
}): Promise<VerificationReportLinkSummary[]> {
  const isFuel = params.domain === "FUEL_PURCHASE_REPORT";
  const rows = await prisma.expenditureVerificationReport.findMany({
    where: {
      organizationId: params.organizationId,
      ...(isFuel
        ? { fuelPurchaseReportId: params.parentReportId }
        : { maintenanceCostReportId: params.parentReportId }),
    },
    orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      reportNumber: true,
      generatedAt: true,
      distributions: {
        where: { organizationId: params.organizationId },
        select: {
          status: true,
          isRequired: true,
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    reportNumber: row.reportNumber,
    generatedAt: row.generatedAt,
    readiness: computeReadinessFromStatuses(row.distributions),
  }));
}

export interface VerificationReportSummaryAuthCandidate {
  id: string;
  organizationId: string;
  domain: ExpenditureReportDomain;
  reportNumber: string;
  generatedAt: Date;
  originalRequesterId: string | null;
  distributions: ReadonlyArray<{
    status: string;
    isRequired: boolean;
    recipientUserId: string;
  }>;
}

export interface VerificationReportSummaryViewerContext {
  organizationId: string;
  userId: string;
  isSystemAdministrator: boolean;
  isOrganizationAdministrator: boolean;
  hasFuelViewPermission: boolean;
  hasMaintenanceViewPermission: boolean;
}

/**
 * Pure authoritative filter reusing `canUserAccessVerificationReport` so no
 * unauthorized report number, ID, timestamp, distribution status, or count
 * can ever be returned to a caller.
 */
export function filterAuthorizedReportSummaries(
  candidates: ReadonlyArray<VerificationReportSummaryAuthCandidate>,
  viewer: VerificationReportSummaryViewerContext,
): VerificationReportLinkSummary[] {
  const authorized: VerificationReportLinkSummary[] = [];

  for (const row of candidates) {
    if (row.organizationId !== viewer.organizationId) {
      continue;
    }

    const isReportRecipient = row.distributions.some(
      (d) => d.recipientUserId === viewer.userId,
    );

    const allowed = canUserAccessVerificationReport({
      userId: viewer.userId,
      isSystemAdministrator: viewer.isSystemAdministrator,
      isOrganizationAdministrator: viewer.isOrganizationAdministrator,
      hasFuelViewPermission: viewer.hasFuelViewPermission,
      hasMaintenanceViewPermission: viewer.hasMaintenanceViewPermission,
      domain: row.domain,
      originalRequesterId: row.originalRequesterId,
      isReportRecipient,
    });

    if (!allowed) continue;

    authorized.push({
      id: row.id,
      reportNumber: row.reportNumber,
      generatedAt: row.generatedAt,
      readiness: computeReadinessFromStatuses(row.distributions),
    });
  }

  return authorized;
}

export interface VerificationReportSummariesForRequestParams
  extends VerificationReportSummaryViewerContext {
  domain: ExpenditureReportDomain;
  requestId: string;
}

/**
 * Single-query tenant-scoped and authorization-scoped lookup returning ONLY
 * verification report summaries the authenticated user is authorized to view
 * for a FuelRequest or MaintenanceRequest.
 *
 * Request-view permission (`FUEL_REQUEST_VIEW` / `MAINTENANCE_REQUEST_VIEW`)
 * does NOT grant access here.
 */
export async function getVerificationReportSummariesForRequest(
  params: VerificationReportSummariesForRequestParams,
): Promise<VerificationReportLinkSummary[]> {
  const isFuel = params.domain === "FUEL_PURCHASE_REPORT";
  const hasDomainWideAccess =
    params.isSystemAdministrator ||
    params.isOrganizationAdministrator ||
    (isFuel ? params.hasFuelViewPermission : params.hasMaintenanceViewPermission);

  const parentFilter: Prisma.ExpenditureVerificationReportWhereInput = isFuel
    ? {
        fuelPurchaseReport: {
          organizationId: params.organizationId,
          fuelRequestId: params.requestId,
        },
      }
    : {
        maintenanceCostReport: {
          organizationId: params.organizationId,
          maintenanceRequestId: params.requestId,
        },
      };

  const accessOr: Prisma.ExpenditureVerificationReportWhereInput[] = [
    isFuel
      ? {
          fuelPurchaseReport: {
            organizationId: params.organizationId,
            fuelRequest: {
              organizationId: params.organizationId,
              requestedById: params.userId,
            },
          },
        }
      : {
          maintenanceCostReport: {
            organizationId: params.organizationId,
            maintenanceRequest: {
              organizationId: params.organizationId,
              requestedById: params.userId,
            },
          },
        },
    {
      distributions: {
        some: {
          organizationId: params.organizationId,
          recipientUserId: params.userId,
        },
      },
    },
  ];

  const rows = await prisma.expenditureVerificationReport.findMany({
    where: {
      organizationId: params.organizationId,
      domain: params.domain,
      ...parentFilter,
      ...(hasDomainWideAccess ? {} : { OR: accessOr }),
    },
    orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      organizationId: true,
      domain: true,
      reportNumber: true,
      generatedAt: true,
      fuelPurchaseReport: {
        select: {
          fuelRequest: {
            select: { requestedById: true },
          },
        },
      },
      maintenanceCostReport: {
        select: {
          maintenanceRequest: {
            select: { requestedById: true },
          },
        },
      },
      distributions: {
        where: { organizationId: params.organizationId },
        select: {
          status: true,
          isRequired: true,
          recipientUserId: true,
        },
      },
    },
  });

  const candidates: VerificationReportSummaryAuthCandidate[] = rows.map(
    (row) => ({
      id: row.id,
      organizationId: row.organizationId,
      domain: row.domain,
      reportNumber: row.reportNumber,
      generatedAt: row.generatedAt,
      originalRequesterId: isFuel
        ? (row.fuelPurchaseReport?.fuelRequest.requestedById ?? null)
        : (row.maintenanceCostReport?.maintenanceRequest.requestedById ?? null),
      distributions: row.distributions,
    }),
  );

  return filterAuthorizedReportSummaries(candidates, params);
}

export interface VerificationReportDetailParams {
  organizationId: string;
  reportId: string;
  userId: string;
  isSystemAdministrator: boolean;
  isOrganizationAdministrator: boolean;
  hasFuelViewPermission: boolean;
  hasMaintenanceViewPermission: boolean;
}

/**
 * Loads a single tenant-scoped verification report, evaluates authorization,
 * and returns null when missing, cross-tenant, or unauthorized so the page
 * responds uniformly with `notFound()`.
 */
export async function getAuthorizedVerificationReportDetail(
  params: VerificationReportDetailParams,
) {
  if (!isValidVerificationReportUuid(params.reportId)) {
    return null;
  }

  const report = await prisma.expenditureVerificationReport.findFirst({
    where: {
      id: params.reportId,
      organizationId: params.organizationId,
    },
    select: {
      id: true,
      organizationId: true,
      reportNumber: true,
      domain: true,
      reportSnapshot: true,
      generatedAt: true,
      generatedBy: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      fuelPurchaseReport: {
        select: {
          id: true,
          vehicle: { select: { registrationNumber: true, fuelType: true } },
          fuelRequest: {
            select: {
              id: true,
              requestedById: true,
              requestType: true,
              purpose: true,
              status: true,
              lifecycleStage: true,
            },
          },
        },
      },
      maintenanceCostReport: {
        select: {
          id: true,
          vehicle: { select: { registrationNumber: true } },
          maintenanceRequest: {
            select: {
              id: true,
              requestedById: true,
              title: true,
              maintenanceType: true,
              status: true,
              executionStatus: true,
              lifecycleStage: true,
              preventiveOccurrence: {
                select: {
                  id: true,
                  workOrderNumber: true,
                },
              },
            },
          },
        },
      },
      distributions: {
        where: { organizationId: params.organizationId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          recipientUserId: true,
          recipientNameSnapshot: true,
          recipientRoleNameSnapshot: true,
          channel: true,
          isRequired: true,
          status: true,
          attemptCount: true,
          maxAttempts: true,
          nextRetryAt: true,
          deliveredAt: true,
          lastError: true,
          createdAt: true,
          updatedAt: true,
          attempts: {
            where: { organizationId: params.organizationId },
            orderBy: { attemptNumber: "asc" },
            select: {
              id: true,
              attemptNumber: true,
              outcome: true,
              errorMessage: true,
              attemptedAt: true,
            },
          },
        },
      },
    },
  });

  if (!report) return null;

  const isFuel = report.domain === "FUEL_PURCHASE_REPORT";
  const originalRequesterId = isFuel
    ? (report.fuelPurchaseReport?.fuelRequest.requestedById ?? null)
    : (report.maintenanceCostReport?.maintenanceRequest.requestedById ?? null);
  const isReportRecipient = report.distributions.some(
    (d) => d.recipientUserId === params.userId,
  );

  const allowed = canUserAccessVerificationReport({
    userId: params.userId,
    isSystemAdministrator: params.isSystemAdministrator,
    isOrganizationAdministrator: params.isOrganizationAdministrator,
    hasFuelViewPermission: params.hasFuelViewPermission,
    hasMaintenanceViewPermission: params.hasMaintenanceViewPermission,
    domain: report.domain,
    originalRequesterId,
    isReportRecipient,
  });

  if (!allowed) return null;

  const readiness = await getReportDistributionReadiness({
    organizationId: params.organizationId,
    reportId: report.id,
  });

  const { snapshot, malformedSections } =
    parseVerificationReportSnapshotWithDiagnostics(report.reportSnapshot);

  return {
    report,
    snapshot,
    malformedSections,
    readiness,
    distributions: report.distributions.map((d) => ({
      ...d,
      lastError: sanitizeDistributionError(d.lastError),
      attempts: d.attempts.map((a) => ({
        ...a,
        errorMessage: sanitizeDistributionError(a.errorMessage),
      })),
    })),
  };
}
