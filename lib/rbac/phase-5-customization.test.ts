import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { BUILT_IN_ROLES, PERMISSIONS, PLATFORM_ONLY_PERMISSIONS } from "./permissions";
import {
  CANONICAL_BUILT_IN_ROLE_DEFAULTS,
  classifyBuiltInPermissionDisplayState,
  compareRolePermissionsToBaseline,
  groupBuiltInPermissionsForDisplay,
  isPermissionEligibleForBuiltInRole,
  isPermissionProtectedForBuiltInRole,
  resolveEffectiveRolePermissionState,
} from "./role-policy";
import type { BuiltInRoleSlug } from "./types";

const PHASE_5_MIGRATION_PATH = path.join(
  process.cwd(),
  "prisma/migrations/20261227132000_phase_5_rbac_overrides_and_audit/migration.sql",
);

const CUSTOMIZATION_SERVICE_PATH = path.join(
  process.cwd(),
  "lib/rbac/role-customization.ts",
);

const ROLES_ACTIONS_PATH = path.join(
  process.cwd(),
  "app/organization/roles/actions.ts",
);

// ============================================================
// 1. RUNTIME UNIT TESTS: effective state & display state mapping
// ============================================================

test("resolveEffectiveRolePermissionState covers all 6 default x override combinations", () => {
  assert.deepEqual(resolveEffectiveRolePermissionState(true, null), {
    effective: true,
    isBaseline: true,
  });
  assert.deepEqual(resolveEffectiveRolePermissionState(true, "GRANT"), {
    effective: true,
    isBaseline: true,
  });
  assert.deepEqual(resolveEffectiveRolePermissionState(true, "REVOKE"), {
    effective: false,
    isBaseline: false,
  });
  assert.deepEqual(resolveEffectiveRolePermissionState(false, null), {
    effective: false,
    isBaseline: false,
  });
  assert.deepEqual(resolveEffectiveRolePermissionState(false, "REVOKE"), {
    effective: false,
    isBaseline: false,
  });
  assert.deepEqual(resolveEffectiveRolePermissionState(false, "GRANT"), {
    effective: true,
    isBaseline: false,
  });
});

test("classifyBuiltInPermissionDisplayState enforces protected, customizable, default-off, and ineligible states", () => {
  // Protected permission on org-admin remains PROTECTED even if a REVOKE override existed
  const protectedAdmin = classifyBuiltInPermissionDisplayState({
    roleSlug: "org-admin",
    permissionCode: PERMISSIONS.ORG_ROLES_MANAGE,
    isCanonicalDefault: true,
    overrideAction: "REVOKE",
  });
  assert.equal(protectedAdmin.state, "PROTECTED");
  assert.equal(protectedAdmin.isProtected, true);
  assert.equal(protectedAdmin.isEligible, false);
  assert.equal(protectedAdmin.effective, true);
  assert.ok(protectedAdmin.protectedReason);

  // Archive permission on org-admin: default enabled & customizable
  const orgAdminArchive = classifyBuiltInPermissionDisplayState({
    roleSlug: "org-admin",
    permissionCode: PERMISSIONS.ORG_ARCHIVE_VIEW,
    isCanonicalDefault: true,
    overrideAction: null,
  });
  assert.equal(orgAdminArchive.state, "DEFAULT_ENABLED");
  assert.equal(orgAdminArchive.effective, true);
  assert.equal(orgAdminArchive.isEligible, true);

  // Archive permission on vice-org-admin: default-off & AVAILABLE_TO_GRANT
  const viceArchiveDefault = classifyBuiltInPermissionDisplayState({
    roleSlug: "vice-org-admin",
    permissionCode: PERMISSIONS.ORG_ARCHIVE_VIEW,
    isCanonicalDefault: false,
    overrideAction: null,
  });
  assert.equal(viceArchiveDefault.state, "AVAILABLE_TO_GRANT");
  assert.equal(viceArchiveDefault.effective, false);
  assert.equal(viceArchiveDefault.isEligible, true);

  // Archive permission on vice-org-admin when granted: EXPLICITLY_GRANTED
  const viceArchiveGranted = classifyBuiltInPermissionDisplayState({
    roleSlug: "vice-org-admin",
    permissionCode: PERMISSIONS.ORG_ARCHIVE_RESTORE,
    isCanonicalDefault: false,
    overrideAction: "GRANT",
  });
  assert.equal(viceArchiveGranted.state, "EXPLICITLY_GRANTED");
  assert.equal(viceArchiveGranted.effective, true);
  assert.equal(viceArchiveGranted.isEligible, true);

  // Explicitly revoked default customizable permission
  const explicitlyRevoked = classifyBuiltInPermissionDisplayState({
    roleSlug: "org-admin",
    permissionCode: PERMISSIONS.VEHICLES_VIEW,
    isCanonicalDefault: true,
    overrideAction: "REVOKE",
  });
  assert.equal(explicitlyRevoked.state, "EXPLICITLY_REVOKED");
  assert.equal(explicitlyRevoked.effective, false);
  assert.equal(explicitlyRevoked.isEligible, true);

  // Disallowed permission for role (e.g. GPS override on org-admin)
  const notEligible = classifyBuiltInPermissionDisplayState({
    roleSlug: "org-admin",
    permissionCode: PERMISSIONS.GPS_OVERRIDE,
    isCanonicalDefault: false,
    overrideAction: null,
  });
  assert.equal(notEligible.state, "NOT_ELIGIBLE");
  assert.equal(notEligible.effective, false);
  assert.equal(notEligible.isEligible, false);

  // Platform-only permission is always protected and ineligible
  for (const code of PLATFORM_ONLY_PERMISSIONS) {
    const plat = classifyBuiltInPermissionDisplayState({
      roleSlug: "org-admin",
      permissionCode: code,
      isCanonicalDefault: false,
      overrideAction: "GRANT",
    });
    assert.equal(plat.state, "PROTECTED");
    assert.equal(plat.isEligible, false);
    assert.equal(plat.effective, false);
  }
});

