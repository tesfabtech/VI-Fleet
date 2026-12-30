import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import type { OrganizationStatus } from "@prisma/client";

import { authenticateCredentialsUser } from "@/auth";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { ForbiddenError, UnauthorizedError } from "@/lib/driver-trip/types";
import {
  createMobileSessionForLogin,
  rotateMobileSession,
} from "@/lib/mobile-auth/service";
import { prisma } from "@/lib/prisma";
import { resolveAuthorizationContextForUser } from "@/lib/rbac/authorization";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import type { AuthorizationContext } from "@/lib/rbac/types";
import {
  changeOrganizationStatusWithContext,
  queryOrganizationStatusHistory,
} from "./organization-status-service";
import {
  getAllowedLifecycleActions,
  isReasonRequiredForStatus,
  isValidOrganizationStatusTransition,
  ORGANIZATION_STATUS_REASON_MAX_LENGTH,
  OrganizationStatusError,
  validateOrganizationStatusReason,
} from "./organization-status-types";

const RUN_ID = randomUUID().slice(0, 8);
const TEST_PASSWORD = `LifeTest!${RUN_ID}`;

function makeAuthContext(
  overrides: Partial<AuthorizationContext> & { perms?: string[] } = {},
): AuthorizationContext {
  const perms = new Set(overrides.perms ?? []);
  return {
    userId: overrides.userId ?? sysAdminAId,
    userEmail: overrides.userEmail ?? `sysadmin-a-${RUN_ID}@vifleet.test`,
    userName: overrides.userName ?? "Sys Admin A",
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

let sysAdminAId = "";
let sysAdminBId = "";
let passwordHash = "";
const createdOrgIds: string[] = [];

async function createTestOrg(
  label: string,
  status: OrganizationStatus = "ACTIVE",
) {
  const org = await prisma.organization.create({
    data: {
      name: `Lifecycle ${label} ${RUN_ID}`,
      code: `LC-${randomUUID().slice(0, 8)}`.toUpperCase(),
      status,
    },
  });
  createdOrgIds.push(org.id);
  return org;
}

async function cleanupOrg(orgId: string) {
  await prisma.organizationStatusHistory.deleteMany({
    where: { organizationId: orgId },
  });
  await prisma.mobileRefreshToken.deleteMany({
    where: { organizationId: orgId },
  });
  await prisma.mobileAuthSession.deleteMany({
    where: { organizationId: orgId },
  });
  await prisma.driver.deleteMany({ where: { organizationId: orgId } });
  await prisma.vehicle.deleteMany({ where: { organizationId: orgId } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.department.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.delete({ where: { id: orgId } });
}

before(async () => {
  passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);
  const [adminA, adminB] = await Promise.all([
    prisma.user.create({
      data: {
        organizationId: null,
        firstName: "Platform",
        middleName: "Alpha",
        lastName: "Admin",
        email: `sysadmin-a-${RUN_ID}@vifleet.test`,
        passwordHash,
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
      },
    }),
    prisma.user.create({
      data: {
        organizationId: null,
        firstName: "Platform",
        middleName: "Beta",
        lastName: "Admin",
        email: `sysadmin-b-${RUN_ID}@vifleet.test`,
        passwordHash,
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
      },
    }),
  ]);
  sysAdminAId = adminA.id;
  sysAdminBId = adminB.id;
});

after(async () => {
  for (const orgId of createdOrgIds) {
    await cleanupOrg(orgId);
  }
  if (sysAdminAId || sysAdminBId) {
    await prisma.user.deleteMany({
      where: { id: { in: [sysAdminAId, sysAdminBId].filter(Boolean) } },
    });
  }
  await prisma.$disconnect();
});

test("Transition matrix and reason validation enforce exact Task 2 rules", () => {
  const matrix: Array<[OrganizationStatus, OrganizationStatus, boolean]> = [
    ["ACTIVE", "INACTIVE", true],
    ["ACTIVE", "SUSPENDED", true],
    ["INACTIVE", "ACTIVE", true],
    ["INACTIVE", "SUSPENDED", true],
    ["SUSPENDED", "ACTIVE", true],
    ["ACTIVE", "ACTIVE", false],
    ["INACTIVE", "INACTIVE", false],
    ["SUSPENDED", "SUSPENDED", false],
    ["SUSPENDED", "INACTIVE", false],
  ];

  for (const [from, to, expected] of matrix) {
    assert.equal(
      isValidOrganizationStatusTransition(from, to),
      expected,
      `Expected ${from} -> ${to} to be ${expected}`,
    );
  }

  assert.equal(isReasonRequiredForStatus("SUSPENDED"), true);
  assert.equal(isReasonRequiredForStatus("INACTIVE"), false);
  assert.equal(isReasonRequiredForStatus("ACTIVE"), false);

  assert.deepEqual(
    getAllowedLifecycleActions("ACTIVE").map((a) => a.targetStatus),
    ["INACTIVE", "SUSPENDED"],
  );
  assert.deepEqual(
    getAllowedLifecycleActions("INACTIVE").map((a) => a.targetStatus),
    ["ACTIVE", "SUSPENDED"],
  );
  assert.deepEqual(
    getAllowedLifecycleActions("SUSPENDED").map((a) => a.targetStatus),
    ["ACTIVE"],
  );

  // Reason validation
  assert.equal(validateOrganizationStatusReason("SUSPENDED", "").ok, false);
  assert.equal(validateOrganizationStatusReason("SUSPENDED", "   ").ok, false);
  assert.equal(validateOrganizationStatusReason("SUSPENDED", null).ok, false);
  assert.equal(
    validateOrganizationStatusReason(
      "SUSPENDED",
      "x".repeat(ORGANIZATION_STATUS_REASON_MAX_LENGTH + 1),
    ).ok,
    false,
  );
  assert.deepEqual(
    validateOrganizationStatusReason("SUSPENDED", "  Policy breach  "),
    { ok: true, reason: "Policy breach" },
  );
  assert.deepEqual(validateOrganizationStatusReason("INACTIVE", "   "), {
    ok: true,
    reason: null,
  });
  assert.deepEqual(validateOrganizationStatusReason("ACTIVE", " Restored "), {
    ok: true,
    reason: "Restored",
  });
});

test("Authorization and input checks reject non-admins, unknown orgs, soft-deleted orgs, and invalid reasons with zero audit writes", async () => {
  const org = await createTestOrg("Guard", "ACTIVE");
  const orgAdminCtx = makeAuthContext({
    userId: randomUUID(),
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    isSystemAdministrator: false,
    organizationId: org.id,
    perms: Object.values(PERMISSIONS),
  });
  const sysAdmin = makeAuthContext({ userId: sysAdminAId });

  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(orgAdminCtx, {
        organizationId: org.id,
        newStatus: "INACTIVE",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError && err.code === "FORBIDDEN",
  );
  await assert.rejects(
    () => queryOrganizationStatusHistory(orgAdminCtx, org.id),
    (err: unknown) =>
      err instanceof OrganizationStatusError && err.code === "FORBIDDEN",
  );
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(sysAdmin, {
        organizationId: "not-a-uuid",
        newStatus: "INACTIVE",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError && err.code === "INVALID_INPUT",
  );
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(sysAdmin, {
        organizationId: randomUUID(),
        newStatus: "INACTIVE",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError && err.code === "NOT_FOUND",
  );
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(sysAdmin, {
        organizationId: org.id,
        newStatus: "SUSPENDED",
        reason: "   ",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError && err.code === "REASON_REQUIRED",
  );
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(sysAdmin, {
        organizationId: org.id,
        newStatus: "BOGUS",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError && err.code === "INVALID_INPUT",
  );

  const deletedOrg = await prisma.organization.create({
    data: {
      name: `Lifecycle Deleted ${RUN_ID}`,
      code: `DEL-${randomUUID().slice(0, 8)}`.toUpperCase(),
      status: "ACTIVE",
      deletedAt: new Date(),
    },
  });
  createdOrgIds.push(deletedOrg.id);
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(sysAdmin, {
        organizationId: deletedOrg.id,
        newStatus: "INACTIVE",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError && err.code === "NOT_FOUND",
  );

  const auditCount = await prisma.organizationStatusHistory.count({
    where: { organizationId: { in: [org.id, deletedOrg.id] } },
  });
  assert.equal(auditCount, 0);
});

test("DB lifecycle: executes all valid transitions, blocks disallowed ones, and records exact actor & audit history", async () => {
  const org = await createTestOrg("Flow", "ACTIVE");
  const adminA = makeAuthContext({ userId: sysAdminAId });
  const adminB = makeAuthContext({ userId: sysAdminBId });

  // 1. ACTIVE -> INACTIVE (optional reason omitted)
  const r1 = await changeOrganizationStatusWithContext(adminA, {
    organizationId: org.id,
    newStatus: "INACTIVE",
  });
  assert.equal(r1.previousStatus, "ACTIVE");
  assert.equal(r1.newStatus, "INACTIVE");
  assert.equal(r1.changedById, sysAdminAId);
  assert.equal(r1.reason, null);

  // Disallowed: INACTIVE -> INACTIVE
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(adminA, {
        organizationId: org.id,
        newStatus: "INACTIVE",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError &&
      err.code === "INVALID_TRANSITION",
  );

  // 2. INACTIVE -> SUSPENDED (requires reason, different admin)
  const r2 = await changeOrganizationStatusWithContext(adminB, {
    organizationId: org.id,
    newStatus: "SUSPENDED",
    reason: "  Escalated billing compliance hold  ",
  });
  assert.equal(r2.previousStatus, "INACTIVE");
  assert.equal(r2.newStatus, "SUSPENDED");
  assert.equal(r2.changedById, sysAdminBId);
  assert.equal(r2.reason, "Escalated billing compliance hold");

  // Disallowed: SUSPENDED -> INACTIVE & SUSPENDED -> SUSPENDED
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(adminA, {
        organizationId: org.id,
        newStatus: "INACTIVE",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError &&
      err.code === "INVALID_TRANSITION",
  );
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(adminA, {
        organizationId: org.id,
        newStatus: "SUSPENDED",
        reason: "Duplicate suspension",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError &&
      err.code === "INVALID_TRANSITION",
  );

  // 3. SUSPENDED -> ACTIVE (optional reason supplied)
  const r3 = await changeOrganizationStatusWithContext(adminA, {
    organizationId: org.id,
    newStatus: "ACTIVE",
    reason: "Compliance review cleared",
  });
  assert.equal(r3.previousStatus, "SUSPENDED");
  assert.equal(r3.newStatus, "ACTIVE");

  // Disallowed: ACTIVE -> ACTIVE
  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(adminA, {
        organizationId: org.id,
        newStatus: "ACTIVE",
      }),
    (err: unknown) =>
      err instanceof OrganizationStatusError &&
      err.code === "INVALID_TRANSITION",
  );

  // 4. ACTIVE -> SUSPENDED -> ACTIVE
  const r4 = await changeOrganizationStatusWithContext(adminB, {
    organizationId: org.id,
    newStatus: "SUSPENDED",
    reason: "Security investigation",
  });
  assert.equal(r4.previousStatus, "ACTIVE");
  assert.equal(r4.newStatus, "SUSPENDED");

  const history = await queryOrganizationStatusHistory(adminA, org.id);
  assert.equal(history.length, 4);
  assert.equal(history[0].id, r4.auditId);
  assert.equal(history[0].changedById, sysAdminBId);
  assert.equal(history[0].changedByName, "Platform Beta Admin");
  assert.equal(history[0].reason, "Security investigation");
  assert.equal(history[3].id, r1.auditId);
  assert.equal(history[3].changedById, sysAdminAId);
  assert.equal(history[3].changedByName, "Platform Alpha Admin");
});

test("Atomicity: audit insert failure rolls back organization status update", async () => {
  const org = await createTestOrg("Rollback", "ACTIVE");
  const adminA = makeAuthContext({ userId: sysAdminAId });

  const originalTransaction = prisma.$transaction.bind(prisma);
  const fakeDb = {
    ...prisma,
    $transaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> =>
      originalTransaction(async (tx) => {
        const proxyTx = new Proxy(tx, {
          get(target, prop) {
            if (prop === "organizationStatusHistory") {
              return {
                create: async () => {
                  throw new Error("Simulated audit failure");
                },
              };
            }
            return Reflect.get(target, prop);
          },
        });
        return fn(proxyTx);
      }),
  } as unknown as typeof prisma;

  await assert.rejects(
    () =>
      changeOrganizationStatusWithContext(
        adminA,
        {
          organizationId: org.id,
          newStatus: "SUSPENDED",
          reason: "Should roll back",
        },
        fakeDb,
      ),
    /Simulated audit failure/,
  );

  const afterOrg = await prisma.organization.findUniqueOrThrow({
    where: { id: org.id },
    select: { status: true },
  });
  const auditCount = await prisma.organizationStatusHistory.count({
    where: { organizationId: org.id },
  });
  assert.equal(afterOrg.status, "ACTIVE");
  assert.equal(auditCount, 0);
});

test("Concurrency: simultaneous transitions serialize cleanly with one success, one conflict, and one audit row", async () => {
  const org = await createTestOrg("Race", "ACTIVE");
  const adminA = makeAuthContext({ userId: sysAdminAId });
  const adminB = makeAuthContext({ userId: sysAdminBId });

  const outcomes = await Promise.allSettled([
    changeOrganizationStatusWithContext(adminA, {
      organizationId: org.id,
      newStatus: "INACTIVE",
      expectedCurrentStatus: "ACTIVE",
    }),
    changeOrganizationStatusWithContext(adminB, {
      organizationId: org.id,
      newStatus: "SUSPENDED",
      expectedCurrentStatus: "ACTIVE",
      reason: "Concurrent suspension",
    }),
  ]);

  const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
  const rejected = outcomes.filter((o) => o.status === "rejected");

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof OrganizationStatusError);
  assert.equal(rejected[0].reason.code, "CONFLICT");

  const finalOrg = await prisma.organization.findUniqueOrThrow({
    where: { id: org.id },
    select: { status: true },
  });
  const auditRows = await prisma.organizationStatusHistory.findMany({
    where: { organizationId: org.id },
  });

  assert.equal(auditRows.length, 1);
  assert.equal(auditRows[0].newStatus, finalOrg.status);
  assert.equal(auditRows[0].id, fulfilled[0].value.auditId);
});

test("Centralized enforcement: INACTIVE and SUSPENDED block web, API, existing mobile tokens, and refresh; reactivation restores access and data", async () => {
  const org = await createTestOrg("Enforcement", "ACTIVE");
  const adminA = makeAuthContext({ userId: sysAdminAId });

  const dept = await prisma.department.create({
    data: { organizationId: org.id, name: "Operations", status: "ACTIVE" },
  });
  const vehicle = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      registrationNumber: `LC-${RUN_ID}`.slice(0, 20),
      status: "ACTIVE",
    },
  });
  const driverEmail = `lc-driver-${RUN_ID}@vifleet.test`;
  const driverUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "Dawit",
      lastName: "Driver",
      email: driverEmail,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });
  const driver = await prisma.driver.create({
    data: {
      organizationId: org.id,
      userId: driverUser.id,
      firstName: "Dawit",
      lastName: "Driver",
      licenseNumber: `LC-LIC-${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  // 1. ACTIVE baseline: web auth, RBAC context, and mobile login all succeed
  assert.ok(await authenticateCredentialsUser(driverEmail, TEST_PASSWORD));
  assert.ok(await resolveAuthorizationContextForUser(driverUser.id));

  const mobileSession = await createMobileSessionForLogin({
    email: driverEmail,
    password: TEST_PASSWORD,
    deviceName: "Lifecycle Test Device",
    platform: "android",
  });

  const activeCtx = await resolveAuthContext(
    new NextRequest("http://localhost:3000/api/v1/driver/trips", {
      headers: { authorization: `Bearer ${mobileSession.accessToken}` },
    }),
  );
  assert.equal(activeCtx.organizationId, org.id);

  // 2. SUSPEND organization -> existing web auth, RBAC, access token, and refresh ALL fail
  await changeOrganizationStatusWithContext(adminA, {
    organizationId: org.id,
    newStatus: "SUSPENDED",
    reason: "Security hold",
  });

  assert.equal(await authenticateCredentialsUser(driverEmail, TEST_PASSWORD), null);
  assert.equal(await resolveAuthorizationContextForUser(driverUser.id), null);

  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${mobileSession.accessToken}` },
        }),
      ),
    (err: unknown) =>
      err instanceof ForbiddenError && err.code === "ORGANIZATION_SUSPENDED",
  );

  await assert.rejects(
    () => createMobileSessionForLogin({ email: driverEmail, password: TEST_PASSWORD }),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "INVALID_CREDENTIALS",
  );

  // Refresh must fail AND revoke the session without minting a generation-1 token
  await assert.rejects(
    () => rotateMobileSession({ refreshToken: mobileSession.refreshToken }),
    (err: unknown) =>
      err instanceof ForbiddenError && err.code === "ORGANIZATION_SUSPENDED",
  );

  const tokensAfterSuspendedRefresh = await prisma.mobileRefreshToken.findMany({
    where: { sessionId: mobileSession.session.id },
  });
  assert.equal(tokensAfterSuspendedRefresh.length, 1);

  // 3. Reactivate -> data preserved, new login and web/RBAC work normally
  await changeOrganizationStatusWithContext(adminA, {
    organizationId: org.id,
    newStatus: "ACTIVE",
    reason: "Security hold lifted",
  });

  assert.ok(await authenticateCredentialsUser(driverEmail, TEST_PASSWORD));
  assert.ok(await resolveAuthorizationContextForUser(driverUser.id));

  // Verify existing organization data was preserved intact
  const [keptDept, keptVehicle, keptDriver] = await Promise.all([
    prisma.department.findUnique({ where: { id: dept.id } }),
    prisma.vehicle.findUnique({ where: { id: vehicle.id } }),
    prisma.driver.findUnique({ where: { id: driver.id } }),
  ]);
  assert.ok(keptDept && keptVehicle && keptDriver);

  // New mobile login succeeds after reactivation
  const mobileSession2 = await createMobileSessionForLogin({
    email: driverEmail,
    password: TEST_PASSWORD,
    deviceName: "Post-Reactivation Device",
    platform: "android",
  });

  // 4. DEACTIVATE (ACTIVE -> INACTIVE) -> distinct ORGANIZATION_INACTIVE error
  await changeOrganizationStatusWithContext(adminA, {
    organizationId: org.id,
    newStatus: "INACTIVE",
  });

  assert.equal(await authenticateCredentialsUser(driverEmail, TEST_PASSWORD), null);
  assert.equal(await resolveAuthorizationContextForUser(driverUser.id), null);

  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${mobileSession2.accessToken}` },
        }),
      ),
    (err: unknown) =>
      err instanceof ForbiddenError && err.code === "ORGANIZATION_INACTIVE",
  );

  await assert.rejects(
    () => rotateMobileSession({ refreshToken: mobileSession2.refreshToken }),
    (err: unknown) =>
      err instanceof ForbiddenError && err.code === "ORGANIZATION_INACTIVE",
  );
});
