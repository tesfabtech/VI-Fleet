import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prisma } from "@/lib/prisma";
import {
  evaluateAssignmentPermission,
  resolveAuthorizationContextForUser,
  PERMISSIONS,
  BUILT_IN_ROLES,
  type ActiveAssignment,
  type AuthorizationContext,
  type ResourceContext,
} from "./index";
import { resolveDepartmentUserContext } from "@/lib/department-auth";
import {
  buildOrganizationNavigation,
  buildTransportNavigation,
} from "@/lib/navigation";
import { buildCustomRoleNavigation } from "@/lib/workspace";
import MaintenanceRecordsTable from "@/components/maintenance/maintenance-table";
import MaintenanceScheduleTable from "@/components/maintenance/schedule-table";
import VehicleTable from "@/components/vehicles/vehicle-table";
import {
  createTransportationRequest,
  updateTransportationRequest,
  cancelTransportationRequest,
  softDeleteTransportationRequest,
} from "@/app/department/requests/actions";

function createScopedAuthContext(params: {
  userId?: string;
  organizationId?: string | null;
  departmentId?: string | null;
  legacyRole?: AuthorizationContext["legacyRole"];
  isSystemAdministrator?: boolean;
  assignments: ActiveAssignment[];
}): AuthorizationContext {
  const organizationId =
    params.organizationId === undefined ? "org-1" : params.organizationId;
  const isSystemAdministrator = params.isSystemAdministrator ?? false;
  const effectivePermissions = new Set<string>();
  if (!isSystemAdministrator) {
    for (const assignment of params.assignments) {
      for (const perm of assignment.permissions) {
        effectivePermissions.add(perm);
      }
    }
  }

  const ctx: AuthorizationContext = {
    userId: params.userId ?? "u-test",
    userEmail: "test@tenant.com",
    userName: "Test User",
    legacyRole: params.legacyRole ?? "CUSTOM",
    organizationId,
    organizationName: organizationId ? "Test Org" : null,
    departmentId: params.departmentId ?? null,
    isSystemAdministrator,
    assignments: params.assignments,
    effectivePermissions,
    hasPermission(permissionCode: string, resourceContext?: ResourceContext | null): boolean {
      if (isSystemAdministrator) return false;
      return params.assignments.some((a) =>
        evaluateAssignmentPermission(a, permissionCode, resourceContext, organizationId),
      );
    },
    requirePermission(permissionCode: string, resourceContext?: ResourceContext | null): void {
      if (!ctx.hasPermission(permissionCode, resourceContext)) {
        throw new Error(`Missing permission: ${permissionCode}`);
      }
    },
    requireResourceAccess<T extends ResourceContext>(
      permissionCode: string,
      resource: T | null | undefined,
    ): T {
      if (!resource) throw new Error("Resource not found");
      ctx.requirePermission(permissionCode, resource);
      return resource;
    },
    getAuthorizedDepartmentIds(permissionCode: string): "ALL" | string[] {
      if (isSystemAdministrator) return [];
      const matching = params.assignments.filter((a) => a.permissions.has(permissionCode));
      if (matching.length === 0) return [];
      if (matching.some((a) => a.scope.type === "ORGANIZATION")) return "ALL";
      return Array.from(
        new Set(
          matching
            .filter(
              (a): a is ActiveAssignment & { scope: { type: "DEPARTMENT"; departmentId: string } } =>
                a.scope.type === "DEPARTMENT",
            )
            .map((a) => a.scope.departmentId),
        ),
      );
    },
  };

  return ctx;
}

// ============================================================
// A. DEPARTMENT REQUESTS & INDEPENDENT PERMISSIONS
// ============================================================

