import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import {
  evaluateAssignmentPermission,
  resolveAuthorizationContextForUser,
  createResourceScopeFilter,
  ForbiddenError,
  PERMISSIONS,
  BUILT_IN_ROLES,
  type ActiveAssignment,
  type AuthorizationContext,
  type ResourceContext,
} from "./index";
import { resolveUserDashboardPath } from "@/lib/dashboard";

function createMockAuthContext(partial: Partial<AuthorizationContext>): AuthorizationContext {
  return {
    userId: "u-mock",
    userEmail: "mock@tenant.com",
    userName: "Mock User",
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    organizationId: "org-1",
    organizationName: "Tenant 1",
    departmentId: null,
    isSystemAdministrator: false,
    assignments: [],
    effectivePermissions: new Set<string>(),
    hasPermission: () => false,
    requirePermission: () => {},
    requireResourceAccess: <T extends ResourceContext>(_perm: string, r: T | null | undefined): T => {
      if (!r) throw new Error("Resource not found");
      return r;
    },
    getAuthorizedDepartmentIds: () => [],
    ...partial,
  };
}

// ============================================================
// 1. DASHBOARD ROUTING TESTS
// ============================================================

test("dashboard routing: System administrator resolves to /admin", async () => {
  const adminCtx = createMockAuthContext({
    userId: "sys-admin-1",
    userEmail: "admin@vifleet.com",
    userName: "System Admin",
    legacyRole: "SYSTEM_ADMINISTRATOR",
    organizationId: null,
    organizationName: null,
    departmentId: null,
    isSystemAdministrator: true,
  });

  assert.equal(resolveUserDashboardPath(adminCtx), "/admin");
});

test("dashboard routing: Organization Admin with org:view resolves to /organization", async () => {
  const orgAdminCtx = createMockAuthContext({
    userId: "u-org-admin",
    userEmail: "admin@tenant.com",
    userName: "Org Admin",
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    organizationId: "org-1",
    organizationName: "Tenant 1",
    departmentId: null,
    isSystemAdministrator: false,
    assignments: [
      {
        id: "a1",
        roleId: "r1",
        roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
        roleName: "Organization Administrator",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.ORG_VIEW, PERMISSIONS.VEHICLES_VIEW]),
      },
    ],
    effectivePermissions: new Set([PERMISSIONS.ORG_VIEW, PERMISSIONS.VEHICLES_VIEW]),
    hasPermission: (p: string) => p === PERMISSIONS.ORG_VIEW || p === PERMISSIONS.VEHICLES_VIEW,
    getAuthorizedDepartmentIds: () => "ALL",
  });

  assert.equal(resolveUserDashboardPath(orgAdminCtx), "/organization");
});

test("dashboard routing: Transport Manager resolves to /transport", async () => {
  const tmCtx = createMockAuthContext({
    userId: "u-tm",
    userEmail: "tm@tenant.com",
    userName: "Transport Manager",
    legacyRole: "TRANSPORT_MANAGER",
    organizationId: "org-1",
    organizationName: "Tenant 1",
    departmentId: null,
    isSystemAdministrator: false,
    assignments: [
      {
        id: "a2",
        roleId: "r2",
        roleSlug: BUILT_IN_ROLES.TRANSPORT_MANAGER,
        roleName: "Transport Manager",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_VIEW, PERMISSIONS.VEHICLES_VIEW]),
      },
    ],
    effectivePermissions: new Set([PERMISSIONS.TRIPS_VIEW, PERMISSIONS.VEHICLES_VIEW]),
    hasPermission: (p: string) => p === PERMISSIONS.TRIPS_VIEW || p === PERMISSIONS.VEHICLES_VIEW,
    getAuthorizedDepartmentIds: () => "ALL",
  });

  assert.equal(resolveUserDashboardPath(tmCtx), "/transport");
});

test("dashboard routing: Department User with requests:view resolves to /department", async () => {
  const deptCtx = createMockAuthContext({
    userId: "u-dept",
    userEmail: "user@dept.com",
    userName: "Dept User",
    legacyRole: "DEPARTMENT_USER",
    organizationId: "org-1",
    organizationName: "Tenant 1",
    departmentId: "dept-1",
    isSystemAdministrator: false,
    assignments: [
      {
        id: "a3",
        roleId: "r3",
        roleSlug: BUILT_IN_ROLES.DEPARTMENT_USER,
        roleName: "Department User",
        scope: { type: "DEPARTMENT", departmentId: "dept-1" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_CREATE]),
      },
    ],
    effectivePermissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_CREATE]),
    hasPermission: (p: string) => p === PERMISSIONS.REQUESTS_VIEW || p === PERMISSIONS.REQUESTS_CREATE,
    getAuthorizedDepartmentIds: () => ["dept-1"],
  });

  assert.equal(resolveUserDashboardPath(deptCtx), "/department");
});

test("dashboard routing: Driver with trips:execute resolves to /driver", async () => {
  const driverCtx = createMockAuthContext({
    userId: "u-driver",
    userEmail: "driver@tenant.com",
    userName: "Driver Abebe",
    legacyRole: "DRIVER",
    organizationId: "org-1",
    organizationName: "Tenant 1",
    departmentId: null,
    isSystemAdministrator: false,
    assignments: [
      {
        id: "a4",
        roleId: "r4",
        roleSlug: BUILT_IN_ROLES.DRIVER,
        roleName: "Driver",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_EXECUTE]),
      },
    ],
    effectivePermissions: new Set([PERMISSIONS.TRIPS_EXECUTE]),
    hasPermission: (p: string) => p === PERMISSIONS.TRIPS_EXECUTE,
  });

  assert.equal(resolveUserDashboardPath(driverCtx), "/driver");
});

