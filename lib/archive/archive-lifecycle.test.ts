import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { authenticateCredentialsUser } from "@/auth";
import { setInitialPassword } from "@/app/setup-password/actions";
import { verifyAccountEmail } from "@/app/verify-email/actions";
import { prisma } from "@/lib/prisma";
import {
  assignRolesToUser,
  createCustomRole,
  ForbiddenError,
  inviteOrganizationUserWithRole,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
  revokeAssignment,
  setCustomRoleStatus,
} from "@/lib/rbac";
import {
  ArchiveError,
  hardDeleteArchiveEntity,
  listArchivedRecords,
  restoreArchiveEntity,
  softDeleteArchiveEntity,
} from "./index";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function uniqueEmail(prefix = "archive-test"): string {
  return `${prefix}-${uniqueSuffix()}@example.com`;
}

function sha256(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function createTestOrg(name = "Archive Lifecycle Org") {
  const suffix = uniqueSuffix();
  const org = await prisma.organization.create({
    data: {
      name: `${name} ${suffix}`,
      code: `AR-${suffix}`.slice(0, 20),
      status: "ACTIVE",
    },
  });

  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  return org;
}

async function createOrgAdminActor(organizationId: string, label = "Primary") {
  const admin = await prisma.user.create({
    data: {
      organizationId,
      firstName: label,
      middleName: "Archive",
      lastName: "Admin",
      email: uniqueEmail(`admin-${label.toLowerCase()}`),
      passwordHash: await hash("AdminPass#1234", 4),
      role: "ORGANIZATION_ADMINISTRATOR",
      status: "ACTIVE",
    },
  });

  const adminRole = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId, slug: "org-admin" },
  });

  await prisma.userRoleAssignment.create({
    data: {
      organizationId,
      userId: admin.id,
      roleId: adminRole.id,
      status: "ACTIVE",
      assignedById: admin.id,
    },
  });

  const ctx = await resolveAuthorizationContextForUser(admin.id);
  assert.ok(ctx);
  return { user: admin, ctx };
}

async function createScopedUserWithRole(options: {
  organizationId: string;
  assignedById: string;
  permissionCodes: string[];
  scopeAllowed?: "ORGANIZATION_ONLY" | "DEPARTMENT_ONLY" | "ORGANIZATION_OR_DEPARTMENT";
  departmentId?: string | null;
}) {
  const role = await createCustomRole(
    options.organizationId,
    options.assignedById,
    {
      name: `Role-${uniqueSuffix()}`,
      scopeAllowed: options.scopeAllowed ?? "ORGANIZATION_ONLY",
      permissionCodes: options.permissionCodes,
    },
  );

  const user = await prisma.user.create({
    data: {
      organizationId: options.organizationId,
      departmentId: options.departmentId ?? null,
      firstName: "Scoped",
      middleName: "Custom",
      lastName: "Member",
      email: uniqueEmail("scoped"),
      passwordHash: await hash("MemberPass#1234", 4),
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });

  await prisma.userRoleAssignment.create({
    data: {
      organizationId: options.organizationId,
      userId: user.id,
      roleId: role.id,
      departmentId: options.departmentId ?? null,
      status: "ACTIVE",
      assignedById: options.assignedById,
    },
  });

  const ctx = await resolveAuthorizationContextForUser(user.id);
  assert.ok(ctx);
  return { user, role, ctx };
}

async function cleanupTestOrg(organizationId: string) {
  await prisma.archiveAuditEvent.deleteMany({ where: { organizationId } });
  await prisma.tripEvidence.deleteMany({ where: { organizationId } });
  await prisma.tripStatusHistory.deleteMany({ where: { organizationId } });
  await prisma.tripInterruptionReport.deleteMany({ where: { organizationId } });
  await prisma.tripCompletionReportRevision.deleteMany({ where: { organizationId } });
  await prisma.tripCompletionReport.deleteMany({ where: { organizationId } });
  // Respect database-level ApprovalDecision immutability (Issue #87 Task 4.1):
  // when an isolated test organization has recorded approval decisions, leave
  // the org and its immutable audit/decision records intact rather than cascading.
  const decisionCount = await prisma.approvalDecision.count({
    where: { organizationId },
  });
  if (decisionCount > 0) {
    return;
  }

  await prisma.trip.deleteMany({ where: { organizationId } });
  await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId } });
  await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId } });
  await prisma.approvalStageApprover.deleteMany({
    where: {
      organizationId,
      stage: {
        version: {
          status: "DRAFT",
          workflow: { ownershipType: "ORGANIZATION" },
        },
      },
    },
  });
  await prisma.transportationRequest.deleteMany({ where: { organizationId } });
  await prisma.departmentUserApplication.deleteMany({ where: { organizationId } });
  await prisma.departmentRegistrationLink.deleteMany({ where: { organizationId } });
  await prisma.userRoleAssignment.deleteMany({ where: { organizationId } });
  await prisma.driver.deleteMany({ where: { organizationId } });
  await prisma.vehicle.deleteMany({ where: { organizationId } });

  const orgUsers = await prisma.user.findMany({
    where: { organizationId },
    select: { id: true },
  });
  const orgUserIds = orgUsers.map((u) => u.id);
  if (orgUserIds.length > 0) {
    await prisma.emailVerificationToken.deleteMany({
      where: { userId: { in: orgUserIds } },
    });
    await prisma.passwordResetToken.deleteMany({
      where: { userId: { in: orgUserIds } },
    });
    await prisma.organizationInvitation.deleteMany({
      where: { userId: { in: orgUserIds } },
    });
  }

  const customRoles = await prisma.organizationRole.findMany({
    where: { organizationId, roleType: "CUSTOM" },
    select: { id: true },
  });
  if (customRoles.length > 0) {
    await prisma.rolePermission.deleteMany({
      where: { roleId: { in: customRoles.map((r) => r.id) } },
    });
    await prisma.organizationRole.deleteMany({
      where: { id: { in: customRoles.map((r) => r.id) } },
    });
  }

  await prisma.user.updateMany({
    where: { organizationId },
    data: { deletedById: null },
  });
  await prisma.department.updateMany({
    where: { organizationId },
    data: { deletedById: null },
  });

  await prisma.user.deleteMany({ where: { organizationId } });
  await prisma.department.deleteMany({ where: { organizationId } });
}