test("department requests: requests:view without requests:create allows view but denies create", async () => {
  const ctx = createScopedAuthContext({
    organizationId: "org-1",
    departmentId: "dept-A",
    assignments: [
      {
        id: "a-view",
        roleId: "r-view",
        roleSlug: "custom-viewer",
        roleName: "Custom Viewer",
        roleType: "CUSTOM",
        scope: { type: "DEPARTMENT", departmentId: "dept-A" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
      },
    ],
  });

  const mockDb = {
    department: {
      findFirst: async ({ where }: { where: { id?: string } }) =>
        where.id === "dept-A" ? { id: "dept-A", name: "Finance" } : null,
    },
  };

  const viewRes = await resolveDepartmentUserContext(
    ctx,
    PERMISSIONS.REQUESTS_VIEW,
    "dept-A",
    mockDb as unknown as { department: typeof prisma.department },
  );
  assert.equal(viewRes.ok, true);

  const createRes = await resolveDepartmentUserContext(
    ctx,
    PERMISSIONS.REQUESTS_CREATE,
    "dept-A",
    mockDb as unknown as { department: typeof prisma.department },
  );
  assert.equal(createRes.ok, false);
  if (!createRes.ok) {
    assert.equal(createRes.reason, "FORBIDDEN");
  }

  // Independent request permissions are strictly separate
  const scope = { organizationId: "org-1", departmentId: "dept-A" };
  assert.equal(ctx.hasPermission(PERMISSIONS.REQUESTS_VIEW, scope), true);
  assert.equal(ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, scope), false);
  assert.equal(ctx.hasPermission(PERMISSIONS.REQUESTS_CANCEL, scope), false);
  assert.equal(ctx.hasPermission(PERMISSIONS.REQUESTS_APPROVE, scope), false);
  assert.equal(ctx.hasPermission(PERMISSIONS.REQUESTS_REJECT, scope), false);
});

test("department requests: requests:create without requests:view does not expose view-only list page", async () => {
  const ctx = createScopedAuthContext({
    organizationId: "org-1",
    departmentId: "dept-A",
    assignments: [
      {
        id: "a-create-only",
        roleId: "r-create",
        roleSlug: "custom-creator",
        roleName: "Custom Creator",
        roleType: "CUSTOM",
        scope: { type: "DEPARTMENT", departmentId: "dept-A" },
        permissions: new Set([PERMISSIONS.REQUESTS_CREATE]),
      },
    ],
  });

  const mockDb = {
    department: {
      findFirst: async ({ where }: { where: { id?: string } }) =>
        where.id === "dept-A" ? { id: "dept-A", name: "Operations" } : null,
    },
  };

  // List page requires REQUESTS_VIEW
  const viewRes = await resolveDepartmentUserContext(
    ctx,
    PERMISSIONS.REQUESTS_VIEW,
    "dept-A",
    mockDb as unknown as { department: typeof prisma.department },
  );
  assert.equal(viewRes.ok, false);

  // Creation page allows REQUESTS_CREATE
  const createRes = await resolveDepartmentUserContext(
    ctx,
    PERMISSIONS.REQUESTS_CREATE,
    "dept-A",
    mockDb as unknown as { department: typeof prisma.department },
  );
  assert.equal(createRes.ok, true);

  // Navigation must not expose view-only request pages when REQUESTS_VIEW is absent
  const navHrefs = buildCustomRoleNavigation(ctx).map((i) => i.href);
  assert.equal(navHrefs.includes("/department/requests"), false);
  assert.equal(navHrefs.includes("/organization/requests"), false);
});

test("department requests: requests:approve and requests:reject remain independent", () => {
  const scope = { organizationId: "org-1", departmentId: "dept-A" };

  const approveOnly = createScopedAuthContext({
    assignments: [
      {
        id: "a-app",
        roleId: "r-app",
        roleSlug: "custom-approver",
        roleName: "Approver",
        roleType: "CUSTOM",
        scope: { type: "DEPARTMENT", departmentId: "dept-A" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_APPROVE]),
      },
    ],
  });
  assert.equal(approveOnly.hasPermission(PERMISSIONS.REQUESTS_APPROVE, scope), true);
  assert.equal(approveOnly.hasPermission(PERMISSIONS.REQUESTS_REJECT, scope), false);
  assert.equal(approveOnly.hasPermission(PERMISSIONS.REQUESTS_CANCEL, scope), false);
  assert.equal(approveOnly.hasPermission(PERMISSIONS.REQUESTS_CREATE, scope), false);

  const rejectOnly = createScopedAuthContext({
    assignments: [
      {
        id: "a-rej",
        roleId: "r-rej",
        roleSlug: "custom-rejector",
        roleName: "Rejector",
        roleType: "CUSTOM",
        scope: { type: "DEPARTMENT", departmentId: "dept-A" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_REJECT]),
      },
    ],
  });
  assert.equal(rejectOnly.hasPermission(PERMISSIONS.REQUESTS_REJECT, scope), true);
  assert.equal(rejectOnly.hasPermission(PERMISSIONS.REQUESTS_APPROVE, scope), false);
});

test("department requests: unauthenticated direct server action invocations reject", async () => {
  const fd = new FormData();
  fd.set("requestId", "00000000-0000-4000-8000-000000000001");

  const createRes = await createTransportationRequest({}, fd);
  assert.ok(createRes.error);
  assert.equal(createRes.ok, undefined);

  const updateRes = await updateTransportationRequest({}, fd);
  assert.ok(updateRes.error);
  assert.equal(updateRes.ok, undefined);

  const cancelRes = await cancelTransportationRequest({}, fd);
  assert.ok(cancelRes.error);
  assert.equal(cancelRes.ok, undefined);

  const softDeleteRes = await softDeleteTransportationRequest(fd);
  assert.ok(softDeleteRes.error);
  assert.equal(softDeleteRes.ok, undefined);
});

