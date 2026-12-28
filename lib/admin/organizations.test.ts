import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import type { OrganizationStatus, OrganizationType, Prisma } from "@prisma/client";
import {
  buildOrganizationDirectoryHref,
  buildOrganizationDirectoryWhere,
  formatOrganizationAddress,
  formatOrganizationStatus,
  formatOrganizationType,
  getSafeWebsiteUrl,
  isValidOrganizationId,
  ORGANIZATION_SEARCH_MAX_LENGTH,
  parseOrganizationDirectoryQuery,
} from "./organization-helpers";
import {
  queryPlatformOrganizationDetails,
  queryPlatformOrganizations,
  type OrganizationDbClient,
} from "./organizations";
import {
  buildDepartmentNavigation,
  buildOrganizationNavigation,
  buildTransportNavigation,
} from "@/lib/navigation";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { ForbiddenError, type AuthorizationContext } from "@/lib/rbac/types";

const ORG_A_ID = "11111111-1111-4111-8111-111111111111";
const ORG_B_ID = "22222222-2222-4222-8222-222222222222";
const ORG_C_ID = "33333333-3333-4333-8333-333333333333";

function makeAuthContext(
  overrides: Partial<AuthorizationContext> & { perms?: string[] } = {},
): AuthorizationContext {
  const perms = new Set(overrides.perms ?? []);
  return {
    userId: overrides.userId ?? "00000000-0000-4000-8000-000000000001",
    userEmail: overrides.userEmail ?? "admin@vifleet.test",
    userName: overrides.userName ?? "Admin User",
    legacyRole: overrides.legacyRole ?? "SYSTEM_ADMINISTRATOR",
    organizationId:
      overrides.organizationId !== undefined ? overrides.organizationId : null,
    organizationName:
      overrides.organizationName !== undefined
        ? overrides.organizationName
        : null,
    departmentId: overrides.departmentId ?? null,
    isSystemAdministrator: overrides.isSystemAdministrator ?? true,
    assignments: overrides.assignments ?? [],
    effectivePermissions: perms,
    hasPermission: (code: string) => perms.has(code),
    requirePermission: () => undefined,
    requireResourceAccess: <T,>(
      _code: string,
      resource: T | null | undefined,
    ): T => resource as T,
    getAuthorizedDepartmentIds: () => [],
  };
}

type FakeOrgRecord = {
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
  deletedAt: Date | null;
  _count: {
    users: number;
    departments: number;
    vehicles: number;
    drivers: number;
  };
};

function makeFakeDb(
  records: FakeOrgRecord[],
  options?: { shouldThrow?: Error },
): {
  db: OrganizationDbClient;
  calls: {
    countArgs: unknown[];
    findManyArgs: unknown[];
    findFirstArgs: unknown[];
  };
} {
  const calls = {
    countArgs: [] as unknown[],
    findManyArgs: [] as unknown[],
    findFirstArgs: [] as unknown[],
  };

  function matchesWhere(
    org: FakeOrgRecord,
    where?: Prisma.OrganizationWhereInput,
  ): boolean {
    if (!where) return true;
    if (where.deletedAt === null && org.deletedAt !== null) return false;
    if (where.id && typeof where.id === "string" && org.id !== where.id) {
      return false;
    }
    if (where.status && org.status !== where.status) return false;
    if (
      where.organizationType &&
      org.organizationType !== where.organizationType
    ) {
      return false;
    }
    if (Array.isArray(where.OR) && where.OR.length > 0) {
      const orMatched = where.OR.some((clause) => {
        if (clause.name && typeof clause.name === "object" && "contains" in clause.name) {
          const needle = String(clause.name.contains).toLowerCase();
          return org.name.toLowerCase().includes(needle);
        }
        if (clause.code && typeof clause.code === "object" && "contains" in clause.code) {
          const needle = String(clause.code.contains).toLowerCase();
          return (org.code ?? "").toLowerCase().includes(needle);
        }
        return false;
      });
      if (!orMatched) return false;
    }
    return true;
  }

  function sortRecords(list: FakeOrgRecord[]): FakeOrgRecord[] {
    return [...list].sort((a, b) => {
      const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.id.localeCompare(b.id);
    });
  }

  const db = {
    organization: {
      count: async (args?: Prisma.OrganizationCountArgs) => {
        if (options?.shouldThrow) throw options.shouldThrow;
        calls.countArgs.push(args);
        return records.filter((r) => matchesWhere(r, args?.where)).length;
      },
      findMany: async (args?: Prisma.OrganizationFindManyArgs) => {
        if (options?.shouldThrow) throw options.shouldThrow;
        calls.findManyArgs.push(args);
        const filtered = sortRecords(
          records.filter((r) => matchesWhere(r, args?.where)),
        );
        const skip = args?.skip ?? 0;
        const take = args?.take ?? filtered.length;
        return filtered.slice(skip, skip + take).map((org) => ({
          id: org.id,
          name: org.name,
          code: org.code,
          organizationType: org.organizationType,
          contactEmail: org.contactEmail,
          phone: org.phone,
          status: org.status,
          createdAt: org.createdAt,
        }));
      },
      findFirst: async (args?: Prisma.OrganizationFindFirstArgs) => {
        if (options?.shouldThrow) throw options.shouldThrow;
        calls.findFirstArgs.push(args);
        const match = records.find((r) => matchesWhere(r, args?.where));
        if (!match) return null;
        return {
          id: match.id,
          name: match.name,
          code: match.code,
          description: match.description,
          organizationType: match.organizationType,
          contactEmail: match.contactEmail,
          phone: match.phone,
          website: match.website,
          country: match.country,
          region: match.region,
          city: match.city,
          streetAddress: match.streetAddress,
          estimatedFleetSize: match.estimatedFleetSize,
          status: match.status,
          createdAt: match.createdAt,
          updatedAt: match.updatedAt,
          _count: match._count,
        };
      },
    },
  } as unknown as OrganizationDbClient;

  return { db, calls };
}

