import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BUILT_IN_ROLES,
  PERMISSIONS,
  PLATFORM_ONLY_PERMISSIONS,
} from "./permissions";
import {
  CANONICAL_BUILT_IN_ROLE_DEFAULTS,
  CUSTOMIZABLE_BUILT_IN_ROLE_PERMISSIONS,
  CUSTOMIZABLE_DEFAULT_OFF_PERMISSIONS,
  getGlobalPermissionPolicy,
  getProtectedPermissionReason,
  INACTIVE_PERMISSIONS,
  isInactivePermission,
  isPermissionCustomizableForBuiltInRole,
  isPermissionEligibleForBuiltInRole,
  isPermissionProtectedForBuiltInRole,
  PERMISSION_DEPENDENCIES,
  PROTECTED_BUILT_IN_ROLE_PERMISSIONS,
} from "./role-policy";
import type { BuiltInRoleSlug } from "./types";

const EXPECTED_DEFAULT_COUNTS: Record<BuiltInRoleSlug, number> = {
  "org-admin": 27,
  "vice-org-admin": 22,
  "transport-manager": 42,
  "vice-transport-manager": 42,
  "department-user": 3,
  driver: 9,
};

const EXPECTED_PROTECTED_COUNTS: Record<BuiltInRoleSlug, number> = {
  "org-admin": 5,
  "vice-org-admin": 3,
  "transport-manager": 16,
  "vice-transport-manager": 12,
  "department-user": 3,
  driver: 2,
};

const EXPECTED_CUSTOMIZABLE_DEFAULT_COUNTS: Record<BuiltInRoleSlug, number> = {
  "org-admin": 22,
  "vice-org-admin": 19,
  "transport-manager": 26,
  "vice-transport-manager": 30,
  "department-user": 0,
  driver: 7,
};

const EXPECTED_CUSTOMIZABLE_DEFAULT_OFF_COUNTS: Record<BuiltInRoleSlug, number> = {
  "org-admin": 0,
  "vice-org-admin": 3,
  "transport-manager": 0,
  "vice-transport-manager": 0,
  "department-user": 0,
  driver: 0,
};

const MIGRATION_PATH = path.join(
  process.cwd(),
  "prisma/migrations/20261226212000_built_in_role_default_permissions/migration.sql",
);

function parseMigrationBackfillRows(sql: string): Map<string, Set<string>> {
  const insertStart = sql.indexOf('INSERT INTO "built_in_role_default_permissions"');
  assert.ok(insertStart !== -1, "Migration must contain INSERT INTO built_in_role_default_permissions");
  const insertEnd = sql.indexOf("ON CONFLICT", insertStart);
  assert.ok(insertEnd !== -1, "Migration INSERT must use ON CONFLICT DO NOTHING");

  const block = sql.slice(insertStart, insertEnd);
  const byRole = new Map<string, Set<string>>();

  for (const match of block.matchAll(/\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g)) {
    const [, roleSlug, permCode] = match;
    if (!byRole.has(roleSlug)) {
      byRole.set(roleSlug, new Set());
    }
    byRole.get(roleSlug)!.add(permCode);
  }

  return byRole;
}

