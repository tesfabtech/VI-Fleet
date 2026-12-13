import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authenticateCredentialsUser } from "@/auth";
import { verifyAccountEmail } from "@/app/verify-email/actions";
import { setInitialPassword } from "@/app/setup-password/actions";
import {
  isCustomRoleDashboardUser,
  resolveUserDashboardPath,
} from "@/lib/dashboard";
import {
  buildCustomRoleNavigation,
  loadCustomWorkspaceData,
} from "@/lib/workspace";
import {
  buildTripDepartmentScopeFilter,
  buildTripRequestScopeFilter,
  getAuthorizedTripDepartmentScope,
  hasScopedTripPermission,
} from "@/lib/trips/access";
import { requireTransportManagerRole } from "@/lib/driver-trip/auth-context";
import { getManagerInterruptionReports } from "@/lib/driver-trip/driver-trip-query-service";
import { decideInterruptionReport } from "@/lib/driver-trip/interruption-review-service";
import {
  ForbiddenError as DriverTripForbiddenError,
  type AuthContext as DriverTripAuthContext,
} from "@/lib/driver-trip/types";
import {
  ForbiddenError,
  InvitationError,
  PERMISSIONS,
  assignRolesToUser,
  createCustomRole,
  createResourceScopeFilter,
  inviteOrganizationUserWithRole,
  resendOrganizationUserInvitation,
  resolveAuthorizationContextForUser,
  revokeAssignment,
  setCustomRoleStatus,
  updateCustomRole,
} from "./index";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function uniqueEmail(prefix = "custom-test"): string {
  return `${prefix}-${uniqueSuffix()}@example.com`;
}

async function createTestOrg(name = "Custom Role Test Org") {
  const suffix = uniqueSuffix();
  const org = await prisma.organization.create({
    data: {
      name: `${name} ${suffix}`,
      code: `CR-${suffix}`.slice(0, 20),
      status: "ACTIVE",
    },
  });

  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  return org;
}

async function createTestDept(organizationId: string, name = "Operations") {
  return prisma.department.create({
    data: {
      organizationId,
      name: `${name}-${uniqueSuffix()}`,
      status: "ACTIVE",
    },
  });
}

async function createOrgAdminActor(organizationId: string) {
  const admin = await prisma.user.create({
    data: {
      organizationId,
      firstName: "Org",
      middleName: "Admin",
      lastName: "Actor",
      email: uniqueEmail("org-admin"),
      passwordHash: "hashed-pw",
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

function extractTokenFromUrl(url: string): string {
  const parsed = new URL(url);
  const token = parsed.searchParams.get("token");
  assert.ok(token, `Expected token query param in URL: ${url}`);
  return token;
}

// ============================================================
// A. CUSTOM ROLE INVITATION WORKFLOW TESTS
// ============================================================

test("A1. Inviting organization-wide custom role user sets CUSTOM legacy role, pendingEmail, null email, and PENDING_VERIFICATION assignment", async () => {
  const org = await createTestOrg("Org-Wide Custom Invite");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  const customRole = await createCustomRole(org.id, admin.id, {
    name: "Fleet Auditor",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.VEHICLES_VIEW, PERMISSIONS.REQUESTS_VIEW],
  });

  let deliveredUrl = "";
  const invitedEmail = uniqueEmail("auditor").toUpperCase();

  const result = await inviteOrganizationUserWithRole(
    {
      organizationId: org.id,
      firstName: "Selam",
      middleName: "Tesfaye",
      lastName: "Bekele",
      email: `  ${invitedEmail}  `,
      phone: "+251911000111",
      roleId: customRole.id,
    },
    {
      actorContext: adminCtx,
      appUrlBuilder: (path) => `https://example.test${path}`,
      sendEmail: async (payload) => {
        deliveredUrl = payload.invitationUrl;
      },
    },
  );

  assert.equal(result.legacyRole, "CUSTOM");
  assert.equal(result.email, invitedEmail.toLowerCase());
  assert.equal(result.departmentId, null);
  assert.equal(result.emailSent, true);
  assert.ok(deliveredUrl.includes("/setup-password?token="));

  const savedUser = await prisma.user.findUniqueOrThrow({
    where: { id: result.userId },
  });
  assert.equal(savedUser.role, "CUSTOM");
  assert.equal(savedUser.email, null);
  assert.equal(savedUser.pendingEmail, invitedEmail.toLowerCase());
  assert.equal(savedUser.passwordHash, null);
  assert.equal(savedUser.status, "INACTIVE");
  assert.equal(savedUser.departmentId, null);

  const assignment = await prisma.userRoleAssignment.findUniqueOrThrow({
    where: { id: result.assignmentId },
  });
  assert.equal(assignment.roleId, customRole.id);
  assert.equal(assignment.departmentId, null);
  assert.equal(assignment.status, "PENDING_VERIFICATION");
});

test("A2. Inviting department-scoped custom role user attaches valid department and DEPARTMENT assignment scope", async () => {
  const org = await createTestOrg("Dept Custom Invite");
  const dept = await createTestDept(org.id, "Procurement");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  const deptRole = await createCustomRole(org.id, admin.id, {
    name: "Dept Coordinator",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_APPROVE],
  });

  const result = await inviteOrganizationUserWithRole(
    {
      organizationId: org.id,
      firstName: "Dawit",
      middleName: "Abebe",
      lastName: "Kassa",
      email: uniqueEmail("dept-coord"),
      roleId: deptRole.id,
      departmentId: dept.id,
    },
    {
      actorContext: adminCtx,
      appUrlBuilder: (path) => `https://example.test${path}`,
      sendEmail: async () => {},
    },
  );

  assert.equal(result.legacyRole, "CUSTOM");
  assert.equal(result.departmentId, dept.id);
  assert.equal(result.departmentName, dept.name);

  const savedUser = await prisma.user.findUniqueOrThrow({
    where: { id: result.userId },
  });
  assert.equal(savedUser.role, "CUSTOM");
  assert.equal(savedUser.departmentId, dept.id);

  const assignment = await prisma.userRoleAssignment.findUniqueOrThrow({
    where: { id: result.assignmentId },
  });
  assert.equal(assignment.departmentId, dept.id);
  assert.equal(assignment.status, "PENDING_VERIFICATION");
});

test("A3. Invitation requires BOTH ORG_USERS_MANAGE and ORG_ROLES_ASSIGN permissions", async () => {
  const org = await createTestOrg("Perm Check Org");
  const { user: admin } = await createOrgAdminActor(org.id);

  const onlyUsersRole = await createCustomRole(org.id, admin.id, {
    name: "User Manager Only",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.ORG_USERS_MANAGE],
  });

  const onlyAssignRole = await createCustomRole(org.id, admin.id, {
    name: "Role Assigner Only",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.ORG_ROLES_ASSIGN],
  });

  const targetRole = await createCustomRole(org.id, admin.id, {
    name: "Invite Target",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
  });

  const actorUsersOnly = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "Only",
      lastName: "Users",
      email: uniqueEmail("only-users"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: actorUsersOnly.id,
    assignments: [{ roleId: onlyUsersRole.id, scope: "ORGANIZATION" }],
  });

  const actorAssignOnly = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "Only",
      lastName: "Assign",
      email: uniqueEmail("only-assign"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: actorAssignOnly.id,
    assignments: [{ roleId: onlyAssignRole.id, scope: "ORGANIZATION" }],
  });

  const ctxUsersOnly = await resolveAuthorizationContextForUser(actorUsersOnly.id);
  const ctxAssignOnly = await resolveAuthorizationContextForUser(actorAssignOnly.id);

  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: org.id,
          firstName: "Blocked",
          middleName: "No",
          lastName: "Assign",
          email: uniqueEmail("blocked1"),
          roleId: targetRole.id,
        },
        { actorContext: ctxUsersOnly, sendEmail: async () => {} },
      ),
    (err: unknown) => err instanceof ForbiddenError,
  );

  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: org.id,
          firstName: "Blocked",
          middleName: "No",
          lastName: "Manage",
          email: uniqueEmail("blocked2"),
          roleId: targetRole.id,
        },
        { actorContext: ctxAssignOnly, sendEmail: async () => {} },
      ),
    (err: unknown) => err instanceof ForbiddenError,
  );
});