// ============================================================
// B. DEPARTMENT SCOPE ISOLATION
// ============================================================

test("department scope: create permission in Dept A does not expose create in Dept B", () => {
  const ctx = createScopedAuthContext({
    organizationId: "org-1",
    departmentId: "dept-A",
    assignments: [
      {
        id: "a-view-both",
        roleId: "r-view",
        roleSlug: "multi-viewer",
        roleName: "Viewer",
        roleType: "CUSTOM",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
      },
      {
        id: "a-create-a",
        roleId: "r-create",
        roleSlug: "dept-a-creator",
        roleName: "Dept A Creator",
        roleType: "CUSTOM",
        scope: { type: "DEPARTMENT", departmentId: "dept-A" },
        permissions: new Set([PERMISSIONS.REQUESTS_CREATE]),
      },
    ],
  });

  // View allowed in both departments
  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_VIEW, { organizationId: "org-1", departmentId: "dept-A" }),
    true,
  );
  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_VIEW, { organizationId: "org-1", departmentId: "dept-B" }),
    true,
  );

  // Create allowed ONLY in Dept A, denied in Dept B and foreign org
  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, { organizationId: "org-1", departmentId: "dept-A" }),
    true,
  );
  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, { organizationId: "org-1", departmentId: "dept-B" }),
    false,
  );
  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, { organizationId: "org-other", departmentId: "dept-A" }),
    false,
  );
});

test("organization scope: org-wide permission grants access across departments inside same org only", () => {
  const ctx = createScopedAuthContext({
    organizationId: "org-1",
    assignments: [
      {
        id: "a-org-create",
        roleId: "r-org-create",
        roleSlug: "org-requester",
        roleName: "Org Requester",
        roleType: "CUSTOM",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_CREATE]),
      },
    ],
  });

  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, { organizationId: "org-1", departmentId: "dept-A" }),
    true,
  );
  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, { organizationId: "org-1", departmentId: "dept-B" }),
    true,
  );
  assert.equal(
    ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, { organizationId: "org-2", departmentId: "dept-A" }),
    false,
  );
});

// ============================================================
// C. NAVIGATION VISIBILITY
// ============================================================

test("navigation: view permission exposes links; missing view hides them; multi-role combines union", () => {
  const viewOnlyOrg = createScopedAuthContext({
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    assignments: [
      {
        id: "a-1",
        roleId: "r-1",
        roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
        roleName: "Org Admin",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.ORG_VIEW, PERMISSIONS.REQUESTS_VIEW]),
      },
    ],
  });
  const orgHrefs = buildOrganizationNavigation(viewOnlyOrg)
    .map((i) => i.href)
    .filter(Boolean);
  assert.ok(orgHrefs.includes("/organization/requests"));
  assert.equal(orgHrefs.includes("/organization/departments"), false);
  assert.equal(orgHrefs.includes("/organization/roles"), false);
  assert.equal(orgHrefs.includes("/organization/assignments"), false);
  assert.equal(orgHrefs.includes("/organization/archive"), false);
  assert.equal(orgHrefs.includes("/organization/settings"), false);
  assert.equal(orgHrefs.includes("/approvals"), false);

  const viewOnlyTransport = createScopedAuthContext({
    legacyRole: "TRANSPORT_MANAGER",
    assignments: [
      {
        id: "a-t1",
        roleId: "r-t1",
        roleSlug: BUILT_IN_ROLES.TRANSPORT_MANAGER,
        roleName: "Transport Manager",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.MAINTENANCE_VIEW]),
      },
    ],
  });
  const transportHrefs = buildTransportNavigation(viewOnlyTransport)
    .map((i) => i.href)
    .filter(Boolean);
  assert.ok(transportHrefs.includes("/transport/maintenance"));
  assert.equal(transportHrefs.includes("/transport/vehicles"), false);
  assert.equal(transportHrefs.includes("/transport/drivers"), false);
  assert.equal(transportHrefs.includes("/transport/trips"), false);
  assert.equal(transportHrefs.includes("/transport/tracking"), false);

  // Combined custom roles union their navigation
  const combinedCustom = createScopedAuthContext({
    assignments: [
      {
        id: "c1",
        roleId: "rc1",
        roleSlug: "custom-req-view",
        roleName: "Role A",
        roleType: "CUSTOM",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.REQUESTS_VIEW]),
      },
      {
        id: "c2",
        roleId: "rc2",
        roleSlug: "custom-req-create",
        roleName: "Role B",
        roleType: "CUSTOM",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.REQUESTS_CREATE, PERMISSIONS.MAINTENANCE_VIEW]),
      },
    ],
  });
  const customHrefs = buildCustomRoleNavigation(combinedCustom)
    .map((i) => i.href)
    .filter(Boolean);
  assert.ok(customHrefs.includes("/organization/requests"));
  assert.ok(customHrefs.includes("/department/requests"));
  assert.ok(customHrefs.includes("/transport/maintenance"));
  assert.equal(customHrefs.includes("/transport/vehicles"), false);
});