const SAMPLE_ORGS: FakeOrgRecord[] = [
  {
    id: ORG_A_ID,
    name: "Abyssinia Logistics PLC",
    code: "VIF-00110",
    description: "Freight operations",
    organizationType: "PRIVATE_COMPANY",
    contactEmail: "info@abyssinia.example",
    phone: "+251111234567",
    website: "https://abyssinia.example",
    country: "Ethiopia",
    region: "Addis Ababa",
    city: "Addis Ababa",
    streetAddress: "Bole Road 12",
    estimatedFleetSize: "50-100",
    status: "ACTIVE",
    createdAt: new Date("2026-12-01T09:00:00Z"),
    updatedAt: new Date("2026-12-10T10:00:00Z"),
    deletedAt: null,
    _count: { users: 14, departments: 4, vehicles: 22, drivers: 18 },
  },
  {
    id: ORG_B_ID,
    name: "Highland Relief NGO",
    code: "VIF-00111",
    description: "Humanitarian fleet",
    organizationType: "NGO",
    contactEmail: "ops@highland.example",
    phone: null,
    website: "highland.example",
    country: "Ethiopia",
    region: "Oromia",
    city: "Adama",
    streetAddress: null,
    estimatedFleetSize: "20",
    status: "INACTIVE",
    createdAt: new Date("2026-12-05T09:00:00Z"),
    updatedAt: new Date("2026-12-12T10:00:00Z"),
    deletedAt: null,
    _count: { users: 5, departments: 2, vehicles: 7, drivers: 4 },
  },
  {
    id: ORG_C_ID,
    name: "Ministry Fleet Bureau",
    code: "VIF-00112",
    description: null,
    organizationType: "GOVERNMENT",
    contactEmail: "fleet@ministry.example",
    phone: "+251119998888",
    website: null,
    country: "Ethiopia",
    region: null,
    city: "Addis Ababa",
    streetAddress: null,
    estimatedFleetSize: null,
    status: "ACTIVE",
    createdAt: new Date("2026-12-05T09:00:00Z"),
    updatedAt: new Date("2026-12-15T10:00:00Z"),
    deletedAt: null,
    _count: { users: 32, departments: 6, vehicles: 45, drivers: 29 },
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    name: "Soft Deleted Org",
    code: "VIF-00113",
    description: "Removed",
    organizationType: "OTHER",
    contactEmail: "deleted@example.com",
    phone: null,
    website: null,
    country: null,
    region: null,
    city: null,
    streetAddress: null,
    estimatedFleetSize: null,
    status: "INACTIVE",
    createdAt: new Date("2026-12-20T09:00:00Z"),
    updatedAt: new Date("2026-12-20T09:00:00Z"),
    deletedAt: new Date("2026-12-21T09:00:00Z"),
    _count: { users: 1, departments: 1, vehicles: 0, drivers: 0 },
  },
];