test("dashboard routing: Multiple assignments resolve to highest-privilege path (/organization > /transport > /department)", async () => {
  // User holds Department User (Dept 1) AND Org Admin (Org-wide)
  const multiCtx = createMockAuthContext({
    userId: "u-multi",
    userEmail: "leader@tenant.com",
    userName: "Leader User",
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    organizationId: "org-1",
    organizationName: "Tenant 1",
    departmentId: "dept-1",
    isSystemAdministrator: false,
    assignments: [
      {
        id: "a1",
        roleId: "r1",
        roleSlug: BUILT_IN_ROLES.DEPARTMENT_USER,
        roleName: "Department User",
        scope: { type: "DEPARTMENT", departmentId: "dept-1" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
      },
      {
        id: "a2",
        roleId: "r2",
        roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
        roleName: "Organization Administrator",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.ORG_VIEW, PERMISSIONS.VEHICLES_VIEW]),
      },
    ],
    effectivePermissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.ORG_VIEW, PERMISSIONS.VEHICLES_VIEW]),
    hasPermission: (p: string) =>
      p === PERMISSIONS.REQUESTS_VIEW || p === PERMISSIONS.ORG_VIEW || p === PERMISSIONS.VEHICLES_VIEW,
    getAuthorizedDepartmentIds: () => "ALL",
  });

  assert.equal(resolveUserDashboardPath(multiCtx), "/organization");
});

function createScopedAuthContext(
  params: Omit<
    Partial<AuthorizationContext>,
    "effectivePermissions" | "hasPermission" | "getAuthorizedDepartmentIds"
  > & { assignments: ActiveAssignment[] },
): AuthorizationContext {
  const organizationId = params.organizationId ?? "org-1";
  const isSystemAdministrator = params.isSystemAdministrator ?? false;
  const effectivePermissions = new Set<string>();
  if (!isSystemAdministrator) {
    for (const assignment of params.assignments) {
      for (const perm of assignment.permissions) {
        effectivePermissions.add(perm);
      }
    }
  }

  return createMockAuthContext({
    ...params,
    organizationId,
    isSystemAdministrator,
    effectivePermissions,
    hasPermission: (permissionCode: string, resourceContext?: ResourceContext | null) => {
      if (isSystemAdministrator) return false;
      return params.assignments.some((assignment) =>
        evaluateAssignmentPermission(
          assignment,
          permissionCode,
          resourceContext,
          organizationId,
        ),
      );
    },
    getAuthorizedDepartmentIds: (permissionCode: string) => {
      if (isSystemAdministrator) return [];
      const matching = params.assignments.filter((a) => a.permissions.has(permissionCode));
      if (matching.length === 0) return [];
      if (matching.some((a) => a.scope.type === "ORGANIZATION")) return "ALL";
      return Array.from(
        new Set(
          matching
            .filter((a): a is ActiveAssignment & { scope: { type: "DEPARTMENT"; departmentId: string } } =>
              a.scope.type === "DEPARTMENT",
            )
            .map((a) => a.scope.departmentId),
        ),
      );
    },
  });
}

test("dashboard routing: Explicit legacy Driver identity without transport-view permissions resolves to /driver", () => {
  const driverCtx = createScopedAuthContext({
    userId: "u-legacy-driver",
    userEmail: "legacy-driver@tenant.com",
    userName: "Legacy Driver",
    legacyRole: "DRIVER",
    assignments: [],
  });

  assert.equal(resolveUserDashboardPath(driverCtx), "/driver");
});

test("dashboard routing: Explicit Driver role assignment with trips:view resolves to /driver", () => {
  const driverCtx = createScopedAuthContext({
    userId: "u-driver-trips-view",
    userEmail: "driver-view@tenant.com",
    userName: "Driver Trips View",
    legacyRole: "DRIVER",
    assignments: [
      {
        id: "a-driver-1",
        roleId: "r-driver",
        roleSlug: BUILT_IN_ROLES.DRIVER,
        roleName: "Driver",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_VIEW]),
      },
    ],
  });

  assert.equal(driverCtx.hasPermission(PERMISSIONS.TRIPS_VIEW), true);
  assert.equal(resolveUserDashboardPath(driverCtx), "/driver");
});

test("dashboard routing: Explicit Driver role assignment with trips:view resolves to /driver even when legacyRole is non-admin/non-TM", () => {
  const driverCtx = createScopedAuthContext({
    userId: "u-driver-assignment-only",
    userEmail: "driver-assign@tenant.com",
    userName: "Assigned Driver",
    legacyRole: "DEPARTMENT_USER",
    assignments: [
      {
        id: "a-driver-2",
        roleId: "r-driver",
        roleSlug: BUILT_IN_ROLES.DRIVER,
        roleName: "Driver",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_EXECUTE]),
      },
    ],
  });

  assert.equal(driverCtx.hasPermission(PERMISSIONS.TRIPS_VIEW), true);
  assert.equal(resolveUserDashboardPath(driverCtx), "/driver");
});

