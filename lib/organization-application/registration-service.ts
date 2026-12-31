import type {
  OrganizationApplicationStatus,
  OrganizationType,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import {
  computeOfficialDocumentSha256,
  deleteOfficialDocument,
  DocumentValidationError,
  downloadOfficialDocumentHash,
  uploadOfficialDocument,
} from "./document-service";
import { generateApplicationNumber } from "./reference-number";
import { verifyResubmitToken } from "./resubmit-cookie";

export interface RejectedApplicationPrefillDTO {
  previousApplicationNumber: string;
  rejectionReason: string | null;
  organizationName: string;
  organizationType: OrganizationType | null;
  website: string | null;
  description: string | null;
  contactEmail: string;
  phone: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  streetAddress: string | null;
  estimatedFleetSize: string | null;
  departmentCount: number | null;
}

export const MAX_APPLICATION_NUMBER_RETRIES = 5;

export interface ValidatedApplicationSubmissionInput {
  organizationName: string;
  organizationType: OrganizationType;
  contactEmail: string;
  phone: string;
  website: string | null;
  country: string;
  region: string;
  city: string;
  streetAddress: string | null;
  estimatedFleetSize: string;
  departmentCount: number | null;
  description: string | null;
  documentFileName: string;
  documentBuffer: Buffer;
  documentMimeType?: string;
  previousApplicationId?: string | null;
}

export const UNCHANGED_RESUBMISSION_ERROR =
  "No changes were detected compared to your rejected application. Please update the relevant details or upload a corrected official document before resubmitting.";

export const RESUBMISSION_EMAIL_MISMATCH_ERROR =
  "When resubmitting, you must use the same contact email as the rejected application. To use a different email address, please start a new application.";

export interface UploadedDocumentMetadata {
  storageKey: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  fileHash?: string;
}

export interface ResubmissionSourceSnapshot {
  id: string;
  status: OrganizationApplicationStatus;
  resubmittedAs: { id: string } | null;
  organizationName: string;
  organizationType: OrganizationType | null;
  website: string | null;
  description: string | null;
  contactEmail: string;
  phone: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  streetAddress: string | null;
  estimatedFleetSize: string | null;
  departmentCount: number | null;
  officialDocumentHash: string | null;
  officialDocumentKey: string | null;
}

export interface ApplicationSubmissionDependencies {
  findExistingActiveByEmail: (contactEmail: string) => Promise<{ id: string } | null>;
  findResubmissionSource?: (
    applicationId: string,
  ) => Promise<ResubmissionSourceSnapshot | null>;
  resolveLegacyDocumentHash?: (storageKey: string) => Promise<string | null>;
  uploadDocument: (params: {
    applicationId: string;
    fileName: string;
    fileBuffer: Buffer;
    clientMimeType?: string;
  }) => Promise<UploadedDocumentMetadata>;
  deleteDocument: (storageKey: string) => Promise<void>;
  createApplicationRecord: (data: {
    id: string;
    applicationNumber: string;
    previousApplicationId?: string | null;
    organizationName: string;
    organizationType: OrganizationType;
    contactEmail: string;
    phone: string;
    website: string | null;
    country: string;
    region: string;
    city: string;
    streetAddress: string | null;
    estimatedFleetSize: string;
    departmentCount: number | null;
    description: string | null;
    officialDocumentKey: string;
    officialDocumentFileName: string;
    officialDocumentMimeType: string;
    officialDocumentSize: number;
    officialDocumentHash: string;
  }) => Promise<{ id: string; applicationNumber: string; organizationName: string; contactEmail: string }>;
  generateReferenceNumber: () => string;
  allocateApplicationId: () => string;
}

export type ApplicationSubmissionResult =
  | {
      ok: true;
      applicationId: string;
      applicationNumber: string;
      organizationName: string;
      contactEmail: string;
    }
  | {
      ok: false;
      reason:
        | "DUPLICATE_PENDING"
        | "ALREADY_RESUBMITTED"
        | "RESUBMISSION_EMAIL_MISMATCH"
        | "UNCHANGED_RESUBMISSION"
        | "DOCUMENT_VALIDATION"
        | "UPLOAD_FAILED"
        | "DB_FAILED";
      message: string;
    };

function matchesPrismaConstraintField(
  error: unknown,
  candidates: string[],
): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as {
    code?: unknown;
    message?: unknown;
    meta?: {
      target?: unknown;
      driverAdapterError?: {
        cause?: {
          constraint?: {
            fields?: unknown;
          };
        };
      };
    };
  };

  if (err.code !== "P2002") return false;

  const matchesField = (value: unknown): boolean => {
    const s = String(value);
    return candidates.some((c) => s.includes(c));
  };

  const target = err.meta?.target;
  if (Array.isArray(target) && target.some(matchesField)) {
    return true;
  }
  if (typeof target === "string" && matchesField(target)) {
    return true;
  }

  const adapterFields = err.meta?.driverAdapterError?.cause?.constraint?.fields;
  if (Array.isArray(adapterFields) && adapterFields.some(matchesField)) {
    return true;
  }

  if (typeof err.message === "string" && matchesField(err.message)) {
    return true;
  }

  return false;
}