test("compareRolePermissionsToBaseline accurately diffs added, removed, and unchanged", () => {
  const diff = compareRolePermissionsToBaseline("department-user", [
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.VEHICLES_VIEW,
  ]);
  assert.deepEqual(diff.added, [PERMISSIONS.VEHICLES_VIEW]);
  assert.deepEqual(diff.removed, [PERMISSIONS.REQUESTS_CANCEL]);
  assert.deepEqual(diff.unchanged, [
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.REQUESTS_VIEW,
  ]);
});

// ============================================================
// 2. STATIC STRUCTURAL / SQL SECURITY CONTRACT TESTS
// ============================================================

test("Phase 5 migration enforces DB-backed policy table, override trigger, and append-only audit", () => {
  const sql = fs.readFileSync(PHASE_5_MIGRATION_PATH, "utf8");

  // Policy table created & locked down against unauthorized writes
  assert.ok(sql.includes('CREATE TABLE "built_in_role_permission_policies"'));
  assert.ok(sql.includes('REVOKE INSERT, UPDATE, DELETE ON "built_in_role_permission_policies" FROM PUBLIC;'));
  assert.ok(sql.includes('GRANT SELECT ON "built_in_role_permission_policies" TO vifleet_rbac_provisioner;'));
  assert.ok(sql.includes("trg_built_in_role_permission_policies_validate"));

  // Default-off archive policy rows for vice-org-admin
  assert.ok(sql.includes("('vice-org-admin', 'org:archive:view')"));
  assert.ok(sql.includes("('vice-org-admin', 'org:archive:restore')"));
  assert.ok(sql.includes("('vice-org-admin', 'org:archive:delete')"));

  // DB-level trigger validates every INSERT/UPDATE/DELETE on role_permission_overrides
  assert.ok(sql.includes("trg_role_permission_overrides_validate"));
  assert.ok(sql.includes('BEFORE INSERT OR UPDATE OR DELETE ON "role_permission_overrides"'));
  assert.ok(sql.includes("Override organization_id must match OrganizationRole organization_id"));
  assert.ok(sql.includes("Role permission overrides are only allowed for BUILT_IN roles"));
  assert.ok(sql.includes("Platform-only permissions cannot be overridden on organization roles"));
  assert.ok(sql.includes("is not eligible for built-in role"));
  assert.ok(sql.includes("cannot be overridden on built-in role"));

  // Append-only trigger on role_permission_audit_events
  assert.ok(sql.includes("trg_role_permission_audit_events_append_only"));
  assert.ok(sql.includes('BEFORE UPDATE OR DELETE ON "role_permission_audit_events"'));
  assert.ok(sql.includes("role_permission_audit_events is append-only"));

  // No client-controlled GUC used to bypass role_permissions trigger
  assert.equal(sql.includes("allow_role_permission"), false);
  assert.ok(sql.includes("CURRENT_USER <> 'vifleet_rbac_provisioner'"));

  // Policy-enforced SECURITY DEFINER sync helper
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION sync_built_in_role_effective_permissions("));
  assert.ok(sql.includes("OWNER TO vifleet_rbac_provisioner"));
  assert.ok(sql.includes("REVOKE ALL ON FUNCTION sync_built_in_role_effective_permissions(UUID, UUID) FROM PUBLIC"));
  assert.ok(sql.includes("SET search_path = public, pg_temp"));
  assert.ok(sql.includes("p.is_default = TRUE\n          AND p.is_customizable = FALSE"));

  // Provisioning checks 145 defaults and 41/107 policy counts
  assert.ok(sql.includes("('org-admin', 27)"));
  assert.ok(sql.includes("v_policy_protected <> 41 OR v_policy_customizable <> 107"));
});

test("role-customization service wraps mutations with advisory lock, sync, audit, and continuity check", () => {
  const src = fs.readFileSync(CUSTOMIZATION_SERVICE_PATH, "utf8");

  assert.ok(src.includes("acquireOrganizationRbacLock(tx, organizationId)"));
  assert.ok(src.includes("sync_built_in_role_effective_permissions"));
  assert.ok(src.includes("assertOrganizationContinuityAfterMutation(tx, organizationId)"));
  assert.ok(src.includes("rolePermissionAuditEvent.create("));
  assert.ok(src.includes("rolePermissionAuditEvent.createMany("));
  assert.ok(src.includes("RolePermissionAuditAction.RESTORE_DEFAULT"));
  assert.ok(src.includes("isPermissionProtectedForBuiltInRole("));
  assert.ok(src.includes("isPermissionEligibleForBuiltInRole("));
});

test("M1: roles server action maps LockoutProtectionError guard to UI error keys", () => {
  const src = fs.readFileSync(ROLES_ACTIONS_PATH, "utf8");
  assert.ok(src.includes('err.guard === "ADMIN_LOCKOUT"'));
  assert.ok(src.includes('"last-admin-protected"'));
  assert.ok(src.includes('"last-dispatcher-protected"'));
});

// ============================================================
// 3. THREE-SECTION GROUPING TESTS ACROSS ALL SIX BUILT-IN ROLES
// ============================================================

const EXPECTED_SECTION_COUNTS: Record<
  BuiltInRoleSlug,
  { protected: number; granted: number; eligible: number }
> = {
  "org-admin": { protected: 5, granted: 22, eligible: 0 },
  "vice-org-admin": { protected: 3, granted: 19, eligible: 3 },
  "transport-manager": { protected: 16, granted: 26, eligible: 0 },
  "vice-transport-manager": { protected: 12, granted: 30, eligible: 0 },
  "department-user": { protected: 3, granted: 0, eligible: 0 },
  driver: { protected: 2, granted: 7, eligible: 0 },
};

function buildDisplayItemsForRole(
  slug: BuiltInRoleSlug,
  overrides: Record<string, "GRANT" | "REVOKE"> = {},
) {
  const orgCodes = Object.values(PERMISSIONS).filter(
    (code) => !PLATFORM_ONLY_PERMISSIONS.has(code),
  );
  const defaults = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS[slug]);

  return orgCodes.map((code) => {
    const isCanonicalDefault = defaults.has(code);
    const overrideAction = overrides[code] ?? null;
    const classified = classifyBuiltInPermissionDisplayState({
      roleSlug: slug,
      permissionCode: code,
      isCanonicalDefault,
      overrideAction,
    });
    return {
      code,
      state: classified.state,
      isProtected: classified.isProtected,
      isEligible: classified.isEligible,
      isEffective: classified.effective,
    };
  });
}

