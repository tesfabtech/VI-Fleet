import "server-only";

import type { OrganizationStatus, OrganizationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireSystemAdministrator } from "@/lib/rbac/authorization";
import { ForbiddenError, type AuthorizationContext } from "@/lib/rbac/types";
import {
  buildOrganizationDirectoryWhere,
  isValidOrganizationId,
  parseOrganizationDirectoryQuery,
  type ParsedOrganizationDirectoryQuery,
  type RawOrganizationSearchParams,
} from "./organization-helpers";

export type PlatformOrganizationListItem = {
  id: string;
  name: string;
  code: string | null;
  organizationType: OrganizationType | null;
  contactEmail: string | null;
  phone: string | null;
  status: OrganizationStatus;
  createdAt: Date;
};

export type PlatformOrganizationDirectoryResult = {
  organizations: PlatformOrganizationListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  pageCount: number;
  query: ParsedOrganizationDirectoryQuery;
};

export type PlatformOrganizationDetails = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  organizationType: OrganizationType | null;
  contactEmail: string | null;
  phone: string | null;
  website: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  streetAddress: string | null;
  estimatedFleetSize: string | null;
  status: OrganizationStatus;
  createdAt: Date;
  updatedAt: Date;
  statistics: {
    users: number;
    departments: number;
    vehicles: number;
    drivers: number;
  };
};

export type OrganizationDbClient = Pick<typeof prisma, "organization">;

function assertSystemAdministratorContext(
  context: AuthorizationContext,
): void {
  if (!context.isSystemAdministrator) {
    throw new ForbiddenError("Platform administrator privileges required.");
  }
}

/**
 * Pure-dependency directory query function enforcing System Administrator
 * authorization, server-side input validation, filtering, and stable pagination.
 */
export async function queryPlatformOrganizations(
  authContext: AuthorizationContext,
  rawParams: RawOrganizationSearchParams,
  db: OrganizationDbClient = prisma,
): Promise<PlatformOrganizationDirectoryResult> {
  assertSystemAdministratorContext(authContext);

  const query = parseOrganizationDirectoryQuery(rawParams);
  const where = buildOrganizationDirectoryWhere(query);

  const totalCount = await db.organization.count({ where });
  const pageCount = Math.max(1, Math.ceil(totalCount / query.pageSize));
  const page = Math.min(query.page, pageCount);

  const organizations = await db.organization.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * query.pageSize,
    take: query.pageSize,
    select: {
      id: true,
      name: true,
      code: true,
      organizationType: true,
      contactEmail: true,
      phone: true,
      status: true,
      createdAt: true,
    },
  });

  return {
    organizations,
    totalCount,
    page,
    pageSize: query.pageSize,
    pageCount,
    query: {
      ...query,
      page,
    },
  };
}

/**
 * Server-side entry point for listing organizations in the platform directory.
 */
export async function listPlatformOrganizations(
  rawParams: RawOrganizationSearchParams,
): Promise<PlatformOrganizationDirectoryResult> {
  const authContext = await requireSystemAdministrator();
  return queryPlatformOrganizations(authContext, rawParams);
}

/**
 * Pure-dependency organization details query enforcing System Administrator
 * authorization, UUID validation, and single-query operational counts excluding
 * soft-deleted records.
 */
export async function queryPlatformOrganizationDetails(
  authContext: AuthorizationContext,
  organizationId: string,
  db: OrganizationDbClient = prisma,
): Promise<PlatformOrganizationDetails | null> {
  assertSystemAdministratorContext(authContext);

  if (!isValidOrganizationId(organizationId)) {
    return null;
  }

  const organization = await db.organization.findFirst({
    where: {
      id: organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      code: true,
      description: true,
      organizationType: true,
      contactEmail: true,
      phone: true,
      website: true,
      country: true,
      region: true,
      city: true,
      streetAddress: true,
      estimatedFleetSize: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          users: { where: { deletedAt: null } },
          departments: { where: { deletedAt: null } },
          vehicles: { where: { deletedAt: null } },
          drivers: { where: { deletedAt: null } },
        },
      },
    },
  });

  if (!organization) {
    return null;
  }

  return {
    id: organization.id,
    name: organization.name,
    code: organization.code,
    description: organization.description,
    organizationType: organization.organizationType,
    contactEmail: organization.contactEmail,
    phone: organization.phone,
    website: organization.website,
    country: organization.country,
    region: organization.region,
    city: organization.city,
    streetAddress: organization.streetAddress,
    estimatedFleetSize: organization.estimatedFleetSize,
    status: organization.status,
    createdAt: organization.createdAt,
    updatedAt: organization.updatedAt,
    statistics: {
      users: organization._count.users,
      departments: organization._count.departments,
      vehicles: organization._count.vehicles,
      drivers: organization._count.drivers,
    },
  };
}

/**
 * Server-side entry point for fetching read-only platform organization details.
 */
export async function getPlatformOrganizationDetails(
  organizationId: string,
): Promise<PlatformOrganizationDetails | null> {
  const authContext = await requireSystemAdministrator();
  return queryPlatformOrganizationDetails(authContext, organizationId);
}