test("canonical built-in role defaults match exact 145-row Phase 5 policy with 52 unique org permissions", () => {
  let totalDefaults = 0;
  let totalProtected = 0;
  let totalCustomizableDefaults = 0;
  let totalCustomizableDefaultOff = 0;
  let totalCustomizableEligible = 0;
  const uniqueUnion = new Set<string>();

  for (const slug of Object.values(BUILT_IN_ROLES)) {
    const defaults = CANONICAL_BUILT_IN_ROLE_DEFAULTS[slug];
    const protectedList = PROTECTED_BUILT_IN_ROLE_PERMISSIONS[slug];
    const defaultOffList = CUSTOMIZABLE_DEFAULT_OFF_PERMISSIONS[slug];
    const customizableList = CUSTOMIZABLE_BUILT_IN_ROLE_PERMISSIONS[slug];

    assert.equal(defaults.length, new Set(defaults).size, `Duplicate permission in ${slug}`);
    assert.equal(defaults.length, EXPECTED_DEFAULT_COUNTS[slug], `Unexpected default count for ${slug}`);
    assert.equal(protectedList.length, EXPECTED_PROTECTED_COUNTS[slug], `Unexpected protected count for ${slug}`);
    assert.equal(defaultOffList.length, EXPECTED_CUSTOMIZABLE_DEFAULT_OFF_COUNTS[slug], `Unexpected default-off count for ${slug}`);
    assert.equal(
      customizableList.length,
      EXPECTED_CUSTOMIZABLE_DEFAULT_COUNTS[slug] + EXPECTED_CUSTOMIZABLE_DEFAULT_OFF_COUNTS[slug],
      `Unexpected total customizable count for ${slug}`,
    );

    const protectedSet = new Set(protectedList);
    const defaultSet = new Set(defaults);
    for (const code of customizableList) {
      assert.equal(protectedSet.has(code), false, `${code} cannot be both protected and customizable on ${slug}`);
    }
    for (const code of defaultOffList) {
      assert.equal(defaultSet.has(code), false, `Default-off ${code} must not be in defaults for ${slug}`);
      assert.equal(customizableList.includes(code), true, `Default-off ${code} must be customizable for ${slug}`);
    }

    for (const code of defaults) {
      uniqueUnion.add(code);
    }

    totalDefaults += defaults.length;
    totalProtected += protectedList.length;
    totalCustomizableDefaults += defaults.length - protectedList.length;
    totalCustomizableDefaultOff += defaultOffList.length;
    totalCustomizableEligible += customizableList.length;
  }

  assert.equal(totalDefaults, 145);
  assert.equal(totalProtected, 41);
  assert.equal(totalCustomizableDefaults, 104);
  assert.equal(totalCustomizableDefaultOff, 3);
  assert.equal(totalCustomizableEligible, 107);
  assert.equal(uniqueUnion.size, 52);
});

test("archive permissions are default-on customizable for org-admin and default-off customizable for vice-org-admin", () => {
  const archivePerms = [
    PERMISSIONS.ORG_ARCHIVE_VIEW,
    PERMISSIONS.ORG_ARCHIVE_RESTORE,
    PERMISSIONS.ORG_ARCHIVE_DELETE,
  ];
  for (const code of archivePerms) {
    // org-admin: default enabled & customizable, not protected
    assert.equal(CANONICAL_BUILT_IN_ROLE_DEFAULTS["org-admin"].includes(code), true);
    assert.equal(isPermissionProtectedForBuiltInRole("org-admin", code), false);
    assert.equal(isPermissionEligibleForBuiltInRole("org-admin", code), true);

    // vice-org-admin: default-off & eligible customizable, not protected
    assert.equal(CANONICAL_BUILT_IN_ROLE_DEFAULTS["vice-org-admin"].includes(code), false);
    assert.equal(isPermissionProtectedForBuiltInRole("vice-org-admin", code), false);
    assert.equal(isPermissionEligibleForBuiltInRole("vice-org-admin", code), true);

    // other built-in roles: excluded and not eligible
    for (const slug of ["transport-manager", "vice-transport-manager", "department-user", "driver"] as const) {
      assert.equal(CANONICAL_BUILT_IN_ROLE_DEFAULTS[slug].includes(code), false);
      assert.equal(isPermissionEligibleForBuiltInRole(slug, code), false);
    }
  }
});

test("canonical defaults exclude platform-only, energy:*, and requests:delete", () => {
  const forbidden = [
    ...PLATFORM_ONLY_PERMISSIONS,
    PERMISSIONS.ENERGY_VIEW,
    PERMISSIONS.ENERGY_RECORD,
    PERMISSIONS.ENERGY_REQUEST,
    PERMISSIONS.ENERGY_APPROVE,
    PERMISSIONS.REQUESTS_DELETE,
  ];
  for (const slug of Object.values(BUILT_IN_ROLES)) {
    const defaults = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS[slug]);
    for (const code of forbidden) {
      assert.equal(defaults.has(code), false, `${code} must not appear in ${slug}`);
    }
  }
});

test("transport-manager and vice-transport-manager have identical 42-permission defaults", () => {
  const tm = new Set(CANONICAL_BUILT_IN_ROLE_DEFAULTS["transport-manager"]);
  const vtm = new Set(CANONICAL_BUILT_IN_ROLE_DEFAULTS["vice-transport-manager"]);
  assert.deepEqual(tm, vtm);
});

