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
  MAX_DOCUMENT_FILE_SIZE_BYTES,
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

export type RegistrationState = {
  success: boolean;
  message: string;
  applicationNumber?: string;
  errors?: {
    organizationName?: string;
    organizationType?: string;
    contactEmail?: string;
    phone?: string;
    website?: string;
    country?: string;
    region?: string;
    city?: string;
    streetAddress?: string;
    estimatedFleetSize?: string;
    departmentCount?: string;
    description?: string;
    officialDocument?: string;
  };
};

const VALID_ORGANIZATION_TYPES: OrganizationType[] = [
  "PRIVATE_COMPANY",
  "GOVERNMENT",
  "NGO",
  "OTHER",
];

const VALID_FLEET_SIZES = [
  "1-10",
  "11-50",
  "51-100",
  "101-500",
  "500+",
] as const;

export async function submitOrganizationApplication(
  _previousState: RegistrationState,
  formData: FormData,
): Promise<RegistrationState> {
  const organizationName = String(
    formData.get("organizationName") ?? "",
  ).trim();

  const organizationType = String(
    formData.get("organizationType") ?? "",
  ).trim();

  const contactEmail = String(formData.get("contactEmail") ?? "")
    .trim()
    .toLowerCase();

  const phone = String(formData.get("phone") ?? "").trim();
  const website = String(formData.get("website") ?? "").trim();

  const country = String(formData.get("country") ?? "").trim();
  const region = String(formData.get("region") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const streetAddress = String(formData.get("streetAddress") ?? "").trim();

  const estimatedFleetSize = String(
    formData.get("estimatedFleetSize") ?? "",
  ).trim();

  const departmentCountRaw = String(
    formData.get("departmentCount") ?? "",
  ).trim();

  const description = String(formData.get("description") ?? "").trim();
  const officialDocumentFile = formData.get("officialDocument");

  const errors: NonNullable<RegistrationState["errors"]> = {};

  // 1. Organization name validation (required, <= 150)
  if (!organizationName) {
    errors.organizationName = "Organization name is required.";
  } else if (organizationName.length > 150) {
    errors.organizationName =
      "Organization name must be 150 characters or fewer.";
  }

  // 2. Organization type validation (required enum)
  if (!organizationType) {
    errors.organizationType = "Select an organization type.";
  } else if (
    !VALID_ORGANIZATION_TYPES.includes(organizationType as OrganizationType)
  ) {
    errors.organizationType = "Select a valid organization type.";
  }

  // 3. Contact email validation (required, <= 255, email regex)
  if (!contactEmail) {
    errors.contactEmail = "Contact email is required.";
  } else if (contactEmail.length > 255) {
    errors.contactEmail = "Contact email must be 255 characters or fewer.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    errors.contactEmail = "Enter a valid contact email address.";
  }

  // 4. Phone validation (required, <= 30)
  if (!phone) {
    errors.phone = "Phone number is required.";
  } else if (phone.length > 30) {
    errors.phone = "Phone number must be 30 characters or fewer.";
  }

  // 5. Website validation (optional, <= 255, valid URL format)
  if (website) {
    if (website.length > 255) {
      errors.website = "Website URL must be 255 characters or fewer.";
    } else {
      const urlToTest = /^https?:\/\//i.test(website)
        ? website
        : `https://${website}`;
      try {
        const parsed = new URL(urlToTest);
        if (!parsed.hostname || !parsed.hostname.includes(".")) {
          errors.website =
            "Enter a valid website address (e.g., https://example.com).";
        }
      } catch {
        errors.website =
          "Enter a valid website address (e.g., https://example.com).";
      }
    }
  }

  // 6. Country validation (required, <= 100)
  if (!country) {
    errors.country = "Country is required.";
  } else if (country.length > 100) {
    errors.country = "Country must be 100 characters or fewer.";
  }

  // 7. Region/State validation (required, <= 100)
  if (!region) {
    errors.region = "Region or state is required.";
  } else if (region.length > 100) {
    errors.region = "Region or state must be 100 characters or fewer.";
  }

  // 8. City validation (required, <= 100)
  if (!city) {
    errors.city = "City is required.";
  } else if (city.length > 100) {
    errors.city = "City must be 100 characters or fewer.";
  }

  // 9. Street address validation (optional, <= 255)
  if (streetAddress && streetAddress.length > 255) {
    errors.streetAddress = "Street address must be 255 characters or fewer.";
  }

  // 10. Estimated fleet size validation (required, exact stored values)
  if (!estimatedFleetSize) {
    errors.estimatedFleetSize = "Select an estimated fleet size.";
  } else if (
    !VALID_FLEET_SIZES.includes(
      estimatedFleetSize as (typeof VALID_FLEET_SIZES)[number],
    )
  ) {
    errors.estimatedFleetSize = "Select a valid fleet size range.";
  }

  // 11. Department count validation (optional integer)
  let departmentCountNum: number | null = null;
  if (departmentCountRaw) {
    if (!/^\d+$/.test(departmentCountRaw)) {
      errors.departmentCount =
        "Department count must be a non-negative whole number.";
    } else {
      const parsed = parseInt(departmentCountRaw, 10);
      if (isNaN(parsed) || parsed < 0 || parsed > 10000) {
        errors.departmentCount =
          "Department count must be between 0 and 10,000.";
      } else {
        departmentCountNum = parsed;
      }
    }
  }

  // 12. Description validation (optional, <= 5000)
  if (description && description.length > 5000) {
    errors.description = "Description must be 5,000 characters or fewer.";
  }

  // 13. Official document validation (size guard before buffering, signature, structure, scan hook)
  let documentBuffer: Buffer | null = null;
  if (
    !officialDocumentFile ||
    typeof officialDocumentFile === "string" ||
    !(officialDocumentFile instanceof File) ||
    officialDocumentFile.size === 0
  ) {
    errors.officialDocument =
      "Please upload an official organization document (PDF, JPG, JPEG, or PNG).";
  } else if (officialDocumentFile.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    errors.officialDocument = `Document file size (${(officialDocumentFile.size / 1024 / 1024).toFixed(1)} MB) exceeds the maximum allowed limit of 10 MB.`;
  } else {
    try {
      documentBuffer = Buffer.from(await officialDocumentFile.arrayBuffer());
      await inspectAndScanOfficialDocument({
        fileName: officialDocumentFile.name,
        fileBuffer: documentBuffer,
        clientMimeType: officialDocumentFile.type,
      });
    } catch (docError) {
      if (docError instanceof DocumentValidationError) {
        errors.officialDocument = docError.message;
      } else if (docError instanceof DocumentStorageError) {
        return {
          success: false,
          message: docError.message,
        };
      } else {
        return {
          success: false,
          message:
            "We could not process your uploaded document right now. Please try again.",
        };
      }
    }
  }

  // Return validation errors if any field is invalid
  if (Object.keys(errors).length > 0) {
    return {
      success: false,
      message: "Please correct the highlighted fields before submitting.",
      errors,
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
        organizationName,
        organizationType: organizationType as OrganizationType,
        contactEmail,
        phone,
        website: website || null,
        country,
        region,
        city,
        streetAddress: streetAddress || null,
        estimatedFleetSize,
        departmentCount: departmentCountNum,
        description: description || null,
        documentFileName: (officialDocumentFile as File).name,
        documentBuffer: documentBuffer!,
        documentMimeType: (officialDocumentFile as File).type,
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
      if (submission.reason === "DOCUMENT_VALIDATION_FAILED") {
        return {
          success: false,
          message: "Please review the highlighted fields and try again.",
          errors: {
            officialDocument: submission.message,
          },
        };
      }
      return {
        success: false,
        message: submission.message,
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