test("Authorization: denies organization users and allows only System Administrators", async () => {
  const { db, calls } = makeFakeDb(SAMPLE_ORGS);

  const orgAdminCtx = makeAuthContext({
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    isSystemAdministrator: false,
    organizationId: ORG_A_ID,
    perms: [
      PERMISSIONS.ORG_VIEW,
      PERMISSIONS.ORG_UPDATE,
      PERMISSIONS.PLATFORM_ORGS_MANAGE,
    ],
  });
  const deptUserCtx = makeAuthContext({
    legacyRole: "DEPARTMENT_USER",
    isSystemAdministrator: false,
    organizationId: ORG_A_ID,
    perms: [PERMISSIONS.REQUESTS_VIEW],
  });

  await assert.rejects(
    () => queryPlatformOrganizations(orgAdminCtx, {}, db),
    ForbiddenError,
  );
  await assert.rejects(
    () => queryPlatformOrganizations(deptUserCtx, {}, db),
    ForbiddenError,
  );
  await assert.rejects(
    () => queryPlatformOrganizationDetails(orgAdminCtx, ORG_A_ID, db),
    ForbiddenError,
  );
  await assert.rejects(
    () => queryPlatformOrganizationDetails(deptUserCtx, ORG_A_ID, db),
    ForbiddenError,
  );

  // Denied requests must never touch the database
  assert.equal(calls.countArgs.length, 0);
  assert.equal(calls.findManyArgs.length, 0);
  assert.equal(calls.findFirstArgs.length, 0);
});

test("Helpers: validates UUIDs, query params, href preservation, and safe URLs", () => {
  assert.equal(isValidOrganizationId(ORG_A_ID), true);
  assert.equal(isValidOrganizationId("not-a-uuid"), false);
  assert.equal(isValidOrganizationId(""), false);
  assert.equal(isValidOrganizationId(null), false);

  const overlong = "x".repeat(ORGANIZATION_SEARCH_MAX_LENGTH + 25);
  const parsed = parseOrganizationDirectoryQuery({
    q: `  ${overlong}  `,
    status: "active",
    type: "ngo",
    page: "3",
  });
  assert.equal(parsed.search.length, ORGANIZATION_SEARCH_MAX_LENGTH);
  assert.equal(parsed.status, "ACTIVE");
  assert.equal(parsed.organizationType, "NGO");
  assert.equal(parsed.page, 3);
  assert.equal(parsed.hasActiveFilters, true);
  assert.equal(parsed.invalidFilterNotice, null);

  const invalid = parseOrganizationDirectoryQuery({
    status: "ARCHIVED",
    type: "UNKNOWN_TYPE",
    page: "-2",
  });
  assert.equal(invalid.status, undefined);
  assert.equal(invalid.organizationType, undefined);
  assert.equal(invalid.page, 1);
  assert.equal(invalid.hasActiveFilters, false);
  assert.ok(invalid.invalidFilterNotice?.includes("status"));
  assert.ok(invalid.invalidFilterNotice?.includes("organization type"));
  assert.ok(invalid.invalidFilterNotice?.includes("page number"));

  const suspendedQuery = parseOrganizationDirectoryQuery({
    status: "suspended",
  });
  assert.equal(suspendedQuery.status, "SUSPENDED");
  assert.equal(suspendedQuery.hasActiveFilters, true);
  assert.equal(suspendedQuery.invalidFilterNotice, null);

  const where = buildOrganizationDirectoryWhere({
    search: "VIF-00110",
    status: "ACTIVE",
    organizationType: "PRIVATE_COMPANY",
  });
  assert.deepEqual(where, {
    deletedAt: null,
    status: "ACTIVE",
    organizationType: "PRIVATE_COMPANY",
    OR: [
      { name: { contains: "VIF-00110", mode: "insensitive" } },
      { code: { contains: "VIF-00110", mode: "insensitive" } },
    ],
  });

  assert.equal(
    buildOrganizationDirectoryHref({
      page: 2,
      search: "Abyssinia",
      status: "ACTIVE",
      organizationType: "PRIVATE_COMPANY",
    }),
    "/admin/organizations?q=Abyssinia&status=ACTIVE&type=PRIVATE_COMPANY&page=2",
  );
  assert.equal(buildOrganizationDirectoryHref({ page: 1 }), "/admin/organizations");

  assert.equal(formatOrganizationStatus("ACTIVE"), "Active");
  assert.equal(formatOrganizationStatus("INACTIVE"), "Inactive");
  assert.equal(formatOrganizationStatus("SUSPENDED"), "Suspended");
  assert.equal(formatOrganizationType("PRIVATE_COMPANY"), "Private Company");
  assert.equal(formatOrganizationType("GOVERNMENT"), "Government");
  assert.equal(formatOrganizationType("NGO"), "NGO");
  assert.equal(formatOrganizationType("OTHER"), "Other");
  assert.equal(formatOrganizationType(null), "Not specified");
  assert.equal(
    formatOrganizationAddress({
      streetAddress: "Bole Road 12",
      city: "Addis Ababa",
      region: "Addis Ababa",
      country: "Ethiopia",
    }),
    "Bole Road 12, Addis Ababa, Addis Ababa, Ethiopia",
  );
  assert.equal(
    formatOrganizationAddress({
      streetAddress: null,
      city: null,
      region: null,
      country: null,
    }),
    null,
  );

  assert.equal(
    getSafeWebsiteUrl("https://example.org"),
    "https://example.org/",
  );
  assert.equal(getSafeWebsiteUrl("example.org"), "https://example.org/");
  assert.equal(getSafeWebsiteUrl("javascript:alert(1)"), null);
  assert.equal(getSafeWebsiteUrl("data:text/html,<script>"), null);
  assert.equal(getSafeWebsiteUrl(""), null);
});

