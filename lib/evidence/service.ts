import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma, type ExpenditureEvidenceCategory } from "@prisma/client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { prisma } from "@/lib/prisma";
import {
  ConflictError,
  NotFoundError,
  ServiceError,
  ValidationError,
} from "@/lib/driver-trip/types";
import { evaluateEvidenceVerifierEligibility } from "@/lib/operational-lifecycle/responsibilities";
import {
  ForbiddenError,
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";
import {
  FUEL_ALLOWED_EVIDENCE_CATEGORIES,
  MAINTENANCE_ALLOWED_EVIDENCE_CATEGORIES,
} from "./expenditure-lifecycle";

export interface EvidenceActor {
  userId: string;
  actorLabel: string;
}

interface UploadEvidenceInput {
  entityType: string; // "fuel_purchase_report" or "maintenance_cost_report"
  entityId: string;
  category?: ExpenditureEvidenceCategory;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

interface EvidenceRecord {
  id: string;
  entityType: string;
  entityId: string;
  category: ExpenditureEvidenceCategory;
  revisionId: string | null;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedById: string;
  uploadedAt: Date;
  url: string | null;
}

const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB

let supabaseClient: SupabaseClient | null = null;

function getSupabaseStorage(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new ServiceError(
      "Evidence file storage is not configured on the server.",
      500,
      "STORAGE_CONFIG_ERROR",
    );
  }
  supabaseClient = createClient(url, secretKey, {
    auth: { persistSession: false },
  });
  return supabaseClient;
}

function getBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET || "vi-fleet-files";
}

/**
 * Pure authorization evaluator for expenditure evidence uploads.
 *
 * Rules:
 * - Never authorizes uploads via EXPENDITURE_EVIDENCE_VIEW.
 * - Only the parent report's submitter may upload evidence to their own report.
 * - Parent report must be in SUBMITTED status with PENDING or RETURNED verificationStatus.
 */
export function evaluateEvidenceUploadAuthorization(params: {
  actorUserId: string;
  actorOrganizationId: string | null;
  targetOrganizationId: string;
  reportSubmittedById: string;
  reportStatus: string;
  reportVerificationStatus: string;
}): { allowed: true } | { allowed: false; reason: "FORBIDDEN_ORG" | "NOT_SUBMITTER" | "INVALID_STATE" } {
  if (
    !params.actorOrganizationId ||
    params.actorOrganizationId !== params.targetOrganizationId
  ) {
    return { allowed: false, reason: "FORBIDDEN_ORG" };
  }
  if (params.reportSubmittedById !== params.actorUserId) {
    return { allowed: false, reason: "NOT_SUBMITTER" };
  }
  const isDraft = params.reportStatus === "DRAFT";
  const isReturnedForCorrection =
    (params.reportStatus === "SUBMITTED" || params.reportStatus === "RETURNED") &&
    params.reportVerificationStatus === "RETURNED";
  if (!isDraft && !isReturnedForCorrection) {
    return { allowed: false, reason: "INVALID_STATE" };
  }
  return { allowed: true };
}

/**
 * Upload an evidence file to Supabase storage and create an ExpenditureEvidence record.
 *
 * Phase 3 authorization rules:
 * - Does NOT reuse EXPENDITURE_EVIDENCE_VIEW for uploads.
 * - Does NOT allow another user with generic report-create permission to upload to someone else's report.
 * - Parent report must exist in the actor's organization (not soft-deleted) and be editable
 *   (status SUBMITTED with verificationStatus PENDING or RETURNED).
 * - Only the authenticated parent report submitter may upload evidence.
 */
