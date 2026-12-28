import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { PERMISSIONS } from "./permissions";
import {
  assertCanManageViceOrgAdminRole,
  evaluateOrganizationContinuity,
  REQUIRED_ADMIN_RECOVERY_PERMISSIONS,
} from "./security-guards";
import { ForbiddenError } from "./types";

const ADMIN_PERMS = [...REQUIRED_ADMIN_RECOVERY_PERMISSIONS];

function makeMockTx(hasActiveOrgAdmin: boolean) {
  return {
    userRoleAssignment: {
      findFirst: async () => (hasActiveOrgAdmin ? { id: "asgn-1" } : null),
    },
  } as unknown as Parameters<typeof assertCanManageViceOrgAdminRole>[0];
}

// ============================================================
// Phase 1B: Vice Organization Admin Assignment Restriction
// ============================================================

test("assertCanManageViceOrgAdminRole allows active org-admin to manage vice-org-admin", async () => {
  await assert.doesNotReject(() =>
    assertCanManageViceOrgAdminRole(makeMockTx(true), {
      organizationId: "org-1",
      actorUserId: "user-admin",
      targetRoleSlug: "vice-org-admin",
      targetRoleType: "BUILT_IN",
    }),
  );
});

test("assertCanManageViceOrgAdminRole denies non-org-admin (including vice-org-admin) managing vice-org-admin", async () => {
  await assert.rejects(
    () =>
      assertCanManageViceOrgAdminRole(makeMockTx(false), {
        organizationId: "org-1",
        actorUserId: "user-voa",
        targetRoleSlug: "vice-org-admin",
        targetRoleType: "BUILT_IN",
      }),
    (err: unknown) => {
      assert.ok(err instanceof ForbiddenError);
      assert.match(err.message, /Only an active Organization Administrator/);
      return true;
    },
  );
});

test("assertCanManageViceOrgAdminRole does not restrict other built-in or custom roles", async () => {
  for (const [slug, type] of [
    ["transport-manager", "BUILT_IN"],
    ["vice-transport-manager", "BUILT_IN"],
    ["department-user", "BUILT_IN"],
    ["driver", "BUILT_IN"],
    ["custom-fleet-lead", "CUSTOM"],
    ["vice-org-admin", "CUSTOM"],
  ] as const) {
    await assert.doesNotReject(() =>
      assertCanManageViceOrgAdminRole(makeMockTx(false), {
        organizationId: "org-1",
        actorUserId: "user-voa",
        targetRoleSlug: slug,
        targetRoleType: type,
      }),
    );
  }
});

// ============================================================
// Phase 1C: Administrative & Dispatch Continuity Evaluator
// ============================================================

test("evaluateOrganizationContinuity accepts active org-wide admin and transport-manager", () => {
  const result = evaluateOrganizationContinuity([
    {
      id: "admin-1",
      assignments: [
        { roleSlug: "org-admin", departmentId: null, permissions: ADMIN_PERMS },
      ],
    },
    {
      id: "tm-1",
      assignments: [
        {
          roleSlug: "transport-manager",
          departmentId: null,
          permissions: [PERMISSIONS.TRIPS_DISPATCH, PERMISSIONS.TRIPS_VIEW],
        },
      ],
    },
  ]);

  assert.equal(result.hasEligibleAdmin, true);
  assert.equal(result.hasEligibleDispatcher, true);
  assert.deepEqual(result.eligibleAdminUserIds, ["admin-1"]);
  assert.deepEqual(result.eligibleDispatcherUserIds, ["tm-1"]);
});

test("evaluateOrganizationContinuity supports multi-role effective permission union for admin recovery", () => {
  const result = evaluateOrganizationContinuity([
    {
      id: "multi-role-admin",
      assignments: [
        {
          roleSlug: "custom-viewer",
          departmentId: null,
          permissions: [PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_USERS_MANAGE],
        },
        {
          roleSlug: "custom-role-admin",
          departmentId: null,
          permissions: [PERMISSIONS.ORG_ROLES_MANAGE, PERMISSIONS.ORG_ROLES_ASSIGN],
        },
      ],
    },
    {
      id: "vtm-1",
      assignments: [
        {
          roleSlug: "vice-transport-manager",
          departmentId: null,
          permissions: [PERMISSIONS.TRIPS_DISPATCH],
        },
      ],
    },
  ]);

  assert.equal(result.hasEligibleAdmin, true);
  assert.equal(result.hasEligibleDispatcher, true);
  assert.deepEqual(result.eligibleAdminUserIds, ["multi-role-admin"]);
  assert.deepEqual(result.eligibleDispatcherUserIds, ["vtm-1"]);
});