// ============================================================
// A. USER SOFT DELETE, AUTH BLOCKING, RESTORE & HARD DELETE
// ============================================================

test("A1. User soft delete blocks authentication & RBAC, revokes invitations/tokens, preserves REVOKED assignments, and restores cleanly", async () => {
  const org = await createTestOrg("User Lifecycle Org");
  try {
    const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id, "A1");
    const { user: secondAdmin } = await createOrgAdminActor(org.id, "A1-Backup");

    const customRoleA = await createCustomRole(org.id, admin.id, {
      name: "Fleet Analyst",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
    });
    const customRoleB = await createCustomRole(org.id, admin.id, {
      name: "Inactive Legacy Role",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.TRIPS_VIEW],
    });
    const customRoleC = await createCustomRole(org.id, admin.id, {
      name: "Revoked Historical Role",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.DRIVERS_VIEW],
    });

    const plainPassword = "CustomUser#2026!";
    const targetEmail = uniqueEmail("custom-target");
    const targetUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        firstName: "Hana",
        middleName: "Kebede",
        lastName: "Tesfaye",
        email: targetEmail,
        passwordHash: await hash(plainPassword, 4),
        role: "CUSTOM",
        status: "ACTIVE",
      },
    });

    const activeAssignment = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: targetUser.id,
        roleId: customRoleA.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: targetUser.id,
        roleId: customRoleB.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });
    const revokedGrant = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: targetUser.id,
        roleId: customRoleC.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });
    await revokeAssignment(org.id, admin.id, revokedGrant.id, "Old grant");

    // Pre-existing unused reset & verification tokens should be invalidated upon soft delete.
    const rawResetToken = randomBytes(24).toString("hex");
    await prisma.passwordResetToken.create({
      data: {
        userId: targetUser.id,
        tokenHash: sha256(rawResetToken),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    assert.ok(await authenticateCredentialsUser(targetEmail, plainPassword));
    assert.ok(await resolveAuthorizationContextForUser(targetUser.id));

    // Soft-delete the active user
    const softRes = await softDeleteArchiveEntity("USER", targetUser.id, {
      actorContext: adminCtx,
      reason: "User temporarily offboarded",
    });
    assert.equal(softRes.action, "SOFT_DELETE");

    // Soft-deleted user cannot authenticate or resolve RBAC context
    assert.equal(
      await authenticateCredentialsUser(targetEmail, plainPassword),
      null,
    );
    assert.equal(await resolveAuthorizationContextForUser(targetUser.id), null);

    // Unused reset token was invalidated; active assignment became INACTIVE; REVOKED stayed REVOKED
    const savedReset = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash: sha256(rawResetToken) },
    });
    assert.ok(savedReset.usedAt !== null);

    const refreshedActive = await prisma.userRoleAssignment.findUniqueOrThrow({
      where: { id: activeAssignment.id },
    });
    assert.equal(refreshedActive.status, "INACTIVE");

    const refreshedRevoked = await prisma.userRoleAssignment.findUniqueOrThrow({
      where: { id: revokedGrant.id },
    });
    assert.equal(refreshedRevoked.status, "REVOKED");

    // Deactivate role B before restoration so its permissions never return on restore
    await setCustomRoleStatus(org.id, customRoleB.id, "INACTIVE");

    // Cannot invite/register another user using archived user's email
    await assert.rejects(
      () =>
        inviteOrganizationUserWithRole(
          {
            organizationId: org.id,
            firstName: "Dup",
            middleName: "Test",
            lastName: "User",
            email: targetEmail,
            roleId: customRoleA.id,
          },
          { actorContext: adminCtx, sendEmail: async () => { } },
        ),
    );

    // Restore user cleanly
    const restoreRes = await restoreArchiveEntity("USER", targetUser.id, {
      actorContext: adminCtx,
      reason: "Re-hired",
    });
    assert.equal(restoreRes.action, "RESTORE");

    // Active login & active role A return, while revoked grant stays REVOKED and inactive role B does NOT grant TRIPS_VIEW
    assert.ok(await authenticateCredentialsUser(targetEmail, plainPassword));
    const restoredCtx = await resolveAuthorizationContextForUser(targetUser.id);
    assert.ok(restoredCtx);
    assert.equal(restoredCtx.hasPermission(PERMISSIONS.VEHICLES_VIEW), true);
    assert.equal(restoredCtx.hasPermission(PERMISSIONS.TRIPS_VIEW), false);
    assert.equal(restoredCtx.hasPermission(PERMISSIONS.DRIVERS_VIEW), false);

    const postRestoreRevoked = await prisma.userRoleAssignment.findUniqueOrThrow({
      where: { id: revokedGrant.id },
    });
    assert.equal(postRestoreRevoked.status, "REVOKED");
    void secondAdmin;
  } finally {
    const decisionCount = await prisma.approvalDecision.count({
      where: { organizationId: org.id },
    });
    if (decisionCount === 0) {
      await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflow.deleteMany({
        where: { organizationId: org.id, ownershipType: "ORGANIZATION" },
      });
    }
    await cleanupTestOrg(org.id);
  }
});