export async function uploadEvidence(
  organizationId: string,
  actor: EvidenceActor,
  input: UploadEvidenceInput,
): Promise<EvidenceRecord> {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ForbiddenError(
      "Organization context does not match the authenticated user.",
    );
  }
  if (actor.userId !== context.userId) {
    throw new ForbiddenError(
      "Actor identity does not match the authenticated user.",
    );
  }

  // Validate file type
  if (!ALLOWED_EVIDENCE_MIME_TYPES.has(input.mimeType)) {
    throw new ValidationError(
      `Unsupported evidence file type "${input.mimeType}". Allowed: JPEG, PNG, WEBP, PDF.`,
    );
  }

  // Validate file size
  if (input.buffer.byteLength === 0) {
    throw new ValidationError("Evidence file must not be empty.");
  }
  if (input.buffer.byteLength > MAX_EVIDENCE_BYTES) {
    throw new ValidationError("Evidence attachment must be 5 MB or smaller.");
  }

  // Validate the entity exists and belongs to the organization
  const validEntityTypes = ["fuel_purchase_report", "maintenance_cost_report"];
  if (!validEntityTypes.includes(input.entityType)) {
    throw new ValidationError(
      `Invalid entity type "${input.entityType}". Must be one of: ${validEntityTypes.join(", ")}.`,
    );
  }

  let entity: {
    id: string;
    organizationId: string;
    submittedById: string;
    status: string;
    verificationStatus: string;
  } | null = null;

  if (input.entityType === "fuel_purchase_report") {
    entity = await prisma.fuelPurchaseReport.findFirst({
      where: {
        id: input.entityId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        organizationId: true,
        submittedById: true,
        status: true,
        verificationStatus: true,
      },
    });
  } else if (input.entityType === "maintenance_cost_report") {
    entity = await prisma.maintenanceCostReport.findFirst({
      where: {
        id: input.entityId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        organizationId: true,
        submittedById: true,
        status: true,
        verificationStatus: true,
      },
    });
  }

  if (!entity) {
    throw new NotFoundError(
      `${input.entityType} not found or does not belong to your organization.`,
    );
  }

  const authDecision = evaluateEvidenceUploadAuthorization({
    actorUserId: context.userId,
    actorOrganizationId: context.organizationId,
    targetOrganizationId: organizationId,
    reportSubmittedById: entity.submittedById,
    reportStatus: entity.status,
    reportVerificationStatus: entity.verificationStatus,
  });

  if (!authDecision.allowed) {
    if (authDecision.reason === "INVALID_STATE") {
      throw new ValidationError(
        "Evidence can only be uploaded to reports that are awaiting verification or returned for correction.",
      );
    }
    throw new ForbiddenError(
      "Only the report submitter is authorized to upload evidence for this report.",
    );
  }

  // Validate category against report domain
  const category: ExpenditureEvidenceCategory = input.category ?? "RECEIPT";
  const allowedCategories =
    input.entityType === "fuel_purchase_report"
      ? FUEL_ALLOWED_EVIDENCE_CATEGORIES
      : MAINTENANCE_ALLOWED_EVIDENCE_CATEGORIES;
  if (!allowedCategories.has(category)) {
    throw new ValidationError(
      `Evidence category "${category}" is not allowed for ${input.entityType}.`,
    );
  }

  // Upload to Supabase storage
  const sanitized = input.fileName
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "_")
    .slice(0, 100);
  const ext = sanitized.split(".").pop() || "bin";
  const storageKey = `organizations/${organizationId}/expenditure-evidence/${randomUUID()}.${ext}`;

  const supabase = getSupabaseStorage();
  const bucket = getBucketName();

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storageKey, input.buffer, {
      contentType: input.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new ServiceError(
      `Failed to upload evidence attachment: ${uploadError.message}`,
      502,
      "STORAGE_UPLOAD_ERROR",
    );
  }

  // Create evidence record; clean up orphaned storage blob if DB insert fails
  let evidence;
  try {
    evidence = await prisma.expenditureEvidence.create({
      data: {
        organizationId,
        entityType: input.entityType,
        entityId: input.entityId,
        category,
        revisionId: null,
        storageKey,
        fileName: input.fileName.slice(0, 255),
        mimeType: input.mimeType,
        sizeBytes: input.buffer.byteLength,
        uploadedById: actor.userId,
      },
    });
  } catch (dbErr) {
    await supabase.storage.from(bucket).remove([storageKey]).catch(() => {});
    throw dbErr;
  }

  // Generate a signed URL for immediate access
  const url = await getEvidenceSignedUrl(organizationId, evidence.id, 900);

  return {
    id: evidence.id,
    entityType: evidence.entityType,
    entityId: evidence.entityId,
    category: evidence.category,
    revisionId: evidence.revisionId,
    storageKey: evidence.storageKey,
    fileName: evidence.fileName,
    mimeType: evidence.mimeType,
    sizeBytes: evidence.sizeBytes,
    uploadedById: evidence.uploadedById,
    uploadedAt: evidence.uploadedAt,
    url,
  };
}