test("A4. Server-side validation rejects cross-org, inactive, driver, and scope-mismatched roles/departments", async () => {
  const orgA = await createTestOrg("Isolation Org A");
  const orgB = await createTestOrg("Isolation Org B");
  const deptA = await createTestDept(orgA.id, "Dept A");
  const deptB = await createTestDept(orgB.id, "Dept B");
  const { user: adminA, ctx: adminACtx } = await createOrgAdminActor(orgA.id);
  const { user: adminB } = await createOrgAdminActor(orgB.id);

  const roleInB = await createCustomRole(orgB.id, adminB.id, {
    name: "Foreign Role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
  });

  const inactiveRole = await createCustomRole(orgA.id, adminA.id, {
    name: "Retired Role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
  });
  await setCustomRoleStatus(orgA.id, inactiveRole.id, "INACTIVE");

  const driverRole = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: orgA.id, slug: "driver" },
  });

  const orgOnlyRole = await createCustomRole(orgA.id, adminA.id, {
    name: "Org Only Role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
  });

  const deptOnlyRole = await createCustomRole(orgA.id, adminA.id, {
    name: "Dept Only Role",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
  });

  // Cross-organization role
  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: orgA.id,
          firstName: "Cross",
          middleName: "Org",
          lastName: "User",
          email: uniqueEmail("cross-role"),
          roleId: roleInB.id,
        },
        { actorContext: adminACtx, sendEmail: async () => {} },
      ),
    (err: unknown) =>
      err instanceof InvitationError && err.code === "ROLE_CROSS_ORGANIZATION",
  );

  // Inactive role
  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: orgA.id,
          firstName: "Inactive",
          middleName: "Role",
          lastName: "User",
          email: uniqueEmail("inactive-role"),
          roleId: inactiveRole.id,
        },
        { actorContext: adminACtx, sendEmail: async () => {} },
      ),
    (err: unknown) => err instanceof InvitationError && err.code === "ROLE_INACTIVE",
  );

  // Built-in Driver role rejected in generic invite
  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: orgA.id,
          firstName: "Driver",
          middleName: "Role",
          lastName: "User",
          email: uniqueEmail("driver-role"),
          roleId: driverRole.id,
        },
        { actorContext: adminACtx, sendEmail: async () => {} },
      ),
    (err: unknown) =>
      err instanceof InvitationError && err.code === "ROLE_NOT_ASSIGNABLE",
  );

  // ORG_ONLY role given a department
  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: orgA.id,
          firstName: "Scope",
          middleName: "Mismatch",
          lastName: "One",
          email: uniqueEmail("scope-mismatch"),
          roleId: orgOnlyRole.id,
          departmentId: deptA.id,
        },
        { actorContext: adminACtx, sendEmail: async () => {} },
      ),
    (err: unknown) => err instanceof InvitationError && err.code === "SCOPE_MISMATCH",
  );

  // DEPT_ONLY role without department
  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: orgA.id,
          firstName: "Dept",
          middleName: "Missing",
          lastName: "One",
          email: uniqueEmail("dept-req"),
          roleId: deptOnlyRole.id,
        },
        { actorContext: adminACtx, sendEmail: async () => {} },
      ),
    (err: unknown) =>
      err instanceof InvitationError && err.code === "DEPARTMENT_REQUIRED",
  );

  // Cross-org department
  const crossDeptEmail = uniqueEmail("cross-dept");
  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: orgA.id,
          firstName: "Cross",
          middleName: "Dept",
          lastName: "User",
          email: crossDeptEmail,
          roleId: deptOnlyRole.id,
          departmentId: deptB.id,
        },
        { actorContext: adminACtx, sendEmail: async () => {} },
      ),
    (err: unknown) =>
      err instanceof InvitationError &&
      err.code === "DEPARTMENT_CROSS_ORGANIZATION",
  );

  // Transaction rollback guarantee: no orphan user created for failed crossDeptEmail
  const orphan = await prisma.user.findFirst({
    where: {
      OR: [{ email: crossDeptEmail }, { pendingEmail: crossDeptEmail }],
    },
  });
  assert.equal(orphan, null);
});

