import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";

import { authenticateCredentialsUser } from "@/auth";
import { POST as loginRoute } from "@/app/api/v1/mobile/auth/login/route";
import { POST as refreshRoute } from "@/app/api/v1/mobile/auth/refresh/route";
import { POST as logoutRoute } from "@/app/api/v1/mobile/auth/logout/route";
import { GET as meRoute } from "@/app/api/v1/mobile/auth/me/route";
import { GET as driverTripsRoute } from "@/app/api/v1/driver/trips/route";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from "@/lib/driver-trip/types";
import {
  MOBILE_ACCESS_TOKEN_PREFIX,
  MOBILE_REFRESH_TOKEN_PREFIX,
  REFRESH_CONCURRENCY_GRACE_MS,
  createMobileSessionForLogin,
  hashMobileRefreshToken,
  mintMobileAccessToken,
  revokeMobileSession,
  rotateMobileSession,
  verifyMobileAccessTokenSignature,
} from "@/lib/mobile-auth/service";
import { prisma } from "@/lib/prisma";

const RUN_ID = randomUUID().slice(0, 8);
const TEST_PASSWORD = `DriverPass!${RUN_ID}`;

interface Fixtures {
  activeOrgId: string;
  inactiveOrgId: string;
  otherOrgId: string;
  activeDeptId: string;
  activeDriverUserId: string;
  activeDriverEmail: string;
  activeDriverId: string;
  inactiveDriverUserId: string;
  inactiveDriverEmail: string;
  noProfileDriverUserId: string;
  noProfileDriverEmail: string;
  deptUserId: string;
  deptUserEmail: string;
  inactiveUserId: string;
  inactiveUserEmail: string;
  inactiveOrgDriverUserId: string;
  inactiveOrgDriverEmail: string;
  otherOrgDriverUserId: string;
  otherOrgDriverEmail: string;
}

let fx: Fixtures;

