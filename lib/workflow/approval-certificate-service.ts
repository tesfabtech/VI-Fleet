import "server-only";

import type {
  ApprovalCertificateDomain,
  ApprovalCertificateMode,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BUILT_IN_ROLES, type ActiveAssignment } from "@/lib/rbac";

export type CertificateIdentityProvenance =
  | "SNAPSHOT"
  | "CURRENT_RECORD_SUPPLEMENTAL";

export interface ApprovalCertificateDecisionEntry {
  decisionId: string;
  stageInstanceId: string;
  cycleNumber: number;
  decisionType: string;
  comment: string | null;
  decidedAt: string;
  approverId: string;
  approverName: string | null;
  approverNameProvenance: CertificateIdentityProvenance;
  matchedRoleId: string | null;
  matchedRoleName: string | null;
  matchedRoleNameProvenance: CertificateIdentityProvenance;
}

export interface ApprovalCertificateSnapshot {
  schemaVersion: 1;
  certificateNumber: string;
  versionNumber: number;
  cycleNumber: number;
  domain: ApprovalCertificateDomain;
  approvalMode: ApprovalCertificateMode;
  organization: {
    id: string;
    name: string;
  };
  requestId: string;
  workflowInstanceId: string;
  workflowCycleId: string;
  issuedAt: string;
  issuedBy: {
    id: string | null;
    name: string | null;
    note: string | null;
  };
  approvedScope: Record<string, unknown> | null;
  approvalChain: ApprovalCertificateDecisionEntry[];
  amendmentContext: {
    isAmendment: boolean;
    previousCertificateNumber: string | null;
    resubmissionComment: string | null;
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidApprovalCertificateUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Generates a deterministic, collision-resistant, organization-scoped unique
 * Approval Certificate reference.
 *
 * Format: `ACF-YYYYMMDD-<REQ12>-V01` (Fuel) / `ACM-YYYYMMDD-<REQ12>-V01` (Maintenance)
 */
export function generateApprovalCertificateNumber(params: {
  domain: ApprovalCertificateDomain;
  requestId: string;
  versionNumber: number;
  issuedAt: Date;
}): string {
  const prefix = params.domain === "FUEL_REQUEST" ? "ACF" : "ACM";
  const datePart = params.issuedAt.toISOString().slice(0, 10).replace(/-/g, "");
  const reqPart = params.requestId.replace(/-/g, "").slice(0, 12).toUpperCase();
  const verPart = String(params.versionNumber).padStart(2, "0");
  return `${prefix}-${datePart}-${reqPart}-V${verPart}`;
}

/**
 * Pure snapshot builder that stores ONLY authoritative approval-cycle and
 * approval-decision snapshot facts. Never substitutes mutable current request fields.
 */
export function buildApprovalCertificateSnapshot(
  input: Omit<ApprovalCertificateSnapshot, "schemaVersion">,
): ApprovalCertificateSnapshot {
  return {
    schemaVersion: 1,
    ...input,
    organization: { ...input.organization },
    issuedBy: { ...input.issuedBy },
    approvedScope: input.approvedScope ? { ...input.approvedScope } : null,
    approvalChain: input.approvalChain.map((d) => ({ ...d })),
    amendmentContext: { ...input.amendmentContext },
  };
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

function isApprovalMode(value: unknown): value is ApprovalCertificateMode {
  return (
    value === "HUMAN_APPROVAL" ||
    value === "OPTIONAL_STAGE_SKIPPED" ||
    value === "AUTO_APPROVED"
  );
}

function isProvenance(value: unknown): value is CertificateIdentityProvenance {
  return value === "SNAPSHOT" || value === "CURRENT_RECORD_SUPPLEMENTAL";
}

/**
 * Defensive runtime parser for stored immutable `ApprovalCertificate` JSONB snapshots.
 */
export function parseApprovalCertificateSnapshot(
  raw: unknown,
): { snapshot: ApprovalCertificateSnapshot | null; malformedSections: string[] } {
  const malformedSections: string[] = [];
  if (!isPlainRecord(raw)) {
    return { snapshot: null, malformedSections: ["snapshotRoot"] };
  }
  if (raw.schemaVersion !== 1) {
    return { snapshot: null, malformedSections: ["schemaVersion"] };
  }
  if (
    !isNonEmptyString(raw.certificateNumber) ||
    typeof raw.versionNumber !== "number" ||
    !Number.isInteger(raw.versionNumber) ||
    raw.versionNumber < 1 ||
    typeof raw.cycleNumber !== "number" ||
    !Number.isInteger(raw.cycleNumber) ||
    raw.cycleNumber < 1 ||
    (raw.domain !== "FUEL_REQUEST" && raw.domain !== "MAINTENANCE_REQUEST") ||
    !isApprovalMode(raw.approvalMode) ||
    !isNonEmptyString(raw.requestId) ||
    !isNonEmptyString(raw.workflowInstanceId) ||
    !isNonEmptyString(raw.workflowCycleId) ||
    !isNonEmptyString(raw.issuedAt)
  ) {
    return { snapshot: null, malformedSections: ["header"] };
  }

  if (
    !isPlainRecord(raw.organization) ||
    !isNonEmptyString(raw.organization.id) ||
    typeof raw.organization.name !== "string"
  ) {
    return { snapshot: null, malformedSections: ["organization"] };
  }

  if (
    !isPlainRecord(raw.issuedBy) ||
    !isNullableString(raw.issuedBy.id) ||
    !isNullableString(raw.issuedBy.name) ||
    !isNullableString(raw.issuedBy.note)
  ) {
    return { snapshot: null, malformedSections: ["issuedBy"] };
  }

  let approvedScope: Record<string, unknown> | null = null;
  if (raw.approvedScope === null || raw.approvedScope === undefined) {
    approvedScope = null;
  } else if (isPlainRecord(raw.approvedScope)) {
    approvedScope = raw.approvedScope;
  } else {
    malformedSections.push("approvedScope");
  }

  const approvalChain: ApprovalCertificateDecisionEntry[] = [];
  if (raw.approvalChain !== undefined) {
    if (!Array.isArray(raw.approvalChain)) {
      malformedSections.push("approvalChain");
    } else {
      let bad = false;
      for (const item of raw.approvalChain) {
        if (
          isPlainRecord(item) &&
          isNonEmptyString(item.decisionId) &&
          isNonEmptyString(item.stageInstanceId) &&
          typeof item.cycleNumber === "number" &&
          Number.isInteger(item.cycleNumber) &&
          typeof item.decisionType === "string" &&
          isNullableString(item.comment) &&
          isNonEmptyString(item.decidedAt) &&
          isNonEmptyString(item.approverId) &&
          isNullableString(item.approverName) &&
          isProvenance(item.approverNameProvenance) &&
          isNullableString(item.matchedRoleId) &&
          isNullableString(item.matchedRoleName) &&
          isProvenance(item.matchedRoleNameProvenance)
        ) {
          approvalChain.push({
            decisionId: item.decisionId,
            stageInstanceId: item.stageInstanceId,
            cycleNumber: item.cycleNumber,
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
          bad = true;
        }
      }
      if (bad) malformedSections.push("approvalChain");
    }
  }

  const ac = raw.amendmentContext;
  const amendmentContext: ApprovalCertificateSnapshot["amendmentContext"] =
    isPlainRecord(ac) &&
    typeof ac.isAmendment === "boolean" &&
    isNullableString(ac.previousCertificateNumber) &&
    isNullableString(ac.resubmissionComment)
      ? {
          isAmendment: ac.isAmendment,
          previousCertificateNumber: ac.previousCertificateNumber,
          resubmissionComment: ac.resubmissionComment,
        }
      : (() => {
          malformedSections.push("amendmentContext");
          return {
            isAmendment: raw.versionNumber > 1,
            previousCertificateNumber: null,
            resubmissionComment: null,
          };
        })();

  return {
    snapshot: {
      schemaVersion: 1,
      certificateNumber: raw.certificateNumber,
      versionNumber: raw.versionNumber,
      cycleNumber: raw.cycleNumber,
      domain: raw.domain,
      approvalMode: raw.approvalMode,
      organization: {
        id: raw.organization.id,
        name: raw.organization.name,
      },
      requestId: raw.requestId,
      workflowInstanceId: raw.workflowInstanceId,
      workflowCycleId: raw.workflowCycleId,
      issuedAt: raw.issuedAt,
      issuedBy: {
        id: raw.issuedBy.id,
        name: raw.issuedBy.name,
        note: raw.issuedBy.note,
      },
      approvedScope,
      approvalChain,
      amendmentContext,
    },
    malformedSections,
  };
}

export interface ApprovalCertificateAccessInput {
  userId: string;
  isSystemAdministrator: boolean;
  assignments: ReadonlyArray<ActiveAssignment>;
  domain: ApprovalCertificateDomain;
  hasDomainViewPermission: boolean;
  originalRequesterId: string | null;
}

/**
 * Authorization evaluator for viewing/printing an immutable Approval Certificate.
 * Never trusts `legacyRole`.
 */
export function canUserAccessApprovalCertificate(
  input: ApprovalCertificateAccessInput,
): boolean {
  if (input.isSystemAdministrator) return true;
  const isActiveOrgAdmin = input.assignments.some(
    (a) =>
      a.roleType === "BUILT_IN" &&
      (a.roleSlug === BUILT_IN_ROLES.ORG_ADMIN ||
        a.roleSlug === BUILT_IN_ROLES.VICE_ORG_ADMIN) &&
      a.scope.type === "ORGANIZATION",
  );
  if (isActiveOrgAdmin) return true;
  if (input.hasDomainViewPermission) return true;
  if (input.originalRequesterId && input.originalRequesterId === input.userId) {
    return true;
  }
  return false;
}

export interface IssueApprovalCertificateParams {
  tx: Prisma.TransactionClient;
  organizationId: string;
  domain: ApprovalCertificateDomain;
  requestId: string;
  workflowInstanceId: string;
  cycleNumber: number;
  issuedById: string | null;
  approvalMode: ApprovalCertificateMode;
  issuedAt: Date;
  issuerNote?: string | null;
}

/**
 * Issues an immutable, monotonically versioned `ApprovalCertificate` inside
 * the caller's final-approval transaction.
 *
 * - Locks the parent request row with PostgreSQL `FOR UPDATE` so concurrent
 *   certificate allocation cannot collide or double-increment versions.
 * - Idempotent per `(organizationId, workflowCycleId)`.
 * - Reads approved scope strictly from `ApprovalWorkflowCycle.requestSnapshot`
 *   and approver/role identities from `ApprovalDecision` snapshots.
 * - Never fabricates a human `issuedById` for auto-approved or zero-decision
 *   optional-stage-skipped approvals.
 */
export async function issueApprovalCertificateInTx(
  params: IssueApprovalCertificateParams,
) {
  const {
    tx,
    organizationId,
    domain,
    requestId,
    workflowInstanceId,
    cycleNumber,
    issuedById,
    approvalMode,
    issuedAt,
    issuerNote = null,
  } = params;

  const isFuel = domain === "FUEL_REQUEST";

  // 1. Lock parent request row (tenant-scoped) for concurrency-safe version allocation
  if (isFuel) {
    await tx.$executeRawUnsafe(
      `SELECT id FROM fuel_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      requestId,
      organizationId,
    );
  } else {
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      requestId,
      organizationId,
    );
  }

  // 2. Load authoritative workflow cycle (immutable approved-scope snapshot)
  const cycle = await tx.approvalWorkflowCycle.findFirst({
    where: {
      organizationId,
      instanceId: workflowInstanceId,
      cycleNumber,
    },
    select: {
      id: true,
      cycleNumber: true,
      resubmissionComment: true,
      requestSnapshot: true,
    },
  });

  if (!cycle) {
    throw new Error(
      `Approval workflow cycle #${cycleNumber} not found for instance ${workflowInstanceId}.`,
    );
  }

  // 3. Idempotency: return existing certificate if already issued for this cycle
  const existing = await tx.approvalCertificate.findUnique({
    where: {
      organizationId_workflowCycleId: {
        organizationId,
        workflowCycleId: cycle.id,
      },
    },
  });
  if (existing) {
    return existing;
  }

  // 4. Allocate next monotonic version independent of cycleNumber
  const previous = await tx.approvalCertificate.findFirst({
    where: {
      organizationId,
      domain,
      ...(isFuel ? { fuelRequestId: requestId } : { maintenanceRequestId: requestId }),
    },
    orderBy: { versionNumber: "desc" },
    select: {
      versionNumber: true,
      certificateNumber: true,
    },
  });

  const versionNumber = (previous?.versionNumber ?? 0) + 1;
  const certificateNumber = generateApprovalCertificateNumber({
    domain,
    requestId,
    versionNumber,
    issuedAt,
  });

  // 5. Load organization & issuer display name (if human issuer exists)
  const [org, issuerUser, decisions] = await Promise.all([
    tx.organization.findFirst({
      where: { id: organizationId },
      select: { id: true, name: true },
    }),
    issuedById
      ? tx.user.findFirst({
          where: { id: issuedById, organizationId },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : Promise.resolve(null),
    tx.approvalDecision.findMany({
      where: {
        organizationId,
        instanceId: workflowInstanceId,
        cycleNumber,
      },
      orderBy: [{ decidedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        stageInstanceId: true,
        cycleNumber: true,
        decisionType: true,
        comment: true,
        decidedAt: true,
        approverId: true,
        approverNameSnapshot: true,
        matchedRoleId: true,
        matchedRoleNameSnapshot: true,
        approver: {
          select: { firstName: true, lastName: true, email: true },
        },
        matchedRole: {
          select: { name: true },
        },
      },
    }),
  ]);

  const issuerName = issuerUser
    ? `${issuerUser.firstName} ${issuerUser.lastName}`.trim() || issuerUser.email
    : null;

  const approvedScope =
    cycle.requestSnapshot &&
    typeof cycle.requestSnapshot === "object" &&
    !Array.isArray(cycle.requestSnapshot)
      ? (cycle.requestSnapshot as Record<string, unknown>)
      : null;

  const approvalChain: ApprovalCertificateDecisionEntry[] = decisions.map((d) => {
    const fallbackApproverName =
      `${d.approver.firstName} ${d.approver.lastName}`.trim() || d.approver.email;
    return {
      decisionId: d.id,
      stageInstanceId: d.stageInstanceId,
      cycleNumber: d.cycleNumber,
      decisionType: d.decisionType,
      comment: d.comment,
      decidedAt: d.decidedAt.toISOString(),
      approverId: d.approverId,
      approverName: d.approverNameSnapshot ?? fallbackApproverName,
      approverNameProvenance: d.approverNameSnapshot
        ? "SNAPSHOT"
        : "CURRENT_RECORD_SUPPLEMENTAL",
      matchedRoleId: d.matchedRoleId,
      matchedRoleName: d.matchedRoleNameSnapshot ?? d.matchedRole?.name ?? null,
      matchedRoleNameProvenance: d.matchedRoleNameSnapshot
        ? "SNAPSHOT"
        : "CURRENT_RECORD_SUPPLEMENTAL",
    };
  });

  const snapshot = buildApprovalCertificateSnapshot({
    certificateNumber,
    versionNumber,
    cycleNumber,
    domain,
    approvalMode,
    organization: {
      id: organizationId,
      name: org?.name ?? "Organization",
    },
    requestId,
    workflowInstanceId,
    workflowCycleId: cycle.id,
    issuedAt: issuedAt.toISOString(),
    issuedBy: {
      id: issuedById,
      name: issuerName,
      note: issuerNote,
    },
    approvedScope,
    approvalChain,
    amendmentContext: {
      isAmendment: versionNumber > 1,
      previousCertificateNumber: previous?.certificateNumber ?? null,
      resubmissionComment: cycle.resubmissionComment,
    },
  });

  return tx.approvalCertificate.create({
    data: {
      organizationId,
      domain,
      fuelRequestId: isFuel ? requestId : null,
      maintenanceRequestId: isFuel ? null : requestId,
      workflowInstanceId,
      workflowCycleId: cycle.id,
      cycleNumber,
      versionNumber,
      certificateNumber,
      approvalMode,
      certificateSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      issuedById,
      issuedAt,
    },
  });
}

export async function getApprovalCertificatesForRequest(params: {
  organizationId: string;
  domain: ApprovalCertificateDomain;
  requestId: string;
}) {
  const isFuel = params.domain === "FUEL_REQUEST";
  return prisma.approvalCertificate.findMany({
    where: {
      organizationId: params.organizationId,
      domain: params.domain,
      ...(isFuel
        ? { fuelRequestId: params.requestId }
        : { maintenanceRequestId: params.requestId }),
    },
    orderBy: [{ versionNumber: "desc" }, { issuedAt: "desc" }],
    select: {
      id: true,
      certificateNumber: true,
      versionNumber: true,
      cycleNumber: true,
      approvalMode: true,
      issuedAt: true,
    },
  });
}

export async function getAuthorizedApprovalCertificateDetail(params: {
  organizationId: string;
  certificateId: string;
  userId: string;
  isSystemAdministrator: boolean;
  assignments: ReadonlyArray<ActiveAssignment>;
  hasFuelViewPermission: boolean;
  hasMaintenanceViewPermission: boolean;
}) {
  if (!isValidApprovalCertificateUuid(params.certificateId)) {
    return null;
  }

  const cert = await prisma.approvalCertificate.findFirst({
    where: {
      id: params.certificateId,
      organizationId: params.organizationId,
    },
    select: {
      id: true,
      organizationId: true,
      domain: true,
      fuelRequestId: true,
      maintenanceRequestId: true,
      cycleNumber: true,
      versionNumber: true,
      certificateNumber: true,
      approvalMode: true,
      certificateSnapshot: true,
      issuedAt: true,
      fuelRequest: {
        select: { id: true, requestedById: true },
      },
      maintenanceRequest: {
        select: { id: true, requestedById: true },
      },
    },
  });

  if (!cert) return null;

  const isFuel = cert.domain === "FUEL_REQUEST";
  const originalRequesterId = isFuel
    ? (cert.fuelRequest?.requestedById ?? null)
    : (cert.maintenanceRequest?.requestedById ?? null);

  const allowed = canUserAccessApprovalCertificate({
    userId: params.userId,
    isSystemAdministrator: params.isSystemAdministrator,
    assignments: params.assignments,
    domain: cert.domain,
    hasDomainViewPermission: isFuel
      ? params.hasFuelViewPermission
      : params.hasMaintenanceViewPermission,
    originalRequesterId,
  });

  if (!allowed) return null;

  const { snapshot, malformedSections } = parseApprovalCertificateSnapshot(
    cert.certificateSnapshot,
  );

  return { certificate: cert, snapshot, malformedSections };
}