test("A5. Duplicate verified email, duplicate pendingEmail, and concurrent invitations reject cleanly", async () => {
  const org = await createTestOrg("Dedup & Concurrency Org");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  const customRole = await createCustomRole(org.id, admin.id, {
    name: "Dispatcher Custom",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.TRIPS_DISPATCH],
  });

  // Existing verified email rejected
  await assert.rejects(
    () =>
      inviteOrganizationUserWithRole(
        {
          organizationId: org.id,
          firstName: "Dup",
          middleName: "Verified",
          lastName: "Email",
          email: admin.email!.toUpperCase(),
          roleId: customRole.id,
        },
        { actorContext: adminCtx, appUrlBuilder: (path) => `https://example.test${path}`, sendEmail: async () => {} },
      ),
    (err: unknown) =>
      err instanceof InvitationError && err.code === "EMAIL_ALREADY_REGISTERED",
  );

  // Concurrent invitations with identical email: only 1 succeeds
  const raceEmail = uniqueEmail("race");
  const results = await Promise.allSettled([
    inviteOrganizationUserWithRole(
      {
        organizationId: org.id,
        firstName: "Race",
        middleName: "One",
        lastName: "User",
        email: raceEmail,
        roleId: customRole.id,
      },
      { actorContext: adminCtx, appUrlBuilder: (path) => `https://example.test${path}`, sendEmail: async () => {} },
    ),
    inviteOrganizationUserWithRole(
      {
        organizationId: org.id,
        firstName: "Race",
        middleName: "Two",
        lastName: "User",
        email: raceEmail.toUpperCase(),
        roleId: customRole.id,
      },
      { actorContext: adminCtx, appUrlBuilder: (path) => `https://example.test${path}`, sendEmail: async () => {} },
    ),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  const matchingUsers = await prisma.user.findMany({
    where: { pendingEmail: raceEmail.toLowerCase(), deletedAt: null },
  });
  assert.equal(matchingUsers.length, 1);
});

test("A6. Email failure keeps recoverable pending user and resend issues fresh token without duplicate user/assignment", async () => {
  const org = await createTestOrg("Email Recovery Org");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  const customRole = await createCustomRole(org.id, admin.id, {
    name: "Maintenance Reviewer",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.MAINTENANCE_VIEW],
  });

  const email = uniqueEmail("recover");
  const firstInvite = await inviteOrganizationUserWithRole(
    {
      organizationId: org.id,
      firstName: "Recover",
      middleName: "User",
      lastName: "Test",
      email,
      roleId: customRole.id,
    },
    {
      actorContext: adminCtx,
      appUrlBuilder: (path) => `https://example.test${path}`,
      sendEmail: async () => {
        throw new Error("Simulated SMTP outage");
      },
    },
  );

  assert.equal(firstInvite.emailSent, false);
  assert.ok(firstInvite.emailError?.includes("email delivery failed"));

  let resentUrl = "";
  const resendResult = await resendOrganizationUserInvitation(
    { organizationId: org.id, userId: firstInvite.userId },
    {
      actorContext: adminCtx,
      appUrlBuilder: (path) => `https://example.test${path}`,
      sendEmail: async (payload) => {
        resentUrl = payload.invitationUrl;
      },
    },
  );

  assert.equal(resendResult.emailSent, true);
  assert.ok(resentUrl.includes("/setup-password?token="));

  const invitations = await prisma.organizationInvitation.findMany({
    where: { userId: firstInvite.userId },
    orderBy: { createdAt: "asc" },
  });
  assert.equal(invitations.length, 2);
  assert.ok(invitations[0].revokedAt !== null, "Old invitation must be revoked");
  assert.equal(invitations[1].revokedAt, null);

  const assignments = await prisma.userRoleAssignment.findMany({
    where: { userId: firstInvite.userId },
  });
  assert.equal(assignments.length, 1);
});

test("A7. Transport Manager regression: inviting built-in Transport Manager uses TRANSPORT_MANAGER legacy role", async () => {
  const org = await createTestOrg("TM Regression Org");
  const { ctx: adminCtx } = await createOrgAdminActor(org.id);
  const tmRole = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: org.id, slug: "transport-manager" },
  });

  const result = await inviteOrganizationUserWithRole(
    {
      organizationId: org.id,
      firstName: "Built",
      middleName: "In",
      lastName: "Manager",
      email: uniqueEmail("tm-regress"),
      roleId: tmRole.id,
    },
    { actorContext: adminCtx, appUrlBuilder: (path) => `https://example.test${path}`, sendEmail: async () => {} },
  );

  assert.equal(result.legacyRole, "TRANSPORT_MANAGER");
  const savedUser = await prisma.user.findUniqueOrThrow({
    where: { id: result.userId },
  });
  assert.equal(savedUser.role, "TRANSPORT_MANAGER");
});

// ============================================================
// B. REGISTRATION & C. AUTHENTICATION END-TO-END TESTS
// ============================================================