test("A2. Suspended users remain SUSPENDED on restore and expired pending invitations stay invalid", async () => {
  const org = await createTestOrg("Suspended & Pending Org");
  try {
    const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id, "A2");
    const role = await createCustomRole(org.id, admin.id, {
      name: "Dispatcher Custom",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.TRIPS_VIEW],
    });

    // 1. Suspended user
    const suspPw = "SuspendedPass#99";
    const suspEmail = uniqueEmail("suspended");
    const suspendedUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        firstName: "Susp",
        middleName: "Security",
        lastName: "Hold",
        email: suspEmail,
        passwordHash: await hash(suspPw, 4),
        role: "TRANSPORT_MANAGER",
        status: "SUSPENDED",
      },
    });
    const tmRole = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "transport-manager" },
    });
    const suspGrant = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: suspendedUser.id,
        roleId: tmRole.id,
        status: "INACTIVE",
        assignedById: admin.id,
      },
    });

    await softDeleteArchiveEntity("USER", suspendedUser.id, {
      actorContext: adminCtx,
    });
    await restoreArchiveEntity("USER", suspendedUser.id, {
      actorContext: adminCtx,
    });

    const afterRestore = await prisma.user.findUniqueOrThrow({
      where: { id: suspendedUser.id },
    });
    assert.equal(afterRestore.status, "SUSPENDED");
    assert.equal(await authenticateCredentialsUser(suspEmail, suspPw), null);
    const grantAfter = await prisma.userRoleAssignment.findUniqueOrThrow({
      where: { id: suspGrant.id },
    });
    assert.equal(grantAfter.status, "INACTIVE");

    // 2. Pending invited user with expired / revoked invitation
    let capturedInviteUrl = "";
    const pendingEmail = uniqueEmail("pending-invite");
    const invite = await inviteOrganizationUserWithRole(
      {
        organizationId: org.id,
        firstName: "Pending",
        middleName: "Invitee",
        lastName: "User",
        email: pendingEmail,
        roleId: role.id,
      },
      {
        actorContext: adminCtx,
        appUrlBuilder: (p) => `https://example.test${p}`,
        sendEmail: async (payload) => {
          capturedInviteUrl = payload.invitationUrl;
        },
      },
    );

    const inviteToken = new URL(capturedInviteUrl).searchParams.get("token")!;
    // Also add an expired verification token
    const expiredVerifToken = randomBytes(24).toString("hex");
    await prisma.emailVerificationToken.create({
      data: {
        userId: invite.userId,
        tokenHash: sha256(expiredVerifToken),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    await softDeleteArchiveEntity("USER", invite.userId, {
      actorContext: adminCtx,
    });

    // While archived, neither setup-password nor verify-email can accept the token
    const setupWhileArchived = await setInitialPassword(
      { success: false, message: "" },
      (() => {
        const fd = new FormData();
        fd.set("token", inviteToken);
        fd.set("password", "NewPass#12345");
        fd.set("confirmPassword", "NewPass#12345");
        return fd;
      })(),
    );
    assert.equal(setupWhileArchived.success, false);

    // Even after restoring the user, the revoked invitation and expired verification token MUST remain unusable
    await restoreArchiveEntity("USER", invite.userId, {
      actorContext: adminCtx,
    });

    const setupAfterRestore = await setInitialPassword(
      { success: false, message: "" },
      (() => {
        const fd = new FormData();
        fd.set("token", inviteToken);
        fd.set("password", "NewPass#12345");
        fd.set("confirmPassword", "NewPass#12345");
        return fd;
      })(),
    );
    assert.equal(setupAfterRestore.success, false);

    const verifyAfterRestore = await verifyAccountEmail(
      { success: false, message: "" },
      (() => {
        const fd = new FormData();
        fd.set("token", expiredVerifToken);
        return fd;
      })(),
    );
    assert.equal(verifyAfterRestore.success, false);
  } finally {
    const decisionCount = await prisma.approvalDecision.count({
      where: { organizationId: org.id },
    });
    if (decisionCount === 0) {
      await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflow.deleteMany({
        where: { organizationId: org.id, ownershipType: "ORGANIZATION" },
      });
    }
    await cleanupTestOrg(org.id);
  }
});