test("dashboard routing: Explicit Driver identity with trips:view and vehicles:view resolves to /driver", () => {
  const driverCtx = createScopedAuthContext({
    userId: "u-driver-transport-views",
    userEmail: "driver-views@tenant.com",
    userName: "Driver With Views",
    legacyRole: "DRIVER",
    assignments: [
      {
        id: "a-driver-3",
        roleId: "r-driver",
        roleSlug: BUILT_IN_ROLES.DRIVER,
        roleName: "Driver",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([
          PERMISSIONS.TRIPS_VIEW,
          PERMISSIONS.TRIPS_EXECUTE,
          PERMISSIONS.VEHICLES_VIEW,
        ]),
      },
    ],
  });

  assert.equal(driverCtx.hasPermission(PERMISSIONS.TRIPS_VIEW), true);
  assert.equal(driverCtx.hasPermission(PERMISSIONS.VEHICLES_VIEW), true);
  assert.equal(resolveUserDashboardPath(driverCtx), "/driver");
});

test("dashboard routing: Custom role with trips:execute and no explicit Driver identity routes to /workspace", () => {
  const customCtx = createScopedAuthContext({
    userId: "u-custom-exec",
    userEmail: "custom-exec@tenant.com",
    userName: "Custom Executor",
    legacyRole: "CUSTOM",
    assignments: [
      {
        id: "a-custom-exec",
        roleId: "r-custom-exec",
        roleSlug: "field-runner",
        roleName: "Field Runner",
        roleType: "CUSTOM",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_EXECUTE]),
      },
    ],
  });

  assert.equal(customCtx.hasPermission(PERMISSIONS.TRIPS_EXECUTE), true);
  assert.equal(resolveUserDashboardPath(customCtx), "/workspace");
});

test("dashboard routing: Non-Driver without custom role holding trips:execute and trips:view resolves to /transport", () => {
  const nonDriverCtx = createScopedAuthContext({
    userId: "u-non-driver-exec-view",
    userEmail: "nondriver@tenant.com",
    userName: "Non Driver",
    legacyRole: "DEPARTMENT_USER",
    assignments: [
      {
        id: "a-dept-mod",
        roleId: "r-dept-mod",
        roleSlug: BUILT_IN_ROLES.DEPARTMENT_USER,
        roleName: "Department User",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_EXECUTE, PERMISSIONS.TRIPS_VIEW]),
      },
    ],
  });

  assert.equal(nonDriverCtx.hasPermission(PERMISSIONS.TRIPS_EXECUTE), true);
  assert.equal(nonDriverCtx.hasPermission(PERMISSIONS.TRIPS_VIEW), true);
  assert.equal(resolveUserDashboardPath(nonDriverCtx), "/transport");
});

test("dashboard routing: Non-Driver with transport-view permissions and no TM assignment resolves to /transport", () => {
  const viewerCtx = createScopedAuthContext({
    userId: "u-transport-viewer",
    userEmail: "viewer@tenant.com",
    userName: "Transport Viewer",
    legacyRole: "DEPARTMENT_USER",
    assignments: [
      {
        id: "a-viewer",
        roleId: "r-viewer",
        roleSlug: BUILT_IN_ROLES.DEPARTMENT_USER,
        roleName: "Department User",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_VIEW, PERMISSIONS.VEHICLES_VIEW]),
      },
    ],
  });

  assert.equal(resolveUserDashboardPath(viewerCtx), "/transport");
});

test("dashboard routing: Organization administrator with Driver-related permissions resolves to /organization", () => {
  const orgAdminCtx = createScopedAuthContext({
    userId: "u-org-admin-driver-perms",
    userEmail: "orgadmin@tenant.com",
    userName: "Org Admin",
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    assignments: [
      {
        id: "a-org-admin",
        roleId: "r-org-admin",
        roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
        roleName: "Organization Administrator",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([
          PERMISSIONS.ORG_VIEW,
          PERMISSIONS.TRIPS_VIEW,
          PERMISSIONS.TRIPS_EXECUTE,
          PERMISSIONS.VEHICLES_VIEW,
        ]),
      },
    ],
  });

  assert.equal(resolveUserDashboardPath(orgAdminCtx), "/organization");
});

test("dashboard routing: Platform administrator with Driver-related permissions resolves to /admin", () => {
  const sysAdminCtx = createScopedAuthContext({
    userId: "u-sys-admin-driver-perms",
    userEmail: "sysadmin@vifleet.com",
    userName: "System Admin",
    legacyRole: "SYSTEM_ADMINISTRATOR",
    organizationId: null,
    organizationName: null,
    isSystemAdministrator: true,
    assignments: [
      {
        id: "a-driver-ignored",
        roleId: "r-driver",
        roleSlug: BUILT_IN_ROLES.DRIVER,
        roleName: "Driver",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_EXECUTE]),
      },
    ],
  });

  assert.equal(resolveUserDashboardPath(sysAdminCtx), "/admin");
});