test("B1 & C1. Complete invitation -> setInitialPassword -> verifyAccountEmail -> authenticateCredentialsUser lifecycle for CUSTOM user", async () => {
  const org = await createTestOrg("Full Custom Lifecycle Org");
  const dept = await createTestDept(org.id, "Logistics");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  const customRole = await createCustomRole(org.id, admin.id, {
    name: "Fleet Planner",
    scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.VEHICLES_VIEW],
  });

  let setupUrl = "";
  const invitedEmail = uniqueEmail("lifecycle");
  const invite = await inviteOrganizationUserWithRole(
    {
      organizationId: org.id,
      firstName: "Hanna",
      middleName: "Girma",
      lastName: "Tadesse",
      email: invitedEmail,
      roleId: customRole.id,
      departmentId: dept.id,
    },
    {
      actorContext: adminCtx,
      appUrlBuilder: (path) => `https://example.test${path}`,
      sendEmail: async (payload) => {
        setupUrl = payload.invitationUrl;
      },
    },
  );

  const rawInviteToken = extractTokenFromUrl(setupUrl);
  const strongPassword = "StrongCustomPass#2026!";

  // Before password setup & verification, login must fail
  assert.equal(await authenticateCredentialsUser(invitedEmail, strongPassword), null);

  // 1. Set initial password
  const setupForm = new FormData();
  setupForm.append("token", rawInviteToken);
  setupForm.append("password", strongPassword);
  setupForm.append("confirmPassword", strongPassword);

  const setupRes = await setInitialPassword(
    { success: false, message: "" },
    setupForm,
  );
  assert.equal(setupRes.success, true);

  // Reusing the same setup token must fail
  const reuseRes = await setInitialPassword(
    { success: false, message: "" },
    setupForm,
  );
  assert.equal(reuseRes.success, false);

  const afterSetupUser = await prisma.user.findUniqueOrThrow({
    where: { id: invite.userId },
  });
  assert.ok(afterSetupUser.passwordHash);
  assert.equal(afterSetupUser.status, "INACTIVE");
  assert.equal(afterSetupUser.email, null);
  assert.equal(afterSetupUser.pendingEmail, invitedEmail.toLowerCase());

  // Cannot authenticate while still INACTIVE
  assert.equal(await authenticateCredentialsUser(invitedEmail, strongPassword), null);

  // Ensure an EmailVerificationToken was created; create a known raw token to invoke verifyAccountEmail
  const existingVerificationTokens = await prisma.emailVerificationToken.findMany({
    where: { userId: invite.userId, consumedAt: null },
  });
  assert.equal(existingVerificationTokens.length, 1);

  const knownVerifyToken = randomBytes(32).toString("hex");
  await prisma.emailVerificationToken.create({
    data: {
      userId: invite.userId,
      tokenHash: createHash("sha256").update(knownVerifyToken).digest("hex"),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  // 2. Verify email -> activates user, transfers pendingEmail -> email, activates assignment
  const verifyForm = new FormData();
  verifyForm.append("token", knownVerifyToken);

  let redirectedToLogin = false;
  try {
    await verifyAccountEmail({ success: false, message: "" }, verifyForm);
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes("NEXT_REDIRECT")) {
      redirectedToLogin = true;
    } else {
      throw err;
    }
  }
  assert.equal(redirectedToLogin, true);

  const verifiedUser = await prisma.user.findUniqueOrThrow({
    where: { id: invite.userId },
  });
  assert.equal(verifiedUser.role, "CUSTOM");
  assert.equal(verifiedUser.status, "ACTIVE");
  assert.equal(verifiedUser.email, invitedEmail.toLowerCase());
  assert.equal(verifiedUser.pendingEmail, null);

  const activatedAssignment = await prisma.userRoleAssignment.findUniqueOrThrow({
    where: { id: invite.assignmentId },
  });
  assert.equal(activatedAssignment.status, "ACTIVE");

  // 3. Credentials authentication succeeds for CUSTOM user, fails on wrong password
  const authResult = await authenticateCredentialsUser(
    invitedEmail.toUpperCase(),
    strongPassword,
  );
  assert.ok(authResult);
  assert.equal(authResult.id, invite.userId);
  assert.equal(authResult.role, "CUSTOM");
  assert.equal(authResult.organizationId, org.id);
  assert.equal(authResult.departmentId, dept.id);

  assert.equal(await authenticateCredentialsUser(invitedEmail, "WrongPassword!123"), null);

  // Inactive organization blocks authentication immediately
  await prisma.organization.update({
    where: { id: org.id },
    data: { status: "INACTIVE" },
  });
  assert.equal(await authenticateCredentialsUser(invitedEmail, strongPassword), null);
});

// ============================================================
// D. ROLE SCOPE CONFIGURATION, MULTI-ROLE & ISOLATION TESTS
// ============================================================

test("D1. Custom role scopeAllowed configuration rejects incompatible assignment changes", async () => {
  const org = await createTestOrg("Scope Config Org");
  const dept = await createTestDept(org.id, "Finance");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  const flexibleRole = await createCustomRole(org.id, admin.id, {
    name: "Flexible Reviewer",
    scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
  });
  assert.equal(flexibleRole.scopeAllowed, "ORGANIZATION_OR_DEPARTMENT");

  // Invite a department-scoped user
  await inviteOrganizationUserWithRole(
    {
      organizationId: org.id,
      firstName: "Dept",
      middleName: "Bound",
      lastName: "User",
      email: uniqueEmail("dept-bound"),
      roleId: flexibleRole.id,
      departmentId: dept.id,
    },
    { actorContext: adminCtx, appUrlBuilder: (path) => `https://example.test${path}`, sendEmail: async () => {} },
  );

  // Attempting to narrow role scopeAllowed to ORGANIZATION_ONLY must reject
  await assert.rejects(() =>
    updateCustomRole(org.id, flexibleRole.id, {
      name: "Flexible Reviewer",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
    }),
  );
});

// ============================================================
// E. DASHBOARD ROUTING, WORKSPACE NAVIGATION & SCOPE ISOLATION
// ============================================================

test("E1. Dashboard routing preserves built-in dashboards and routes custom & mixed users to /workspace", async () => {
  const org = await createTestOrg("Routing Test Org");
  const dept = await createTestDept(org.id, "Fleet");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  // Built-in Org Admin -> /organization
  assert.equal(isCustomRoleDashboardUser(adminCtx), false);
  assert.equal(resolveUserDashboardPath(adminCtx), "/organization");

  // Built-in Dept User -> /department
  const deptRole = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: org.id, slug: "department-user" },
  });
  const deptUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      departmentId: dept.id,
      firstName: "Built",
      lastName: "DeptUser",
      email: uniqueEmail("dept-only"),
      passwordHash: "hashed-pw",
      role: "DEPARTMENT_USER",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: deptUser.id,
    assignments: [{ roleId: deptRole.id, scope: "DEPARTMENT", departmentId: dept.id }],
  });
  const deptUserCtx = await resolveAuthorizationContextForUser(deptUser.id);
  assert.equal(isCustomRoleDashboardUser(deptUserCtx), false);
  assert.equal(resolveUserDashboardPath(deptUserCtx), "/department");

  // Custom-only user -> /workspace
  const customRole = await createCustomRole(org.id, admin.id, {
    name: "Request Approver",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_APPROVE],
  });
  const customUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      departmentId: dept.id,
      firstName: "Custom",
      lastName: "Only",
      email: uniqueEmail("custom-only"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: customUser.id,
    assignments: [{ roleId: customRole.id, scope: "DEPARTMENT", departmentId: dept.id }],
  });
  const customCtx = await resolveAuthorizationContextForUser(customUser.id);
  assert.equal(isCustomRoleDashboardUser(customCtx), true);
  assert.equal(resolveUserDashboardPath(customCtx), "/workspace");

  // Mixed built-in + custom role user -> /workspace
  const tmRole = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: org.id, slug: "transport-manager" },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: customUser.id,
    assignments: [{ roleId: tmRole.id, scope: "ORGANIZATION" }],
  });
  const mixedCtx = await resolveAuthorizationContextForUser(customUser.id);
  assert.equal(isCustomRoleDashboardUser(mixedCtx), true);
  assert.equal(resolveUserDashboardPath(mixedCtx), "/workspace");

  // System Administrator -> /admin
  const sysAdmin = await prisma.user.create({
    data: {
      firstName: "Sys",
      lastName: "Admin",
      email: uniqueEmail("sysadmin"),
      passwordHash: "hashed-pw",
      role: "SYSTEM_ADMINISTRATOR",
      status: "ACTIVE",
    },
  });
  const sysAdminCtx = await resolveAuthorizationContextForUser(sysAdmin.id);
  assert.equal(isCustomRoleDashboardUser(sysAdminCtx), false);
  assert.equal(resolveUserDashboardPath(sysAdminCtx), "/admin");
});

