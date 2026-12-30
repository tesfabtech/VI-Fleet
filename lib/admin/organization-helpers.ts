import type {
  OrganizationStatus,
  OrganizationType,
  Prisma,
} from "@prisma/client";

export const ORGANIZATION_PAGE_SIZE = 15;
export const ORGANIZATION_SEARCH_MAX_LENGTH = 100;

export const ORGANIZATION_STATUS_VALUES = [
  "ACTIVE",
  "INACTIVE",
  "SUSPENDED",
] as const satisfies readonly OrganizationStatus[];

export const ORGANIZATION_TYPE_VALUES = [
  "PRIVATE_COMPANY",
  "GOVERNMENT",
  "NGO",
  "OTHER",
] as const satisfies readonly OrganizationType[];

export const ORGANIZATION_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type RawOrganizationSearchParams = Record<
  string,
  string | string[] | undefined
>;

export type ParsedOrganizationDirectoryQuery = {
  search: string;
  status: OrganizationStatus | undefined;
  organizationType: OrganizationType | undefined;
  page: number;
  pageSize: number;
  hasActiveFilters: boolean;
  invalidFilterNotice: string | null;
};

function getSingleParam(
  input: string | string[] | undefined,
): string {
  return typeof input === "string" ? input : "";
}

export function isValidOrganizationId(value: unknown): value is string {
  return typeof value === "string" && ORGANIZATION_UUID_PATTERN.test(value);
}

export function parseOrganizationStatus(
  value: unknown,
): OrganizationStatus | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toUpperCase();
  return ORGANIZATION_STATUS_VALUES.find((item) => item === normalized);
}

export function parseOrganizationType(
  value: unknown,
): OrganizationType | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toUpperCase();
  return ORGANIZATION_TYPE_VALUES.find((item) => item === normalized);
}

export function parseOrganizationDirectoryQuery(
  params: RawOrganizationSearchParams,
  options?: { pageSize?: number },
): ParsedOrganizationDirectoryQuery {
  const pageSize = Math.min(
    100,
    Math.max(1, options?.pageSize ?? ORGANIZATION_PAGE_SIZE),
  );

  const rawSearch = getSingleParam(params.q).trim();
  const search = rawSearch.slice(0, ORGANIZATION_SEARCH_MAX_LENGTH);

  const rawStatus = getSingleParam(params.status).trim();
  const status = rawStatus ? parseOrganizationStatus(rawStatus) : undefined;

  const rawType = getSingleParam(params.type).trim();
  const organizationType = rawType
    ? parseOrganizationType(rawType)
    : undefined;

  const rawPage = getSingleParam(params.page).trim();
  const parsedPage = rawPage ? Number(rawPage) : 1;
  const page =
    Number.isSafeInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const invalidParts: string[] = [];
  if (rawStatus && !status) {
    invalidParts.push("status");
  }
  if (rawType && !organizationType) {
    invalidParts.push("organization type");
  }
  if (rawPage && (!Number.isSafeInteger(parsedPage) || parsedPage < 1)) {
    invalidParts.push("page number");
  }

  return {
    search,
    status,
    organizationType,
    page,
    pageSize,
    hasActiveFilters: Boolean(search || status || organizationType),
    invalidFilterNotice:
      invalidParts.length > 0
        ? `Ignored invalid filter value${invalidParts.length > 1 ? "s" : ""}: ${invalidParts.join(", ")}.`
        : null,
  };
}

export function buildOrganizationDirectoryWhere(
  query: Pick<
    ParsedOrganizationDirectoryQuery,
    "search" | "status" | "organizationType"
  >,
): Prisma.OrganizationWhereInput {
  return {
    deletedAt: null,
    ...(query.status ? { status: query.status } : {}),
    ...(query.organizationType
      ? { organizationType: query.organizationType }
      : {}),
    ...(query.search
      ? {
          OR: [
            {
              name: {
                contains: query.search,
                mode: "insensitive",
              },
            },
            {
              code: {
                contains: query.search,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  };
}

export function buildOrganizationDirectoryHref(params: {
  page?: number;
  search?: string;
  status?: OrganizationStatus | string;
  organizationType?: OrganizationType | string;
}): string {
  const qs = new URLSearchParams();
  if (params.search) qs.set("q", params.search);
  if (params.status) qs.set("status", params.status);
  if (params.organizationType) qs.set("type", params.organizationType);
  if (params.page && params.page > 1) qs.set("page", String(params.page));

  const queryString = qs.toString();
  return queryString
    ? `/admin/organizations?${queryString}`
    : "/admin/organizations";
}

export function formatOrganizationStatus(status: OrganizationStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Active";
    case "INACTIVE":
      return "Inactive";
    case "SUSPENDED":
      return "Suspended";
    default:
      return status;
  }
}

export function formatOrganizationType(
  type: OrganizationType | null | undefined,
): string {
  switch (type) {
    case "PRIVATE_COMPANY":
      return "Private Company";
    case "GOVERNMENT":
      return "Government";
    case "NGO":
      return "NGO";
    case "OTHER":
      return "Other";
    default:
      return "Not specified";
  }
}

export function formatOrganizationAddress(org: {
  streetAddress: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
}): string | null {
  const parts = [org.streetAddress, org.city, org.region, org.country]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(", ") : null;
}

export function getSafeWebsiteUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatOrganizationDate(date: Date | string): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Addis_Ababa",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(value);
}