test("dashboard routing: Multiple assignments including Driver preserve higher-priority destination", () => {
  const driverAssignment: ActiveAssignment = {
    id: "a-driver",
    roleId: "r-driver",
    roleSlug: BUILT_IN_ROLES.DRIVER,
    roleName: "Driver",
    roleType: "BUILT_IN",
    scope: { type: "ORGANIZATION" },
    permissions: new Set([PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_EXECUTE]),
  };

  // Driver + Org Admin -> /organization
  const driverAndOrgAdminCtx = createScopedAuthContext({
    userId: "u-driver-org-admin",
    legacyRole: "DRIVER",
    assignments: [
      driverAssignment,
      {
        id: "a-org-admin",
        roleId: "r-org-admin",
        roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
        roleName: "Organization Administrator",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_USERS_MANAGE]),
      },
    ],
  });
  assert.equal(resolveUserDashboardPath(driverAndOrgAdminCtx), "/organization");

  // Driver + Transport Manager -> /transport
  const driverAndTmCtx = createScopedAuthContext({
    userId: "u-driver-tm",
    legacyRole: "DRIVER",
    assignments: [
      driverAssignment,
      {
        id: "a-tm",
        roleId: "r-tm",
        roleSlug: BUILT_IN_ROLES.TRANSPORT_MANAGER,
        roleName: "Transport Manager",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([
          PERMISSIONS.TRIPS_VIEW,
          PERMISSIONS.TRIPS_DISPATCH,
          PERMISSIONS.VEHICLES_VIEW,
        ]),
      },
    ],
  });
  assert.equal(resolveUserDashboardPath(driverAndTmCtx), "/transport");

  // Driver + Vice Transport Manager -> /transport
  const driverAndVtmCtx = createScopedAuthContext({
    userId: "u-driver-vtm",
    legacyRole: "DRIVER",
    assignments: [
      driverAssignment,
      {
        id: "a-vtm",
        roleId: "r-vtm",
        roleSlug: BUILT_IN_ROLES.VICE_TRANSPORT_MANAGER,
        roleName: "Vice Transport Manager",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_VIEW, PERMISSIONS.VEHICLES_VIEW]),
      },
    ],
  });
  assert.equal(resolveUserDashboardPath(driverAndVtmCtx), "/transport");

  // Driver + Custom Role -> /workspace
  const driverAndCustomCtx = createScopedAuthContext({
    userId: "u-driver-custom",
    legacyRole: "DRIVER",
    assignments: [
      driverAssignment,
      {
        id: "a-custom",
        roleId: "r-custom",
        roleSlug: "fleet-coordinator",
        roleName: "Fleet Coordinator",
        roleType: "CUSTOM",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_APPROVE]),
      },
    ],
  });
  assert.equal(resolveUserDashboardPath(driverAndCustomCtx), "/workspace");
});

test("dashboard routing: User with no qualifying dashboard access preserves fallback behavior", () => {
  assert.equal(resolveUserDashboardPath(null), "/login");

  const emptyDeptCtx = createScopedAuthContext({
    userId: "u-empty-dept",
    legacyRole: "DEPARTMENT_USER",
    assignments: [],
  });
  assert.equal(resolveUserDashboardPath(emptyDeptCtx), "/department");

  const emptyTmCtx = createScopedAuthContext({
    userId: "u-empty-tm",
    legacyRole: "TRANSPORT_MANAGER",
    assignments: [],
  });
  assert.equal(resolveUserDashboardPath(emptyTmCtx), "/transport");

  const emptyOrgCtx = createScopedAuthContext({
    userId: "u-empty-org",
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    assignments: [],
  });
  assert.equal(resolveUserDashboardPath(emptyOrgCtx), "/organization");

  const emptyCustomCtx = createScopedAuthContext({
    userId: "u-empty-custom",
    legacyRole: "CUSTOM",
    assignments: [],
  });
  assert.equal(resolveUserDashboardPath(emptyCustomCtx), "/workspace");
});

// ============================================================
// 2. MULTI-ROLE & SCOPED OPERATIONS TESTS
// ============================================================

test("multi-role: User with Dept User (Dept A) + Transport Manager (Org-wide) enforces scoped vs global permissions", async () => {
  const deptAAssignment: ActiveAssignment = {
    id: "assign-dept-a",
    roleId: "r-dept",
    roleSlug: "department-user",
    roleName: "Department User",
    scope: { type: "DEPARTMENT", departmentId: "dept-A" },
    permissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_CREATE]),
  };

  const tmAssignment: ActiveAssignment = {
    id: "assign-tm",
    roleId: "r-tm",
    roleSlug: "transport-manager",
    roleName: "Transport Manager",
    scope: { type: "ORGANIZATION" },
    permissions: new Set([
      PERMISSIONS.TRIPS_VIEW,
      PERMISSIONS.TRIPS_DISPATCH,
      PERMISSIONS.VEHICLES_VIEW,
      PERMISSIONS.VEHICLES_CREATE,
      PERMISSIONS.DRIVERS_VIEW,
    ]),
  };

  const assignments = [deptAAssignment, tmAssignment];

  // 1. Can submit requests for Dept A
  const canCreateDeptA = assignments.some((a) =>
    evaluateAssignmentPermission(
      a,
      PERMISSIONS.REQUESTS_CREATE,
      { organizationId: "org-1", departmentId: "dept-A" },
      "org-1",
    ),
  );
  assert.equal(canCreateDeptA, true);

  // 2. Cannot submit requests for Dept B (TM assignment lacks REQUESTS_CREATE, Dept assignment scoped to Dept A)
  const canCreateDeptB = assignments.some((a) =>
    evaluateAssignmentPermission(
      a,
      PERMISSIONS.REQUESTS_CREATE,
      { organizationId: "org-1", departmentId: "dept-B" },
      "org-1",
    ),
  );
  assert.equal(canCreateDeptB, false);

  // 3. Can schedule trips and manage vehicles organization-wide
  const canDispatchTrips = assignments.some((a) =>
    evaluateAssignmentPermission(
      a,
      PERMISSIONS.TRIPS_DISPATCH,
      { organizationId: "org-1", departmentId: "dept-B" },
      "org-1",
    ),
  );
  assert.equal(canDispatchTrips, true);

  const canManageVehicles = assignments.some((a) =>
    evaluateAssignmentPermission(
      a,
      PERMISSIONS.VEHICLES_CREATE,
      { organizationId: "org-1" },
      "org-1",
    ),
  );
  assert.equal(canManageVehicles, true);
});