test("all six built-in roles partition strictly into Protected, Granted, and Eligible with excluded permissions omitted", () => {
  for (const slug of Object.values(BUILT_IN_ROLES)) {
    const items = buildDisplayItemsForRole(slug);
    const grouped = groupBuiltInPermissionsForDisplay(items);
    const expected = EXPECTED_SECTION_COUNTS[slug];

    assert.equal(grouped.protectedPermissions.length, expected.protected, `${slug} protected count`);
    assert.equal(grouped.grantedPermissions.length, expected.granted, `${slug} granted count`);
    assert.equal(grouped.eligiblePermissions.length, expected.eligible, `${slug} eligible count`);

    const protCodes = new Set(grouped.protectedPermissions.map((p) => p.code));
    const grantCodes = new Set(grouped.grantedPermissions.map((p) => p.code));
    const eligCodes = new Set(grouped.eligiblePermissions.map((p) => p.code));

    for (const item of items) {
      if (isPermissionProtectedForBuiltInRole(slug, item.code)) {
        assert.equal(protCodes.has(item.code), true);
        assert.equal(grantCodes.has(item.code), false);
        assert.equal(eligCodes.has(item.code), false);
      } else if (isPermissionEligibleForBuiltInRole(slug, item.code)) {
        assert.equal(protCodes.has(item.code), false);
        assert.equal(grantCodes.has(item.code) !== eligCodes.has(item.code), true);
      } else {
        // Excluded permissions must never appear in any section
        assert.equal(protCodes.has(item.code), false, `Excluded ${item.code} leaked into Protected for ${slug}`);
        assert.equal(grantCodes.has(item.code), false, `Excluded ${item.code} leaked into Granted for ${slug}`);
        assert.equal(eligCodes.has(item.code), false, `Excluded ${item.code} leaked into Eligible for ${slug}`);
      }
    }
  }
});