export function isApplicationNumberUniqueCollision(error: unknown): boolean {
  return matchesPrismaConstraintField(error, [
    "application_number",
    "applicationNumber",
  ]);
}

export function isPreviousApplicationUniqueCollision(error: unknown): boolean {
  return matchesPrismaConstraintField(error, [
    "previous_application_id",
    "previousApplicationId",
  ]);
}

export function isActiveEmailUniqueCollision(error: unknown): boolean {
  return matchesPrismaConstraintField(error, [
    "org_apps_active_email_unique_idx",
    "contact_email",
    "contactEmail",
  ]);
}

function normalizeOptionalField(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function haveSameNormalizedApplicationFields(
  input: ValidatedApplicationSubmissionInput,
  previous: ResubmissionSourceSnapshot,
): boolean {
  return (
    input.organizationName.trim() === previous.organizationName.trim() &&
    input.organizationType === previous.organizationType &&
    normalizeOptionalField(input.website) ===
      normalizeOptionalField(previous.website) &&
    normalizeOptionalField(input.description) ===
      normalizeOptionalField(previous.description) &&
    input.contactEmail.trim().toLowerCase() ===
      previous.contactEmail.trim().toLowerCase() &&
    input.phone.trim() === normalizeOptionalField(previous.phone) &&
    input.country.trim() === normalizeOptionalField(previous.country) &&
    input.region.trim() === normalizeOptionalField(previous.region) &&
    input.city.trim() === normalizeOptionalField(previous.city) &&
    normalizeOptionalField(input.streetAddress) ===
      normalizeOptionalField(previous.streetAddress) &&
    input.estimatedFleetSize.trim() ===
      normalizeOptionalField(previous.estimatedFleetSize) &&
    (input.departmentCount ?? null) === (previous.departmentCount ?? null)
  );
}

export async function createDefaultSubmissionDependencies(): Promise<ApplicationSubmissionDependencies> {
  const { prisma } = await import("@/lib/prisma");

  return {
    findExistingActiveByEmail: (contactEmail: string) =>
      prisma.organizationApplication.findFirst({
        where: {
          contactEmail: {
            equals: contactEmail,
            mode: "insensitive",
          },
          status: { in: ["PENDING", "UNDER_REVIEW"] },
        },
        select: { id: true },
      }),
    findResubmissionSource: (applicationId: string) =>
      prisma.organizationApplication.findUnique({
        where: { id: applicationId },
        select: {
          id: true,
          status: true,
          resubmittedAs: { select: { id: true } },
          organizationName: true,
          organizationType: true,
          website: true,
          description: true,
          contactEmail: true,
          phone: true,
          country: true,
          region: true,
          city: true,
          streetAddress: true,
          estimatedFleetSize: true,
          departmentCount: true,
          officialDocumentHash: true,
          officialDocumentKey: true,
        },
      }),
    resolveLegacyDocumentHash: downloadOfficialDocumentHash,
    uploadDocument: uploadOfficialDocument,
    deleteDocument: deleteOfficialDocument,
    createApplicationRecord: (data) =>
      prisma.organizationApplication.create({
        data: {
          id: data.id,
          applicationNumber: data.applicationNumber,
          previousApplicationId: data.previousApplicationId ?? null,
          organizationName: data.organizationName,
          organizationType: data.organizationType,
          contactEmail: data.contactEmail,
          phone: data.phone,
          website: data.website,
          country: data.country,
          region: data.region,
          city: data.city,
          streetAddress: data.streetAddress,
          estimatedFleetSize: data.estimatedFleetSize,
          departmentCount: data.departmentCount,
          description: data.description,
          officialDocumentKey: data.officialDocumentKey,
          officialDocumentFileName: data.officialDocumentFileName,
          officialDocumentMimeType: data.officialDocumentMimeType,
          officialDocumentSize: data.officialDocumentSize,
          officialDocumentHash: data.officialDocumentHash,
          status: "PENDING",
          paymentStatus: "NOT_REQUIRED",
        },
        select: {
          id: true,
          applicationNumber: true,
          organizationName: true,
          contactEmail: true,
        },
      }),
    generateReferenceNumber: () => generateApplicationNumber(),
    allocateApplicationId: () => randomUUID(),
  };
}

export async function submitOrganizationApplicationCore(
  input: ValidatedApplicationSubmissionInput,
  deps: ApplicationSubmissionDependencies,
): Promise<ApplicationSubmissionResult> {
  const normalizedEmail = input.contactEmail.trim().toLowerCase();
  const newDocumentHash = computeOfficialDocumentSha256(input.documentBuffer);

  // Verify any resubmission source BEFORE active-email checks or storage uploads
  // so an altered contactEmail on resubmit is rejected cleanly with zero side effects.
  let verifiedPreviousApplicationId: string | null = null;
  if (input.previousApplicationId) {
    if (deps.findResubmissionSource) {
      const source = await deps.findResubmissionSource(
        input.previousApplicationId,
      );
      if (source && source.resubmittedAs) {
        return {
          ok: false,
          reason: "ALREADY_RESUBMITTED",
          message: "This application has already been resubmitted.",
        };
      }
      if (source && source.status === "REJECTED") {
        if (source.contactEmail.trim().toLowerCase() !== normalizedEmail) {
          return {
            ok: false,
            reason: "RESUBMISSION_EMAIL_MISMATCH",
            message: RESUBMISSION_EMAIL_MISMATCH_ERROR,
          };
        }

        let previousDocHash = source.officialDocumentHash?.toLowerCase() ?? null;
        if (!previousDocHash && source.officialDocumentKey && deps.resolveLegacyDocumentHash) {
          previousDocHash =
            (await deps.resolveLegacyDocumentHash(source.officialDocumentKey))?.toLowerCase() ??
            null;
        }

        if (
          previousDocHash !== null &&
          previousDocHash === newDocumentHash &&
          haveSameNormalizedApplicationFields(input, source)
        ) {
          return {
            ok: false,
            reason: "UNCHANGED_RESUBMISSION",
            message: UNCHANGED_RESUBMISSION_ERROR,
          };
        }

        verifiedPreviousApplicationId = source.id;
      }
    } else {
      verifiedPreviousApplicationId = input.previousApplicationId;
    }
  }

  const existingApplication = await deps.findExistingActiveByEmail(normalizedEmail);
  if (existingApplication) {
    return {
      ok: false,
      reason: "DUPLICATE_PENDING",
      message:
        "An application using this email is already pending review. Please wait for the review process or contact the system administrator.",
    };
  }

  const applicationId = deps.allocateApplicationId();

  let uploadResult: UploadedDocumentMetadata;
  try {
    uploadResult = await deps.uploadDocument({
      applicationId,
      fileName: input.documentFileName,
      fileBuffer: input.documentBuffer,
      clientMimeType: input.documentMimeType,
    });
  } catch (uploadError) {
    if (uploadError instanceof DocumentValidationError) {
      return {
        ok: false,
        reason: "DOCUMENT_VALIDATION",
        message: uploadError.message,
      };
    }
    console.error("Official document upload error:", uploadError);
    return {
      ok: false,
      reason: "UPLOAD_FAILED",
      message:
        "We could not store your uploaded document right now due to a temporary storage issue. Please try again.",
    };
  }

  try {
    let lastCollisionError: unknown = null;

    for (let attempt = 0; attempt < MAX_APPLICATION_NUMBER_RETRIES; attempt++) {
      const generatedReferenceNumber = deps.generateReferenceNumber();
      try {
        const created = await deps.createApplicationRecord({
          id: applicationId,
          applicationNumber: generatedReferenceNumber,
          previousApplicationId: verifiedPreviousApplicationId,
          organizationName: input.organizationName,
          organizationType: input.organizationType,
          contactEmail: normalizedEmail,
          phone: input.phone,
          website: input.website,
          country: input.country,
          region: input.region,
          city: input.city,
          streetAddress: input.streetAddress,
          estimatedFleetSize: input.estimatedFleetSize,
          departmentCount: input.departmentCount,
          description: input.description,
          officialDocumentKey: uploadResult.storageKey,
          officialDocumentFileName: uploadResult.originalFileName,
          officialDocumentMimeType: uploadResult.mimeType,
          officialDocumentSize: uploadResult.fileSize,
          officialDocumentHash: uploadResult.fileHash ?? newDocumentHash,
        });

        return {
          ok: true,
          applicationId: created.id,
          applicationNumber: created.applicationNumber,
          organizationName: created.organizationName,
          contactEmail: created.contactEmail,
        };
      } catch (dbError) {
        if (isActiveEmailUniqueCollision(dbError)) {
          await deps.deleteDocument(uploadResult.storageKey);
          return {
            ok: false,
            reason: "DUPLICATE_PENDING",
            message:
              "An application using this email is already pending review. Please wait for the review process or contact the system administrator.",
          };
        }
        if (isPreviousApplicationUniqueCollision(dbError)) {
          await deps.deleteDocument(uploadResult.storageKey);
          return {
            ok: false,
            reason: "ALREADY_RESUBMITTED",
            message: "This application has already been resubmitted.",
          };
        }
        if (isApplicationNumberUniqueCollision(dbError)) {
          lastCollisionError = dbError;
          continue;
        }
        throw dbError;
      }
    }

    throw (
      lastCollisionError ??
      new Error("EXHAUSTED_APPLICATION_NUMBER_RETRIES")
    );
  } catch (dbError) {
    console.error(
      "Database insertion failed after document upload; cleaning up storage object:",
      dbError,
    );
    await deps.deleteDocument(uploadResult.storageKey);
    return {
      ok: false,
      reason: "DB_FAILED",
      message:
        "We couldn't submit your application right now. Please try again later.",
    };
  }
}

export interface ResubmitPrefillDependencies {
  findRejectedById: (
    applicationId: string,
  ) => Promise<{
    applicationNumber: string;
    rejectionReason: string | null;
    organizationName: string;
    organizationType: OrganizationType | null;
    website: string | null;
    description: string | null;
    contactEmail: string;
    phone: string | null;
    country: string | null;
    region: string | null;
    city: string | null;
    streetAddress: string | null;
    estimatedFleetSize: string | null;
    departmentCount: number | null;
  } | null>;
  nowMs?: () => number;
  secret?: string;
}

export async function createDefaultResubmitPrefillDependencies(): Promise<ResubmitPrefillDependencies> {
  const { prisma } = await import("@/lib/prisma");

  return {
    findRejectedById: (applicationId: string) =>
      prisma.organizationApplication.findFirst({
        where: {
          id: applicationId,
          status: "REJECTED",
          resubmittedAs: { is: null },
        },
        select: {
          applicationNumber: true,
          rejectionReason: true,
          organizationName: true,
          organizationType: true,
          website: true,
          description: true,
          contactEmail: true,
          phone: true,
          country: true,
          region: true,
          city: true,
          streetAddress: true,
          estimatedFleetSize: true,
          departmentCount: true,
        },
      }),
    nowMs: () => Date.now(),
  };
}

/**
 * Verifies the signed resubmission token and loads ONLY safe applicant-facing
 * fields for a `REJECTED` application. Never returns `reviewNotes`,
 * `reviewedById`, or previously uploaded document metadata.
 */
export async function loadRejectedApplicationPrefill(
  rawCookieToken: string | undefined | null,
  deps: ResubmitPrefillDependencies,
): Promise<RejectedApplicationPrefillDTO | null> {
  const verified = verifyResubmitToken(rawCookieToken, {
    nowMs: deps.nowMs?.(),
    secret: deps.secret,
  });

  if (!verified) {
    return null;
  }

  const row = await deps.findRejectedById(verified.applicationId);
  if (!row) {
    return null;
  }

  return {
    previousApplicationNumber: row.applicationNumber,
    rejectionReason: row.rejectionReason,
    organizationName: row.organizationName,
    organizationType: row.organizationType,
    website: row.website,
    description: row.description,
    contactEmail: row.contactEmail,
    phone: row.phone,
    country: row.country,
    region: row.region,
    city: row.city,
    streetAddress: row.streetAddress,
    estimatedFleetSize: row.estimatedFleetSize,
    departmentCount: row.departmentCount,
  };
}