// ============================================================
// 3. TENANT ISOLATION TESTS
// ============================================================

test("tenant isolation: Resource lookup with mismatched organizationId is strictly denied", () => {
  const orgAdminAssignment: ActiveAssignment = {
    id: "a-org-1",
    roleId: "r-admin",
    roleSlug: "org-admin",
    roleName: "Org Admin",
    scope: { type: "ORGANIZATION" },
    permissions: new Set([
      PERMISSIONS.ORG_VIEW,
      PERMISSIONS.VEHICLES_VIEW,
      PERMISSIONS.TRIPS_VIEW,
    ]),
  };

  // Attempting to access Org 2 resource with Org 1 assignment
  const canAccessForeignOrg = evaluateAssignmentPermission(
    orgAdminAssignment,
    PERMISSIONS.VEHICLES_VIEW,
    { organizationId: "org-2" },
    "org-1",
  );
  assert.equal(canAccessForeignOrg, false);

  const canAccessForeignTrip = evaluateAssignmentPermission(
    orgAdminAssignment,
    PERMISSIONS.TRIPS_VIEW,
    { organizationId: "org-2", departmentId: "dept-foreign" },
    "org-1",
  );
  assert.equal(canAccessForeignTrip, false);
});

// ============================================================
// 4. DATABASE INTEGRATION & POSTGRESQL VERIFICATION
// ============================================================