test("A3. User protection guards (System Admin, Self, Last Org Admin) and hard-delete vs historical dependencies & email reuse", async () => {
  const org = await createTestOrg("User Guards & Hard Delete Org");
  try {
    const { user: soloAdmin, ctx: soloAdminCtx } = await createOrgAdminActor(org.id, "Solo");

    // 1. Self cannot be soft deleted
    await assert.rejects(
      () => softDeleteArchiveEntity("USER", soloAdmin.id, { actorContext: soloAdminCtx }),
      (err: unknown) => err instanceof ArchiveError && err.code === "PROTECTED_ENTITY",
    );

    // 2. Last active Organization Administrator cannot be soft deleted by another user
    const { user: helperUser, ctx: helperCtx } = await createScopedUserWithRole({
      organizationId: org.id,
      assignedById: soloAdmin.id,
      permissionCodes: [PERMISSIONS.ORG_USERS_MANAGE],
    });
    await assert.rejects(
      () => softDeleteArchiveEntity("USER", soloAdmin.id, { actorContext: helperCtx }),
      (err: unknown) => err instanceof ArchiveError && err.code === "PROTECTED_ENTITY",
    );

    // 3. Platform System Administrator cannot be archived or deleted
    const sysAdmin = await prisma.user.create({
      data: {
        firstName: "Platform",
        middleName: "Root",
        lastName: "SysAdmin",
        email: uniqueEmail("sysadmin"),
        passwordHash: await hash("SysPass#1234", 4),
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
      },
    });
    try {
      await assert.rejects(
        () => softDeleteArchiveEntity("USER", sysAdmin.id, { actorContext: soloAdminCtx }),
        (err: unknown) =>
          err instanceof ArchiveError &&
          (err.code === "NOT_FOUND" || err.code === "PROTECTED_ENTITY"),
      );
    } finally {
      await prisma.user.delete({ where: { id: sysAdmin.id } });
    }

    // 4. Non-archived user cannot be hard-deleted; unconfirmed hard delete rejected
    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("USER", helperUser.id, {
          actorContext: soloAdminCtx,
          confirmed: true,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "NOT_ARCHIVED",
    );

    // 5. Standalone user soft delete -> archive audit -> hard delete -> email reusable
    const reusableEmail = helperUser.email!;
    await softDeleteArchiveEntity("USER", helperUser.id, {
      actorContext: soloAdminCtx,
      reason: "Cleanup unused account",
    });

    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("USER", helperUser.id, {
          actorContext: soloAdminCtx,
          confirmed: false,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "INVALID_INPUT",
    );

    const hardRes = await hardDeleteArchiveEntity("USER", helperUser.id, {
      actorContext: soloAdminCtx,
      confirmed: true,
      reason: "Confirmed GDPR deletion",
    });
    assert.equal(hardRes.action, "HARD_DELETE");
    assert.equal(await prisma.user.findUnique({ where: { id: helperUser.id } }), null);

    // Non-PII audit entries: both HARD_DELETE and prior SOFT_DELETE rows redact personal names/emails
    const allUserAuditEntries = await prisma.archiveAuditEvent.findMany({
      where: {
        organizationId: org.id,
        entityType: "USER",
        entityId: helperUser.id,
      },
    });
    assert.ok(allUserAuditEntries.length >= 2);
    for (const evt of allUserAuditEntries) {
      assert.ok(evt.entityLabel.includes("PII Redacted"));
      assert.ok(!evt.entityLabel.includes(reusableEmail));
      assert.ok(!evt.entityLabel.includes("Scoped"));
    }

    // Freed email address can now be invited cleanly
    const customRole = await createCustomRole(org.id, soloAdmin.id, {
      name: "Reinvite Role",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.ORG_VIEW],
    });
    const reinvite = await inviteOrganizationUserWithRole(
      {
        organizationId: org.id,
        firstName: "New",
        middleName: "Owner",
        lastName: "Email",
        email: reusableEmail,
        roleId: customRole.id,
      },
      {
        actorContext: soloAdminCtx,
        appUrlBuilder: (p) => `https://example.test${p}`,
        sendEmail: async () => { },
      },
    );
    assert.ok(reinvite.userId !== helperUser.id);

    // 6. User with non-nullable historical TransportationRequest can be archived,
    //    but hard deletion MUST be blocked without cascading operational history
    const dept = await prisma.department.create({
      data: { organizationId: org.id, name: "History Dept", status: "ACTIVE" },
    });
    const reqUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: dept.id,
        firstName: "Requester",
        middleName: "With",
        lastName: "History",
        email: uniqueEmail("hist-req"),
        passwordHash: await hash("ReqPass#1234", 4),
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    });
    const requestRow = await prisma.transportationRequest.create({
      data: {
        organizationId: org.id,
        departmentId: dept.id,
        requestedById: reqUser.id,
        purpose: "Field Audit Travel",
        description: "Historical completed request for user retention test",
        origin: "HQ",
        destination: "Site B",
        passengerCount: 2,
        requestedStart: new Date(Date.now() - 86400_000),
        requestedEnd: new Date(Date.now() - 80000_000),
        status: "CANCELLED",
      },
    });

    await softDeleteArchiveEntity("USER", reqUser.id, {
      actorContext: soloAdminCtx,
    });
    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("USER", reqUser.id, {
          actorContext: soloAdminCtx,
          confirmed: true,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "DEPENDENCY_BLOCKED",
    );
    // Operational request must remain completely intact!
    assert.ok(
      await prisma.transportationRequest.findUnique({ where: { id: requestRow.id } }),
    );
  } finally {
    const decisionCount = await prisma.approvalDecision.count({
      where: { organizationId: org.id },
    });
    if (decisionCount === 0) {
      await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflow.deleteMany({
        where: { organizationId: org.id, ownershipType: "ORGANIZATION" },
      });
    }
    await cleanupTestOrg(org.id);
  }
});

// ============================================================
// B. DEPARTMENT SOFT DELETE, RESTORE & HARD DELETE
// ============================================================