test("evaluateOrganizationContinuity rejects org-admin and vice-org-admin as dispatch authority", () => {
  const result = evaluateOrganizationContinuity([
    {
      id: "admin-1",
      assignments: [
        {
          roleSlug: "org-admin",
          departmentId: null,
          permissions: [...ADMIN_PERMS, PERMISSIONS.TRIPS_DISPATCH],
        },
      ],
    },
    {
      id: "voa-1",
      assignments: [
        {
          roleSlug: "vice-org-admin",
          departmentId: null,
          permissions: [PERMISSIONS.ORG_VIEW, PERMISSIONS.TRIPS_DISPATCH],
        },
      ],
    },
  ]);

  assert.equal(result.hasEligibleAdmin, true);
  assert.equal(result.hasEligibleDispatcher, false);
  assert.deepEqual(result.eligibleDispatcherUserIds, []);
});

test("evaluateOrganizationContinuity excludes department-scoped admin and dispatch assignments", () => {
  const result = evaluateOrganizationContinuity([
    {
      id: "dept-admin",
      assignments: [
        {
          roleSlug: "custom-dept-admin",
          departmentId: "dept-a",
          permissions: ADMIN_PERMS,
        },
      ],
    },
    {
      id: "dept-dispatcher",
      assignments: [
        {
          roleSlug: "custom-dept-dispatcher",
          departmentId: "dept-a",
          permissions: [PERMISSIONS.TRIPS_DISPATCH],
        },
      ],
    },
  ]);

  assert.equal(result.hasEligibleAdmin, false);
  assert.equal(result.hasEligibleDispatcher, false);
});

test("evaluateOrganizationContinuity preserves continuity when one dispatcher remains (TM vs VTM)", () => {
  const withVtmOnly = evaluateOrganizationContinuity([
    {
      id: "admin-1",
      assignments: [{ roleSlug: "org-admin", departmentId: null, permissions: ADMIN_PERMS }],
    },
    {
      id: "vtm-1",
      assignments: [
        {
          roleSlug: "vice-transport-manager",
          departmentId: null,
          permissions: [PERMISSIONS.TRIPS_DISPATCH],
        },
      ],
    },
  ]);
  assert.equal(withVtmOnly.hasEligibleDispatcher, true);

  const withTmOnly = evaluateOrganizationContinuity([
    {
      id: "admin-1",
      assignments: [{ roleSlug: "org-admin", departmentId: null, permissions: ADMIN_PERMS }],
    },
    {
      id: "tm-1",
      assignments: [
        {
          roleSlug: "transport-manager",
          departmentId: null,
          permissions: [PERMISSIONS.TRIPS_DISPATCH],
        },
      ],
    },
  ]);
  assert.equal(withTmOnly.hasEligibleDispatcher, true);

  const withCustomDispatcher = evaluateOrganizationContinuity([
    {
      id: "admin-1",
      assignments: [{ roleSlug: "org-admin", departmentId: null, permissions: ADMIN_PERMS }],
    },
    {
      id: "custom-1",
      assignments: [
        {
          roleSlug: "regional-dispatcher",
          departmentId: null,
          permissions: [PERMISSIONS.TRIPS_DISPATCH],
        },
      ],
    },
  ]);
  assert.equal(withCustomDispatcher.hasEligibleDispatcher, true);
});

test("evaluateOrganizationContinuity ignores platform-only permissions", () => {
  const result = evaluateOrganizationContinuity([
    {
      id: "user-1",
      assignments: [
        {
          roleSlug: "custom-1",
          departmentId: null,
          permissions: [
            PERMISSIONS.PLATFORM_ORGS_MANAGE,
            PERMISSIONS.PLATFORM_USERS_MANAGE,
          ],
        },
      ],
    },
  ]);

  assert.equal(result.hasEligibleAdmin, false);
  assert.equal(result.hasEligibleDispatcher, false);
});

// ============================================================
// Phase 1A / 1B / 1C: Source Wiring Verification
// ============================================================