test("Directory: lists non-deleted organizations with stable ordering and supports search, filters, and combined queries", async () => {
  const sysAdmin = makeAuthContext();
  const { db } = makeFakeDb(SAMPLE_ORGS);

  // Unfiltered list excludes soft-deleted record and orders deterministically (createdAt DESC, id ASC)
  const all = await queryPlatformOrganizations(sysAdmin, {}, db);
  assert.equal(all.totalCount, 3);
  assert.deepEqual(
    all.organizations.map((o) => o.id),
    [ORG_B_ID, ORG_C_ID, ORG_A_ID],
  );

  // Search by name (case-insensitive)
  const byName = await queryPlatformOrganizations(
    sysAdmin,
    { q: "abyssinia" },
    db,
  );
  assert.equal(byName.totalCount, 1);
  assert.equal(byName.organizations[0]?.id, ORG_A_ID);

  // Search by code (case-insensitive)
  const byCode = await queryPlatformOrganizations(
    sysAdmin,
    { q: "vif-00112" },
    db,
  );
  assert.equal(byCode.totalCount, 1);
  assert.equal(byCode.organizations[0]?.id, ORG_C_ID);

  // Filter by status
  const inactiveOnly = await queryPlatformOrganizations(
    sysAdmin,
    { status: "INACTIVE" },
    db,
  );
  assert.equal(inactiveOnly.totalCount, 1);
  assert.equal(inactiveOnly.organizations[0]?.id, ORG_B_ID);

  // Filter by organization type
  const govOnly = await queryPlatformOrganizations(
    sysAdmin,
    { type: "GOVERNMENT" },
    db,
  );
  assert.equal(govOnly.totalCount, 1);
  assert.equal(govOnly.organizations[0]?.id, ORG_C_ID);

  // Combined search + status + type + out-of-range page clamps to 1
  const combined = await queryPlatformOrganizations(
    sysAdmin,
    { q: "VIF-0011", status: "ACTIVE", type: "PRIVATE_COMPANY", page: "9" },
    db,
  );
  assert.equal(combined.totalCount, 1);
  assert.equal(combined.page, 1);
  assert.equal(combined.organizations[0]?.id, ORG_A_ID);

  // Empty search result
  const emptySearch = await queryPlatformOrganizations(
    sysAdmin,
    { q: "nonexistent-org-xyz" },
    db,
  );
  assert.equal(emptySearch.totalCount, 0);
  assert.equal(emptySearch.page, 1);
  assert.equal(emptySearch.pageCount, 1);
  assert.equal(emptySearch.organizations.length, 0);
});

