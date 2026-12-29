import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { z } from "zod";
import { COUNTRIES, type CountryOption } from "@/lib/locations/countries";

export const MAX_ORGANIZATION_NAME_LENGTH = 150;
export const MAX_WEBSITE_LENGTH = 255;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_PHONE_E164_LENGTH = 30;
export const MAX_COUNTRY_LENGTH = 100;
export const MAX_REGION_LENGTH = 100;
export const MAX_CITY_LENGTH = 100;
export const MAX_STREET_ADDRESS_LENGTH = 255;
export const MAX_DEPARTMENT_COUNT = 5000;

export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_SERVER_ACTION_BODY_SIZE = "12mb";

export const VALID_ORGANIZATION_TYPES = [
  "PRIVATE_COMPANY",
  "GOVERNMENT",
  "NGO",
  "OTHER",
] as const;
export type RegistrationOrganizationType =
  (typeof VALID_ORGANIZATION_TYPES)[number];

export const VALID_FLEET_SIZES = [
  "1-10",
  "11-50",
  "51-100",
  "101-500",
  "500+",
] as const;
export type RegistrationFleetSize = (typeof VALID_FLEET_SIZES)[number];

export const ETHIOPIAN_REGIONS = [
  "Addis Ababa",
  "Dire Dawa",
  "Afar",
  "Amhara",
  "Benishangul-Gumuz",
  "Central Ethiopia",
  "Gambella",
  "Harari",
  "Oromia",
  "Sidama",
  "Somali",
  "South Ethiopia",
  "South West Ethiopia",
  "Tigray",
] as const;
export type EthiopianRegion = (typeof ETHIOPIAN_REGIONS)[number];

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
] as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export const ALLOWED_REGISTRATION_FIELD_KEYS = [
  "organizationName",
  "organizationType",
  "website",
  "description",
  "contactEmail",
  "phone",
  "country",
  "region",
  "city",
  "streetAddress",
  "estimatedFleetSize",
  "departmentCount",
] as const;

export type RegistrationFieldKey =
  (typeof ALLOWED_REGISTRATION_FIELD_KEYS)[number];

export interface RawRegistrationInput {
  organizationName: string;
  organizationType: string;
  website: string;
  description: string;
  contactEmail: string;
  phone: string;
  country: string;
  region: string;
  city: string;
  streetAddress: string;
  estimatedFleetSize: string;
  departmentCount: string;
}

const CONTROL_CHARS_SINGLE_LINE = /[\u0000-\u001F\u007F]/;
const CONTROL_CHARS_MULTILINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const PHONE_ALLOWED_CHARS = /^[+\d\s().-]+$/;
const STRICT_EMAIL_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function containsSingleLineControlChars(value: string): boolean {
  return CONTROL_CHARS_SINGLE_LINE.test(value);
}

export function containsMultilineControlChars(value: string): boolean {
  return CONTROL_CHARS_MULTILINE.test(value);
}

export function collapseInternalWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function resolveApprovedCountry(raw: string): CountryOption | null {
  const trimmed = collapseInternalWhitespace(raw);
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();

  return (
    COUNTRIES.find(
      (c) => c.code === upper || c.name.toLowerCase() === lower,
    ) ?? null
  );
}

export function resolveEthiopianRegion(raw: string): EthiopianRegion | null {
  const normalized = collapseInternalWhitespace(raw).toLowerCase();
  if (!normalized) return null;

  return (
    ETHIOPIAN_REGIONS.find((r) => r.toLowerCase() === normalized) ?? null
  );
}

/**
 * Extracts ONLY allow-listed registration text fields from FormData, ignoring
 * any injected or unexpected client fields (`status`, `reviewedById`, etc.).
 * Non-string values (e.g., File objects placed in text fields) coerce to `""`.
 */
export function extractRegistrationInput(
  formData: FormData,
): RawRegistrationInput {
  const readString = (key: RegistrationFieldKey): string => {
    const val = formData.get(key);
    return typeof val === "string" ? val : "";
  };

  return {
    organizationName: readString("organizationName"),
    organizationType: readString("organizationType"),
    website: readString("website"),
    description: readString("description"),
    contactEmail: readString("contactEmail"),
    phone: readString("phone"),
    country: readString("country"),
    region: readString("region"),
    city: readString("city"),
    streetAddress: readString("streetAddress"),
    estimatedFleetSize: readString("estimatedFleetSize"),
    departmentCount: readString("departmentCount"),
  };
}