test("Grant moves vice-org-admin archive permission from Eligible to Granted, Revoke moves it back, and Restore matches baseline", () => {
  // Baseline
  const base = groupBuiltInPermissionsForDisplay(
    buildDisplayItemsForRole("vice-org-admin"),
  );
  assert.ok(base.eligiblePermissions.some((p) => p.code === PERMISSIONS.ORG_ARCHIVE_VIEW));
  assert.equal(base.grantedPermissions.some((p) => p.code === PERMISSIONS.ORG_ARCHIVE_VIEW), false);

  // After Grant
  const afterGrant = groupBuiltInPermissionsForDisplay(
    buildDisplayItemsForRole("vice-org-admin", {
      [PERMISSIONS.ORG_ARCHIVE_VIEW]: "GRANT",
    }),
  );
  assert.equal(afterGrant.eligiblePermissions.some((p) => p.code === PERMISSIONS.ORG_ARCHIVE_VIEW), false);
  assert.ok(afterGrant.grantedPermissions.some((p) => p.code === PERMISSIONS.ORG_ARCHIVE_VIEW));

  // Revoke a default customizable permission on org-admin -> moves from Granted to Eligible
  const oaAfterRevoke = groupBuiltInPermissionsForDisplay(
    buildDisplayItemsForRole("org-admin", {
      [PERMISSIONS.VEHICLES_VIEW]: "REVOKE",
    }),
  );
  assert.equal(oaAfterRevoke.grantedPermissions.some((p) => p.code === PERMISSIONS.VEHICLES_VIEW), false);
  assert.ok(oaAfterRevoke.eligiblePermissions.some((p) => p.code === PERMISSIONS.VEHICLES_VIEW));

  // Restore defaults (clear overrides) returns exact baseline counts
  const oaRestored = groupBuiltInPermissionsForDisplay(
    buildDisplayItemsForRole("org-admin", {}),
  );
  assert.equal(oaRestored.grantedPermissions.length, 22);
  assert.equal(oaRestored.eligiblePermissions.length, 0);
});

test("built-in role detail page renders Protected, Granted, Eligible in order with no excluded section", () => {
  const pageSrc = fs.readFileSync(
    path.join(process.cwd(), "app/organization/roles/[id]/page.tsx"),
    "utf8",
  );
  const idxProtected = pageSrc.indexOf("1. Protected (");
  const idxGranted = pageSrc.indexOf("2. Granted (");
  const idxEligible = pageSrc.indexOf("3. Eligible (");
  assert.ok(idxProtected !== -1 && idxGranted !== -1 && idxEligible !== -1);
  assert.ok(idxProtected < idxGranted && idxGranted < idxEligible);
  assert.ok(pageSrc.includes("groupBuiltInPermissionsForDisplay("));
  assert.ok(pageSrc.includes('BuiltInPermissionActionButton variant="revoke"'));
  assert.ok(pageSrc.includes('BuiltInPermissionActionButton variant="grant"'));
  assert.equal(pageSrc.includes("Built-in Role Permission Matrix"), false);
});