test("db-integration: Active organization user effective permissions and scoping", async () => {
  const org = await prisma.organization.findFirstOrThrow({ select: { id: true, name: true } });
  const tmRole = await prisma.organizationRole.findFirst({
    where: { organizationId: org.id, slug: "transport-manager" },
    select: { id: true },
  });

  if (!tmRole) {
    // If built-in role not seeded in this tenant, skip test cleanly
    return;
  }

  const testSuffix = Date.now();
  const user = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: `integ-tm-${testSuffix}@example.com`,
      role: "TRANSPORT_MANAGER",
      status: "ACTIVE",
    },
  });

  const assignment = await prisma.userRoleAssignment.create({
    data: {
      organizationId: org.id,
      userId: user.id,
      roleId: tmRole.id,
      status: "ACTIVE",
    },
  });

  try {
    const ctx = await resolveAuthorizationContextForUser(user.id);
    assert.ok(ctx);
    assert.equal(ctx.userId, user.id);
    assert.equal(ctx.organizationId, org.id);
    assert.equal(ctx.hasPermission(PERMISSIONS.TRIPS_VIEW), true);
    assert.equal(ctx.hasPermission(PERMISSIONS.VEHICLES_VIEW), true);

    // Cannot access foreign organization
    assert.equal(
      ctx.hasPermission(PERMISSIONS.TRIPS_VIEW, { organizationId: "foreign-org-id" }),
      false,
    );

    // Dashboard path resolves to /transport
    assert.equal(resolveUserDashboardPath(ctx), "/transport");
  } finally {
    await prisma.userRoleAssignment.delete({ where: { id: assignment.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
});

// ============================================================
// 5. DEPARTMENT REQUEST ACTION AUTHORIZATION & SCOPING TESTS
// ============================================================

test("department actions: User with only requests:view cannot create, update, or resubmit requests", () => {
  const readOnlyDeptAssignment: ActiveAssignment = {
    id: "a-dept-ro",
    roleId: "r-ro",
    roleSlug: "department-viewer",
    roleName: "Department Viewer",
    scope: { type: "DEPARTMENT", departmentId: "dept-1" },
    permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
  };

  // requests:create must be denied
  const canCreate = evaluateAssignmentPermission(
    readOnlyDeptAssignment,
    PERMISSIONS.REQUESTS_CREATE,
    { organizationId: "org-1", departmentId: "dept-1" },
    "org-1",
  );
  assert.equal(canCreate, false);

  // requests:cancel must be denied
  const canCancel = evaluateAssignmentPermission(
    readOnlyDeptAssignment,
    PERMISSIONS.REQUESTS_CANCEL,
    { organizationId: "org-1", departmentId: "dept-1" },
    "org-1",
  );
  assert.equal(canCancel, false);
});

test("department actions: Authorized user with requests:create & requests:cancel can perform operations only in assigned department", () => {
  const deptUserAssignment: ActiveAssignment = {
    id: "a-dept-user",
    roleId: "r-user",
    roleSlug: "department-user",
    roleName: "Department User",
    scope: { type: "DEPARTMENT", departmentId: "dept-1" },
    permissions: new Set([
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.REQUESTS_CREATE,
      PERMISSIONS.REQUESTS_CANCEL,
    ]),
  };

  // Permitted in own department
  assert.equal(
    evaluateAssignmentPermission(
      deptUserAssignment,
      PERMISSIONS.REQUESTS_CREATE,
      { organizationId: "org-1", departmentId: "dept-1" },
      "org-1",
    ),
    true,
  );
  assert.equal(
    evaluateAssignmentPermission(
      deptUserAssignment,
      PERMISSIONS.REQUESTS_CANCEL,
      { organizationId: "org-1", departmentId: "dept-1" },
      "org-1",
    ),
    true,
  );

  // Denied in different department
  assert.equal(
    evaluateAssignmentPermission(
      deptUserAssignment,
      PERMISSIONS.REQUESTS_CREATE,
      { organizationId: "org-1", departmentId: "dept-2" },
      "org-1",
    ),
    false,
  );
  assert.equal(
    evaluateAssignmentPermission(
      deptUserAssignment,
      PERMISSIONS.REQUESTS_CANCEL,
      { organizationId: "org-1", departmentId: "dept-2" },
      "org-1",
    ),
    false,
  );

  // Denied in foreign organization
  assert.equal(
    evaluateAssignmentPermission(
      deptUserAssignment,
      PERMISSIONS.REQUESTS_CREATE,
      { organizationId: "org-foreign", departmentId: "dept-1" },
      "org-1",
    ),
    false,
  );
});

test("department actions: Context getAuthorizedDepartmentIds strictly scopes to departmentId and rejects cross-dept access", () => {
  const deptUserCtx = createMockAuthContext({
    userId: "u-dept",
    organizationId: "org-1",
    departmentId: "dept-finance",
    assignments: [
      {
        id: "a-dept-user",
        roleId: "r-user",
        roleSlug: "department-user",
        roleName: "Department User",
        scope: { type: "DEPARTMENT", departmentId: "dept-finance" },
        permissions: new Set([PERMISSIONS.REQUESTS_CREATE, PERMISSIONS.REQUESTS_CANCEL]),
      },
    ],
    getAuthorizedDepartmentIds: (perm: string) =>
      perm === PERMISSIONS.REQUESTS_CREATE || perm === PERMISSIONS.REQUESTS_CANCEL
        ? ["dept-finance"]
        : [],
  });

  assert.deepEqual(deptUserCtx.getAuthorizedDepartmentIds(PERMISSIONS.REQUESTS_CREATE), ["dept-finance"]);
  assert.deepEqual(deptUserCtx.getAuthorizedDepartmentIds(PERMISSIONS.REQUESTS_CANCEL), ["dept-finance"]);
  assert.deepEqual(deptUserCtx.getAuthorizedDepartmentIds(PERMISSIONS.REQUESTS_APPROVE), []);
});

test("department scope: default department A with authorized department B selects department B and never selects A", async () => {
  const { resolveDepartmentUserContext } = await import("@/lib/department-auth");

  const authContext = createMockAuthContext({
    userId: "user-1",
    organizationId: "org-1",
    departmentId: "dept-A", // User's default department is A
    assignments: [
      {
        id: "assign-1",
        roleId: "role-1",
        roleSlug: "department-user",
        roleName: "Department User",
        scope: { type: "DEPARTMENT", departmentId: "dept-B" }, // Role assignment is for B
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
      },
    ],
    getAuthorizedDepartmentIds: (perm: string) =>
      perm === PERMISSIONS.REQUESTS_VIEW ? ["dept-B"] : [],
  });

  // Mock DB that knows about dept-A and dept-B in org-1
  const mockDb = {
    department: {
      findFirst: async ({ where }: any) => {
        // Assert that dept-A is NEVER queried as the candidate ID
        if (where.id === "dept-A") {
          throw new Error("VIOLATION: Selected department A which is outside authorized scope");
        }
        if (where.id === "dept-B" || (where.id?.in && where.id.in.includes("dept-B"))) {
          return { id: "dept-B", name: "Department B" };
        }
        return null;
      },
    },
  };

  const result = await resolveDepartmentUserContext(
    authContext,
    PERMISSIONS.REQUESTS_VIEW,
    null,
    mockDb as any,
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.ctx.departmentId, "dept-B");
    assert.equal(result.ctx.departmentName, "Department B");
  }
});

test("department scope: default department A with empty scope denies access and never falls back to A", async () => {
  const { resolveDepartmentUserContext } = await import("@/lib/department-auth");

  const authContext = createMockAuthContext({
    userId: "user-1",
    organizationId: "org-1",
    departmentId: "dept-A", // User's default department is A
    assignments: [], // No assignments
    getAuthorizedDepartmentIds: () => [], // Empty scope
  });

  const mockDb = {
    department: {
      findFirst: async () => {
        throw new Error("VIOLATION: Database was queried when scope is empty");
      },
    },
  };

  const result = await resolveDepartmentUserContext(
    authContext,
    PERMISSIONS.REQUESTS_VIEW,
    null,
    mockDb as any,
  );

  // Must be strictly FORBIDDEN, never fall back to dept-A
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "FORBIDDEN");
  }
});

