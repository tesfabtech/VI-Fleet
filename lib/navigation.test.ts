import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  buildDepartmentNavigation,
  buildOrganizationNavigation,
  buildTransportNavigation,
  canAccessApprovalsInbox,
} from "@/lib/navigation";
import {
  checkUserApprovalsAccess,
  resolveApprovalsShellConfig,
} from "@/lib/approvals-access";
import { buildCustomRoleNavigation } from "@/lib/workspace";
import {
  createCustomRole,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
  revokeAssignment,
  type AuthorizationContext,
} from "@/lib/rbac";

function makeStubContext(overrides: Partial<AuthorizationContext> & {
  perms?: string[];
  isCustom?: boolean;
}): AuthorizationContext {
  const perms = new Set(overrides.perms ?? []);
  const isCustom = overrides.isCustom ?? false;
  return {
    userId: overrides.userId ?? "00000000-0000-4000-8000-000000000001",
    organizationId:
      overrides.organizationId !== undefined
        ? overrides.organizationId
        : "00000000-0000-4000-8000-000000000002",
    organizationName: "Test Org",
    departmentId: overrides.departmentId ?? null,
    userName: "Test User",
    userEmail: "test@example.com",
    legacyRole: overrides.legacyRole ?? "DEPARTMENT_USER",
    isSystemAdministrator: overrides.isSystemAdministrator ?? false,
    assignments: overrides.assignments ?? [
      {
        id: "a1",
        roleId: "r1",
        roleName: isCustom ? "Custom Reviewer" : "Built-in Role",
        roleSlug: isCustom ? "custom-reviewer" : "department-user",
        roleType: isCustom ? "CUSTOM" : "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: perms,
      },
    ],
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

test("buildDepartmentNavigation contains only Overview and Transport Requests without standalone Archive or Recycle Bin", () => {
  const nav = buildDepartmentNavigation();
  const labels = nav.map((i) => i.label);
  const hrefs = nav.map((i) => i.href);

  assert.deepEqual(labels, ["Overview", "Transport Requests"]);
  assert.deepEqual(hrefs, ["/department", "/department/requests"]);

  assert.equal(labels.includes("Archive"), false);
  assert.equal(hrefs.includes("/department/requests/archive"), false);
  assert.equal(labels.includes("Recycle Bin"), false);
  assert.equal(labels.includes("New Request"), false);
  assert.equal(labels.includes("Approvals Inbox"), false);
  assert.equal(hrefs.includes("/department/requests/recycle-bin"), false);
  assert.equal(hrefs.includes("/department/requests/new"), false);
  assert.equal(hrefs.includes("/approvals"), false);
});

test("Department Requests page retains link to /department/requests/archive", async () => {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const pageSource = await fs.readFile(
    path.resolve(process.cwd(), "app/department/requests/page.tsx"),
    "utf8",
  );
  assert.ok(
    pageSource.includes('href="/department/requests/archive"'),
    "Archive must remain accessible inside Transportation Requests",
  );
});

test("buildCustomRoleNavigation removes standalone New Request item and gates Approvals Inbox", () => {
  const creatorOnly = makeStubContext({
    legacyRole: "CUSTOM",
    isCustom: true,
    perms: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_CREATE],
  });

  const creatorNav = buildCustomRoleNavigation(creatorOnly, {
    hasApproverDuties: false,
    pendingApprovalsCount: 0,
  });
  assert.equal(
    creatorNav.some((i) => i.label === "New Request" || i.href === "/department/requests/new"),
    false,
  );
  assert.equal(
    creatorNav.some((i) => i.label === "Approvals Inbox" || i.href === "/approvals"),
    false,
  );
  assert.ok(creatorNav.some((i) => i.href === "/department/requests"));

  const approverNav = buildCustomRoleNavigation(creatorOnly, {
    hasApproverDuties: true,
    pendingApprovalsCount: 1,
  });
  assert.ok(approverNav.some((i) => i.href === "/approvals"));
  assert.equal(
    approverNav.some((i) => i.label === "Back to Dashboard"),
    false,
  );
});

test("canAccessApprovalsInbox and built-in sidebars enforce role permissions accurately", () => {
  const deptCtx = makeStubContext({
    legacyRole: "DEPARTMENT_USER",
    perms: [
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.REQUESTS_CREATE,
      PERMISSIONS.REQUESTS_CANCEL,
    ],
  });
  assert.equal(canAccessApprovalsInbox(deptCtx), false);

  const driverCtx = makeStubContext({
    legacyRole: "DRIVER",
    perms: [PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_EXECUTE],
  });
  assert.equal(canAccessApprovalsInbox(driverCtx), false);

  const sysAdminCtx = makeStubContext({
    legacyRole: "SYSTEM_ADMINISTRATOR",
    isSystemAdministrator: true,
    organizationId: null,
    perms: [PERMISSIONS.REQUESTS_APPROVE],
  });
  assert.equal(canAccessApprovalsInbox(sysAdminCtx), false);
  const sysTransportNav = buildTransportNavigation(sysAdminCtx);
  assert.equal(sysTransportNav.some((i) => i.href === "/approvals"), false);

  const orgAdminCtx = makeStubContext({
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    perms: [
      PERMISSIONS.ORG_VIEW,
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.REQUESTS_APPROVE,
      PERMISSIONS.REQUESTS_REJECT,
      PERMISSIONS.ORG_ARCHIVE_VIEW,
    ],
  });
  assert.equal(canAccessApprovalsInbox(orgAdminCtx), true);
  const orgNav = buildOrganizationNavigation(orgAdminCtx);
  assert.ok(orgNav.some((i) => i.href === "/approvals"));
  assert.ok(orgNav.some((i) => i.href === "/organization/archive"));
  assert.equal(orgNav.some((i) => i.label === "Back to Dashboard"), false);

  const tmCtx = makeStubContext({
    legacyRole: "TRANSPORT_MANAGER",
    perms: [
      PERMISSIONS.REQUESTS_APPROVE,
      PERMISSIONS.TRIPS_VIEW,
      PERMISSIONS.VEHICLES_VIEW,
    ],
  });
  assert.equal(canAccessApprovalsInbox(tmCtx), true);
  const tmNav = buildTransportNavigation(tmCtx);
  assert.ok(tmNav.some((i) => i.href === "/approvals"));
  assert.equal(tmNav.some((i) => i.label === "Back to Dashboard"), false);
});

test("DB integration: checkUserApprovalsAccess and resolveApprovalsShellConfig preserve regular dashboards and block Department Users", async () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const org = await prisma.organization.create({
    data: {
      name: `Nav Test Org ${suffix}`,
      code: `NAV-${suffix}`.slice(0, 20),
      status: "ACTIVE",
    },
  });

  try {
    await prisma.$executeRawUnsafe(
      `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
    );

    const dept = await prisma.department.create({
      data: { organizationId: org.id, name: "Operations", status: "ACTIVE" },
    });

    const passwordHash = await hash("NavTest#1234", 4);
    const [orgAdmin, tmUser, deptUser] = await Promise.all([
      prisma.user.create({
        data: {
          organizationId: org.id,
          firstName: "Org",
          lastName: "Admin",
          email: `nav-admin-${suffix}@example.com`,
          passwordHash,
          role: "ORGANIZATION_ADMINISTRATOR",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: org.id,
          firstName: "Fleet",
          lastName: "TM",
          email: `nav-tm-${suffix}@example.com`,
          passwordHash,
          role: "TRANSPORT_MANAGER",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: org.id,
          departmentId: dept.id,
          firstName: "Dept",
          lastName: "Requester",
          email: `nav-dept-${suffix}@example.com`,
          passwordHash,
          role: "DEPARTMENT_USER",
          status: "ACTIVE",
        },
      }),
    ]);

    const [orgAdminRole, tmRole, deptRole] = await Promise.all([
      prisma.organizationRole.findFirstOrThrow({
        where: { organizationId: org.id, slug: "org-admin" },
      }),
      prisma.organizationRole.findFirstOrThrow({
        where: { organizationId: org.id, slug: "transport-manager" },
      }),
      prisma.organizationRole.findFirstOrThrow({
        where: { organizationId: org.id, slug: "department-user" },
      }),
    ]);

    await prisma.userRoleAssignment.createMany({
      data: [
        {
          organizationId: org.id,
          userId: orgAdmin.id,
          roleId: orgAdminRole.id,
          status: "ACTIVE",
          assignedById: orgAdmin.id,
        },
        {
          organizationId: org.id,
          userId: tmUser.id,
          roleId: tmRole.id,
          status: "ACTIVE",
          assignedById: orgAdmin.id,
        },
        {
          organizationId: org.id,
          userId: deptUser.id,
          roleId: deptRole.id,
          departmentId: dept.id,
          status: "ACTIVE",
          assignedById: orgAdmin.id,
        },
      ],
    });

    const [adminCtx, tmCtx, deptCtx] = await Promise.all([
      resolveAuthorizationContextForUser(orgAdmin.id),
      resolveAuthorizationContextForUser(tmUser.id),
      resolveAuthorizationContextForUser(deptUser.id),
    ]);
    assert.ok(adminCtx && tmCtx && deptCtx);

    // Pure Department User MUST be denied /approvals access
    assert.equal(await checkUserApprovalsAccess(deptCtx), false);
    assert.equal(await resolveApprovalsShellConfig(deptCtx), null);

    // Org Admin retains full Organization sidebar when viewing /approvals (no Back to Dashboard)
    assert.equal(await checkUserApprovalsAccess(adminCtx), true);
    const adminShell = await resolveApprovalsShellConfig(adminCtx);
    assert.ok(adminShell);
    assert.equal(adminShell.brand, "Organization");
    assert.equal(adminShell.homeHref, "/organization");
    assert.ok(adminShell.navigation.some((n) => n.href === "/approvals"));
    assert.ok(adminShell.navigation.some((n) => n.href === "/organization/archive"));
    assert.equal(adminShell.navigation.some((n) => n.label === "Back to Dashboard"), false);

    // Transport Manager retains full Transport sidebar when viewing /approvals
    assert.equal(await checkUserApprovalsAccess(tmCtx), true);
    const tmShell = await resolveApprovalsShellConfig(tmCtx);
    assert.ok(tmShell);
    assert.equal(tmShell.brand, "Transport");
    assert.equal(tmShell.homeHref, "/transport");
    assert.ok(tmShell.navigation.some((n) => n.href === "/approvals"));
    assert.ok(tmShell.navigation.some((n) => n.href === "/transport/vehicles"));
    assert.equal(tmShell.navigation.some((n) => n.label === "Back to Dashboard"), false);

    // Custom role with deleted/draft stage approver does NOT grant approvals access,
    // while active published workflow stage approver DOES grant Workspace shell access.
    const customReviewerRole = await createCustomRole(org.id, orgAdmin.id, {
      name: "Stage Approver Role",
      permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
    });
    const customUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        firstName: "Custom",
        lastName: "Reviewer",
        email: `nav-custom-${suffix}@example.com`,
        passwordHash,
        role: "CUSTOM",
        status: "ACTIVE",
      },
    });
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: customUser.id,
        roleId: customReviewerRole.id,
        status: "ACTIVE",
        assignedById: orgAdmin.id,
      },
    });

    const wf = await prisma.approvalWorkflow.create({
      data: {
        organizationId: org.id,
        name: "Nav Test WF",
        workflowType: "TRANSPORTATION_REQUEST",
        category: "NORMAL",
        status: "DRAFT",
        createdById: orgAdmin.id,
      },
    });
    const draftVer = await prisma.approvalWorkflowVersion.create({
      data: {
        organizationId: org.id,
        workflowId: wf.id,
        versionNumber: 1,
        status: "DRAFT",
      },
    });
    const draftStage = await prisma.approvalWorkflowStage.create({
      data: {
        organizationId: org.id,
        versionId: draftVer.id,
        name: "Draft Stage",
        stageOrder: 1,
      },
    });
    await prisma.approvalStageApprover.create({
      data: {
        organizationId: org.id,
        stageId: draftStage.id,
        approverType: "ROLE",
        roleId: customReviewerRole.id,
      },
    });

    const customCtxDraft = await resolveAuthorizationContextForUser(customUser.id);
    assert.ok(customCtxDraft);
    assert.equal(await checkUserApprovalsAccess(customCtxDraft), false);

    // Publish version & activate workflow -> custom user now gains access and gets Workspace shell
    await prisma.approvalWorkflowVersion.update({
      where: { id: draftVer.id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    await prisma.approvalWorkflow.update({
      where: { id: wf.id },
      data: { status: "ACTIVE", currentVersionId: draftVer.id },
    });
    assert.equal(await checkUserApprovalsAccess(customCtxDraft), true);
    const customShell = await resolveApprovalsShellConfig(customCtxDraft);
    assert.ok(customShell);
    assert.equal(customShell.brand, "Workspace");
    assert.equal(customShell.homeHref, "/workspace");
    assert.ok(customShell.navigation.some((n) => n.href === "/approvals"));
    assert.equal(customShell.navigation.some((n) => n.label === "Back to Dashboard"), false);

    // Deactivating or trashing the workflow removes Approvals Inbox access
    await prisma.approvalWorkflow.update({
      where: { id: wf.id },
      data: { status: "INACTIVE" },
    });
    assert.equal(await checkUserApprovalsAccess(customCtxDraft), false);

    // Trashing workflow (deletedAt !== null) also denies Approvals Inbox access
    await prisma.approvalWorkflow.update({
      where: { id: wf.id },
      data: { status: "INACTIVE", deletedAt: new Date() },
    });
    assert.equal(await checkUserApprovalsAccess(customCtxDraft), false);

    // Restoring and re-activating workflow restores access, then revoking user assignment removes it
    await prisma.approvalWorkflow.update({
      where: { id: wf.id },
      data: { status: "ACTIVE", deletedAt: null },
    });
    assert.equal(await checkUserApprovalsAccess(customCtxDraft), true);

    const customAssignment = await prisma.userRoleAssignment.findFirstOrThrow({
      where: { userId: customUser.id, roleId: customReviewerRole.id, status: "ACTIVE" },
    });
    await revokeAssignment(org.id, orgAdmin.id, customAssignment.id, "Revoked approver role");
    const customCtxRevoked = await resolveAuthorizationContextForUser(customUser.id);
    assert.equal(await checkUserApprovalsAccess(customCtxRevoked), false);
  } finally {
    // Respect database-level ApprovalDecision immutability (Issue #87 Task 4.1).
    const decisionCount = await prisma.approvalDecision.count({
      where: { organizationId: org.id },
    });
    if (decisionCount === 0) {
      await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflow.deleteMany({
        where: { organizationId: org.id, ownershipType: "ORGANIZATION" },
      });
      await prisma.userRoleAssignment.deleteMany({ where: { organizationId: org.id } });
      await prisma.organizationRole.deleteMany({
        where: { organizationId: org.id, roleType: "CUSTOM" },
      });
      await prisma.user.deleteMany({ where: { organizationId: org.id } });
      await prisma.department.deleteMany({ where: { organizationId: org.id } });
    }
  }
});