test("E2. Permission-driven workspace builds union navigation, enforces department scope, and reacts to revocation", async () => {
  const org = await createTestOrg("Workspace Scope Org");
  const deptOwned = await createTestDept(org.id, "Owned Dept");
  const deptOther = await createTestDept(org.id, "Other Dept");
  const { user: admin } = await createOrgAdminActor(org.id);

  // Create requests in both departments and a vehicle in org pool
  await prisma.transportationRequest.create({
    data: {
      organizationId: org.id,
      departmentId: deptOwned.id,
      requestedById: admin.id,
      purpose: "Owned Dept Trip",
      description: "Valid owned request",
      origin: "HQ",
      destination: "Site A",
      passengerCount: 2,
      requestedStart: new Date(Date.now() + 86400000),
      requestedEnd: new Date(Date.now() + 90000000),
      status: "PENDING",
    },
  });
  await prisma.transportationRequest.create({
    data: {
      organizationId: org.id,
      departmentId: deptOther.id,
      requestedById: admin.id,
      purpose: "Other Dept Trip",
      description: "Hidden from dept-scoped custom role",
      origin: "HQ",
      destination: "Site B",
      passengerCount: 3,
      requestedStart: new Date(Date.now() + 86400000),
      requestedEnd: new Date(Date.now() + 90000000),
      status: "PENDING",
    },
  });
  await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      registrationNumber: `PLT-${uniqueSuffix()}`.slice(0, 20),
      make: "Toyota",
      model: "Hilux",
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });

  // Two custom roles: one dept-scoped (requests:view + vehicles:view restricted by dept),
  // one dept-scoped requests:approve
  const roleA = await createCustomRole(org.id, admin.id, {
    name: "Dept Viewer",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.VEHICLES_VIEW],
  });
  const roleB = await createCustomRole(org.id, admin.id, {
    name: "Dept Approver",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_APPROVE],
  });

  const user = await prisma.user.create({
    data: {
      organizationId: org.id,
      departmentId: deptOwned.id,
      firstName: "Multi",
      lastName: "Custom",
      email: uniqueEmail("workspace-user"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: user.id,
    assignments: [
      { roleId: roleA.id, scope: "DEPARTMENT", departmentId: deptOwned.id },
      { roleId: roleB.id, scope: "DEPARTMENT", departmentId: deptOwned.id },
    ],
  });

  const ctx = await resolveAuthorizationContextForUser(user.id);
  assert.ok(ctx);

  // Scope filter check for TransportationRequest
  const requestScopeFilter = await createResourceScopeFilter(
    PERMISSIONS.REQUESTS_VIEW,
    { context: ctx },
  );
  const scopedRequests = await prisma.transportationRequest.findMany({
    where: {
      ...requestScopeFilter,
      deletedAt: null,
    },
  });
  assert.equal(scopedRequests.length, 1);
  assert.equal(scopedRequests[0].departmentId, deptOwned.id);

  // Workspace navigation includes Overview + Requests + Vehicles, NOT Drivers or Maintenance
  const nav = buildCustomRoleNavigation(ctx);
  const navHrefs = nav.map((n) => n.href);
  assert.ok(navHrefs.includes("/workspace"));
  assert.ok(navHrefs.includes("/organization/requests"));
  assert.ok(navHrefs.includes("/transport/vehicles"));
  assert.equal(navHrefs.includes("/transport/drivers"), false);
  assert.equal(navHrefs.includes("/organization/roles"), false);

  // Workspace data enforces department scope cleanly and flags org-pool restriction
  const workspaceData = await loadCustomWorkspaceData(ctx);
  assert.equal(workspaceData.hasAnyModuleAccess, true);
  assert.equal(workspaceData.requestsSummary?.totalInScope, 1);
  assert.equal(workspaceData.requestsSummary?.canReview, true);
  assert.equal(workspaceData.vehiclesSummary?.restrictedByDepartmentScope, true);
  assert.equal(workspaceData.vehiclesSummary?.totalVehicles, 0);
  assert.equal(workspaceData.driversSummary, null);

  // Revoke all assignments -> live DB check removes access immediately
  const activeAssignments = await prisma.userRoleAssignment.findMany({
    where: { userId: user.id, status: "ACTIVE" },
  });
  for (const a of activeAssignments) {
    await revokeAssignment(org.id, admin.id, a.id, "Access revoked in test");
  }

  const revokedCtx = await resolveAuthorizationContextForUser(user.id);
  assert.ok(revokedCtx);
  assert.equal(revokedCtx.effectivePermissions.size, 0);
  assert.equal(resolveUserDashboardPath(revokedCtx), "/workspace");

  const emptyWorkspace = await loadCustomWorkspaceData(revokedCtx);
  assert.equal(emptyWorkspace.hasAnyModuleAccess, false);
  assert.equal(emptyWorkspace.navigation.length, 1);
  assert.equal(emptyWorkspace.requestsSummary, null);
  assert.equal(emptyWorkspace.vehiclesSummary, null);
});

// ============================================================
// F. DRIVERS & TRIPS RBAC, SCOPE ISOLATION & CUSTOM ROLE ACCESS
// ============================================================