before(async () => {
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);

  const activeOrg = await prisma.organization.create({
    data: {
      name: `MobileAuth Active Org ${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const inactiveOrg = await prisma.organization.create({
    data: {
      name: `MobileAuth Inactive Org ${RUN_ID}`,
      status: "INACTIVE",
    },
  });

  const otherOrg = await prisma.organization.create({
    data: {
      name: `MobileAuth Other Org ${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const activeDept = await prisma.department.create({
    data: {
      organizationId: activeOrg.id,
      name: `MobileAuth Dept ${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const activeDriverEmail = `mob-driver-active-${RUN_ID}@example.test`;
  const activeDriverUser = await prisma.user.create({
    data: {
      organizationId: activeOrg.id,
      firstName: "Abebe",
      lastName: "Driver",
      email: activeDriverEmail,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });

  const activeDriver = await prisma.driver.create({
    data: {
      organizationId: activeOrg.id,
      userId: activeDriverUser.id,
      firstName: "Abebe",
      lastName: "Driver",
      licenseNumber: `LIC-ACT-${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const inactiveDriverEmail = `mob-driver-inactive-prof-${RUN_ID}@example.test`;
  const inactiveDriverUser = await prisma.user.create({
    data: {
      organizationId: activeOrg.id,
      firstName: "Inactive",
      lastName: "DriverProfile",
      email: inactiveDriverEmail,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });

  await prisma.driver.create({
    data: {
      organizationId: activeOrg.id,
      userId: inactiveDriverUser.id,
      firstName: "Inactive",
      lastName: "DriverProfile",
      licenseNumber: `LIC-INA-${RUN_ID}`,
      status: "INACTIVE",
    },
  });

  const noProfileDriverEmail = `mob-driver-noprofile-${RUN_ID}@example.test`;
  const noProfileDriverUser = await prisma.user.create({
    data: {
      organizationId: activeOrg.id,
      firstName: "NoProfile",
      lastName: "Driver",
      email: noProfileDriverEmail,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });

  const deptUserEmail = `mob-dept-user-${RUN_ID}@example.test`;
  const deptUser = await prisma.user.create({
    data: {
      organizationId: activeOrg.id,
      departmentId: activeDept.id,
      firstName: "Dept",
      lastName: "Member",
      email: deptUserEmail,
      passwordHash,
      role: "DEPARTMENT_USER",
      status: "ACTIVE",
    },
  });

  const inactiveUserEmail = `mob-user-inactive-${RUN_ID}@example.test`;
  const inactiveUser = await prisma.user.create({
    data: {
      organizationId: activeOrg.id,
      firstName: "Suspended",
      lastName: "User",
      email: inactiveUserEmail,
      passwordHash,
      role: "DRIVER",
      status: "INACTIVE",
    },
  });

  const inactiveOrgDriverEmail = `mob-driver-inactive-org-${RUN_ID}@example.test`;
  const inactiveOrgDriverUser = await prisma.user.create({
    data: {
      organizationId: inactiveOrg.id,
      firstName: "InactiveOrg",
      lastName: "Driver",
      email: inactiveOrgDriverEmail,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });

  await prisma.driver.create({
    data: {
      organizationId: inactiveOrg.id,
      userId: inactiveOrgDriverUser.id,
      firstName: "InactiveOrg",
      lastName: "Driver",
      licenseNumber: `LIC-IORG-${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const otherOrgDriverEmail = `mob-driver-other-org-${RUN_ID}@example.test`;
  const otherOrgDriverUser = await prisma.user.create({
    data: {
      organizationId: otherOrg.id,
      firstName: "OtherOrg",
      lastName: "Driver",
      email: otherOrgDriverEmail,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });

  await prisma.driver.create({
    data: {
      organizationId: otherOrg.id,
      userId: otherOrgDriverUser.id,
      firstName: "OtherOrg",
      lastName: "Driver",
      licenseNumber: `LIC-OTH-${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  fx = {
    activeOrgId: activeOrg.id,
    inactiveOrgId: inactiveOrg.id,
    otherOrgId: otherOrg.id,
    activeDeptId: activeDept.id,
    activeDriverUserId: activeDriverUser.id,
    activeDriverEmail,
    activeDriverId: activeDriver.id,
    inactiveDriverUserId: inactiveDriverUser.id,
    inactiveDriverEmail,
    noProfileDriverUserId: noProfileDriverUser.id,
    noProfileDriverEmail,
    deptUserId: deptUser.id,
    deptUserEmail,
    inactiveUserId: inactiveUser.id,
    inactiveUserEmail,
    inactiveOrgDriverUserId: inactiveOrgDriverUser.id,
    inactiveOrgDriverEmail,
    otherOrgDriverUserId: otherOrgDriverUser.id,
    otherOrgDriverEmail,
  };
});

after(async () => {
  if (!fx) {
    await prisma.$disconnect();
    return;
  }

  const orgIds = [fx.activeOrgId, fx.inactiveOrgId, fx.otherOrgId];
  await prisma.mobileRefreshToken.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.mobileAuthSession.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.driver.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.user.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.department.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.organization.deleteMany({
    where: { id: { in: orgIds } },
  });
  await prisma.$disconnect();
});

test("successful mobile login creates session, hashes refresh token, and excludes secrets", async () => {
  const result = await createMobileSessionForLogin({
    email: `  ${fx.activeDriverEmail.toUpperCase()}  `,
    password: TEST_PASSWORD,
    deviceName: "Pixel 8 Test",
    platform: "android",
    appVersion: "1.0.0",
  });

  assert.equal(result.tokenType, "Bearer");
  assert.ok(result.accessToken.startsWith(MOBILE_ACCESS_TOKEN_PREFIX));
  assert.ok(result.refreshToken.startsWith(MOBILE_REFRESH_TOKEN_PREFIX));
  assert.equal(result.user.id, fx.activeDriverUserId);
  assert.equal(result.organization.id, fx.activeOrgId);
  assert.equal(result.driver.id, fx.activeDriverId);
  assert.equal(result.session.platform, "android");
  assert.equal("passwordHash" in result.user, false);

  const dbSession = await prisma.mobileAuthSession.findUnique({
    where: { id: result.session.id },
    include: { refreshTokens: true },
  });
  assert.ok(dbSession);
  assert.equal(dbSession.organizationId, fx.activeOrgId);
  assert.equal(dbSession.userId, fx.activeDriverUserId);
  assert.equal(dbSession.revokedAt, null);
  assert.equal(dbSession.refreshTokens.length, 1);

  const storedToken = dbSession.refreshTokens[0];
  assert.equal(storedToken.generation, 0);
  assert.notEqual(storedToken.tokenHash, result.refreshToken);
  assert.equal(storedToken.tokenHash, hashMobileRefreshToken(result.refreshToken));
});

test("failed refresh-token insert rolls back mobile session creation atomically", async () => {
  const existingLogin = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Existing Token Seed Device",
    platform: "android",
  });
  const duplicateTokenHash = hashMobileRefreshToken(existingLogin.refreshToken);

  const originalCreate = prisma.mobileRefreshToken.create.bind(
    prisma.mobileRefreshToken,
  );

  // Force the second statement inside the real batch transaction to violate
  // mobile_refresh_tokens_token_hash_key in PostgreSQL without altering production code.
  (
    prisma.mobileRefreshToken as unknown as {
      create: typeof originalCreate;
    }
  ).create = ((args: Parameters<typeof originalCreate>[0]) =>
    originalCreate({
      ...args,
      data: {
        ...args.data,
        tokenHash: duplicateTokenHash,
      },
    })) as unknown as typeof originalCreate;

  try {
    await assert.rejects(
      () =>
        createMobileSessionForLogin({
          email: fx.activeDriverEmail,
          password: TEST_PASSWORD,
          deviceName: "Rollback Test Device",
          platform: "android",
        }),
      (err: unknown) =>
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === "P2002",
    );
  } finally {
    (
      prisma.mobileRefreshToken as unknown as {
        create: typeof originalCreate;
      }
    ).create = originalCreate;
  }

  const orphanCount = await prisma.mobileAuthSession.count({
    where: {
      organizationId: fx.activeOrgId,
      userId: fx.activeDriverUserId,
      deviceName: "Rollback Test Device",
    },
  });
  assert.equal(orphanCount, 0);
});

test("invalid credentials, inactive user, and inactive org all fail with generic INVALID_CREDENTIALS", async () => {
  const cases = [
    { email: fx.activeDriverEmail, password: "wrong-password" },
    { email: `missing-${RUN_ID}@example.test`, password: TEST_PASSWORD },
    { email: fx.inactiveUserEmail, password: TEST_PASSWORD },
    { email: fx.inactiveOrgDriverEmail, password: TEST_PASSWORD },
  ];

  for (const c of cases) {
    await assert.rejects(
      () => createMobileSessionForLogin(c),
      (err: unknown) =>
        err instanceof UnauthorizedError &&
        err.statusCode === 401 &&
        err.code === "INVALID_CREDENTIALS",
    );
  }
});

test("ineligible driver accounts are rejected with 403 and create no session", async () => {
  const beforeCount = await prisma.mobileAuthSession.count({
    where: { organizationId: fx.activeOrgId },
  });

  for (const email of [
    fx.deptUserEmail,
    fx.inactiveDriverEmail,
    fx.noProfileDriverEmail,
  ]) {
    await assert.rejects(
      () => createMobileSessionForLogin({ email, password: TEST_PASSWORD }),
      (err: unknown) => err instanceof ForbiddenError && err.statusCode === 403,
    );
  }

  const afterCount = await prisma.mobileAuthSession.count({
    where: { organizationId: fx.activeOrgId },
  });
  assert.equal(afterCount, beforeCount);
});

test("access token validation accepts valid tokens and rejects tampered, forged, or expired tokens", async () => {
  const login = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Validation Device",
    platform: "android",
  });

  const validReq = new NextRequest("http://localhost:3000/api/v1/driver/trips", {
    headers: { authorization: `Bearer ${login.accessToken}` },
  });
  const ctx = await resolveAuthContext(validReq);
  assert.equal(ctx.userId, fx.activeDriverUserId);
  assert.equal(ctx.organizationId, fx.activeOrgId);
  assert.equal(ctx.driver?.id, fx.activeDriverId);
  assert.equal(ctx.mobileSessionId, login.session.id);

  // Tampered signature
  const tampered = `${login.accessToken.slice(0, -2)}AA`;
  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${tampered}` },
        }),
      ),
    (err: unknown) => err instanceof UnauthorizedError && err.code === "INVALID_TOKEN",
  );

  // Refresh token must not be accepted as an access token
  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${login.refreshToken}` },
        }),
      ),
    (err: unknown) => err instanceof UnauthorizedError && err.code === "INVALID_TOKEN",
  );

  // Expired access token
  const past = new Date(Date.now() - 20 * 60 * 1000);
  const expired = mintMobileAccessToken({
    sessionId: login.session.id,
    userId: fx.activeDriverUserId,
    organizationId: fx.activeOrgId,
    now: past,
    ttlSeconds: 60,
  });
  assert.equal(
    verifyMobileAccessTokenSignature(expired.token, new Date()).ok,
    false,
  );
  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${expired.token}` },
        }),
      ),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "ACCESS_TOKEN_EXPIRED",
  );

  // Cross-organization mismatch inside signed payload
  const mismatchedOrg = mintMobileAccessToken({
    sessionId: login.session.id,
    userId: fx.activeDriverUserId,
    organizationId: fx.otherOrgId,
  });
  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${mismatchedOrg.token}` },
        }),
      ),
    (err: unknown) => err instanceof UnauthorizedError && err.code === "INVALID_TOKEN",
  );
});