test("vice-org-admin matches org-admin minus org:update, org:roles:manage, and 3 archive permissions", () => {
  const oa = new Set(CANONICAL_BUILT_IN_ROLE_DEFAULTS["org-admin"]);
  const voa = new Set(CANONICAL_BUILT_IN_ROLE_DEFAULTS["vice-org-admin"]);
  oa.delete(PERMISSIONS.ORG_UPDATE);
  oa.delete(PERMISSIONS.ORG_ROLES_MANAGE);
  oa.delete(PERMISSIONS.ORG_ARCHIVE_VIEW);
  oa.delete(PERMISSIONS.ORG_ARCHIVE_RESTORE);
  oa.delete(PERMISSIONS.ORG_ARCHIVE_DELETE);
  assert.deepEqual(oa, voa);
});

test("org-admin and vice-org-admin exclude dispatch, trip execution, and GPS override permissions", () => {
  const disallowedForAdmins = [
    PERMISSIONS.TRIPS_DISPATCH,
    PERMISSIONS.TRIPS_CANCEL,
    PERMISSIONS.TRIPS_EXECUTE,
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.REQUESTS_CANCEL,
    PERMISSIONS.GPS_VIEW,
    PERMISSIONS.GPS_MANAGE,
    PERMISSIONS.GPS_OVERRIDE,
  ];
  for (const slug of ["org-admin", "vice-org-admin"] as const) {
    const defaults = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS[slug]);
    for (const code of disallowedForAdmins) {
      assert.equal(defaults.has(code), false, `${code} must not be in ${slug}`);
    }
  }
});

test("driver has no fleet-wide GPS permissions by default", () => {
  const driverDefaults = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS.driver);
  assert.equal(driverDefaults.has(PERMISSIONS.GPS_VIEW), false);
  assert.equal(driverDefaults.has(PERMISSIONS.GPS_MANAGE), false);
  assert.equal(driverDefaults.has(PERMISSIONS.GPS_OVERRIDE), false);
  assert.equal(driverDefaults.has(PERMISSIONS.GPS_REPORTS_VIEW), false);
});

test("catalog remains 59 total permissions (57 org + 2 platform-only)", () => {
  const allDefined = new Set<string>(Object.values(PERMISSIONS));
  assert.equal(allDefined.size, 59);
  const orgDefined = [...allDefined].filter((c) => !PLATFORM_ONLY_PERMISSIONS.has(c));
  assert.equal(orgDefined.length, 57);
  assert.equal(PLATFORM_ONLY_PERMISSIONS.size, 2);
});

test("protected and customizable checks enforce role-specific Phase 5 policy", () => {
  assert.equal(isPermissionProtectedForBuiltInRole("org-admin", PERMISSIONS.ORG_VIEW), true);
  assert.equal(isPermissionProtectedForBuiltInRole("org-admin", PERMISSIONS.ORG_UPDATE), true);
  assert.equal(isPermissionProtectedForBuiltInRole("org-admin", PERMISSIONS.ORG_ROLES_MANAGE), true);
  assert.equal(isPermissionProtectedForBuiltInRole("org-admin", PERMISSIONS.ORG_ROLES_ASSIGN), true);
  assert.equal(isPermissionProtectedForBuiltInRole("org-admin", PERMISSIONS.ORG_USERS_MANAGE), true);
  assert.equal(isPermissionCustomizableForBuiltInRole("org-admin", PERMISSIONS.ORG_DEPARTMENTS_MANAGE), true);

  assert.equal(isPermissionProtectedForBuiltInRole("transport-manager", PERMISSIONS.GPS_VIEW), true);
  assert.equal(isPermissionCustomizableForBuiltInRole("vice-transport-manager", PERMISSIONS.GPS_VIEW), true);

  assert.equal(isPermissionProtectedForBuiltInRole("department-user", PERMISSIONS.REQUESTS_VIEW), true);
  assert.equal(isPermissionProtectedForBuiltInRole("department-user", PERMISSIONS.REQUESTS_CREATE), true);
  assert.equal(isPermissionProtectedForBuiltInRole("department-user", PERMISSIONS.REQUESTS_CANCEL), true);
  assert.equal(isPermissionEligibleForBuiltInRole("department-user", PERMISSIONS.VEHICLES_VIEW), false);

  for (const slug of Object.values(BUILT_IN_ROLES)) {
    for (const platPerm of PLATFORM_ONLY_PERMISSIONS) {
      assert.equal(isPermissionProtectedForBuiltInRole(slug, platPerm), true);
      assert.equal(isPermissionCustomizableForBuiltInRole(slug, platPerm), false);
      assert.ok(getProtectedPermissionReason(slug, platPerm));
    }
  }
});

