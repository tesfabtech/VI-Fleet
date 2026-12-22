import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  ValidationError,
  ForbiddenError,
  NotFoundError,
  ServiceError,
  type AuthContext,
  type EvidenceUploadParams,
  TRANSPORT_MANAGERS,
  validateEvidenceUploadInput,
} from "./types";
import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/rbac";
import {
  persistTripEvidenceWithCleanup,
  uploadEvidenceObjectWithRetry,
} from "./evidence-upload-retry";

let supabaseInstance: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient {
  if (supabaseInstance) return supabaseInstance;

  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new ServiceError(
      "Supabase storage credentials are not configured on the server.",
      500,
      "STORAGE_CONFIG_ERROR",
    );
  }

  supabaseInstance = createClient(url, secretKey, {
    auth: { persistSession: false },
  });
  return supabaseInstance;
}

export function getBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET || "vi-fleet-files";
}

export async function uploadTripEvidence(
  params: EvidenceUploadParams,
  authContext: AuthContext,
) {
  const { tripId, evidenceType, fileName, mimeType, fileBuffer, odometerReading } = params;

  // 1. Validation
  validateEvidenceUploadInput({
    mimeType,
    byteLength: fileBuffer.byteLength,
  });

  // 2. Validate Trip and Authorization
  const trip = await prisma.trip.findFirst({
    where: {
      id: tripId,
      organizationId: authContext.organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      driverId: true,
      status: true,
      transportationRequest: { select: { departmentId: true } },
    },
  });

  if (!trip) {
    throw new NotFoundError("Trip not found or does not belong to your organization.");
  }

  const isAssignedDriver =
    Boolean(authContext.driver?.id && authContext.driver.id === trip.driverId);
  const isManager = authContext.rbacContext
    ? authContext.rbacContext.isSystemAdministrator ||
      authContext.rbacContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH, {
        organizationId: authContext.organizationId,
        departmentId: trip.transportationRequest.departmentId,
      }) ||
      authContext.rbacContext.hasPermission(PERMISSIONS.TRIPS_VIEW, {
        organizationId: authContext.organizationId,
        departmentId: trip.transportationRequest.departmentId,
      })
    : authContext.permissions?.has(PERMISSIONS.TRIPS_DISPATCH) ||
      authContext.permissions?.has(PERMISSIONS.TRIPS_VIEW) ||
      TRANSPORT_MANAGERS.includes(authContext.role);

  if (!isAssignedDriver && !isManager) {
    throw new ForbiddenError("Only the assigned driver or a transport manager can upload evidence for this trip.");
  }

  // 3. Generate secure scoped storage key
  const sanitizedName = fileName
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "_")
    .slice(0, 100);
  const fileExt = sanitizedName.split(".").pop() || "jpg";
  const uniqueId = randomUUID();
  const storageKey = `organizations/${authContext.organizationId}/trips/${tripId}/evidence/${uniqueId}.${fileExt}`;

  // 4. Upload to private Supabase Storage bucket (bounded retries reusing the same key)
  const supabase = getSupabaseClient();
  const bucket = getBucketName();

  const uploadResult = await uploadEvidenceObjectWithRetry({
    storageKey,
    fileSizeBytes: fileBuffer.byteLength,
    mimeType,
    uploadAttempt: (key) =>
      supabase.storage.from(bucket).upload(key, fileBuffer, {
        contentType: mimeType,
        upsert: false,
      }),
    inspectExistingObject: async (key) => {
      const { data, error } = await supabase.storage.from(bucket).info(key);
      return {
        data: data
          ? {
              size: data.size ?? null,
              contentType: data.contentType ?? null,
            }
          : null,
        error,
      };
    },
  });

  // 5. Save metadata in TripEvidence (guarding against duplicate DB rows & cleaning up on failure)
  return persistTripEvidenceWithCleanup({
    storageKey: uploadResult.storageKey,
    recoveredFromDuplicate: uploadResult.recoveredFromDuplicate,
    findExistingRecord: (key) =>
      prisma.tripEvidence.findFirst({
        where: {
          organizationId: authContext.organizationId,
          tripId,
          storageKey: key,
        },
      }),
    createRecord: () =>
      prisma.tripEvidence.create({
        data: {
          organizationId: authContext.organizationId,
          tripId,
          uploadedById: authContext.userId,
          evidenceType,
          storageKey: uploadResult.storageKey,
          originalFileName: fileName.slice(0, 255),
          mimeType,
          fileSizeBytes: fileBuffer.byteLength,
          odometerReading:
            odometerReading !== null && odometerReading !== undefined
              ? new Prisma.Decimal(odometerReading)
              : null,
        },
      }),
    removeObject: async (key) => {
      await supabase.storage.from(bucket).remove([key]);
    },
  });
}

export async function getEvidenceSignedUrl(
  tripId: string,
  evidenceId: string,
  authContext: AuthContext,
  expiresInSeconds = 900, // 15 minutes
): Promise<{ url: string; evidence: { id: string; evidenceType: string; originalFileName: string | null } }> {
  const evidence = await prisma.tripEvidence.findFirst({
    where: {
      id: evidenceId,
      tripId,
      organizationId: authContext.organizationId,
    },
    include: {
      trip: {
        select: {
          driverId: true,
          transportationRequest: { select: { departmentId: true } },
        },
      },
    },
  });

  if (!evidence) {
    throw new NotFoundError("Evidence record not found.");
  }

  const isAssignedDriver =
    Boolean(authContext.driver?.id && authContext.driver.id === evidence.trip.driverId);
  const isManager = authContext.rbacContext
    ? authContext.rbacContext.isSystemAdministrator ||
      authContext.rbacContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH, {
        organizationId: authContext.organizationId,
        departmentId: evidence.trip.transportationRequest.departmentId,
      }) ||
      authContext.rbacContext.hasPermission(PERMISSIONS.TRIPS_VIEW, {
        organizationId: authContext.organizationId,
        departmentId: evidence.trip.transportationRequest.departmentId,
      })
    : authContext.permissions?.has(PERMISSIONS.TRIPS_DISPATCH) ||
      authContext.permissions?.has(PERMISSIONS.TRIPS_VIEW) ||
      TRANSPORT_MANAGERS.includes(authContext.role);

  if (!isAssignedDriver && !isManager) {
    throw new ForbiddenError("You are not authorized to view evidence for this trip.");
  }

  const supabase = getSupabaseClient();
  const bucket = getBucketName();

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(evidence.storageKey, expiresInSeconds);

  if (error || !data?.signedUrl) {
    console.error("Failed to generate signed URL:", error);
    throw new ServiceError("Failed to generate secure image viewing URL.", 502, "STORAGE_URL_ERROR");
  }

  return {
    url: data.signedUrl,
    evidence: {
      id: evidence.id,
      evidenceType: evidence.evidenceType,
      originalFileName: evidence.originalFileName,
    },
  };
}