test("F1. Department-scoped custom role isolates trips, approved requests, and interruption reports by department", async () => {
  const org = await createTestOrg("Trip Scope Isolation Org");
  try {
    const deptA = await createTestDept(org.id, "Dept Alpha");
    const deptB = await createTestDept(org.id, "Dept Beta");
    const { user: admin } = await createOrgAdminActor(org.id);

    const vehicleA = await prisma.vehicle.create({
      data: {
        organizationId: org.id,
        registrationNumber: `TRPA-${uniqueSuffix()}`.slice(0, 20),
        status: "ACTIVE",
        availability: "AVAILABLE",
      },
    });
    const vehicleB = await prisma.vehicle.create({
      data: {
        organizationId: org.id,
        registrationNumber: `TRPB-${uniqueSuffix()}`.slice(0, 20),
        status: "ACTIVE",
        availability: "AVAILABLE",
      },
    });
    const driverA = await prisma.driver.create({
      data: {
        organizationId: org.id,
        firstName: "Abebe",
        lastName: "Tola",
        licenseNumber: `LICA-${uniqueSuffix()}`.slice(0, 30),
        status: "ACTIVE",
      },
    });
    const driverB = await prisma.driver.create({
      data: {
        organizationId: org.id,
        firstName: "Bekele",
        lastName: "Mamo",
        licenseNumber: `LICB-${uniqueSuffix()}`.slice(0, 30),
        status: "ACTIVE",
      },
    });

    const reqA = await prisma.transportationRequest.create({
      data: {
        organizationId: org.id,
        departmentId: deptA.id,
        requestedById: admin.id,
        purpose: "Alpha Dispatch",
        description: "Approved request in Dept Alpha",
        origin: "HQ",
        destination: "Alpha Site",
        passengerCount: 2,
        requestedStart: new Date(Date.now() + 3600_000),
        requestedEnd: new Date(Date.now() + 7200_000),
        status: "APPROVED",
      },
    });
    const reqB = await prisma.transportationRequest.create({
      data: {
        organizationId: org.id,
        departmentId: deptB.id,
        requestedById: admin.id,
        purpose: "Beta Dispatch",
        description: "Approved request in Dept Beta",
        origin: "HQ",
        destination: "Beta Site",
        passengerCount: 2,
        requestedStart: new Date(Date.now() + 3600_000),
        requestedEnd: new Date(Date.now() + 7200_000),
        status: "APPROVED",
      },
    });

    const tripA = await prisma.trip.create({
      data: {
        organizationId: org.id,
        transportationRequestId: reqA.id,
        vehicleId: vehicleA.id,
        driverId: driverA.id,
        scheduledStart: reqA.requestedStart,
        scheduledEnd: reqA.requestedEnd,
        status: "IN_PROGRESS",
      },
    });
    const tripB = await prisma.trip.create({
      data: {
        organizationId: org.id,
        transportationRequestId: reqB.id,
        vehicleId: vehicleB.id,
        driverId: driverB.id,
        scheduledStart: reqB.requestedStart,
        scheduledEnd: reqB.requestedEnd,
        status: "IN_PROGRESS",
      },
    });

    const reportA = await prisma.tripInterruptionReport.create({
      data: {
        organizationId: org.id,
        tripId: tripA.id,
        reportedByDriverId: driverA.id,
        category: "VEHICLE_BREAKDOWN",
        description: "Alpha breakdown",
        status: "PENDING_REVIEW",
      },
    });
    const reportB = await prisma.tripInterruptionReport.create({
      data: {
        organizationId: org.id,
        tripId: tripB.id,
        reportedByDriverId: driverB.id,
        category: "VEHICLE_BREAKDOWN",
        description: "Beta breakdown",
        status: "PENDING_REVIEW",
      },
    });

    const deptDispatcherRole = await createCustomRole(org.id, admin.id, {
      name: "Dept A Dispatcher",
      scopeAllowed: "DEPARTMENT_ONLY",
      permissionCodes: [PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_DISPATCH],
    });

    const deptDispatcher = await prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: deptA.id,
        firstName: "DeptA",
        lastName: "Dispatcher",
        email: uniqueEmail("dept-dispatch"),
        passwordHash: "hashed-pw",
        role: "CUSTOM",
        status: "ACTIVE",
      },
    });
    await assignRolesToUser(org.id, admin.id, {
      userId: deptDispatcher.id,
      assignments: [
        { roleId: deptDispatcherRole.id, scope: "DEPARTMENT", departmentId: deptA.id },
      ],
    });

    const rbacCtx = await resolveAuthorizationContextForUser(deptDispatcher.id);
    assert.ok(rbacCtx);

    const scope = getAuthorizedTripDepartmentScope(rbacCtx, [
      PERMISSIONS.TRIPS_VIEW,
      PERMISSIONS.TRIPS_DISPATCH,
    ]);
    assert.deepEqual(scope, [deptA.id]);

    // Scoped Prisma queries only surface Dept A resources
    const visibleRequests = await prisma.transportationRequest.findMany({
      where: buildTripRequestScopeFilter(org.id, scope),
    });
    assert.deepEqual(
      visibleRequests.map((r) => r.id),
      [reqA.id],
    );

    const visibleTrips = await prisma.trip.findMany({
      where: buildTripDepartmentScopeFilter(org.id, scope, "direct"),
    });
    assert.deepEqual(
      visibleTrips.map((t) => t.id),
      [tripA.id],
    );

    // Scoped permission checks enforce Dept A vs Dept B
    assert.equal(
      hasScopedTripPermission(rbacCtx, PERMISSIONS.TRIPS_DISPATCH, org.id, deptA.id),
      true,
    );
    assert.equal(
      hasScopedTripPermission(rbacCtx, PERMISSIONS.TRIPS_DISPATCH, org.id, deptB.id),
      false,
    );

    // Service-level query & decision enforcement using DB-authoritative rbacContext
    const driverTripCtx: DriverTripAuthContext = {
      userId: deptDispatcher.id,
      userName: "DeptA Dispatcher",
      userEmail: deptDispatcher.email,
      role: "CUSTOM",
      organizationId: org.id,
      organizationName: org.name,
      permissions: rbacCtx.effectivePermissions,
      rbacContext: rbacCtx,
    };

    const { reports } = await getManagerInterruptionReports(driverTripCtx);
    assert.deepEqual(
      reports.map((r) => r.id),
      [reportA.id],
    );

    // Attempting to decide Dept Beta interruption report is rejected with ForbiddenError
    await assert.rejects(
      () =>
        decideInterruptionReport(
          reportB.id,
          { decision: "RESUME" },
          driverTripCtx,
        ),
      (err: unknown) => err instanceof DriverTripForbiddenError,
    );
  } finally {
    await prisma.tripInterruptionReport.deleteMany({ where: { organizationId: org.id } });
    await prisma.tripStatusHistory.deleteMany({ where: { organizationId: org.id } });
    await prisma.trip.deleteMany({ where: { organizationId: org.id } });
    await prisma.transportationRequest.deleteMany({ where: { organizationId: org.id } });
    await prisma.userRoleAssignment.deleteMany({ where: { organizationId: org.id } });
    await prisma.driver.deleteMany({ where: { organizationId: org.id } });
    await prisma.vehicle.deleteMany({ where: { organizationId: org.id } });
    const customRoles = await prisma.organizationRole.findMany({
      where: { organizationId: org.id, roleType: "CUSTOM" },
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
    await prisma.user.deleteMany({ where: { organizationId: org.id } });
    await prisma.department.deleteMany({ where: { organizationId: org.id } });
    await prisma.organization.update({
      where: { id: org.id },
      data: { status: "INACTIVE", deletedAt: new Date() },
    });
  }
});