test("department scope: ALL scope restricted to active departments in the same organization", async () => {
  const { resolveDepartmentUserContext } = await import("@/lib/department-auth");

  const authContext = createMockAuthContext({
    userId: "admin-1",
    organizationId: "org-1",
    departmentId: null,
    assignments: [
      {
        id: "assign-admin",
        roleId: "role-admin",
        roleSlug: "org-admin",
        roleName: "Organization Administrator",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
      },
    ],
    getAuthorizedDepartmentIds: (perm: string) =>
      perm === PERMISSIONS.REQUESTS_VIEW ? "ALL" : [],
  });

  let queriedOrgId: string | undefined;
  let queriedStatus: string | undefined;
  let queriedDeletedAt: any;

  const mockDb = {
    department: {
      findFirst: async ({ where }: any) => {
        queriedOrgId = where.organizationId;
        queriedStatus = where.status;
        queriedDeletedAt = where.deletedAt;
        return { id: "dept-active-org-1", name: "Active Department" };
      },
    },
  };

  const result = await resolveDepartmentUserContext(
    authContext,
    PERMISSIONS.REQUESTS_VIEW,
    null,
    mockDb as any,
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.ctx.departmentId, "dept-active-org-1");
  }
  // Enforce tenant isolation and active status
  assert.equal(queriedOrgId, "org-1");
  assert.equal(queriedStatus, "ACTIVE");
  assert.equal(queriedDeletedAt, null);
});

