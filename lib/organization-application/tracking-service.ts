import type { OrganizationApplicationStatus } from "@prisma/client";
import { checkSlidingWindowRateLimit } from "@/lib/gps/rate-limit";
import {
  isValidApplicationNumberFormat,
  normalizeApplicationNumber,
} from "./reference-number";
import { signResubmitToken } from "./resubmit-cookie";

export const GENERIC_APPLICATION_LOOKUP_ERROR =
  "We could not find an application matching that reference number and email.";

export const TRACKING_RATE_LIMIT_ERROR =
  "Too many application tracking attempts. Please wait a few minutes before trying again.";

export interface PublicLinkedResubmissionDTO {
  applicationNumber: string;
  status: OrganizationApplicationStatus;
}

export interface PublicTrackedApplicationDTO {
  applicationNumber: string;
  organizationName: string;
  status: OrganizationApplicationStatus;
  submittedAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  resubmittedAs: PublicLinkedResubmissionDTO | null;
}

export interface TrackApplicationState {
  status: "idle" | "found" | "error";
  error?: string;
  fieldErrors?: {
    applicationNumber?: string;
    contactEmail?: string;
  };
  application?: PublicTrackedApplicationDTO;
}

export interface TrackApplicationQueryRow {
  applicationNumber: string;
  organizationName: string;
  status: OrganizationApplicationStatus;
  submittedAt: Date;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  resubmittedAs?: PublicLinkedResubmissionDTO | null;
}

export interface TrackApplicationDependencies {
  findByReferenceAndEmail: (
    applicationNumber: string,
    contactEmail: string,
  ) => Promise<TrackApplicationQueryRow | null>;
  nowMs?: () => number;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createDefaultTrackingDependencies(): Promise<TrackApplicationDependencies> {
  const { prisma } = await import("@/lib/prisma");

  return {
    findByReferenceAndEmail: (applicationNumber: string, contactEmail: string) =>
      prisma.organizationApplication.findFirst({
        where: {
          applicationNumber,
          contactEmail: {
            equals: contactEmail,
            mode: "insensitive",
          },
        },
        select: {
          applicationNumber: true,
          organizationName: true,
          status: true,
          submittedAt: true,
          reviewedAt: true,
          rejectionReason: true,
          resubmittedAs: {
            select: {
              applicationNumber: true,
              status: true,
            },
          },
        },
      }),
    nowMs: () => Date.now(),
  };
}

export async function trackOrganizationApplicationCore(
  params: {
    rawApplicationNumber: string;
    rawContactEmail: string;
    clientIp: string;
  },
  deps: TrackApplicationDependencies,
): Promise<TrackApplicationState> {
  const normalizedRef = normalizeApplicationNumber(params.rawApplicationNumber);
  const normalizedEmail = params.rawContactEmail.trim().toLowerCase();

  const fieldErrors: NonNullable<TrackApplicationState["fieldErrors"]> = {};
  if (!normalizedRef) {
    fieldErrors.applicationNumber = "Enter your application reference number.";
  } else if (!isValidApplicationNumberFormat(normalizedRef)) {
    fieldErrors.applicationNumber =
      "Reference number must match VF-ORG-YYYY-XXXXXXXX.";
  }

  if (!normalizedEmail) {
    fieldErrors.contactEmail = "Enter your registered contact email.";
  } else if (
    normalizedEmail.length > 255 ||
    !EMAIL_PATTERN.test(normalizedEmail)
  ) {
    fieldErrors.contactEmail = "Enter a valid contact email address.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      status: "error",
      error: "Please enter a valid reference number and contact email.",
      fieldErrors,
    };
  }

  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const safeIp = params.clientIp.trim() || "unknown";

  const ipRefLimit = checkSlidingWindowRateLimit(
    `track-app:ip-ref:${safeIp}:${normalizedRef}`,
    {
      maxRequests: 5,
      windowMs: 15 * 60 * 1000,
      nowMs,
    },
  );
  if (!ipRefLimit.allowed) {
    return {
      status: "error",
      error: TRACKING_RATE_LIMIT_ERROR,
    };
  }