// ============================================================
// D. RENDERED UI COMPONENTS (CREATE / EDIT VISIBILITY)
// ============================================================

test("rendered UI: MaintenanceRecordsTable hides add button without MAINTENANCE_CREATE and shows with it", () => {
  const withoutCreate = renderToStaticMarkup(
    React.createElement(MaintenanceRecordsTable, { records: [], canCreate: false }),
  );
  assert.equal(withoutCreate.includes("/transport/maintenance/records/new"), false);

  const withCreate = renderToStaticMarkup(
    React.createElement(MaintenanceRecordsTable, { records: [], canCreate: true }),
  );
  assert.equal(withCreate.includes("/transport/maintenance/records/new"), true);
});

test("rendered UI: MaintenanceScheduleTable hides create button without MAINTENANCE_CREATE and shows with it", () => {
  const withoutCreate = renderToStaticMarkup(
    React.createElement(MaintenanceScheduleTable, { schedules: [], canCreate: false }),
  );
  assert.equal(withoutCreate.includes("/transport/maintenance/schedules/new"), false);

  const withCreate = renderToStaticMarkup(
    React.createElement(MaintenanceScheduleTable, { schedules: [], canCreate: true }),
  );
  assert.equal(withCreate.includes("/transport/maintenance/schedules/new"), true);
});

test("rendered UI: VehicleTable respects independent canCreate and canEdit flags", () => {
  const emptyNoCreate = renderToStaticMarkup(
    React.createElement(VehicleTable, { vehicles: [], canCreate: false, canEdit: false }),
  );
  assert.equal(emptyNoCreate.includes("/transport/vehicles/new"), false);

  const emptyWithCreate = renderToStaticMarkup(
    React.createElement(VehicleTable, { vehicles: [], canCreate: true, canEdit: false }),
  );
  assert.equal(emptyWithCreate.includes("/transport/vehicles/new"), true);

  const sampleVehicle = {
    id: "v-1",
    registrationNumber: "AA-12345",
    make: "Toyota",
    model: "Hilux",
    year: 2022,
    vehicleType: "Pickup",
    status: "ACTIVE" as const,
    availability: "AVAILABLE" as const,
    currentOdometer: null,
    seatingCapacity: 5,
  };

  const viewOnlyHtml = renderToStaticMarkup(
    React.createElement(VehicleTable, { vehicles: [sampleVehicle], canCreate: false, canEdit: false }),
  );
  assert.equal(viewOnlyHtml.includes("/transport/vehicles/v-1/edit"), false);
  assert.equal(viewOnlyHtml.includes("/transport/vehicles/v-1"), true);

  const editHtml = renderToStaticMarkup(
    React.createElement(VehicleTable, { vehicles: [sampleVehicle], canCreate: false, canEdit: true }),
  );
  assert.equal(editHtml.includes("/transport/vehicles/v-1/edit"), true);
});

// ============================================================
// E. DB-INTEGRATION: MULTI-ROLE, REVOCATION & INACTIVE ROLES
// ============================================================