async function findLatestWorkflowInstanceId(
  organizationId: string,
  entityType: "FUEL_REQUEST" | "MAINTENANCE_REQUEST",
  entityId: string,
): Promise<string | null> {
  const wf = await prisma.approvalWorkflowInstance.findFirst({
    where: {
      organizationId,
      entityType,
      entityId,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return wf?.id ?? null;
}

async function resolveReportAuthContext(
  organizationId: string,
  entityType: string,
  entityId: string,
): Promise<{
  domain: "FUEL" | "MAINTENANCE";
  parentSubmitterId: string;
  originalRequesterId: string;
  parentStatus: string;
  workflowInstanceId: string | null;
} | null> {
  if (entityType === "fuel_purchase_report") {
    const parent = await prisma.fuelPurchaseReport.findFirst({
      where: { id: entityId, organizationId, deletedAt: null },
      select: {
        submittedById: true,
        status: true,
        fuelRequest: {
          select: { id: true, requestedById: true },
        },
      },
    });
    if (!parent) return null;
    const workflowInstanceId = await findLatestWorkflowInstanceId(
      organizationId,
      "FUEL_REQUEST",
      parent.fuelRequest.id,
    );
    return {
      domain: "FUEL",
      parentSubmitterId: parent.submittedById,
      originalRequesterId: parent.fuelRequest.requestedById,
      parentStatus: parent.status,
      workflowInstanceId,
    };
  }

  if (entityType === "maintenance_cost_report") {
    const parent = await prisma.maintenanceCostReport.findFirst({
      where: { id: entityId, organizationId, deletedAt: null },
      select: {
        submittedById: true,
        status: true,
        maintenanceRequest: {
          select: { id: true, requestedById: true },
        },
      },
    });
    if (!parent) return null;
    const workflowInstanceId = await findLatestWorkflowInstanceId(
      organizationId,
      "MAINTENANCE_REQUEST",
      parent.maintenanceRequest.id,
    );
    return {
      domain: "MAINTENANCE",
      parentSubmitterId: parent.submittedById,
      originalRequesterId: parent.maintenanceRequest.requestedById,
      parentStatus: parent.status,
      workflowInstanceId,
    };
  }

  return null;
}

/**
 * Generate a signed URL for downloading an evidence file.
 * Enforces organization isolation and authorizes either EXPENDITURE_EVIDENCE_VIEW,
 * the parent report submitter / uploader, or an eligible evidence verifier (only
 * for attachments bound to a non-draft submitted revision, honoring the immutable
 * workflow-instance verifier-role snapshot).
 */
export async function getEvidenceSignedUrl(
  organizationId: string,
  evidenceId: string,
  expiresInSeconds = 900,
): Promise<string | null> {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ForbiddenError(
      "Organization context does not match the authenticated user.",
    );
  }

  const evidence = await prisma.expenditureEvidence.findFirst({
    where: {
      id: evidenceId,
      organizationId,
    },
    select: {
      storageKey: true,
      fileName: true,
      mimeType: true,
      entityType: true,
      entityId: true,
      revisionId: true,
      uploadedById: true,
    },
  });

  if (!evidence || !evidence.storageKey) {
    return null;
  }

  const canViewAll = context.hasPermission(
    PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW,
    { organizationId },
  );

  if (evidence.uploadedById !== context.userId) {
    const reportCtx = await resolveReportAuthContext(
      organizationId,
      evidence.entityType,
      evidence.entityId,
    );

    if (!reportCtx || reportCtx.parentSubmitterId !== context.userId) {
      // Never expose another requester's DRAFT attachments, even to EXPENDITURE_EVIDENCE_VIEW!
      if (reportCtx && reportCtx.parentStatus === "DRAFT") {
        throw new ForbiddenError(
          "Draft evidence attachments are private to the submitter.",
        );
      }

      if (!canViewAll) {
        // Allow eligible verifier to read attachments of a submitted revision ONLY (never drafts!)
        let verifierAllowed = false;
        if (reportCtx && evidence.revisionId) {
          const check = await evaluateEvidenceVerifierEligibility({
            organizationId,
            userId: context.userId,
            userOrganizationId: context.organizationId,
            domain: reportCtx.domain,
            submittedById: reportCtx.parentSubmitterId,
            originalRequesterId: reportCtx.originalRequesterId,
            workflowInstanceId: reportCtx.workflowInstanceId,
          });
          verifierAllowed = check.allowed;
        }

        if (!verifierAllowed) {
          // F2: Allow an actual distribution recipient of an immutable verification
          // report to download evidence referenced by THAT EXACT report's accepted
          // revision snapshot (never drafts, never unrelated revisions/reports).
          let recipientAllowed = false;
          if (evidence.revisionId) {
            const recipientReport =
              await prisma.expenditureVerificationReport.findFirst({
                where: {
                  organizationId,
                  revisionId: evidence.revisionId,
                  distributions: {
                    some: {
                      organizationId,
                      recipientUserId: context.userId,
                    },
                  },
                },
                select: { id: true, reportSnapshot: true },
              });
            if (recipientReport) {
              const snap = recipientReport.reportSnapshot;
              const rev =
                snap && typeof snap === "object" && !Array.isArray(snap)
                  ? (snap as Record<string, unknown>).acceptedRevision
                  : null;
              const revObj =
                rev && typeof rev === "object" && !Array.isArray(rev)
                  ? (rev as Record<string, unknown>)
                  : null;
              const evList =
                revObj && Array.isArray(revObj.evidence) ? revObj.evidence : [];
              recipientAllowed =
                revObj?.revisionId === evidence.revisionId &&
                evList.some(
                  (item) =>
                    item &&
                    typeof item === "object" &&
                    !Array.isArray(item) &&
                    (item as Record<string, unknown>).id === evidenceId,
                );
            }
          }

          if (!recipientAllowed) {
            throw new ForbiddenError(
              "You do not have permission to view this evidence attachment.",
            );
          }
        }
      }
    }
  }

  const supabase = getSupabaseStorage();
  const bucket = getBucketName();

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(evidence.storageKey, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new ServiceError(
      "Failed to generate evidence download URL.",
      502,
      "STORAGE_URL_ERROR",
    );
  }

  return data.signedUrl;
}

/**
 * List evidence records for a given entity (fuel purchase report or maintenance cost report).
 * Enforces organization isolation.
 */
export async function listEvidenceForEntity(
  organizationId: string,
  entityType: string,
  entityId: string,
): Promise<
  Array<{
    id: string;
    entityType: string;
    entityId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedById: string;
    uploadedAt: Date;
    url: string | null;
  }>
> {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ForbiddenError(
      "Organization context does not match the authenticated user.",
    );
  }

  const canViewAll = context.hasPermission(
    PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW,
    { organizationId },
  );

  let restrictToSubmittedRevisions = false;
  const reportCtx = await resolveReportAuthContext(
    organizationId,
    entityType,
    entityId,
  );

  if (!reportCtx) {
    if (!canViewAll) {
      throw new ForbiddenError(
        "You do not have permission to list evidence for this report.",
      );
    }
  } else if (reportCtx.parentSubmitterId !== context.userId) {
    // Draft attachments are ALWAYS private to the original requester — even broad
    // EXPENDITURE_EVIDENCE_VIEW must never expose another user's draft attachments.
    if (reportCtx.parentStatus === "DRAFT") {
      throw new ForbiddenError(
        "Draft evidence attachments are private to the submitter.",
      );
    }

    if (canViewAll) {
      // Legacy submitted reports (revisionId IS NULL) remain viewable to broad view permission,
      // while revision-managed reports expose submitted revision attachments only.
      restrictToSubmittedRevisions = false;
    } else {
      const verifierCheck = await evaluateEvidenceVerifierEligibility({
        organizationId,
        userId: context.userId,
        userOrganizationId: context.organizationId,
        domain: reportCtx.domain,
        submittedById: reportCtx.parentSubmitterId,
        originalRequesterId: reportCtx.originalRequesterId,
        workflowInstanceId: reportCtx.workflowInstanceId,
      });

      if (!verifierCheck.allowed) {
        throw new ForbiddenError(
          "You do not have permission to list evidence for this report.",
        );
      }
      restrictToSubmittedRevisions = true;
    }
  }

  const evidence = await prisma.expenditureEvidence.findMany({
    where: {
      organizationId,
      entityType,
      entityId,
      ...(restrictToSubmittedRevisions ? { revisionId: { not: null } } : {}),
    },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      entityType: true,
      entityId: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      uploadedById: true,
      uploadedAt: true,
    },
  });

  const results = [];
  for (const e of evidence) {
    const url = await getEvidenceSignedUrl(organizationId, e.id, 900);
    results.push({
      id: e.id,
      entityType: e.entityType,
      entityId: e.entityId,
      fileName: e.fileName,
      mimeType: e.mimeType,
      sizeBytes: e.sizeBytes,
      uploadedById: e.uploadedById,
      uploadedAt: e.uploadedAt,
      url,
    });
  }

  return results;
}