test("Directory: server-side pagination slices results accurately and preserves filters", async () => {
  const sysAdmin = makeAuthContext();
  const manyOrgs: FakeOrgRecord[] = Array.from({ length: 20 }, (_, i) => ({
    ...SAMPLE_ORGS[0],
    id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    name: `Fleet Org ${String(i + 1).padStart(2, "0")}`,
    code: `VIF-${String(200 + i).padStart(5, "0")}`,
    status: i % 2 === 0 ? "ACTIVE" : "INACTIVE",
    createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)),
  }));
  const { db, calls } = makeFakeDb(manyOrgs);

  const page1 = await queryPlatformOrganizations(sysAdmin, { page: "1" }, db);
  assert.equal(page1.totalCount, 20);
  assert.equal(page1.pageCount, 2);
  assert.equal(page1.organizations.length, 15);

  const page2 = await queryPlatformOrganizations(sysAdmin, { page: "2" }, db);
  assert.equal(page2.totalCount, 20);
  assert.equal(page2.page, 2);
  assert.equal(page2.organizations.length, 5);

  // Verify no overlap across pages
  const page1Ids = new Set(page1.organizations.map((o) => o.id));
  for (const org of page2.organizations) {
    assert.equal(page1Ids.has(org.id), false);
  }

  // Verify skip/take passed to Prisma query
  assert.deepEqual(
    (calls.findManyArgs[1] as Prisma.OrganizationFindManyArgs).skip,
    15,
  );
  assert.deepEqual(
    (calls.findManyArgs[1] as Prisma.OrganizationFindManyArgs).take,
    15,
  );

  // Combined filter + pagination preserves active filters in returned query metadata
  const filtered = await queryPlatformOrganizations(
    sysAdmin,
    { q: "Fleet Org", status: "ACTIVE", page: "5" },
    db,
  );
  assert.equal(filtered.totalCount, 10);
  assert.equal(filtered.page, 1);
  assert.equal(filtered.query.search, "Fleet Org");
  assert.equal(filtered.query.status, "ACTIVE");
});

test("Details: returns profile and accurate non-deleted counts, rejects invalid IDs, omits soft-deleted orgs, and propagates DB errors", async () => {
  const sysAdmin = makeAuthContext();
  const { db, calls } = makeFakeDb(SAMPLE_ORGS);

  // Valid organization returns details and single-query _count excluding deletedAt records
  const details = await queryPlatformOrganizationDetails(sysAdmin, ORG_A_ID, db);
  assert.ok(details);
  assert.equal(details.name, "Abyssinia Logistics PLC");
  assert.equal(details.code, "VIF-00110");
  assert.deepEqual(details.statistics, {
    users: 14,
    departments: 4,
    vehicles: 22,
    drivers: 18,
  });
  assert.equal(calls.findFirstArgs.length, 1);
  const firstCall = calls.findFirstArgs[0] as Prisma.OrganizationFindFirstArgs;
  assert.deepEqual(firstCall.select?._count, {
    select: {
      users: { where: { deletedAt: null } },
      departments: { where: { deletedAt: null } },
      vehicles: { where: { deletedAt: null } },
      drivers: { where: { deletedAt: null } },
    },
  });

  // Invalid UUID returns null without querying DB
  const invalidDetails = await queryPlatformOrganizationDetails(
    sysAdmin,
    "not-a-valid-uuid",
    db,
  );
  assert.equal(invalidDetails, null);
  assert.equal(calls.findFirstArgs.length, 1);

  // Soft-deleted organization returns null
  const deletedDetails = await queryPlatformOrganizationDetails(
    sysAdmin,
    "44444444-4444-4444-8444-444444444444",
    db,
  );
  assert.equal(deletedDetails, null);

  // Database errors bubble cleanly to the Next.js error boundary
  const { db: failingDb } = makeFakeDb([], {
    shouldThrow: new Error("DB connection lost"),
  });
  await assert.rejects(
    () => queryPlatformOrganizations(sysAdmin, {}, failingDb),
    /DB connection lost/,
  );
  await assert.rejects(
    () => queryPlatformOrganizationDetails(sysAdmin, ORG_A_ID, failingDb),
    /DB connection lost/,
  );
});