test("B1. Department lifecycle enforces active workflow guards, retains history, restores safely, and blocks hard delete when referenced", async () => {
  const org = await createTestOrg("Dept Lifecycle Org");
  try {
    const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id, "B1");
    const roleDept = await createCustomRole(org.id, admin.id, {
      name: "Dept Coordinator",
      scopeAllowed: "DEPARTMENT_ONLY",
      permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
    });

    const deptWithOpenReq = await prisma.department.create({
      data: { organizationId: org.id, name: "Active Logistics", status: "ACTIVE" },
    });
    const requester = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: deptWithOpenReq.id,
        firstName: "Dept",
        middleName: "Member",
        lastName: "One",
        email: uniqueEmail("dept-mem"),
        passwordHash: await hash("Pass#12345", 4),
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    });
    await prisma.transportationRequest.create({
      data: {
        organizationId: org.id,
        departmentId: deptWithOpenReq.id,
        requestedById: requester.id,
        purpose: "Urgent Trip",
        description: "Open request blocking department soft delete",
        origin: "Addis",
        destination: "Adama",
        passengerCount: 1,
        requestedStart: new Date(Date.now() + 3600_000),
        requestedEnd: new Date(Date.now() + 7200_000),
        status: "PENDING",
      },
    });

    // Cannot soft delete department while PENDING request exists
    await assert.rejects(
      () =>
        softDeleteArchiveEntity("DEPARTMENT", deptWithOpenReq.id, {
          actorContext: adminCtx,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "DEPENDENCY_BLOCKED",
    );

    // Department with only historical completed request CAN be archived & retains history
    const deptHistorical = await prisma.department.create({
      data: { organizationId: org.id, name: "Completed Branch", status: "ACTIVE" },
    });
    const archivedReq = await prisma.transportationRequest.create({
      data: {
        organizationId: org.id,
        departmentId: deptHistorical.id,
        requestedById: requester.id,
        purpose: "Past Delivery",
        description: "Completed historical trip retained on archived department",
        origin: "A",
        destination: "B",
        passengerCount: 1,
        requestedStart: new Date(Date.now() - 10_000_000),
        requestedEnd: new Date(Date.now() - 9_000_000),
        status: "CANCELLED",
      },
    });

    await softDeleteArchiveEntity("DEPARTMENT", deptHistorical.id, {
      actorContext: adminCtx,
      reason: "Branch closed",
    });

    // Archived department is rejected for new role assignment
    await assert.rejects(
      () =>
        assignRolesToUser(org.id, admin.id, {
          userId: requester.id,
          assignments: [
            { roleId: roleDept.id, scope: "DEPARTMENT", departmentId: deptHistorical.id },
          ],
        }),
    );

    // Historical request remains intact
    assert.ok(
      await prisma.transportationRequest.findUnique({ where: { id: archivedReq.id } }),
    );

    // Hard delete blocked because historical request references it
    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("DEPARTMENT", deptHistorical.id, {
          actorContext: adminCtx,
          confirmed: true,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "DEPENDENCY_BLOCKED",
    );

    // Active name collision blocks restore; unique restore succeeds
    const colliding = await prisma.department.create({
      data: { organizationId: org.id, name: "Completed Branch", status: "ACTIVE" },
    });
    await assert.rejects(
      () =>
        restoreArchiveEntity("DEPARTMENT", deptHistorical.id, {
          actorContext: adminCtx,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "CONFLICT",
    );

    await softDeleteArchiveEntity("DEPARTMENT", colliding.id, {
      actorContext: adminCtx,
    });
    await restoreArchiveEntity("DEPARTMENT", deptHistorical.id, {
      actorContext: adminCtx,
    });
    const restoredDept = await prisma.department.findUniqueOrThrow({
      where: { id: deptHistorical.id },
    });
    assert.equal(restoredDept.deletedAt, null);

    // Truly empty archived department can be permanently deleted
    const hardDeletedDept = await hardDeleteArchiveEntity("DEPARTMENT", colliding.id, {
      actorContext: adminCtx,
      confirmed: true,
    });
    assert.equal(hardDeletedDept.action, "HARD_DELETE");
    assert.equal(await prisma.department.findUnique({ where: { id: colliding.id } }), null);
  } finally {
    const decisionCount = await prisma.approvalDecision.count({
      where: { organizationId: org.id },
    });
    if (decisionCount === 0) {
      await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflow.deleteMany({
        where: { organizationId: org.id, ownershipType: "ORGANIZATION" },
      });
    }
    await cleanupTestOrg(org.id);
  }
});

// ============================================================
// C. CUSTOM ROLE SOFT DELETE, RESTORE & HARD DELETE
// ============================================================

test("C1. Built-in role protection and custom role assignment-blocking, safe restore, and dependency-checked hard delete", async () => {
  const org = await createTestOrg("Custom Role Archive Org");
  try {
    const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id, "C1");

    const builtInDriver = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "driver" },
    });

    await assert.rejects(
      () =>
        softDeleteArchiveEntity("CUSTOM_ROLE", builtInDriver.id, {
          actorContext: adminCtx,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "PROTECTED_ENTITY",
    );

    const customRole = await createCustomRole(org.id, admin.id, {
      name: "Maintenance Auditor",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.MAINTENANCE_VIEW],
    });
    const member = await prisma.user.create({
      data: {
        organizationId: org.id,
        firstName: "Audit",
        middleName: "Role",
        lastName: "Holder",
        email: uniqueEmail("role-holder"),
        passwordHash: await hash("Pass#1234", 4),
        role: "CUSTOM",
        status: "ACTIVE",
      },
    });
    const assignment = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: member.id,
        roleId: customRole.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });

    // Soft-delete blocked while active assignment exists
    await assert.rejects(
      () =>
        softDeleteArchiveEntity("CUSTOM_ROLE", customRole.id, {
          actorContext: adminCtx,
        }),
      (err: unknown) =>
        err instanceof ArchiveError &&
        err.code === "DEPENDENCY_BLOCKED" &&
        Boolean(err.affectedItems && err.affectedItems.length > 0),
    );

    // Revoke assignment -> soft delete succeeds, cannot re-assign while archived
    await revokeAssignment(org.id, admin.id, assignment.id, "Retired role");
    await softDeleteArchiveEntity("CUSTOM_ROLE", customRole.id, {
      actorContext: adminCtx,
    });

    await assert.rejects(
      () =>
        assignRolesToUser(org.id, admin.id, {
          userId: member.id,
          assignments: [{ roleId: customRole.id, scope: "ORGANIZATION" }],
        }),
    );

    // Hard delete blocked because historical revoked assignment exists
    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("CUSTOM_ROLE", customRole.id, {
          actorContext: adminCtx,
          confirmed: true,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "DEPENDENCY_BLOCKED",
    );

    // Restore succeeds & revoked assignment stays REVOKED (does NOT reactivate)
    await restoreArchiveEntity("CUSTOM_ROLE", customRole.id, {
      actorContext: adminCtx,
    });
    const afterRevoked = await prisma.userRoleAssignment.findUniqueOrThrow({
      where: { id: assignment.id },
    });
    assert.equal(afterRevoked.status, "REVOKED");

    // Brand new unreferenced custom role CAN be archived and hard deleted cleanly
    const unusedRole = await createCustomRole(org.id, admin.id, {
      name: "Temporary Unused Role",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
    });
    await softDeleteArchiveEntity("CUSTOM_ROLE", unusedRole.id, {
      actorContext: adminCtx,
    });
    const hd = await hardDeleteArchiveEntity("CUSTOM_ROLE", unusedRole.id, {
      actorContext: adminCtx,
      confirmed: true,
    });
    assert.equal(hd.action, "HARD_DELETE");
    assert.equal(
      await prisma.organizationRole.findUnique({ where: { id: unusedRole.id } }),
      null,
    );
  } finally {
    const decisionCount = await prisma.approvalDecision.count({
      where: { organizationId: org.id },
    });
    if (decisionCount === 0) {
      await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflow.deleteMany({
        where: { organizationId: org.id, ownershipType: "ORGANIZATION" },
      });
    }
    await cleanupTestOrg(org.id);
  }
});

