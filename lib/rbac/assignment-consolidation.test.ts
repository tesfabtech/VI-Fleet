import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { filterAssignableRolesForUser } from "./assignment-helpers";

const DIRECTORY_PAGE_PATH = path.join(
  process.cwd(),
  "app/organization/assignments/page.tsx",
);
const MANAGE_ACCESS_PAGE_PATH = path.join(
  process.cwd(),
  "app/organization/assignments/[id]/page.tsx",
);
const ASSIGNMENT_COMPONENTS_PATH = path.join(
  process.cwd(),
  "app/organization/assignments/assignment-components.tsx",
);
const ASSIGNMENT_SERVICE_PATH = path.join(
  process.cwd(),
  "lib/rbac/assignment.ts",
);
const ASSIGNMENT_ACTIONS_PATH = path.join(
  process.cwd(),
  "app/organization/assignments/actions.ts",
);

const ALL_ROLES = [
  { id: "r-org-admin", name: "Organization Administrator", scopeAllowed: "ORGANIZATION_ONLY" as const },
  { id: "r-tm", name: "Transport Manager", scopeAllowed: "ORGANIZATION_ONLY" as const },
  { id: "r-dept", name: "Department User", scopeAllowed: "DEPARTMENT_ONLY" as const },
  { id: "r-driver", name: "Driver", scopeAllowed: "ORGANIZATION_ONLY" as const },
  { id: "r-fuel", name: "Fuel Manager", scopeAllowed: "ORGANIZATION_OR_DEPARTMENT" as const },
  { id: "r-maint", name: "Maintenance Manager", scopeAllowed: "ORGANIZATION_ONLY" as const },
];

const DEPT_IDS = ["dept-marketing", "dept-finance"];

test("filterAssignableRolesForUser excludes org-only roles with ACTIVE, PENDING_VERIFICATION, or INACTIVE assignments", () => {
  const remaining = filterAssignableRolesForUser(
    ALL_ROLES,
    [
      { roleId: "r-org-admin", departmentId: null, status: "ACTIVE" },
      { roleId: "r-tm", departmentId: null, status: "PENDING_VERIFICATION" },
      { roleId: "r-maint", departmentId: null, status: "INACTIVE" },
    ],
    DEPT_IDS,
  );

  assert.deepEqual(
    remaining.map((r) => r.id),
    ["r-dept", "r-driver", "r-fuel"],
  );
});

test("filterAssignableRolesForUser keeps department-scoped role available until all departments are assigned", () => {
  // User has Department User in Marketing only -> still eligible for Finance
  const withMarketingOnly = filterAssignableRolesForUser(
    ALL_ROLES,
    [{ roleId: "r-dept", departmentId: "dept-marketing", status: "ACTIVE" }],
    DEPT_IDS,
  );
  assert.ok(withMarketingOnly.some((r) => r.id === "r-dept"));

  // User has Department User in BOTH Marketing and Finance -> no longer eligible
  const withBothDepts = filterAssignableRolesForUser(
    ALL_ROLES,
    [
      { roleId: "r-dept", departmentId: "dept-marketing", status: "ACTIVE" },
      { roleId: "r-dept", departmentId: "dept-finance", status: "INACTIVE" },
    ],
    DEPT_IDS,
  );
  assert.equal(withBothDepts.some((r) => r.id === "r-dept"), false);
});

test("filterAssignableRolesForUser supports custom ORGANIZATION_OR_DEPARTMENT role across multiple departments", () => {
  const withOneDept = filterAssignableRolesForUser(
    ALL_ROLES,
    [{ roleId: "r-fuel", departmentId: "dept-marketing", status: "ACTIVE" }],
    DEPT_IDS,
  );
  assert.ok(withOneDept.some((r) => r.id === "r-fuel"));

  // Even with both departments occupied, org-wide scope is still available
  const withBothDepts = filterAssignableRolesForUser(
    ALL_ROLES,
    [
      { roleId: "r-fuel", departmentId: "dept-marketing", status: "ACTIVE" },
      { roleId: "r-fuel", departmentId: "dept-finance", status: "PENDING_VERIFICATION" },
    ],
    DEPT_IDS,
  );
  assert.ok(withBothDepts.some((r) => r.id === "r-fuel"));

  // Once org-wide AND both departments are occupied -> excluded
  const fullyOccupied = filterAssignableRolesForUser(
    ALL_ROLES,
    [
      { roleId: "r-fuel", departmentId: null, status: "ACTIVE" },
      { roleId: "r-fuel", departmentId: "dept-marketing", status: "ACTIVE" },
      { roleId: "r-fuel", departmentId: "dept-finance", status: "INACTIVE" },
    ],
    DEPT_IDS,
  );
  assert.equal(fullyOccupied.some((r) => r.id === "r-fuel"), false);
});

