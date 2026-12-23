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
  PERMISSIONS,
  requirePermission,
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
 * Upload an evidence file to Supabase storage and create an ExpenditureEvidence record.
 * Enforces organization isolation - the entity must belong to the user's organization.
 */
export async function uploadEvidence(
  organizationId: string,
  actor: EvidenceActor,
  input: UploadEvidenceInput,
): Promise<EvidenceRecord> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW, {
    organizationId,
  });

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

  let entity: { id: string; organizationId: string } | null = null;

  if (input.entityType === "fuel_purchase_report") {
    entity = await prisma.fuelPurchaseReport.findFirst({
      where: {
        id: input.entityId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, organizationId: true },
    });
  } else if (input.entityType === "maintenance_cost_report") {
    entity = await prisma.maintenanceCostReport.findFirst({
      where: {
        id: input.entityId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, organizationId: true },
    });
  }

  if (!entity) {
    throw new NotFoundError(
      `${input.entityType} not found or does not belong to your organization.`,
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
 * Enforces organization isolation.
 */
export async function getEvidenceSignedUrl(
  organizationId: string,
  evidenceId: string,
  expiresInSeconds = 900,
): Promise<string | null> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW, {
    organizationId,
  });

  const evidence = await prisma.expenditureEvidence.findFirst({
    where: {
      id: evidenceId,
      organizationId,
    },
    select: { storageKey: true, fileName: true, mimeType: true },
  });

  if (!evidence || !evidence.storageKey) {
    return null;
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
  context.requirePermission(PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW, {
    organizationId,
  });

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