test("F2. Read-only TRIPS_VIEW custom role and revoked legacy TRANSPORT_MANAGER cannot dispatch or review trips", async () => {
  const org = await createTestOrg("Trip ReadOnly & Revocation Org");
  const dept = await createTestDept(org.id, "Ops");
  const { user: admin } = await createOrgAdminActor(org.id);

  const vehicle = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      registrationNumber: `RO-${uniqueSuffix()}`.slice(0, 20),
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });
  const driver = await prisma.driver.create({
    data: {
      organizationId: org.id,
      firstName: "Girma",
      lastName: "Ayele",
      licenseNumber: `ROLIC-${uniqueSuffix()}`.slice(0, 30),
      status: "ACTIVE",
    },
  });
  const req = await prisma.transportationRequest.create({
    data: {
      organizationId: org.id,
      departmentId: dept.id,
      requestedById: admin.id,
      purpose: "View Only Check",
      description: "Trip request for review boundary check",
      origin: "HQ",
      destination: "Branch",
      passengerCount: 1,
      requestedStart: new Date(Date.now() + 3600_000),
      requestedEnd: new Date(Date.now() + 7200_000),
      status: "APPROVED",
    },
  });
  const trip = await prisma.trip.create({
    data: {
      organizationId: org.id,
      transportationRequestId: req.id,
      vehicleId: vehicle.id,
      driverId: driver.id,
      scheduledStart: req.requestedStart,
      scheduledEnd: req.requestedEnd,
      status: "IN_PROGRESS",
    },
  });
  const report = await prisma.tripInterruptionReport.create({
    data: {
      organizationId: org.id,
      tripId: trip.id,
      reportedByDriverId: driver.id,
      category: "ROAD_BLOCKED",
      description: "Detour needed",
      status: "PENDING_REVIEW",
    },
  });

  // Read-only custom user with TRIPS_VIEW (no TRIPS_DISPATCH)
  const viewerRole = await createCustomRole(org.id, admin.id, {
    name: "Trip Observer",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.TRIPS_VIEW],
  });
  const viewer = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "Trip",
      lastName: "Viewer",
      email: uniqueEmail("trip-viewer"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: viewer.id,
    assignments: [{ roleId: viewerRole.id, scope: "ORGANIZATION" }],
  });

  const viewerRbac = await resolveAuthorizationContextForUser(viewer.id);
  assert.ok(viewerRbac);
  const viewerCtx: DriverTripAuthContext = {
    userId: viewer.id,
    userName: "Trip Viewer",
    userEmail: viewer.email,
    role: "CUSTOM",
    organizationId: org.id,
    organizationName: org.name,
    permissions: viewerRbac.effectivePermissions,
    rbacContext: viewerRbac,
  };

  // Can view interruption reports
  const listed = await getManagerInterruptionReports(viewerCtx);
  assert.equal(listed.reports.length, 1);

  // Denied dispatch mutation
  await assert.rejects(
    () => decideInterruptionReport(report.id, { decision: "RESUME" }, viewerCtx),
    (err: unknown) => err instanceof DriverTripForbiddenError,
  );

  // Built-in legacy TRANSPORT_MANAGER with zero active RBAC permissions is denied
  const revokedTm = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "Revoked",
      lastName: "TM",
      email: uniqueEmail("revoked-tm"),
      passwordHash: "hashed-pw",
      role: "TRANSPORT_MANAGER",
      status: "ACTIVE",
    },
  });
  const revokedTmRbac = await resolveAuthorizationContextForUser(revokedTm.id);
  assert.ok(revokedTmRbac);
  const revokedTmCtx: DriverTripAuthContext = {
    userId: revokedTm.id,
    userName: "Revoked TM",
    userEmail: revokedTm.email,
    role: "TRANSPORT_MANAGER",
    organizationId: org.id,
    organizationName: org.name,
    permissions: revokedTmRbac.effectivePermissions,
    rbacContext: revokedTmRbac,
  };

  assert.throws(
    () => requireTransportManagerRole(revokedTmCtx, "dispatch"),
    (err: unknown) => err instanceof DriverTripForbiddenError,
  );
});

test("F3. DRIVERS_* organization-pool enforcement separates org-scoped custom roles from department-scoped roles while preserving built-in Transport Manager", async () => {
  const org = await createTestOrg("Drivers Pool Scope Org");
  const dept = await createTestDept(org.id, "Dept Pool Check");
  const { user: admin } = await createOrgAdminActor(org.id);

  // 1. Org-scoped custom role with DRIVERS_VIEW + DRIVERS_UPDATE (no DRIVERS_CREATE)
  const fleetSupportRole = await createCustomRole(org.id, admin.id, {
    name: "Fleet Driver Coordinator",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.DRIVERS_VIEW, PERMISSIONS.DRIVERS_UPDATE],
  });
  const supportUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "Driver",
      lastName: "Coord",
      email: uniqueEmail("driver-coord"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: supportUser.id,
    assignments: [{ roleId: fleetSupportRole.id, scope: "ORGANIZATION" }],
  });

  const supportCtx = await resolveAuthorizationContextForUser(supportUser.id);
  assert.ok(supportCtx);
  assert.equal(supportCtx.hasPermission(PERMISSIONS.DRIVERS_VIEW, { organizationId: org.id }), true);
  assert.equal(supportCtx.hasPermission(PERMISSIONS.DRIVERS_UPDATE, { organizationId: org.id }), true);
  assert.equal(supportCtx.hasPermission(PERMISSIONS.DRIVERS_CREATE, { organizationId: org.id }), false);

  // 2. Department-scoped custom role with DRIVERS_VIEW is denied org-wide driver pool access
  const deptDriverViewerRole = await createCustomRole(org.id, admin.id, {
    name: "Dept Driver Viewer",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.DRIVERS_VIEW],
  });
  const deptUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      departmentId: dept.id,
      firstName: "Dept",
      lastName: "Only",
      email: uniqueEmail("dept-driver-view"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: deptUser.id,
    assignments: [{ roleId: deptDriverViewerRole.id, scope: "DEPARTMENT", departmentId: dept.id }],
  });

  const deptCtx = await resolveAuthorizationContextForUser(deptUser.id);
  assert.ok(deptCtx);
  assert.equal(deptCtx.hasPermission(PERMISSIONS.DRIVERS_VIEW, { organizationId: org.id }), false);

  // 3. Built-in Transport Manager preserves full DRIVERS_* and ALL trip access
  const tmRole = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: org.id, slug: "transport-manager" },
  });
  const tmUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "BuiltIn",
      lastName: "TM",
      email: uniqueEmail("builtin-tm"),
      passwordHash: "hashed-pw",
      role: "TRANSPORT_MANAGER",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: tmUser.id,
    assignments: [{ roleId: tmRole.id, scope: "ORGANIZATION" }],
  });

  const tmCtx = await resolveAuthorizationContextForUser(tmUser.id);
  assert.ok(tmCtx);
  assert.equal(tmCtx.hasPermission(PERMISSIONS.DRIVERS_VIEW, { organizationId: org.id }), true);
  assert.equal(tmCtx.hasPermission(PERMISSIONS.DRIVERS_CREATE, { organizationId: org.id }), true);
  assert.equal(tmCtx.hasPermission(PERMISSIONS.DRIVERS_UPDATE, { organizationId: org.id }), true);
  assert.equal(
    getAuthorizedTripDepartmentScope(tmCtx, [PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_DISPATCH]),
    "ALL",
  );
});