/**
 * Performs an atomic, organization-scoped conditional delete requiring
 * `revisionId: null`. Zero-row outcomes and immutability trigger rejections
 * (SQLSTATE 23514) are mapped to controlled `ConflictError` responses without
 * exposing raw database error details.
 */
export async function deleteUnboundEvidenceAtomically(
  organizationId: string,
  evidenceId: string,
): Promise<void> {
  let result: Prisma.BatchPayload;
  try {
    result = await prisma.expenditureEvidence.deleteMany({
      where: {
        id: evidenceId,
        organizationId,
        revisionId: null,
      },
    });
  } catch (err) {
    const code =
      err instanceof Prisma.PrismaClientKnownRequestError
        ? String((err.meta as { code?: unknown } | undefined)?.code ?? err.code)
        : "";
    const msg = err instanceof Error ? err.message : "";
    if (
      code === "23514" ||
      msg.includes("23514") ||
      msg.toLowerCase().includes("immutable")
    ) {
      throw new ConflictError(
        "Submitted revision attachments are immutable and cannot be removed.",
      );
    }
    throw err;
  }

  if (result.count === 0) {
    throw new ConflictError(
      "Evidence attachment was already submitted or removed and cannot be deleted.",
    );
  }
}

/**
 * Deletes an UNBOUND draft attachment belonging to the authenticated submitter.
 * Submitted revision attachments (`revisionId IS NOT NULL`) can never be deleted.
 */