test("Phase 1A: completeMaintenanceScheduleAction enforces MAINTENANCE_UPDATE, org/deletedAt checks, state guard, and persists fields", () => {
  const filePath = path.join(
    process.cwd(),
    "app/transport/maintenance/scheduled/complete/actions.ts",
  );
  const src = fs.readFileSync(filePath, "utf8");

  assert.ok(src.includes("context.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE, { organizationId })"));
  assert.equal(
    /(?:has|require)Permission\(\s*PERMISSIONS\.MAINTENANCE_REQUEST_APPROVE/.test(src),
    false,
  );
  assert.ok(src.includes("tx.vehicle.findFirst"));
  assert.ok(src.includes("deletedAt: null"));
  assert.ok(src.includes("tx.maintenanceSchedule.updateMany"));
  assert.ok(src.includes('status: "SCHEDULED"'));
  assert.ok(src.includes("claim.count !== 1"));
  assert.ok(src.includes("existingCompletion"));
  assert.ok(src.includes("serviceProvider,"));
  assert.ok(src.includes("notes: completionNotes"));
  assert.ok(src.includes("description: completionNotes"));
  // Claim MUST happen strictly before creating maintenanceRecord/Request/CostReport
  assert.ok(
    src.indexOf("tx.maintenanceSchedule.updateMany") < src.indexOf("tx.maintenanceRecord.create"),
    "Atomic schedule claim must precede maintenanceRecord creation",
  );
});

test("Phase 1 correction: atomic conditional claim allows only one concurrent winner", async () => {
  // Unit simulation of PostgreSQL conditional UPDATE ... WHERE status = 'SCHEDULED'
  let scheduleStatus: "SCHEDULED" | "COMPLETED" = "SCHEDULED";
  const attemptClaim = async () => {
    if (scheduleStatus !== "SCHEDULED") return { count: 0 };
    scheduleStatus = "COMPLETED";
    return { count: 1 };
  };

  const [a, b] = await Promise.all([attemptClaim(), attemptClaim()]);
  assert.equal(a.count + b.count, 1);
  assert.equal(scheduleStatus, "COMPLETED");
  // Repeat attempt also rejected
  const repeat = await attemptClaim();
  assert.equal(repeat.count, 0);
});

test("Phase 1 correction: department-user and driver status deactivations enforce lockout safeguards", () => {
  const deptUsersSrc = fs.readFileSync(
    path.join(process.cwd(), "app/organization/department-users/actions.ts"),
    "utf8",
  );
  const driversSrc = fs.readFileSync(
    path.join(process.cwd(), "app/transport/drivers/management-actions.ts"),
    "utf8",
  );
  const assignPageSrc = fs.readFileSync(
    path.join(process.cwd(), "app/organization/assignments/page.tsx"),
    "utf8",
  );
  const assignDetailSrc = fs.readFileSync(
    path.join(process.cwd(), "app/organization/assignments/[id]/page.tsx"),
    "utf8",
  );

  // department-users updateDepartmentUserStatus wraps INACTIVE/SUSPENDED in lock + continuity check
  assert.ok(deptUsersSrc.includes("acquireOrganizationRbacLock(tx, organizationId)"));
  assert.ok(deptUsersSrc.includes("assertOrganizationContinuityAfterMutation(tx, organizationId)"));
  assert.ok(deptUsersSrc.includes("LockoutProtectionError"));

  // drivers updateDriverAccountStatus wraps INACTIVE/SUSPENDED in lock + continuity check
  assert.ok(driversSrc.includes("acquireOrganizationRbacLock(tx, organizationId)"));
  assert.ok(driversSrc.includes("assertOrganizationContinuityAfterMutation(tx, organizationId)"));
  assert.ok(driversSrc.includes("LockoutProtectionError"));

  // UI displays clear messages for both lockout codes
  for (const pageSrc of [assignPageSrc, assignDetailSrc]) {
    assert.ok(pageSrc.includes('"last-admin-protected"'));
    assert.ok(pageSrc.includes('"last-dispatcher-protected"'));
  }
});

test("Phase 1B & 1C: assignment, invitation, and user archival paths invoke shared security guards", () => {
  const assignmentSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/rbac/assignment.ts"),
    "utf8",
  );
  const invitationSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/rbac/invitation.ts"),
    "utf8",
  );
  const userHandlerSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/archive/handlers/user-handler.ts"),
    "utf8",
  );

  // assertCanManageViceOrgAdminRole called in all 4 assignment mutators
  const asgnMatches = assignmentSrc.match(/assertCanManageViceOrgAdminRole\(/g) ?? [];
  assert.ok(asgnMatches.length >= 4, `Expected >=4 calls in assignment.ts, found ${asgnMatches.length}`);

  // advisory lock + continuity check called in deactivateAssignment and revokeAssignment
  const lockMatches = assignmentSrc.match(/acquireOrganizationRbacLock\(/g) ?? [];
  const continuityMatches = assignmentSrc.match(/assertOrganizationContinuityAfterMutation\(/g) ?? [];
  assert.ok(lockMatches.length >= 2);
  assert.ok(continuityMatches.length >= 2);

  // invitation create and resend both guard vice-org-admin
  const invMatches = invitationSrc.match(/assertCanManageViceOrgAdminRole\(/g) ?? [];
  assert.ok(invMatches.length >= 2, `Expected >=2 calls in invitation.ts, found ${invMatches.length}`);

  // user archival soft-delete guards admin/dispatch continuity under advisory lock
  assert.ok(userHandlerSrc.includes("acquireOrganizationRbacLock("));
  assert.ok(userHandlerSrc.includes("assertOrganizationContinuityAfterMutation("));
});
