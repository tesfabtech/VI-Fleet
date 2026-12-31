"use server";

import { OrganizationType } from "@prisma/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  getAppUrl,
  sendOrganizationApplicationSubmittedEmail,
} from "@/lib/gmail-email";
import {
  DocumentStorageError,
  DocumentValidationError,
  inspectAndScanOfficialDocument,
} from "@/lib/organization-application/document-service";
import {
  createDefaultSubmissionDependencies,
  submitOrganizationApplicationCore,
} from "@/lib/organization-application/registration-service";
import {
  getResubmitCookieOptions,
  RESUBMIT_COOKIE_NAME,
  verifyResubmitToken,
} from "@/lib/organization-application/resubmit-cookie";
import {
  extractRegistrationInput,
  parseRegistrationInput,
  validateDocumentMeta,
  type RawRegistrationInput,
  type RegistrationFieldErrors,
} from "@/lib/organization-application/validation";

export type RegistrationState = {
  success: boolean;
  message: string;
  applicationNumber?: string;
  errors?: RegistrationFieldErrors;
  values?: RawRegistrationInput;
};

export async function submitOrganizationApplication(
  _previousState: RegistrationState,
  formData: FormData,
): Promise<RegistrationState> {
  // 1. Allow-list ONLY the 12 public form fields (drops injected status/role/applicationNumber/etc.)
  const rawInput = extractRegistrationInput(formData);
  const parsed = parseRegistrationInput(rawInput);

  const errors: RegistrationFieldErrors = parsed.success
    ? {}
    : { ...parsed.errors };

  // 2. Validate document metadata BEFORE reading bytes into memory
  const officialDocumentEntry = formData.get("officialDocument");
  const documentFile =
    officialDocumentEntry instanceof File ? officialDocumentEntry : null;

  const metaError = validateDocumentMeta(documentFile);
  let documentBuffer: Buffer | null = null;

  if (metaError) {
    errors.officialDocument = metaError;
  } else if (documentFile) {
    try {
      documentBuffer = Buffer.from(await documentFile.arrayBuffer());
      await inspectAndScanOfficialDocument({
        fileName: documentFile.name,
        fileBuffer: documentBuffer,
        clientMimeType: documentFile.type,
      });
    } catch (docError) {
      if (docError instanceof DocumentValidationError) {
        errors.officialDocument = docError.message;
      } else if (docError instanceof DocumentStorageError) {
        return {
          success: false,
          message: docError.message,
          values: rawInput,
        };
      } else {
        return {
          success: false,
          message:
            "We could not process your uploaded document right now. Please try again.",
          values: rawInput,
        };
      }
    }
  }

  if (!parsed.success || Object.keys(errors).length > 0 || !documentBuffer || !documentFile) {
    return {
      success: false,
      message: "Please correct the highlighted fields before submitting.",
      errors,
      values: rawInput,
    };
  }

  try {
    let previousApplicationId: string | null = null;
    try {
      const cookieStore = await cookies();
      const rawToken = cookieStore.get(RESUBMIT_COOKIE_NAME)?.value;
      previousApplicationId = verifyResubmitToken(rawToken)?.applicationId ?? null;
    } catch {
      previousApplicationId = null;
    }

    const deps = await createDefaultSubmissionDependencies();
    const submission = await submitOrganizationApplicationCore(
      {
        organizationName: parsed.data.organizationName,
        organizationType: parsed.data.organizationType as OrganizationType,
        contactEmail: parsed.data.contactEmail,
        phone: parsed.data.phone,
        website: parsed.data.website,
        country: parsed.data.country,
        region: parsed.data.region,
        city: parsed.data.city,
        streetAddress: parsed.data.streetAddress,
        estimatedFleetSize: parsed.data.estimatedFleetSize,
        departmentCount: parsed.data.departmentCount,
        description: parsed.data.description,
        documentFileName: documentFile.name,
        documentBuffer,
        documentMimeType: documentFile.type,
        previousApplicationId,
      },
      deps,
    );

    if (!submission.ok) {
      if (submission.reason === "ALREADY_RESUBMITTED") {
        try {
          const cookieStore = await cookies();
          cookieStore.set(RESUBMIT_COOKIE_NAME, "", getResubmitCookieOptions(0));
        } catch {
          // Ignore cookie errors outside request lifecycle
        }
      }
      if (submission.reason === "RESUBMISSION_EMAIL_MISMATCH") {
        return {
          success: false,
          message: "Please correct the highlighted fields before submitting.",
          errors: { contactEmail: submission.message },
          values: rawInput,
        };
      }
      if (submission.reason === "DOCUMENT_VALIDATION") {
        return {
          success: false,
          message: "Please correct the highlighted fields before submitting.",
          errors: { officialDocument: submission.message },
          values: rawInput,
        };
      }
      return {
        success: false,
        message: submission.message,
        values: rawInput,
      };
    }

    // Clear any resubmission prefill cookie once a brand-new application commits.
    try {
      const cookieStore = await cookies();
      cookieStore.set(RESUBMIT_COOKIE_NAME, "", getResubmitCookieOptions(0));
    } catch {
      // Non-fatal outside request cookie store context (e.g., direct unit test calls).
    }

    // Fail-safe confirmation email AFTER DB commit: email failure must never roll back submission.
    try {
      const trackingUrl = getAppUrl("/track-application");
      await sendOrganizationApplicationSubmittedEmail({
        to: submission.contactEmail,
        organizationName: submission.organizationName,
        applicationNumber: submission.applicationNumber,
        trackingUrl,
      });
    } catch (emailError) {
      console.error(
        "Organization application confirmation email failed:",
        emailError instanceof Error ? emailError.message : "Unknown email error",
      );
    }

    return {
      success: true,
      applicationNumber: submission.applicationNumber,
      message:
        "Your application has been submitted successfully. Keep your reference number safe to check your review progress.",
    };
  } catch (error) {
    console.error("Organization application submission failed:", error);

    return {
      success: false,
      message:
        "We couldn't submit your application right now. Please try again later.",
      values: rawInput,
    };
  }
}

/**
 * Clears the signed resubmission cookie so an applicant can start a blank application.
 */
export async function clearApplicationResubmissionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(RESUBMIT_COOKIE_NAME, "", getResubmitCookieOptions(0));
  redirect("/register");
}