test("filterAssignableRolesForUser allows reassigning a role with a REVOKED historical assignment", () => {
  const remaining = filterAssignableRolesForUser(
    ALL_ROLES,
    [
      { roleId: "r-driver", departmentId: null, status: "REVOKED" },
      { roleId: "r-tm", departmentId: null, status: "ACTIVE" },
    ],
    DEPT_IDS,
  );

  assert.ok(remaining.some((r) => r.id === "r-driver"));
  assert.equal(remaining.some((r) => r.id === "r-tm"), false);
});

test("filterAssignableRolesForUser returns empty when every role and scope is occupied", () => {
  const remainingNone = filterAssignableRolesForUser(
    ALL_ROLES,
    [
      { roleId: "r-org-admin", departmentId: null, status: "ACTIVE" },
      { roleId: "r-tm", departmentId: null, status: "ACTIVE" },
      { roleId: "r-driver", departmentId: null, status: "ACTIVE" },
      { roleId: "r-maint", departmentId: null, status: "ACTIVE" },
      { roleId: "r-dept", departmentId: "dept-marketing", status: "ACTIVE" },
      { roleId: "r-dept", departmentId: "dept-finance", status: "ACTIVE" },
      { roleId: "r-fuel", departmentId: null, status: "ACTIVE" },
      { roleId: "r-fuel", departmentId: "dept-marketing", status: "ACTIVE" },
      { roleId: "r-fuel", departmentId: "dept-finance", status: "ACTIVE" },
    ],
    DEPT_IDS,
  );
  assert.deepEqual(remainingNone, []);
});

test("User Access Management page removes duplicate Assign entry points and uses updated naming", () => {
  const src = fs.readFileSync(DIRECTORY_PAGE_PATH, "utf8");
  assert.ok(src.includes("User Access Management"));
  assert.equal(src.includes("AssignRoleModal"), false, "Directory page must not render AssignRoleModal");
  assert.equal(src.includes("+ Assign"), false, "Directory page must not render separate + Assign action");
  assert.equal(src.includes("Manage Roles"), false, "Row action should be renamed to Manage Access");
  assert.ok(src.includes("Manage Access"));
  assert.ok(src.includes("InviteRoleUserModal"), "Onboarding invitation flow must remain preserved");

  const navSrc = fs.readFileSync(path.join(process.cwd(), "lib/navigation.ts"), "utf8");
  assert.ok(navSrc.includes('label: "User Access Management", href: "/organization/assignments"'));
  const wsSrc = fs.readFileSync(path.join(process.cwd(), "lib/workspace.ts"), "utf8");
  assert.ok(wsSrc.includes('label: "User Access Management"'));
});

test("Manage Access page consolidates Add Another Role, empty state, phone, and preserves lifecycle actions", () => {
  const src = fs.readFileSync(MANAGE_ACCESS_PAGE_PATH, "utf8");
  assert.ok(src.includes("User Access Management"));
  assert.ok(src.includes("filterAssignableRolesForUser("));
  assert.ok(src.includes("availableDepartments.map((d) => d.id)"));
  assert.ok(src.includes('triggerLabel="Add Another Role"'));
  assert.ok(src.includes("This user already has all available roles."));
  assert.ok(src.includes("user.phone"));
  assert.ok(src.includes("DeactivateAssignmentModal"));
  assert.ok(src.includes("ActivateAssignmentButton"));
  assert.ok(src.includes("RevokeAssignmentModal"));
  assert.ok(src.includes("Permanently Revoked History"));

  const compSrc = fs.readFileSync(ASSIGNMENT_COMPONENTS_PATH, "utf8");
  assert.ok(compSrc.includes("Confirm Additional Role Assignment"));
  assert.ok(compSrc.includes("This user already has all available roles."));
  assert.ok(compSrc.includes("Review Assignment"));
});

test("assignRolesToUser enforces advisory lock and duplicate prevention per (roleId, departmentId)", () => {
  const svc = fs.readFileSync(ASSIGNMENT_SERVICE_PATH, "utf8");
  assert.ok(svc.includes("await acquireOrganizationRbacLock(tx, organizationId);"));
  assert.ok(svc.includes("departmentId: resolvedDeptId,"));
  assert.ok(svc.includes('status: { in: ["ACTIVE", "PENDING_VERIFICATION", "INACTIVE"] }'));
  assert.ok(svc.includes("already has an inactive assignment"));
  assert.ok(svc.includes("already has a pending verification assignment"));

  const actions = fs.readFileSync(ASSIGNMENT_ACTIONS_PATH, "utf8");
  assert.ok(actions.includes('msg.includes("already has a pending verification assignment")'));
  assert.ok(actions.includes('msg.includes("already has an inactive assignment")'));
});