// ============================================================
// D. SEARCH, FILTERS, SORT, PAGINATION, RBAC, TENANT ISOLATION & CONCURRENCY
// ============================================================

test("D1. Centralized archive query filters, sorting, pagination, granular RBAC, tenant isolation & concurrent restore/delete", async () => {
  const orgA = await createTestOrg("Org A Archive");
  const orgB = await createTestOrg("Org B Archive");

  try {
    const { user: adminA, ctx: adminACtx } = await createOrgAdminActor(orgA.id, "D1A");
    const { ctx: adminBCtx } = await createOrgAdminActor(orgB.id, "D1B");

    const dept1 = await prisma.department.create({
      data: { organizationId: orgA.id, name: "Alpha Archive Dept", status: "ACTIVE" },
    });
    const dept2 = await prisma.department.create({
      data: { organizationId: orgA.id, name: "Zulu Archive Dept", status: "ACTIVE" },
    });
    const roleUnused = await createCustomRole(orgA.id, adminA.id, {
      name: "Beta Archive Role",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
    });

    await softDeleteArchiveEntity("DEPARTMENT", dept1.id, { actorContext: adminACtx });
    await softDeleteArchiveEntity("DEPARTMENT", dept2.id, { actorContext: adminACtx });
    await softDeleteArchiveEntity("CUSTOM_ROLE", roleUnused.id, { actorContext: adminACtx });

    // Listing, category filter, search, sort & pagination
    const page1 = await listArchivedRecords(
      { sortBy: "name", sortOrder: "asc", page: 1, pageSize: 2 },
      { actorContext: adminACtx },
    );
    assert.equal(page1.totalCount, 3);
    assert.equal(page1.totalPages, 2);
    assert.equal(page1.items.length, 2);
    assert.equal(page1.items[0]?.displayName, "Alpha Archive Dept");
    assert.equal(page1.categoryCounts.DEPARTMENT, 2);
    assert.equal(page1.categoryCounts.CUSTOM_ROLE, 1);

    const searchRes = await listArchivedRecords(
      { query: "Zulu", category: "DEPARTMENT" },
      { actorContext: adminACtx },
    );
    assert.equal(searchRes.totalCount, 1);
    assert.equal(searchRes.items[0]?.id, dept2.id);

    // Granular RBAC checks
    const { ctx: viewOnlyCtx } = await createScopedUserWithRole({
      organizationId: orgA.id,
      assignedById: adminA.id,
      permissionCodes: [PERMISSIONS.ORG_ARCHIVE_VIEW],
    });
    const viewList = await listArchivedRecords({}, { actorContext: viewOnlyCtx });
    assert.equal(viewList.totalCount, 3);
    await assert.rejects(
      () => restoreArchiveEntity("DEPARTMENT", dept1.id, { actorContext: viewOnlyCtx }),
      (err: unknown) => err instanceof ForbiddenError,
    );
    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("DEPARTMENT", dept1.id, {
          actorContext: viewOnlyCtx,
          confirmed: true,
        }),
      (err: unknown) => err instanceof ForbiddenError,
    );

    const { ctx: restoreOnlyCtx } = await createScopedUserWithRole({
      organizationId: orgA.id,
      assignedById: adminA.id,
      permissionCodes: [PERMISSIONS.ORG_ARCHIVE_VIEW, PERMISSIONS.ORG_ARCHIVE_RESTORE],
    });
    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("DEPARTMENT", dept1.id, {
          actorContext: restoreOnlyCtx,
          confirmed: true,
        }),
      (err: unknown) => err instanceof ForbiddenError,
    );

    // Department-scoped archive permissions MUST NOT authorize org-wide Archive access
    const activeDeptForScope = await prisma.department.create({
      data: { organizationId: orgA.id, name: "Active Scope Dept", status: "ACTIVE" },
    });
    const { ctx: deptScopedArchiveCtx } = await createScopedUserWithRole({
      organizationId: orgA.id,
      assignedById: adminA.id,
      scopeAllowed: "DEPARTMENT_ONLY",
      departmentId: activeDeptForScope.id,
      permissionCodes: [
        PERMISSIONS.ORG_ARCHIVE_VIEW,
        PERMISSIONS.ORG_ARCHIVE_RESTORE,
        PERMISSIONS.ORG_ARCHIVE_DELETE,
      ],
    });
    await assert.rejects(
      () => listArchivedRecords({}, { actorContext: deptScopedArchiveCtx }),
      (err: unknown) => err instanceof ForbiddenError,
    );

    // Cross-organization isolation: Org B admin sees 0 Org A records and cannot mutate Org A records
    const orgBList = await listArchivedRecords({}, { actorContext: adminBCtx });
    assert.equal(orgBList.totalCount, 0);
    await assert.rejects(
      () => restoreArchiveEntity("DEPARTMENT", dept1.id, { actorContext: adminBCtx }),
      (err: unknown) => err instanceof ArchiveError && err.code === "NOT_FOUND",
    );
    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("DEPARTMENT", dept1.id, {
          actorContext: adminBCtx,
          confirmed: true,
        }),
      (err: unknown) => err instanceof ArchiveError && err.code === "NOT_FOUND",
    );

    // Concurrent Restore vs Hard Delete race test (exactly one succeeds cleanly)
    const [restoreOutcome, deleteOutcome] = await Promise.allSettled([
      restoreArchiveEntity("CUSTOM_ROLE", roleUnused.id, { actorContext: adminACtx }),
      hardDeleteArchiveEntity("CUSTOM_ROLE", roleUnused.id, {
        actorContext: adminACtx,
        confirmed: true,
      }),
    ]);
    const fulfilled = [restoreOutcome, deleteOutcome].filter(
      (r) => r.status === "fulfilled",
    );
    const rejected = [restoreOutcome, deleteOutcome].filter(
      (r) => r.status === "rejected",
    );
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
  } finally {
    await cleanupTestOrg(orgA.id);
    await cleanupTestOrg(orgB.id);
  }
});