// ============================================================
// G. SECURITY REVIEW REGRESSION TESTS
// ============================================================

test("G1. Revoking a CUSTOM user's pending assignment prevents account activation during email verification", async () => {
  const org = await createTestOrg("Revoked Verification Guard Org");
  const { user: admin, ctx: adminCtx } = await createOrgAdminActor(org.id);

  const customRole = await createCustomRole(org.id, admin.id, {
    name: "Temporary Custom Role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
  });

  let setupUrl = "";
  const invitedEmail = uniqueEmail("revoked-verify");
  const invite = await inviteOrganizationUserWithRole(
    {
      organizationId: org.id,
      firstName: "Revoked",
      middleName: "Before",
      lastName: "Verify",
      email: invitedEmail,
      roleId: customRole.id,
    },
    {
      actorContext: adminCtx,
      appUrlBuilder: (path) => `https://example.test${path}`,
      sendEmail: async (payload) => {
        setupUrl = payload.invitationUrl;
      },
    },
  );

  // User completes password setup
  const setupForm = new FormData();
  setupForm.append("token", extractTokenFromUrl(setupUrl));
  setupForm.append("password", "StrongSecurePass!2026");
  setupForm.append("confirmPassword", "StrongSecurePass!2026");
  const setupRes = await setInitialPassword({ success: false, message: "" }, setupForm);
  assert.equal(setupRes.success, true);

  // Admin revokes the pending assignment before email verification
  await revokeAssignment(
    org.id,
    admin.id,
    invite.assignmentId,
    "Invitation cancelled before email verification",
  );

  const knownVerifyToken = randomBytes(32).toString("hex");
  await prisma.emailVerificationToken.create({
    data: {
      userId: invite.userId,
      tokenHash: createHash("sha256").update(knownVerifyToken).digest("hex"),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  // Email verification must reject and must NOT activate the CUSTOM user
  const verifyForm = new FormData();
  verifyForm.append("token", knownVerifyToken);
  const verifyRes = await verifyAccountEmail({ success: false, message: "" }, verifyForm);
  assert.equal(verifyRes.success, false);

  const afterVerifyUser = await prisma.user.findUniqueOrThrow({
    where: { id: invite.userId },
  });
  assert.equal(afterVerifyUser.status, "INACTIVE");
  assert.equal(afterVerifyUser.email, null);
  assert.equal(afterVerifyUser.pendingEmail, invitedEmail.toLowerCase());
});

test("G2. Department-scoped org-admin permissions cannot leak org-wide admin summary counts or cross-dept filter queries", async () => {
  const org = await createTestOrg("Workspace Admin Scope Guard Org");
  const deptA = await createTestDept(org.id, "Dept A");
  const deptB = await createTestDept(org.id, "Dept B");
  const { user: admin } = await createOrgAdminActor(org.id);

  // Seed requests in both departments
  await prisma.transportationRequest.create({
    data: {
      organizationId: org.id,
      departmentId: deptB.id,
      requestedById: admin.id,
      purpose: "Secret Dept B Request",
      description: "Should never appear when Dept A user queries deptB",
      origin: "HQ",
      destination: "Site B",
      passengerCount: 1,
      requestedStart: new Date(Date.now() + 3600_000),
      requestedEnd: new Date(Date.now() + 7200_000),
      status: "PENDING",
    },
  });

  const deptAdminRole = await createCustomRole(org.id, admin.id, {
    name: "Dept Scoped Admin Perms",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.ORG_USERS_MANAGE,
      PERMISSIONS.ORG_ROLES_MANAGE,
    ],
  });

  const deptUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      departmentId: deptA.id,
      firstName: "Dept",
      lastName: "ScopedAdmin",
      email: uniqueEmail("dept-scoped-admin"),
      passwordHash: "hashed-pw",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: deptUser.id,
    assignments: [{ roleId: deptAdminRole.id, scope: "DEPARTMENT", departmentId: deptA.id }],
  });

  const ctx = await resolveAuthorizationContextForUser(deptUser.id);
  assert.ok(ctx);

  // Intersecting scopeFilter with spoofed departmentId=deptB via AND yields 0 rows
  const scopeFilter = await createResourceScopeFilter(PERMISSIONS.REQUESTS_VIEW, {
    context: ctx,
  });
  const leakedRequests = await prisma.transportationRequest.findMany({
    where: {
      AND: [scopeFilter, { departmentId: deptB.id }],
      deletedAt: null,
    },
  });
  assert.equal(leakedRequests.length, 0);

  // Dept-scoped custom user does NOT see org-wide user/role counts or org-wide admin nav items
  const navHrefs = buildCustomRoleNavigation(ctx).map((i) => i.href);
  assert.equal(navHrefs.includes("/organization/roles"), false);
  assert.equal(navHrefs.includes("/organization/department-users"), false);

  const wsData = await loadCustomWorkspaceData(ctx);
  assert.equal(wsData.adminSummary, null);
});