test("refresh rotates token linearly and preserves absolute session expiry", async () => {
  const login = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Rotation Device",
    platform: "ios",
  });

  const refreshed = await rotateMobileSession({
    refreshToken: login.refreshToken,
  });

  assert.notEqual(refreshed.refreshToken, login.refreshToken);
  assert.notEqual(refreshed.accessToken, login.accessToken);
  assert.equal(refreshed.session.id, login.session.id);
  assert.equal(refreshed.session.expiresAt, login.session.expiresAt);
  assert.equal(refreshed.refreshTokenExpiresAt, login.refreshTokenExpiresAt);

  const tokens = await prisma.mobileRefreshToken.findMany({
    where: { sessionId: login.session.id },
    orderBy: { generation: "asc" },
  });
  assert.equal(tokens.length, 2);
  assert.equal(tokens[0].generation, 0);
  assert.ok(tokens[0].usedAt);
  assert.ok(tokens[0].revokedAt);
  assert.equal(tokens[0].replacedByTokenId, tokens[1].id);
  assert.equal(tokens[1].generation, 1);
  assert.equal(tokens[1].usedAt, null);
  assert.equal(tokens[1].revokedAt, null);
});

test("reusing an old refresh token after grace window triggers full session revocation", async () => {
  const login = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Reuse Test Device",
    platform: "android",
  });

  const rotated = await rotateMobileSession({
    refreshToken: login.refreshToken,
  });

  // Replay old refresh token past the 10s concurrency grace window
  const afterGrace = new Date(Date.now() + REFRESH_CONCURRENCY_GRACE_MS + 1000);
  await assert.rejects(
    () =>
      rotateMobileSession({
        refreshToken: login.refreshToken,
        now: afterGrace,
      }),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "REFRESH_TOKEN_REUSE",
  );

  // Verify revocation persisted (not rolled back by throwing)
  const dbSession = await prisma.mobileAuthSession.findUnique({
    where: { id: login.session.id },
  });
  assert.ok(dbSession?.revokedAt);
  assert.equal(dbSession?.revokedReason, "REFRESH_TOKEN_REUSE");

  // Even the newly rotated refresh token and access token must now fail
  await assert.rejects(
    () => rotateMobileSession({ refreshToken: rotated.refreshToken }),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "SESSION_REVOKED",
  );
  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${rotated.accessToken}` },
        }),
      ),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "SESSION_REVOKED",
  );
});

test("replaying an ancestor refresh token after successor already rotated revokes session even inside grace window", async () => {
  const t0 = new Date();
  const login = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Ancestor Replay Device",
    platform: "android",
    now: t0,
  });

  // R0 -> R1
  const r1 = await rotateMobileSession({
    refreshToken: login.refreshToken,
    now: new Date(t0.getTime() + 1000),
  });

  // R1 -> R2 (client clearly received and moved past R1)
  const r2 = await rotateMobileSession({
    refreshToken: r1.refreshToken,
    now: new Date(t0.getTime() + 2000),
  });

  // Attacker replays R0 only 3s after R0->R1 (inside grace window), but R1 is no longer the tip!
  await assert.rejects(
    () =>
      rotateMobileSession({
        refreshToken: login.refreshToken,
        now: new Date(t0.getTime() + 4000),
      }),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "REFRESH_TOKEN_REUSE",
  );

  // R2 must now be revoked as well
  await assert.rejects(
    () => rotateMobileSession({ refreshToken: r2.refreshToken }),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "SESSION_REVOKED",
  );
});

test("concurrent duplicate refresh returns 409 REFRESH_CONFLICT without revoking the winning session", async () => {
  const login = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Race Device",
    platform: "android",
  });

  const outcomes = await Promise.allSettled([
    rotateMobileSession({ refreshToken: login.refreshToken }),
    rotateMobileSession({ refreshToken: login.refreshToken }),
  ]);

  const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
  const rejected = outcomes.filter((o) => o.status === "rejected");

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  assert.ok(rejected[0].reason instanceof ConflictError);
  assert.equal(rejected[0].reason.statusCode, 409);
  assert.equal(rejected[0].reason.code, "REFRESH_CONFLICT");

  // Winning session must remain active and usable
  const winner = fulfilled[0].value;
  const dbSession = await prisma.mobileAuthSession.findUnique({
    where: { id: login.session.id },
  });
  assert.equal(dbSession?.revokedAt, null);

  const ctx = await resolveAuthContext(
    new NextRequest("http://localhost:3000/api/v1/driver/trips", {
      headers: { authorization: `Bearer ${winner.accessToken}` },
    }),
  );
  assert.equal(ctx.mobileSessionId, login.session.id);
});

test("explicit invalid or bare Bearer header never falls back to cookie session", async () => {
  for (const headerValue of ["Bearer", "Bearer   ", "Bearer not-a-valid-token"]) {
    await assert.rejects(
      () =>
        resolveAuthContext(
          new NextRequest("http://localhost:3000/api/v1/driver/trips", {
            headers: { authorization: headerValue },
          }),
        ),
      (err: unknown) =>
        err instanceof UnauthorizedError && err.code === "INVALID_TOKEN",
    );
  }
});

test("refresh revokes session if driver becomes ineligible after login", async () => {
  const login = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Deactivate Device",
    platform: "android",
  });

  await prisma.driver.update({
    where: { id: fx.activeDriverId },
    data: { status: "SUSPENDED" },
  });

  try {
    await assert.rejects(
      () => rotateMobileSession({ refreshToken: login.refreshToken }),
      (err: unknown) => err instanceof ForbiddenError && err.statusCode === 403,
    );
  } finally {
    await prisma.driver.update({
      where: { id: fx.activeDriverId },
      data: { status: "ACTIVE" },
    });
  }

  const dbSession = await prisma.mobileAuthSession.findUnique({
    where: { id: login.session.id },
  });
  assert.ok(dbSession?.revokedAt);
  assert.equal(dbSession?.revokedReason, "ACCOUNT_OR_DRIVER_INELIGIBLE");
});

test("logout revokes only the targeted device session and leaves other devices active", async () => {
  const deviceA = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Device A",
    platform: "android",
  });
  const deviceB = await createMobileSessionForLogin({
    email: fx.activeDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Device B",
    platform: "ios",
  });

  // Logout Device A using an expired-but-validly-signed access token + valid refresh token
  const expiredA = mintMobileAccessToken({
    sessionId: deviceA.session.id,
    userId: fx.activeDriverUserId,
    organizationId: fx.activeOrgId,
    now: new Date(Date.now() - 30 * 60 * 1000),
    ttlSeconds: 60,
  });

  // Mismatched credentials must be rejected
  await assert.rejects(
    () =>
      revokeMobileSession({
        accessToken: deviceA.accessToken,
        refreshToken: deviceB.refreshToken,
      }),
    (err: unknown) => err instanceof UnauthorizedError,
  );

  const logoutRes = await revokeMobileSession({
    accessToken: expiredA.token,
    refreshToken: deviceA.refreshToken,
  });
  assert.equal(logoutRes.revoked, true);
  assert.equal(logoutRes.sessionId, deviceA.session.id);

  // Device A is revoked
  await assert.rejects(
    () => rotateMobileSession({ refreshToken: deviceA.refreshToken }),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "SESSION_REVOKED",
  );
  await assert.rejects(
    () =>
      resolveAuthContext(
        new NextRequest("http://localhost:3000/api/v1/driver/trips", {
          headers: { authorization: `Bearer ${deviceA.accessToken}` },
        }),
      ),
    (err: unknown) =>
      err instanceof UnauthorizedError && err.code === "SESSION_REVOKED",
  );

  // Device B stays valid
  const ctxB = await resolveAuthContext(
    new NextRequest("http://localhost:3000/api/v1/driver/trips", {
      headers: { authorization: `Bearer ${deviceB.accessToken}` },
    }),
  );
  assert.equal(ctxB.mobileSessionId, deviceB.session.id);
});

test("HTTP mobile auth routes return no-store headers and integrate with existing driver trips API", async () => {
  const loginRes = await loginRoute(
    new Request("http://localhost:3000/api/v1/mobile/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: fx.activeDriverEmail,
        password: TEST_PASSWORD,
        deviceName: "HTTP Route Device",
        platform: "android",
      }),
    }),
  );
  assert.equal(loginRes.status, 200);
  assert.match(loginRes.headers.get("cache-control") ?? "", /no-store/i);
  const loginJson = (await loginRes.json()) as {
    ok: boolean;
    data: { accessToken: string; refreshToken: string; user: { id: string } };
  };
  assert.equal(loginJson.ok, true);
  assert.equal(loginJson.data.user.id, fx.activeDriverUserId);

  // GET /api/v1/mobile/auth/me
  const meRes = await meRoute(
    new NextRequest("http://localhost:3000/api/v1/mobile/auth/me", {
      headers: { authorization: `Bearer ${loginJson.data.accessToken}` },
    }),
  );
  assert.equal(meRes.status, 200);
  assert.match(meRes.headers.get("cache-control") ?? "", /no-store/i);

  // Existing driver API accepts mobile Bearer token
  const tripsRes = await driverTripsRoute(
    new NextRequest("http://localhost:3000/api/v1/driver/trips", {
      headers: { authorization: `Bearer ${loginJson.data.accessToken}` },
    }),
  );
  assert.equal(tripsRes.status, 200);
  const tripsJson = (await tripsRes.json()) as { ok: boolean };
  assert.equal(tripsJson.ok, true);

  // Refresh via HTTP
  const refreshRes = await refreshRoute(
    new Request("http://localhost:3000/api/v1/mobile/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: loginJson.data.refreshToken }),
    }),
  );
  assert.equal(refreshRes.status, 200);
  assert.match(refreshRes.headers.get("cache-control") ?? "", /no-store/i);
  const refreshJson = (await refreshRes.json()) as {
    ok: boolean;
    data: { accessToken: string; refreshToken: string };
  };
  assert.equal(refreshJson.ok, true);

  // Logout via HTTP
  const logoutRes = await logoutRoute(
    new Request("http://localhost:3000/api/v1/mobile/auth/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authorization: `Bearer ${refreshJson.data.accessToken}`,
      },
      body: JSON.stringify({ refreshToken: refreshJson.data.refreshToken }),
    }),
  );
  assert.equal(logoutRes.status, 200);

  // Revoked token is rejected by existing driver API
  const revokedTripsRes = await driverTripsRoute(
    new NextRequest("http://localhost:3000/api/v1/driver/trips", {
      headers: { authorization: `Bearer ${refreshJson.data.accessToken}` },
    }),
  );
  assert.equal(revokedTripsRes.status, 401);
});

test("existing web credentials authentication remains compatible", async () => {
  // Valid non-driver web user still authenticates via NextAuth credentials helper
  const deptAuth = await authenticateCredentialsUser(
    fx.deptUserEmail,
    TEST_PASSWORD,
  );
  assert.ok(deptAuth);
  assert.equal(deptAuth.id, fx.deptUserId);
  assert.equal(deptAuth.role, "DEPARTMENT_USER");
  assert.equal(deptAuth.organizationId, fx.activeOrgId);

  // Valid driver also authenticates
  const driverAuth = await authenticateCredentialsUser(
    fx.activeDriverEmail,
    TEST_PASSWORD,
  );
  assert.ok(driverAuth);
  assert.equal(driverAuth.id, fx.activeDriverUserId);

  // Wrong password and inactive org stay rejected
  assert.equal(
    await authenticateCredentialsUser(fx.deptUserEmail, "wrong"),
    null,
  );
  assert.equal(
    await authenticateCredentialsUser(fx.inactiveOrgDriverEmail, TEST_PASSWORD),
    null,
  );
});

test("organization isolation: driver token from Org B cannot access Org A context", async () => {
  const orgBLogin = await createMobileSessionForLogin({
    email: fx.otherOrgDriverEmail,
    password: TEST_PASSWORD,
    deviceName: "Org B Device",
    platform: "android",
  });

  const ctxB = await resolveAuthContext(
    new NextRequest("http://localhost:3000/api/v1/driver/trips", {
      headers: { authorization: `Bearer ${orgBLogin.accessToken}` },
    }),
  );
  assert.equal(ctxB.organizationId, fx.otherOrgId);
  assert.notEqual(ctxB.organizationId, fx.activeOrgId);
  assert.equal(ctxB.driver?.organizationId, fx.otherOrgId);
});
