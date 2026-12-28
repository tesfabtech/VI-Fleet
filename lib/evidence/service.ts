import "server-only";

import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { prisma } from "@/lib/prisma";
import {
  NotFoundError,
  ServiceError,
  ValidationError,
} from "@/lib/driver-trip/types";
import {
  ForbiddenError,
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";

export interface EvidenceActor {
  userId: string;
  actorLabel: string;
}

interface UploadEvidenceInput {
  entityType: string; // "fuel_purchase_report" or "maintenance_cost_report"
  entityId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

interface EvidenceRecord {
  id: string;
  entityType: string;
  entityId: string;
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
  if (
    params.reportStatus !== "SUBMITTED" ||
    !["PENDING", "RETURNED"].includes(params.reportVerificationStatus)
  ) {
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

  // Create evidence record
  const evidence = await prisma.expenditureEvidence.create({
    data: {
      organizationId,
      entityType: input.entityType,
      entityId: input.entityId,
      storageKey,
      fileName: input.fileName.slice(0, 255),
      mimeType: input.mimeType,
      sizeBytes: input.buffer.byteLength,
      uploadedById: actor.userId,
    },
  });

  // Generate a signed URL for immediate access
  const url = await getEvidenceSignedUrl(organizationId, evidence.id, 900);

  return {
    id: evidence.id,
    entityType: evidence.entityType,
    entityId: evidence.entityId,
    storageKey: evidence.storageKey,
    fileName: evidence.fileName,
    mimeType: evidence.mimeType,
    sizeBytes: evidence.sizeBytes,
    uploadedById: evidence.uploadedById,
    uploadedAt: evidence.uploadedAt,
    url,
  };
}

/**
 * Generate a signed URL for downloading an evidence file.
 * Enforces organization isolation and authorizes either EXPENDITURE_EVIDENCE_VIEW
 * or the parent report submitter / uploader.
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

  if (!canViewAll && evidence.uploadedById !== context.userId) {
    let parentSubmitterId: string | null = null;
    if (evidence.entityType === "fuel_purchase_report") {
      const parent = await prisma.fuelPurchaseReport.findFirst({
        where: { id: evidence.entityId, organizationId, deletedAt: null },
        select: { submittedById: true },
      });
      parentSubmitterId = parent?.submittedById ?? null;
    } else if (evidence.entityType === "maintenance_cost_report") {
      const parent = await prisma.maintenanceCostReport.findFirst({
        where: { id: evidence.entityId, organizationId, deletedAt: null },
        select: { submittedById: true },
      });
      parentSubmitterId = parent?.submittedById ?? null;
    }

    if (parentSubmitterId !== context.userId) {
      throw new ForbiddenError(
        "You do not have permission to view this evidence attachment.",
      );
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

  if (!canViewAll) {
    let parentSubmitterId: string | null = null;
    if (entityType === "fuel_purchase_report") {
      const parent = await prisma.fuelPurchaseReport.findFirst({
        where: { id: entityId, organizationId, deletedAt: null },
        select: { submittedById: true },
      });
      parentSubmitterId = parent?.submittedById ?? null;
    } else if (entityType === "maintenance_cost_report") {
      const parent = await prisma.maintenanceCostReport.findFirst({
        where: { id: entityId, organizationId, deletedAt: null },
        select: { submittedById: true },
      });
      parentSubmitterId = parent?.submittedById ?? null;
    }

    if (parentSubmitterId !== context.userId) {
      throw new ForbiddenError(
        "You do not have permission to list evidence for this report.",
      );
    }
  }

  const evidence = await prisma.expenditureEvidence.findMany({
    where: {
      organizationId,
      entityType,
      entityId,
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