  const ipGlobalLimit = checkSlidingWindowRateLimit(`track-app:ip:${safeIp}`, {
    maxRequests: 25,
    windowMs: 15 * 60 * 1000,
    nowMs,
  });
  if (!ipGlobalLimit.allowed) {
    return {
      status: "error",
      error: TRACKING_RATE_LIMIT_ERROR,
    };
  }

  const record = await deps.findByReferenceAndEmail(
    normalizedRef,
    normalizedEmail,
  );

  if (!record) {
    return {
      status: "error",
      error: GENERIC_APPLICATION_LOOKUP_ERROR,
    };
  }

  return {
    status: "found",
    application: {
      applicationNumber: record.applicationNumber,
      organizationName: record.organizationName,
      status: record.status,
      submittedAt: record.submittedAt.toISOString(),
      reviewedAt: record.reviewedAt ? record.reviewedAt.toISOString() : null,
      rejectionReason:
        record.status === "REJECTED" ? record.rejectionReason : null,
      resubmittedAs:
        record.status === "REJECTED" && record.resubmittedAs
          ? {
              applicationNumber: record.resubmittedAs.applicationNumber,
              status: record.resubmittedAs.status,
            }
          : null,
    },
  };
}

export interface StartResubmissionDependencies {
  findResubmissionCandidate: (
    applicationNumber: string,
    contactEmail: string,
  ) => Promise<{
    id: string;
    status: OrganizationApplicationStatus;
    resubmittedAs?: { id: string } | null;
  } | null>;
  nowMs?: () => number;
  secret?: string;
}

export type PrepareRejectedResubmissionResult =
  | { ok: true; token: string; applicationId: string }
  | { ok: false; error: string };

export async function createDefaultStartResubmissionDependencies(): Promise<StartResubmissionDependencies> {
  const { prisma } = await import("@/lib/prisma");

  return {
    findResubmissionCandidate: (applicationNumber: string, contactEmail: string) =>
      prisma.organizationApplication.findFirst({
        where: {
          applicationNumber,
          contactEmail: {
            equals: contactEmail,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
          status: true,
          resubmittedAs: {
            select: { id: true },
          },
        },
      }),
    nowMs: () => Date.now(),
  };
}

/**
 * Re-verifies reference number + contact email AND enforces `status === "REJECTED"`
 * in the database before issuing a short-lived HMAC-signed cookie token.
 */
export async function prepareRejectedResubmissionCore(
  params: {
    rawApplicationNumber: string;
    rawContactEmail: string;
  },
  deps: StartResubmissionDependencies,
): Promise<PrepareRejectedResubmissionResult> {
  const normalizedRef = normalizeApplicationNumber(params.rawApplicationNumber);
  const normalizedEmail = params.rawContactEmail.trim().toLowerCase();

  if (
    !normalizedRef ||
    !isValidApplicationNumberFormat(normalizedRef) ||
    !normalizedEmail ||
    !EMAIL_PATTERN.test(normalizedEmail)
  ) {
    return {
      ok: false,
      error: GENERIC_APPLICATION_LOOKUP_ERROR,
    };
  }

  const candidate = await deps.findResubmissionCandidate(
    normalizedRef,
    normalizedEmail,
  );

  if (!candidate || candidate.status !== "REJECTED") {
    return {
      ok: false,
      error: "Only rejected applications can be reopened for resubmission.",
    };
  }

  if (candidate.resubmittedAs) {
    return {
      ok: false,
      error: "This application has already been resubmitted.",
    };
  }

  const token = signResubmitToken(candidate.id, {
    nowMs: deps.nowMs?.(),
    secret: deps.secret,
  });

  return {
    ok: true,
    token,
    applicationId: candidate.id,
  };
}