export async function deleteDraftEvidence(
  organizationId: string,
  evidenceId: string,
): Promise<void> {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ForbiddenError(
      "Organization context does not match the authenticated user.",
    );
  }

  const evidence = await prisma.expenditureEvidence.findFirst({
    where: { id: evidenceId, organizationId },
    select: {
      id: true,
      entityType: true,
      entityId: true,
      revisionId: true,
      storageKey: true,
      uploadedById: true,
    },
  });

  if (!evidence) {
    throw new NotFoundError("Evidence attachment not found.");
  }

  if (evidence.revisionId !== null) {
    throw new ValidationError(
      "Submitted revision attachments are immutable and cannot be removed.",
    );
  }

  const reportCtx = await resolveReportAuthContext(
    organizationId,
    evidence.entityType,
    evidence.entityId,
  );
  if (
    !reportCtx ||
    (reportCtx.parentSubmitterId !== context.userId &&
      evidence.uploadedById !== context.userId)
  ) {
    throw new ForbiddenError(
      "Only the report submitter may remove draft evidence attachments.",
    );
  }

  if (reportCtx.parentStatus !== "DRAFT" && reportCtx.parentStatus !== "RETURNED") {
    throw new ValidationError(
      "Draft attachments can only be removed while the report is a draft or returned for correction.",
    );
  }

  await deleteUnboundEvidenceAtomically(organizationId, evidence.id);

  if (evidence.storageKey) {
    const supabase = getSupabaseStorage();
    const bucket = getBucketName();
    await supabase.storage
      .from(bucket)
      .remove([evidence.storageKey])
      .catch(() => {});
  }
}