test("Issue #62 — Department User archive visibility, workflow cycle dependency block, and revoked role filtering", async () => {
  const org = await createTestOrg("Dept User Archive Hardening Org");
  try {
    const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id, "DeptAdmin");
    const dept = await prisma.department.create({
      data: { organizationId: org.id, name: "Engineering", status: "ACTIVE" },
    });

    const deptRole = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "department-user" },
    });

    // 1. Clean archived DEPARTMENT_USER who had a previously revoked custom role
    const revokedRole = await createCustomRole(org.id, admin.id, {
      name: "Old Revoked Role",
      permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
    });
    const cleanDeptUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: dept.id,
        firstName: "Clean",
        middleName: "Dept",
        lastName: "Member",
        email: uniqueEmail("clean-dept-user"),
        passwordHash: await hash("Pass#12345", 4),
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    });
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: cleanDeptUser.id,
        roleId: deptRole.id,
        departmentId: dept.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });
    const revokedAsgn = await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: cleanDeptUser.id,
        roleId: revokedRole.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });
    await revokeAssignment(org.id, admin.id, revokedAsgn.id, "Old role revoked");

    await softDeleteArchiveEntity("USER", cleanDeptUser.id, {
      actorContext: adminCtx,
      reason: "Offboarded clean dept user",
    });

    // User with no role assignments left should also show readable "Department User"
    const archivedList = await listArchivedRecords(
      { category: "USER" },
      { actorContext: adminCtx },
    );
    const listedClean = archivedList.items.find((i) => i.id === cleanDeptUser.id);
    assert.ok(listedClean, "Archived Department User must appear in Archive");
    assert.equal(listedClean.canHardDelete, true);
    assert.equal(listedClean.hardDeleteBlockedReason, null);
    assert.ok(
      !listedClean.identifyingInfo.includes("Old Revoked Role"),
      "Revoked role assignments must not appear in identifyingInfo",
    );

    // Concurrent double hard-delete: only 1 succeeds, second rejects safely
    const [hd1, hd2] = await Promise.allSettled([
      hardDeleteArchiveEntity("USER", cleanDeptUser.id, {
        actorContext: adminCtx,
        confirmed: true,
        reason: "Cleanup clean dept user",
      }),
      hardDeleteArchiveEntity("USER", cleanDeptUser.id, {
        actorContext: adminCtx,
        confirmed: true,
        reason: "Duplicate concurrent delete",
      }),
    ]);
    const succeededDeletes = [hd1, hd2].filter((r) => r.status === "fulfilled");
    const failedDeletes = [hd1, hd2].filter((r) => r.status === "rejected");
    assert.equal(succeededDeletes.length, 1);
    assert.equal(failedDeletes.length, 1);

    assert.equal(
      await prisma.user.findUnique({ where: { id: cleanDeptUser.id } }),
      null,
    );

    // 2. Department User who started a workflow cycle (ApprovalWorkflowCycle.startedById FK)
    const cycleStarterUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: dept.id,
        firstName: "Cycle",
        middleName: "Dept",
        lastName: "Starter",
        email: uniqueEmail("cycle-starter"),
        passwordHash: await hash("Pass#12345", 4),
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    });
    const requesterUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: dept.id,
        firstName: "Requester",
        lastName: "Owner",
        email: uniqueEmail("req-owner"),
        passwordHash: await hash("Pass#12345", 4),
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    });

    const wf = await prisma.approvalWorkflow.create({
      data: {
        organizationId: org.id,
        name: "Cycle Archive Check WF",
        workflowType: "TRANSPORTATION_REQUEST",
        category: "NORMAL",
        status: "DRAFT",
        createdById: admin.id,
      },
    });
    const wfVer = await prisma.approvalWorkflowVersion.create({
      data: {
        organizationId: org.id,
        workflowId: wf.id,
        versionNumber: 1,
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });
    await prisma.approvalWorkflow.update({
      where: { id: wf.id },
      data: { status: "ACTIVE", currentVersionId: wfVer.id },
    });
    const inst = await prisma.approvalWorkflowInstance.create({
      data: {
        organizationId: org.id,
        workflowId: wf.id,
        workflowVersionId: wfVer.id,
        entityType: "TRANSPORTATION_REQUEST",
        entityId: cleanDeptUser.id,
        requesterId: requesterUser.id,
        departmentId: dept.id,
        status: "IN_PROGRESS",
      },
    });
    await prisma.approvalWorkflowCycle.create({
      data: {
        organizationId: org.id,
        instanceId: inst.id,
        workflowVersionId: wfVer.id,
        cycleNumber: 1,
        startedById: cycleStarterUser.id,
        status: "IN_PROGRESS",
      },
    });

    await softDeleteArchiveEntity("USER", cycleStarterUser.id, {
      actorContext: adminCtx,
      reason: "Archive user with cycle history",
    });

    const cycleList = await listArchivedRecords(
      { category: "USER" },
      { actorContext: adminCtx },
    );
    const listedCycleUser = cycleList.items.find((i) => i.id === cycleStarterUser.id);
    assert.ok(listedCycleUser);
    assert.equal(listedCycleUser.canHardDelete, false);
    assert.ok(
      listedCycleUser.hardDeleteBlockedReason?.includes("workflow cycle(s)"),
      "Expected workflow cycle blocker in hardDeleteBlockedReason",
    );

    await assert.rejects(
      () =>
        hardDeleteArchiveEntity("USER", cycleStarterUser.id, {
          actorContext: adminCtx,
          confirmed: true,
        }),
      (err: unknown) =>
        err instanceof ArchiveError && err.code === "DEPENDENCY_BLOCKED",
    );

    // 3. Vice Organization Administrator holds ORG_ARCHIVE_DELETE and can permanently delete clean DEPARTMENT_USER
    const viceRole = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "vice-org-admin" },
    });
    const viceAdmin = await prisma.user.create({
      data: {
        organizationId: org.id,
        firstName: "Vice",
        lastName: "Admin",
        email: uniqueEmail("vice-archive-admin"),
        passwordHash: await hash("Pass#12345", 4),
        role: "VICE_ORGANIZATION_ADMINISTRATOR",
        status: "ACTIVE",
      },
    });
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: viceAdmin.id,
        roleId: viceRole.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });
    const viceCtx = await resolveAuthorizationContextForUser(viceAdmin.id);
    assert.ok(viceCtx);
    assert.equal(
      viceCtx.hasPermission(PERMISSIONS.ORG_ARCHIVE_DELETE, { organizationId: org.id }),
      true,
    );

    const eligibleDeptUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: dept.id,
        firstName: "Eligible",
        lastName: "DeptUser",
        email: uniqueEmail("eligible-dept-user"),
        passwordHash: await hash("Pass#12345", 4),
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    });
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: eligibleDeptUser.id,
        roleId: deptRole.id,
        departmentId: dept.id,
        status: "ACTIVE",
        assignedById: admin.id,
      },
    });
    await softDeleteArchiveEntity("USER", eligibleDeptUser.id, {
      actorContext: viceCtx,
      reason: "Archive eligible dept user",
    });

    const viceList = await listArchivedRecords({ category: "USER" }, { actorContext: viceCtx });
    const listedEligible = viceList.items.find((i) => i.id === eligibleDeptUser.id);
    assert.ok(listedEligible);
    assert.equal(listedEligible.canHardDelete, true);

    const viceDeleteRes = await hardDeleteArchiveEntity("USER", eligibleDeptUser.id, {
      actorContext: viceCtx,
      confirmed: true,
      reason: "Permanent delete by Vice Org Admin",
    });
    assert.equal(viceDeleteRes.action, "HARD_DELETE");
    assert.equal(
      await prisma.user.findUnique({ where: { id: eligibleDeptUser.id } }),
      null,
    );
  } finally {
    const decisionCount = await prisma.approvalDecision.count({
      where: { organizationId: org.id },
    });
    if (decisionCount === 0) {
      await prisma.approvalWorkflowEvent.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflowInstance.deleteMany({ where: { organizationId: org.id } });
      await prisma.approvalWorkflow.deleteMany({
        where: { organizationId: org.id, ownershipType: "ORGANIZATION" },
      });
    }
    await cleanupTestOrg(org.id);
  }
});