test("db-integration: multi-role combination, permission revocation, redundant grant, and inactive assignment", async () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const org = await prisma.organization.create({
    data: {
      name: `Perm Vis Test Org ${suffix}`,
      code: `PVT-${Date.now().toString(36).slice(-8)}`,
      status: "ACTIVE",
    },
  });

  try {
    const dept = await prisma.department.create({
      data: {
        organizationId: org.id,
        name: "Finance",
        status: "ACTIVE",
      },
    });

    const [permView, permCreate] = await Promise.all([
      prisma.permission.findUniqueOrThrow({ where: { code: PERMISSIONS.REQUESTS_VIEW } }),
      prisma.permission.findUniqueOrThrow({ where: { code: PERMISSIONS.REQUESTS_CREATE } }),
    ]);

    const roleA = await prisma.organizationRole.create({
      data: {
        organizationId: org.id,
        name: `Role A ${suffix}`,
        slug: `role-a-${suffix}`,
        roleType: "CUSTOM",
        status: "ACTIVE",
        scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
      },
    });
    await prisma.rolePermission.create({
      data: { organizationId: org.id, roleId: roleA.id, permissionId: permView.id },
    });

    const roleB = await prisma.organizationRole.create({
      data: {
        organizationId: org.id,
        name: `Role B ${suffix}`,
        slug: `role-b-${suffix}`,
        roleType: "CUSTOM",
        status: "ACTIVE",
        scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
      },
    });
    await prisma.rolePermission.create({
      data: { organizationId: org.id, roleId: roleB.id, permissionId: permCreate.id },
    });

    const roleC = await prisma.organizationRole.create({
      data: {
        organizationId: org.id,
        name: `Role C ${suffix}`,
        slug: `role-c-${suffix}`,
        roleType: "CUSTOM",
        status: "ACTIVE",
        scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
      },
    });
    await prisma.rolePermission.create({
      data: { organizationId: org.id, roleId: roleC.id, permissionId: permCreate.id },
    });

    const user = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: dept.id,
        email: `perm-vis-${suffix}@example.com`,
        role: "CUSTOM",
        status: "ACTIVE",
      },
    });

    const assignA = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        roleId: roleA.id,
        departmentId: dept.id,
        status: "ACTIVE",
      },
    });
    const assignB = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        roleId: roleB.id,
        departmentId: dept.id,
        status: "ACTIVE",
      },
    });

    const scope = { organizationId: org.id, departmentId: dept.id };

    // 1. Role A (view) + Role B (create) -> both effective
    const ctx1 = await resolveAuthorizationContextForUser(user.id);
    assert.ok(ctx1);
    assert.equal(ctx1.hasPermission(PERMISSIONS.REQUESTS_VIEW, scope), true);
    assert.equal(ctx1.hasPermission(PERMISSIONS.REQUESTS_CREATE, scope), true);

    // 2. Remove requests:create from Role B -> effective create permission disappears immediately
    await prisma.rolePermission.deleteMany({
      where: { roleId: roleB.id, permissionId: permCreate.id },
    });
    const ctx2 = await resolveAuthorizationContextForUser(user.id);
    assert.ok(ctx2);
    assert.equal(ctx2.hasPermission(PERMISSIONS.REQUESTS_VIEW, scope), true);
    assert.equal(ctx2.hasPermission(PERMISSIONS.REQUESTS_CREATE, scope), false);

    // 3. Re-add requests:create to Role B AND assign Role C (also granting create),
    // then revoke from Role B -> effective create remains via Role C
    await prisma.rolePermission.create({
      data: { organizationId: org.id, roleId: roleB.id, permissionId: permCreate.id },
    });
    const assignC = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        roleId: roleC.id,
        departmentId: dept.id,
        status: "ACTIVE",
      },
    });
    await prisma.rolePermission.deleteMany({
      where: { roleId: roleB.id, permissionId: permCreate.id },
    });
    const ctx3 = await resolveAuthorizationContextForUser(user.id);
    assert.ok(ctx3);
    assert.equal(ctx3.hasPermission(PERMISSIONS.REQUESTS_CREATE, scope), true);

    // 4. Mark Role C assignment INACTIVE -> inactive assignment must NOT grant permission
    await prisma.userRoleAssignment.update({
      where: { id: assignC.id },
      data: { status: "INACTIVE" },
    });
    const ctx4 = await resolveAuthorizationContextForUser(user.id);
    assert.ok(ctx4);
    assert.equal(ctx4.hasPermission(PERMISSIONS.REQUESTS_VIEW, scope), true);
    assert.equal(ctx4.hasPermission(PERMISSIONS.REQUESTS_CREATE, scope), false);

    // Cleanup assignments inside finally block below
    await prisma.userRoleAssignment.deleteMany({
      where: { id: { in: [assignA.id, assignB.id, assignC.id] } },
    });
  } finally {
    await prisma.rolePermission.deleteMany({ where: { organizationId: org.id } });
    await prisma.userRoleAssignment.deleteMany({ where: { organizationId: org.id } });
    await prisma.organizationRole.deleteMany({ where: { organizationId: org.id } });
    await prisma.user.deleteMany({ where: { organizationId: org.id } });
    await prisma.department.deleteMany({ where: { organizationId: org.id } });
    await prisma.organization.delete({ where: { id: org.id } });
  }
});