test("department scope: create-only permission with different create and view scopes", async () => {
  const { resolveDepartmentUserContext } = await import("@/lib/department-auth");

  // User has view on Dept-A, create on Dept-B
  const authContext = createMockAuthContext({
    userId: "user-split",
    organizationId: "org-1",
    departmentId: null,
    assignments: [
      {
        id: "assign-view",
        roleId: "r-view",
        roleSlug: "dept-viewer",
        roleName: "Dept Viewer",
        scope: { type: "DEPARTMENT", departmentId: "dept-A" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
      },
      {
        id: "assign-create",
        roleId: "r-create",
        roleSlug: "dept-creator",
        roleName: "Dept Creator",
        scope: { type: "DEPARTMENT", departmentId: "dept-B" },
        permissions: new Set([PERMISSIONS.REQUESTS_CREATE]),
      },
    ],
    getAuthorizedDepartmentIds: (perm: string) => {
      if (perm === PERMISSIONS.REQUESTS_VIEW) return ["dept-A"];
      if (perm === PERMISSIONS.REQUESTS_CREATE) return ["dept-B"];
      return [];
    },
  });

  const mockDb = {
    department: {
      findFirst: async ({ where }: any) => {
        if (where.id === "dept-A" || where.id?.in?.includes("dept-A")) {
          return { id: "dept-A", name: "Department A (View Only)" };
        }
        if (where.id === "dept-B" || where.id?.in?.includes("dept-B")) {
          return { id: "dept-B", name: "Department B (Create Only)" };
        }
        return null;
      },
    },
  };

  // 1. Evaluating REQUESTS_VIEW selects Dept-A
  const viewRes = await resolveDepartmentUserContext(
    authContext,
    PERMISSIONS.REQUESTS_VIEW,
    null,
    mockDb as any,
  );
  assert.equal(viewRes.ok, true);
  if (viewRes.ok) {
    assert.equal(viewRes.ctx.departmentId, "dept-A");
  }

  // 2. Evaluating REQUESTS_CREATE selects Dept-B
  const createRes = await resolveDepartmentUserContext(
    authContext,
    PERMISSIONS.REQUESTS_CREATE,
    null,
    mockDb as any,
  );
  assert.equal(createRes.ok, true);
  if (createRes.ok) {
    assert.equal(createRes.ctx.departmentId, "dept-B");
  }

  // 3. User with no cancel permission returns FORBIDDEN for REQUESTS_CANCEL
  const cancelRes = await resolveDepartmentUserContext(
    authContext,
    PERMISSIONS.REQUESTS_CANCEL,
    null,
    mockDb as any,
  );
  assert.equal(cancelRes.ok, false);
  if (!cancelRes.ok) {
    assert.equal(cancelRes.reason, "FORBIDDEN");
  }
});

test("department actions: REQUESTS_CANCEL does not authorize irreversible deletion and catalog lacks requests:delete", () => {
  const deptUserAssignment: ActiveAssignment = {
    id: "a-dept-user",
    roleId: "r-user",
    roleSlug: "department-user",
    roleName: "Department User",
    scope: { type: "DEPARTMENT", departmentId: "dept-1" },
    permissions: new Set([
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.REQUESTS_CREATE,
      PERMISSIONS.REQUESTS_CANCEL,
    ]),
  };

  // User has REQUESTS_CANCEL for soft-delete & cancellation
  assert.equal(
    evaluateAssignmentPermission(
      deptUserAssignment,
      PERMISSIONS.REQUESTS_CANCEL,
      { organizationId: "org-1", departmentId: "dept-1" },
      "org-1",
    ),
    true,
  );

  // The permission catalog includes dedicated requests:delete, NOT granted to department-user
  assert.equal(PERMISSIONS.REQUESTS_DELETE, "requests:delete");

  assert.equal(
    evaluateAssignmentPermission(
      deptUserAssignment,
      PERMISSIONS.REQUESTS_DELETE,
      { organizationId: "org-1", departmentId: "dept-1" },
      "org-1",
    ),
    false,
  );
});

test("department actions: Direct unauthenticated calls to permanentlyDeleteTransportationRequest and emptyDepartmentRecycleBin reject before DB mutation", async () => {
  const { permanentlyDeleteTransportationRequest, emptyDepartmentRecycleBin } =
    await import("@/app/department/requests/actions");

  const expectedDeleteError =
    "You are not authorized to delete transportation requests.";
  const expectedEmptyError =
    "Emptying the department recycle bin is disabled pending organization data retention policy approval.";

  const deleteRes = await permanentlyDeleteTransportationRequest("some-uuid");
  assert.equal(deleteRes.error, expectedDeleteError);
  assert.equal(deleteRes.ok, undefined);
  assert.equal(deleteRes.deletedPermanently, undefined);

  const emptyRes = await emptyDepartmentRecycleBin();
  assert.equal(emptyRes.error, expectedEmptyError);
  assert.equal(emptyRes.ok, undefined);

  // Database records are NOT changed or deleted by unauthorized or disabled operations
  const org = await prisma.organization.findFirstOrThrow({ select: { id: true } });
  const dept = await prisma.department.findFirstOrThrow({
    where: { organizationId: org.id },
    select: { id: true },
  });
  const user = await prisma.user.findFirstOrThrow({
    where: { organizationId: org.id },
    select: { id: true },
  });

  const testSuffix = Date.now();
  const now = new Date();
  const later = new Date(Date.now() + 3600000);
  const testRequest = await prisma.transportationRequest.create({
    data: {
      organizationId: org.id,
      departmentId: dept.id,
      requestedById: user.id,
      purpose: `Test Deletion Protection ${testSuffix}`,
      description: "Automated test checking unauthorized deletion protection",
      origin: "Station Alpha",
      destination: "Station Beta",
      passengerCount: 2,
      requestedStart: now,
      requestedEnd: later,
      status: "CANCELLED",
      deletedAt: now,
    },
  });

  try {
    const callDelete = await permanentlyDeleteTransportationRequest(testRequest.id);
    assert.equal(callDelete.error, expectedDeleteError);

    const recordAfterDelete = await prisma.transportationRequest.findUnique({
      where: { id: testRequest.id },
    });
    assert.ok(recordAfterDelete, "Record must NOT be deleted when unauthenticated");
    assert.equal(recordAfterDelete.id, testRequest.id);

    const callEmpty = await emptyDepartmentRecycleBin();
    assert.equal(callEmpty.error, expectedEmptyError);

    const recordAfterEmpty = await prisma.transportationRequest.findUnique({
      where: { id: testRequest.id },
    });
    assert.ok(recordAfterEmpty, "Record must NOT be deleted by emptyDepartmentRecycleBin");
    assert.equal(recordAfterEmpty.id, testRequest.id);
  } finally {
    await prisma.transportationRequest.delete({ where: { id: testRequest.id } });
  }
});

test("department archive UI: Action components export expected controls and EmptyRecycleBin remains disabled", async () => {
  const {
    PermanentDeleteButton,
    EmptyRecycleBinButton,
    RestoreRequestButton,
    SoftDeleteButton,
  } = await import("@/app/department/requests/request-form");

  assert.equal(typeof PermanentDeleteButton, "function");
  assert.equal(
    EmptyRecycleBinButton({ count: 5 }),
    null,
    "EmptyRecycleBinButton must render null",
  );
  assert.equal(typeof RestoreRequestButton, "function");
  assert.equal(typeof SoftDeleteButton, "function");
});

// ============================================================
// 6. WORKFLOW MANAGEMENT PERMISSION MAPPING TESTS
// ============================================================

test("workflow management: User with org:roles:manage is authorized for workflow administration", () => {
  const orgAdminAssignment: ActiveAssignment = {
    id: "a-admin",
    roleId: "r-admin",
    roleSlug: "org-admin",
    roleName: "Organization Administrator",
    scope: { type: "ORGANIZATION" },
    permissions: new Set([PERMISSIONS.ORG_ROLES_MANAGE, PERMISSIONS.ORG_VIEW]),
  };

  const canManageWorkflows = evaluateAssignmentPermission(
    orgAdminAssignment,
    PERMISSIONS.ORG_ROLES_MANAGE,
    { organizationId: "org-1" },
    "org-1",
  );
  assert.equal(canManageWorkflows, true);
});

test("workflow management: User without org:roles:manage is denied workflow administration", () => {
  const deptUserAssignment: ActiveAssignment = {
    id: "a-dept",
    roleId: "r-dept",
    roleSlug: "department-user",
    roleName: "Department User",
    scope: { type: "DEPARTMENT", departmentId: "dept-1" },
    permissions: new Set([
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.REQUESTS_CREATE,
      PERMISSIONS.REQUESTS_CANCEL,
    ]),
  };

  const canManageWorkflows = evaluateAssignmentPermission(
    deptUserAssignment,
    PERMISSIONS.ORG_ROLES_MANAGE,
    { organizationId: "org-1" },
    "org-1",
  );
  assert.equal(canManageWorkflows, false);
});