function normalizeAndValidateWebsite(
  raw: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }

  if (containsSingleLineControlChars(trimmed)) {
    return {
      ok: false,
      error: "Website URL contains invalid control characters.",
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      ok: false,
      error: "Enter a valid website address (e.g., https://example.com).",
    };
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasExplicitScheme && !/^https?:\/\//i.test(trimmed)) {
    return {
      ok: false,
      error: "Website URL must use http:// or https://.",
    };
  }

  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: "Enter a valid website address (e.g., https://example.com).",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Website URL must use http:// or https://.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: "Website URL must not include embedded credentials.",
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    !hostname.includes(".") ||
    hostname.startsWith(".") ||
    hostname.endsWith(".")
  ) {
    return {
      ok: false,
      error: "Enter a valid website address with a domain name (e.g., https://example.com).",
    };
  }

  const normalized = parsed.toString();
  if (normalized.length > MAX_WEBSITE_LENGTH) {
    return {
      ok: false,
      error: `Website URL must be ${MAX_WEBSITE_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, value: normalized };
}

export const organizationRegistrationSchema = z
  .object({
    organizationName: z.string(),
    organizationType: z.string(),
    website: z.string(),
    description: z.string(),
    contactEmail: z.string(),
    phone: z.string(),
    country: z.string(),
    region: z.string(),
    city: z.string(),
    streetAddress: z.string(),
    estimatedFleetSize: z.string(),
    departmentCount: z.string(),
  })
  .superRefine((data, ctx) => {
    // 1. organizationName
    if (containsSingleLineControlChars(data.organizationName)) {
      ctx.addIssue({
        code: "custom",
        path: ["organizationName"],
        message: "Organization name contains invalid control characters.",
      });
    } else {
      const normalizedName = collapseInternalWhitespace(data.organizationName);
      if (!normalizedName) {
        ctx.addIssue({
          code: "custom",
          path: ["organizationName"],
          message: "Organization name is required.",
        });
      } else if (normalizedName.length > MAX_ORGANIZATION_NAME_LENGTH) {
        ctx.addIssue({
          code: "custom",
          path: ["organizationName"],
          message: `Organization name must be ${MAX_ORGANIZATION_NAME_LENGTH} characters or fewer.`,
        });
      }
    }

    // 2. organizationType
    const trimmedOrgType = data.organizationType.trim();
    if (!trimmedOrgType) {
      ctx.addIssue({
        code: "custom",
        path: ["organizationType"],
        message: "Select an organization type.",
      });
    } else if (
      !VALID_ORGANIZATION_TYPES.includes(
        trimmedOrgType as RegistrationOrganizationType,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["organizationType"],
        message: "Select a valid organization type.",
      });
    }

    // 3. website
    const websiteCheck = normalizeAndValidateWebsite(data.website);
    if (!websiteCheck.ok) {
      ctx.addIssue({
        code: "custom",
        path: ["website"],
        message: websiteCheck.error,
      });
    }

    // 4. description
    if (containsMultilineControlChars(data.description)) {
      ctx.addIssue({
        code: "custom",
        path: ["description"],
        message: "Description contains invalid control characters.",
      });
    } else if (data.description.trim().length > MAX_DESCRIPTION_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["description"],
        message: `Description must be ${MAX_DESCRIPTION_LENGTH.toLocaleString()} characters or fewer.`,
      });
    }

    // 5. contactEmail
    const normalizedEmail = data.contactEmail.trim().toLowerCase();
    if (containsSingleLineControlChars(data.contactEmail)) {
      ctx.addIssue({
        code: "custom",
        path: ["contactEmail"],
        message: "Contact email contains invalid control characters.",
      });
    } else if (!normalizedEmail) {
      ctx.addIssue({
        code: "custom",
        path: ["contactEmail"],
        message: "Contact email is required.",
      });
    } else if (normalizedEmail.length > MAX_EMAIL_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["contactEmail"],
        message: `Contact email must be ${MAX_EMAIL_LENGTH} characters or fewer.`,
      });
    } else if (!STRICT_EMAIL_REGEX.test(normalizedEmail)) {
      ctx.addIssue({
        code: "custom",
        path: ["contactEmail"],
        message: "Enter a valid contact email address.",
      });
    }

    // 6. country
    let resolvedCountry: CountryOption | null = null;
    if (containsSingleLineControlChars(data.country)) {
      ctx.addIssue({
        code: "custom",
        path: ["country"],
        message: "Country contains invalid control characters.",
      });
    } else if (!data.country.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["country"],
        message: "Country is required.",
      });
    } else {
      resolvedCountry = resolveApprovedCountry(data.country);
      if (!resolvedCountry) {
        ctx.addIssue({
          code: "custom",
          path: ["country"],
          message: "Select a valid country from the approved list.",
        });
      } else if (resolvedCountry.name.length > MAX_COUNTRY_LENGTH) {
        ctx.addIssue({
          code: "custom",
          path: ["country"],
          message: `Country must be ${MAX_COUNTRY_LENGTH} characters or fewer.`,
        });
      }
    }

    // 7. phone (validated against selected country or default ET)
    const rawPhone = data.phone.trim();
    if (containsSingleLineControlChars(data.phone)) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Phone number contains invalid control characters.",
      });
    } else if (!rawPhone) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Phone number is required.",
      });
    } else if (!PHONE_ALLOWED_CHARS.test(rawPhone)) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Enter a valid phone number without letters or unsupported symbols.",
      });
    } else {
      const defaultCountryCode = (resolvedCountry?.code ?? "ET") as CountryCode;
      const parsedPhone = parsePhoneNumberFromString(
        rawPhone,
        defaultCountryCode,
      );
      if (
        !parsedPhone ||
        !parsedPhone.isValid() ||
        parsedPhone.number.length > MAX_PHONE_E164_LENGTH
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["phone"],
          message: `Enter a valid phone number for ${resolvedCountry?.name ?? "Ethiopia"}.`,
        });
      }
    }

    // 8. region (country-dependent: strict ET allow-list vs bounded clean text)
    if (containsSingleLineControlChars(data.region)) {
      ctx.addIssue({
        code: "custom",
        path: ["region"],
        message: "Region or state contains invalid control characters.",
      });
    } else {
      const trimmedRegion = collapseInternalWhitespace(data.region);
      if (!trimmedRegion) {
        ctx.addIssue({
          code: "custom",
          path: ["region"],
          message: "Region or state is required.",
        });
      } else if (resolvedCountry?.code === "ET") {
        if (!resolveEthiopianRegion(trimmedRegion)) {
          ctx.addIssue({
            code: "custom",
            path: ["region"],
            message: "Select an official Ethiopian region or chartered city.",
          });
        }
      } else if (trimmedRegion.length > MAX_REGION_LENGTH) {
        ctx.addIssue({
          code: "custom",
          path: ["region"],
          message: `Region or state must be ${MAX_REGION_LENGTH} characters or fewer.`,
        });
      }
    }

    // 9. city
    if (containsSingleLineControlChars(data.city)) {
      ctx.addIssue({
        code: "custom",
        path: ["city"],
        message: "City contains invalid control characters.",
      });
    } else {
      const trimmedCity = collapseInternalWhitespace(data.city);
      if (!trimmedCity) {
        ctx.addIssue({
          code: "custom",
          path: ["city"],
          message: "City is required.",
        });
      } else if (trimmedCity.length > MAX_CITY_LENGTH) {
        ctx.addIssue({
          code: "custom",
          path: ["city"],
          message: `City must be ${MAX_CITY_LENGTH} characters or fewer.`,
        });
      }
    }

    // 10. streetAddress
    if (containsSingleLineControlChars(data.streetAddress)) {
      ctx.addIssue({
        code: "custom",
        path: ["streetAddress"],
        message: "Street address contains invalid control characters.",
      });
    } else if (data.streetAddress.trim().length > MAX_STREET_ADDRESS_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["streetAddress"],
        message: `Street address must be ${MAX_STREET_ADDRESS_LENGTH} characters or fewer.`,
      });
    }

    // 11. estimatedFleetSize
    const trimmedFleetSize = data.estimatedFleetSize.trim();
    if (!trimmedFleetSize) {
      ctx.addIssue({
        code: "custom",
        path: ["estimatedFleetSize"],
        message: "Select an estimated fleet size.",
      });
    } else if (
      !VALID_FLEET_SIZES.includes(trimmedFleetSize as RegistrationFleetSize)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["estimatedFleetSize"],
        message: "Select a valid fleet size range.",
      });
    }

    // 12. departmentCount
    if (containsSingleLineControlChars(data.departmentCount)) {
      ctx.addIssue({
        code: "custom",
        path: ["departmentCount"],
        message: "Department count contains invalid control characters.",
      });
    } else {
      const trimmedDept = data.departmentCount.trim();
      if (trimmedDept) {
        if (!/^\d+$/.test(trimmedDept)) {
          ctx.addIssue({
            code: "custom",
            path: ["departmentCount"],
            message: "Department count must be a non-negative whole number.",
          });
        } else {
          const parsed = Number(trimmedDept);
          if (
            !Number.isSafeInteger(parsed) ||
            parsed < 0 ||
            parsed > MAX_DEPARTMENT_COUNT
          ) {
            ctx.addIssue({
              code: "custom",
              path: ["departmentCount"],
              message: `Department count must be between 0 and ${MAX_DEPARTMENT_COUNT.toLocaleString()}.`,
            });
          }
        }
      }
    }
  })
  .transform((data) => {
    const resolvedCountry = resolveApprovedCountry(data.country)!;
    const defaultCountryCode = resolvedCountry.code as CountryCode;
    const parsedPhone = parsePhoneNumberFromString(
      data.phone.trim(),
      defaultCountryCode,
    )!;
    const websiteResult = normalizeAndValidateWebsite(data.website);
    const trimmedDept = data.departmentCount.trim();
    const trimmedRegion = collapseInternalWhitespace(data.region);
    const canonicalRegion =
      resolvedCountry.code === "ET"
        ? (resolveEthiopianRegion(trimmedRegion) ?? trimmedRegion)
        : trimmedRegion;

    return {
      organizationName: collapseInternalWhitespace(data.organizationName),
      organizationType: data.organizationType.trim() as RegistrationOrganizationType,
      website: websiteResult.ok ? websiteResult.value : null,
      description: data.description.trim() || null,
      contactEmail: data.contactEmail.trim().toLowerCase(),
      phone: parsedPhone.number,
      country: resolvedCountry.name,
      region: canonicalRegion,
      city: collapseInternalWhitespace(data.city),
      streetAddress: collapseInternalWhitespace(data.streetAddress) || null,
      estimatedFleetSize: data.estimatedFleetSize.trim() as RegistrationFleetSize,
      departmentCount: trimmedDept ? Number(trimmedDept) : null,
    };
  });

export type NormalizedRegistrationInput = z.infer<
  typeof organizationRegistrationSchema
>;

export type RegistrationFieldErrors = Partial<
  Record<RegistrationFieldKey | "officialDocument", string>
>;

export function parseRegistrationInput(raw: RawRegistrationInput):
  | { success: true; data: NormalizedRegistrationInput }
  | { success: false; errors: RegistrationFieldErrors } {
  const result = organizationRegistrationSchema.safeParse(raw);
  if (result.success) {
    return { success: true, data: result.data };
  }

  const errors: RegistrationFieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as RegistrationFieldKey | undefined;
    if (key && !errors[key]) {
      errors[key] = issue.message;
    }
  }
  return { success: false, errors };
}

/**
 * Pure metadata pre-check runnable on BOTH client and server BEFORE loading
 * uploaded file bytes into memory.
 */
export function validateDocumentMeta(file: File | null): string | null {
  if (!file) {
    return "Please upload an official organization document (PDF, JPG, JPEG, or PNG).";
  }

  if (file.size === 0) {
    return "The uploaded document file is empty.";
  }

  if (file.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    return "Document file size exceeds the maximum allowed limit of 10 MB.";
  }

  const mime = file.type.trim().toLowerCase();
  if (
    !ALLOWED_DOCUMENT_MIME_TYPES.includes(
      mime as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number],
    )
  ) {
    return "Only PDF, JPG, JPEG, and PNG files are accepted.";
  }

  const ext = file.name.trim().split(".").pop()?.toLowerCase() ?? "";
  if (
    !ext ||
    !ALLOWED_DOCUMENT_EXTENSIONS.includes(
      ext as (typeof ALLOWED_DOCUMENT_EXTENSIONS)[number],
    )
  ) {
    return "Invalid file extension. Only .pdf, .jpg, .jpeg, and .png files are accepted.";
  }

  return null;
}