test("global permission policy classifies platform, system-protected, and customizable permissions", () => {
  assert.equal(getGlobalPermissionPolicy(PERMISSIONS.PLATFORM_ORGS_MANAGE), "PLATFORM_PROTECTED");
  assert.equal(getGlobalPermissionPolicy(PERMISSIONS.PLATFORM_USERS_MANAGE), "PLATFORM_PROTECTED");
  assert.equal(getGlobalPermissionPolicy(PERMISSIONS.ORG_VIEW), "SYSTEM_PROTECTED");
  assert.equal(getGlobalPermissionPolicy(PERMISSIONS.TRIPS_DISPATCH), "SYSTEM_PROTECTED");
  assert.equal(getGlobalPermissionPolicy(PERMISSIONS.TRIPS_EXECUTE), "SYSTEM_PROTECTED");
  assert.equal(getGlobalPermissionPolicy(PERMISSIONS.MAINTENANCE_VIEW), "ORGANIZATION_CUSTOMIZABLE");
});

test("four legacy energy permissions are flagged inactive", () => {
  assert.equal(INACTIVE_PERMISSIONS.size, 4);
  assert.equal(isInactivePermission(PERMISSIONS.ENERGY_VIEW), true);
  assert.equal(isInactivePermission(PERMISSIONS.ENERGY_RECORD), true);
  assert.equal(isInactivePermission(PERMISSIONS.ENERGY_REQUEST), true);
  assert.equal(isInactivePermission(PERMISSIONS.ENERGY_APPROVE), true);
  assert.equal(isInactivePermission(PERMISSIONS.VEHICLES_VIEW), false);
});

test("only org:users:manage + org:roles:assign is classified as AUTHORIZATION_DEPENDENCY", () => {
  const authDeps = PERMISSION_DEPENDENCIES.filter(
    (d) => d.kind === "AUTHORIZATION_DEPENDENCY",
  );
  assert.equal(authDeps.length, 1);
  assert.deepEqual(
    new Set(authDeps[0].permissions),
    new Set([PERMISSIONS.ORG_USERS_MANAGE, PERMISSIONS.ORG_ROLES_ASSIGN]),
  );
});

test("migration SQL backfill matches TypeScript 145-row canonical defaults verbatim", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const fromSql = parseMigrationBackfillRows(sql);

  assert.equal(fromSql.size, 6);
  for (const slug of Object.values(BUILT_IN_ROLES)) {
    const sqlSet = fromSql.get(slug);
    assert.ok(sqlSet, `Missing role ${slug} in migration backfill`);
    const tsSet = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS[slug]);
    assert.deepEqual(sqlSet, tsSet, `SQL backfill mismatch for ${slug}`);
  }
});

test("migration validates exact 145-row counts before any writes", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const fnStart = sql.indexOf("CREATE OR REPLACE FUNCTION provision_organization_built_in_roles");
  assert.ok(fnStart !== -1);
  const fnBody = sql.slice(fnStart);

  for (const [slug, count] of Object.entries(EXPECTED_DEFAULT_COUNTS)) {
    assert.ok(
      fnBody.includes(`('${slug}', ${count})`),
      `Missing exact count check (${slug}: ${count}) in provisioning function`,
    );
  }

  const checkIdx = fnBody.indexOf("IF v_default_count <> rec_check.expected_count THEN");
  const orgRoleInsertIdx = fnBody.indexOf("INSERT INTO organization_roles");
  const rolePermInsertIdx = fnBody.indexOf("INSERT INTO role_permissions");
  assert.ok(checkIdx !== -1 && orgRoleInsertIdx !== -1 && rolePermInsertIdx !== -1);
  assert.ok(checkIdx < orgRoleInsertIdx);
  assert.ok(checkIdx < rolePermInsertIdx);
});