test("Navigation: platform admin shell links /admin/organizations and org-user nav excludes it", async () => {
  const adminShellSource = await fs.readFile(
    path.resolve(process.cwd(), "components/admin/admin-shell.tsx"),
    "utf8",
  );
  assert.ok(adminShellSource.includes('href: "/admin/organizations"'));

  const orgAdminCtx = makeAuthContext({
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    isSystemAdministrator: false,
    organizationId: ORG_A_ID,
    perms: Object.values(PERMISSIONS),
  });
  assert.equal(
    buildOrganizationNavigation(orgAdminCtx).some(
      (item) => item.href === "/admin/organizations",
    ),
    false,
  );
  assert.equal(
    buildTransportNavigation(orgAdminCtx).some(
      (item) => item.href === "/admin/organizations",
    ),
    false,
  );
  assert.equal(
    buildDepartmentNavigation().some(
      (item) => item.href === "/admin/organizations",
    ),
    false,
  );
});

test("DB integration: Prisma query shapes and non-deleted operational statistics execute accurately", async () => {
  if (!process.env.DATABASE_URL) {
    return;
  }

  const { prisma } = await import("@/lib/prisma");
  const sysAdmin = makeAuthContext();
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
  const code = `T1-${suffix}`.slice(0, 20);
  const name = `Task1 Dir Org ${suffix}`;

  const org = await prisma.organization.create({
    data: {
      name,
      code,
      organizationType: "NGO",
      status: "INACTIVE",
      contactEmail: `dir-${suffix}@example.com`,
      phone: "+251110000000",
      city: "Addis Ababa",
      country: "Ethiopia",
    },
  });

  try {
    const deptActive = await prisma.department.create({
      data: { organizationId: org.id, name: "Active Dept", status: "ACTIVE" },
    });
    await prisma.department.create({
      data: {
        organizationId: org.id,
        name: "Deleted Dept",
        status: "INACTIVE",
        deletedAt: new Date(),
      },
    });
    await prisma.user.createMany({
      data: [
        {
          organizationId: org.id,
          departmentId: deptActive.id,
          firstName: "Active",
          lastName: "Member",
          email: `u1-${suffix}@example.com`,
          role: "DEPARTMENT_USER",
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          departmentId: deptActive.id,
          firstName: "Deleted",
          lastName: "Member",
          email: `u2-${suffix}@example.com`,
          role: "DEPARTMENT_USER",
          status: "INACTIVE",
          deletedAt: new Date(),
        },
      ],
    });
    await prisma.vehicle.createMany({
      data: [
        {
          organizationId: org.id,
          registrationNumber: `V1-${suffix.slice(-8)}`,
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          registrationNumber: `V2-${suffix.slice(-8)}`,
          status: "INACTIVE",
          deletedAt: new Date(),
        },
      ],
    });
    await prisma.driver.createMany({
      data: [
        {
          organizationId: org.id,
          firstName: "Active",
          lastName: "Driver",
          licenseNumber: `L1-${suffix}`,
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          firstName: "Deleted",
          lastName: "Driver",
          licenseNumber: `L2-${suffix}`,
          status: "INACTIVE",
          deletedAt: new Date(),
        },
      ],
    });

    const listResult = await queryPlatformOrganizations(sysAdmin, {
      q: code,
      status: "INACTIVE",
      type: "NGO",
    });
    assert.equal(listResult.totalCount, 1);
    assert.equal(listResult.organizations[0]?.id, org.id);

    const details = await queryPlatformOrganizationDetails(sysAdmin, org.id);
    assert.ok(details);
    assert.equal(details.code, code);
    assert.equal(details.status, "INACTIVE");
    assert.equal(details.organizationType, "NGO");
    assert.deepEqual(details.statistics, {
      users: 1,
      departments: 1,
      vehicles: 1,
      drivers: 1,
    });
  } finally {
    await prisma.driver.deleteMany({ where: { organizationId: org.id } });
    await prisma.vehicle.deleteMany({ where: { organizationId: org.id } });
    await prisma.user.deleteMany({ where: { organizationId: org.id } });
    await prisma.department.deleteMany({ where: { organizationId: org.id } });
    await prisma.organization.delete({ where: { id: org.id } });
    await prisma.$disconnect();
  }
});
