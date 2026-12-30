import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "crypto";

import { authenticateCredentialsUser } from "@/auth";
import { resolveAuthContextForUserId } from "@/lib/driver-trip/auth-context";
import { requireDriverRole } from "@/lib/driver-trip/role-guards";
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
  type AuthContext,
  type AuthenticatedDriverProfile,
} from "@/lib/driver-trip/types";
import { prisma } from "@/lib/prisma";

// ============================================================
// CONSTANTS & TYPES
// ============================================================

export const MOBILE_ACCESS_TOKEN_PREFIX = "vf_mob_at_";
export const MOBILE_REFRESH_TOKEN_PREFIX = "vf_mob_rt_";

export const MOBILE_ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const MOBILE_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days absolute max
export const REFRESH_CONCURRENCY_GRACE_MS = 10 * 1000; // 10s non-destructive conflict window for immediate tip predecessor

const TOKEN_VERSION = 1;
const TOKEN_TYPE = "vf_mobile_access";
const CLOCK_SKEW_SECONDS = 30;
const REFRESH_CLOCK_SKEW_MS = 5 * 1000;
const LAST_USED_TOUCH_INTERVAL_MS = 60 * 1000;
const KEY_DERIVATION_LABEL = "vi-fleet:mobile-access-token:v1";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MobileAccessTokenPayload {
  v: number;
  typ: string;
  sid: string;
  sub: string;
  org: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface VerifiedMobileSession {
  sessionId: string;
  userId: string;
  organizationId: string;
  deviceName: string | null;
  platform: string | null;
  appVersion: string | null;
  expiresAt: Date;
  lastRefreshedAt: Date | null;
}

export interface SafeMobileAuthPayload {
  tokenType: "Bearer";
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  session: {
    id: string;
    deviceName: string | null;
    platform: string | null;
    appVersion: string | null;
    expiresAt: string;
    lastRefreshedAt: string | null;
  };
  user: {
    id: string;
    name: string;
    email: string | null;
    role: string;
  };
  organization: {
    id: string;
    name: string;
  };
  driver: AuthenticatedDriverProfile;
}

export interface MobileLoginInput {
  email: unknown;
  password: unknown;
  deviceName?: unknown;
  platform?: unknown;
  appVersion?: unknown;
  now?: Date;
}

export interface MobileRefreshInput {
  refreshToken: unknown;
  now?: Date;
}

export interface MobileLogoutInput {
  accessToken?: string | null;
  refreshToken?: string | null;
  now?: Date;
}

// ============================================================
// CRYPTO & TOKEN HELPERS
// ============================================================

function getSigningKey(): Buffer {
  const baseSecret =
    process.env.MOBILE_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET;

  if (!baseSecret || baseSecret.trim().length === 0) {
    throw new Error(
      "Missing authentication signing secret (MOBILE_AUTH_SECRET / AUTH_SECRET / NEXTAUTH_SECRET).",
    );
  }

  return createHmac("sha256", baseSecret)
    .update(KEY_DERIVATION_LABEL)
    .digest();
}

function signTokenSegment(encodedPayload: string): string {
  return createHmac("sha256", getSigningKey())
    .update(encodedPayload)
    .digest("base64url");
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function hashMobileRefreshToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function isMobileAccessToken(rawToken: string): boolean {
  return rawToken.startsWith(MOBILE_ACCESS_TOKEN_PREFIX);
}

export function generateMobileRefreshToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const secret = randomBytes(32).toString("base64url");
  const rawToken = `${MOBILE_REFRESH_TOKEN_PREFIX}${secret}`;
  return {
    rawToken,
    tokenHash: hashMobileRefreshToken(rawToken),
  };
}

export function mintMobileAccessToken(params: {
  sessionId: string;
  userId: string;
  organizationId: string;
  now?: Date;
  ttlSeconds?: number;
}): { token: string; expiresAt: Date } {
  const now = params.now ?? new Date();
  const ttlSeconds = params.ttlSeconds ?? MOBILE_ACCESS_TOKEN_TTL_SECONDS;
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + ttlSeconds;

  const payload: MobileAccessTokenPayload = {
    v: TOKEN_VERSION,
    typ: TOKEN_TYPE,
    sid: params.sessionId,
    sub: params.userId,
    org: params.organizationId,
    iat,
    exp,
    jti: randomUUID(),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signature = signTokenSegment(encodedPayload);

  return {
    token: `${MOBILE_ACCESS_TOKEN_PREFIX}${encodedPayload}.${signature}`,
    expiresAt: new Date(exp * 1000),
  };
}

type SignatureVerifyResult =
  | { ok: true; payload: MobileAccessTokenPayload }
  | { ok: false; code: "INVALID_TOKEN" | "ACCESS_TOKEN_EXPIRED"; payload?: MobileAccessTokenPayload };

export function verifyMobileAccessTokenSignature(
  rawToken: string,
  now: Date = new Date(),
  options: { allowExpired?: boolean } = {},
): SignatureVerifyResult {
  if (!rawToken || !rawToken.startsWith(MOBILE_ACCESS_TOKEN_PREFIX)) {
    return { ok: false, code: "INVALID_TOKEN" };
  }

  const body = rawToken.slice(MOBILE_ACCESS_TOKEN_PREFIX.length);
  const parts = body.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, code: "INVALID_TOKEN" };
  }

  const [encodedPayload, signature] = parts;
  const expectedSignature = signTokenSegment(encodedPayload);
  if (!safeEqualStrings(signature, expectedSignature)) {
    return { ok: false, code: "INVALID_TOKEN" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    );
  } catch {
    return { ok: false, code: "INVALID_TOKEN" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, code: "INVALID_TOKEN" };
  }

  const payload = parsed as Partial<MobileAccessTokenPayload>;
  if (
    payload.v !== TOKEN_VERSION ||
    payload.typ !== TOKEN_TYPE ||
    typeof payload.sid !== "string" ||
    !UUID_REGEX.test(payload.sid) ||
    typeof payload.sub !== "string" ||
    !UUID_REGEX.test(payload.sub) ||
    typeof payload.org !== "string" ||
    !UUID_REGEX.test(payload.org) ||
    typeof payload.jti !== "string" ||
    !UUID_REGEX.test(payload.jti) ||
    typeof payload.iat !== "number" ||
    !Number.isInteger(payload.iat) ||
    typeof payload.exp !== "number" ||
    !Number.isInteger(payload.exp) ||
    payload.exp <= payload.iat
  ) {
    return { ok: false, code: "INVALID_TOKEN" };
  }

  const nowSec = Math.floor(now.getTime() / 1000);
  if (payload.iat > nowSec + CLOCK_SKEW_SECONDS) {
    return { ok: false, code: "INVALID_TOKEN" };
  }

  const validPayload = payload as MobileAccessTokenPayload;
  if (validPayload.exp <= nowSec) {
    if (options.allowExpired) {
      return { ok: true, payload: validPayload };
    }
    return { ok: false, code: "ACCESS_TOKEN_EXPIRED", payload: validPayload };
  }

  return { ok: true, payload: validPayload };
}

function sanitizeOptionalMetadata(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function buildSafeAuthPayload(params: {
  authContext: AuthContext;
  driver: AuthenticatedDriverProfile;
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  session: {
    id: string;
    deviceName: string | null;
    platform: string | null;
    appVersion: string | null;
    expiresAt: Date;
    lastRefreshedAt: Date | null;
  };
}): SafeMobileAuthPayload {
  return {
    tokenType: "Bearer",
    accessToken: params.accessToken,
    accessTokenExpiresAt: params.accessTokenExpiresAt.toISOString(),
    refreshToken: params.refreshToken,
    refreshTokenExpiresAt: params.refreshTokenExpiresAt.toISOString(),
    session: {
      id: params.session.id,
      deviceName: params.session.deviceName,
      platform: params.session.platform,
      appVersion: params.session.appVersion,
      expiresAt: params.session.expiresAt.toISOString(),
      lastRefreshedAt: params.session.lastRefreshedAt
        ? params.session.lastRefreshedAt.toISOString()
        : null,
    },
    user: {
      id: params.authContext.userId,
      name: params.authContext.userName,
      email: params.authContext.userEmail,
      role: params.authContext.role,
    },
    organization: {
      id: params.authContext.organizationId,
      name: params.authContext.organizationName,
    },
    driver: params.driver,
  };
}

// ============================================================
// ACCESS TOKEN & SESSION VERIFICATION
// ============================================================

export async function verifyMobileAccessTokenAndSession(
  rawToken: string,
  now: Date = new Date(),
): Promise<VerifiedMobileSession> {
  const sigResult = verifyMobileAccessTokenSignature(rawToken, now);
  if (!sigResult.ok) {
    if (sigResult.code === "ACCESS_TOKEN_EXPIRED") {
      throw new UnauthorizedError(
        "Access token has expired.",
        "ACCESS_TOKEN_EXPIRED",
      );
    }
    throw new UnauthorizedError("Invalid authentication token.", "INVALID_TOKEN");
  }

  const { payload } = sigResult;

  const session = await prisma.mobileAuthSession.findUnique({
    where: { id: payload.sid },
    select: {
      id: true,
      userId: true,
      organizationId: true,
      deviceName: true,
      platform: true,
      appVersion: true,
      expiresAt: true,
      lastUsedAt: true,
      lastRefreshedAt: true,
      revokedAt: true,
    },
  });

  if (!session) {
    throw new UnauthorizedError("Session not found or expired.", "SESSION_REVOKED");
  }

  if (
    session.userId !== payload.sub ||
    session.organizationId !== payload.org
  ) {
    throw new UnauthorizedError("Invalid authentication token.", "INVALID_TOKEN");
  }

  if (session.revokedAt !== null) {
    throw new UnauthorizedError(
      "Session has been revoked. Please sign in again.",
      "SESSION_REVOKED",
    );
  }

  if (session.expiresAt <= now) {
    throw new UnauthorizedError(
      "Session has expired. Please sign in again.",
      "SESSION_EXPIRED",
    );
  }

  if (
    !session.lastUsedAt ||
    now.getTime() - session.lastUsedAt.getTime() >= LAST_USED_TOUCH_INTERVAL_MS
  ) {
    await prisma.mobileAuthSession.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
      },
      data: {
        lastUsedAt: now,
      },
    });
  }

  return {
    sessionId: session.id,
    userId: session.userId,
    organizationId: session.organizationId,
    deviceName: session.deviceName,
    platform: session.platform,
    appVersion: session.appVersion,
    expiresAt: session.expiresAt,
    lastRefreshedAt: session.lastRefreshedAt,
  };
}

export async function getMobileSessionMetadata(sessionId: string) {
  return prisma.mobileAuthSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      deviceName: true,
      platform: true,
      appVersion: true,
      expiresAt: true,
      lastRefreshedAt: true,
      revokedAt: true,
    },
  });
}

// ============================================================
// LOGIN
// ============================================================

export async function createMobileSessionForLogin(
  input: MobileLoginInput,
): Promise<SafeMobileAuthPayload> {
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (!email || !password) {
    throw new ValidationError("Email and password are required.", {
      fields: ["email", "password"],
    });
  }

  if (email.length > 255 || password.length > 256) {
    throw new ValidationError("Invalid email or password length.");
  }

  const authenticatedUser = await authenticateCredentialsUser(email, password);
  if (!authenticatedUser) {
    throw new UnauthorizedError(
      "Invalid email or password.",
      "INVALID_CREDENTIALS",
    );
  }

  // Reuse existing server-side org scoping, RBAC, and driver eligibility checks.
  const authContext = await resolveAuthContextForUserId(authenticatedUser.id);
  const driver = requireDriverRole(authContext);

  const now = input.now ?? new Date();
  const sessionExpiresAt = new Date(now.getTime() + MOBILE_SESSION_TTL_MS);
  const deviceName = sanitizeOptionalMetadata(input.deviceName, 150);
  const platform = sanitizeOptionalMetadata(input.platform, 32);
  const appVersion = sanitizeOptionalMetadata(input.appVersion, 50);

  const sessionId = randomUUID();
  const { rawToken: refreshToken, tokenHash } = generateMobileRefreshToken();

  const [session] = await prisma.$transaction([
    prisma.mobileAuthSession.create({
      data: {
        id: sessionId,
        organizationId: authContext.organizationId,
        userId: authContext.userId,
        deviceName,
        platform,
        appVersion,
        expiresAt: sessionExpiresAt,
        lastUsedAt: now,
      },
      select: {
        id: true,
        deviceName: true,
        platform: true,
        appVersion: true,
        expiresAt: true,
        lastRefreshedAt: true,
      },
    }),
    prisma.mobileRefreshToken.create({
      data: {
        organizationId: authContext.organizationId,
        sessionId,
        tokenHash,
        generation: 0,
        expiresAt: sessionExpiresAt,
      },
    }),
  ]);

  const { token: accessToken, expiresAt: accessTokenExpiresAt } =
    mintMobileAccessToken({
      sessionId: session.id,
      userId: authContext.userId,
      organizationId: authContext.organizationId,
      now,
    });

  return buildSafeAuthPayload({
    authContext,
    driver,
    accessToken,
    accessTokenExpiresAt,
    refreshToken,
    refreshTokenExpiresAt: sessionExpiresAt,
    session,
  });
}

// ============================================================
// REFRESH (WITH ROTATION & REUSE DETECTION)
// ============================================================

export async function revokeSessionInDb(
  sessionId: string,
  reason: string,
  now: Date = new Date(),
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Match lock ordering with rotateMobileSession to prevent refresh/logout races.
    await tx.$queryRaw`
      SELECT "id" FROM "mobile_auth_sessions"
      WHERE "id" = ${sessionId}::uuid
      FOR UPDATE
    `;

    await tx.mobileAuthSession.updateMany({
      where: {
        id: sessionId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
        revokedReason: reason,
      },
    });
    await tx.mobileRefreshToken.updateMany({
      where: {
        sessionId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });
  });
}

export async function rotateMobileSession(
  input: MobileRefreshInput,
): Promise<SafeMobileAuthPayload> {
  const rawRefreshToken =
    typeof input.refreshToken === "string" ? input.refreshToken.trim() : "";

  if (
    !rawRefreshToken ||
    !rawRefreshToken.startsWith(MOBILE_REFRESH_TOKEN_PREFIX) ||
    rawRefreshToken.length > 256
  ) {
    throw new UnauthorizedError(
      "Invalid refresh token.",
      "INVALID_REFRESH_TOKEN",
    );
  }

  const now = input.now ?? new Date();
  const tokenHash = hashMobileRefreshToken(rawRefreshToken);

  type TxResult =
    | {
        ok: true;
        session: {
          id: string;
          userId: string;
          organizationId: string;
          deviceName: string | null;
          platform: string | null;
          appVersion: string | null;
          expiresAt: Date;
          lastRefreshedAt: Date | null;
        };
        refreshToken: string;
        refreshTokenExpiresAt: Date;
      }
    | {
        ok: false;
        error: UnauthorizedError | ForbiddenError | ConflictError;
      };

  const txResult: TxResult = await prisma.$transaction(async (tx) => {
    // Look up sessionId first so we can serialize per-session operations with FOR UPDATE.
    const lookup = await tx.mobileRefreshToken.findUnique({
      where: { tokenHash },
      select: { sessionId: true },
    });

    if (!lookup) {
      return {
        ok: false,
        error: new UnauthorizedError(
          "Invalid refresh token.",
          "INVALID_REFRESH_TOKEN",
        ),
      };
    }

    await tx.$queryRaw`
      SELECT "id" FROM "mobile_auth_sessions"
      WHERE "id" = ${lookup.sessionId}::uuid
      FOR UPDATE
    `;

    // Re-read committed token, session, and direct successor under the session lock.
    const tokenRecord = await tx.mobileRefreshToken.findUnique({
      where: { tokenHash },
      include: {
        session: {
          select: {
            id: true,
            userId: true,
            organizationId: true,
            deviceName: true,
            platform: true,
            appVersion: true,
            expiresAt: true,
            revokedAt: true,
            revokedReason: true,
            organization: {
              select: {
                status: true,
                deletedAt: true,
              },
            },
          },
        },
        replacedByToken: {
          select: {
            id: true,
            usedAt: true,
            revokedAt: true,
            replacedByTokenId: true,
          },
        },
      },
    });

    if (!tokenRecord) {
      return {
        ok: false,
        error: new UnauthorizedError(
          "Invalid refresh token.",
          "INVALID_REFRESH_TOKEN",
        ),
      };
    }

    const { session } = tokenRecord;

    if (session.revokedAt !== null) {
      return {
        ok: false,
        error: new UnauthorizedError(
          "Session has been revoked. Please sign in again.",
          "SESSION_REVOKED",
        ),
      };
    }

    if (session.expiresAt <= now) {
      await tx.mobileAuthSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: "SESSION_EXPIRED" },
      });
      await tx.mobileRefreshToken.updateMany({
        where: { sessionId: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return {
        ok: false,
        error: new UnauthorizedError(
          "Session has expired. Please sign in again.",
          "SESSION_EXPIRED",
        ),
      };
    }

    // Check consumed/rotated/revoked refresh token.
    if (
      tokenRecord.usedAt !== null ||
      tokenRecord.revokedAt !== null ||
      tokenRecord.replacedByTokenId !== null
    ) {
      // Narrow concurrency guard: if the immediate predecessor was rotated within the
      // short grace window AND its direct successor is still active/unused, reject with
      // 409 REFRESH_CONFLICT without revoking the winning legitimate session or re-issuing tokens.
      const successor = tokenRecord.replacedByToken;
      const elapsedMs = tokenRecord.usedAt
        ? now.getTime() - tokenRecord.usedAt.getTime()
        : Number.POSITIVE_INFINITY;
      const isImmediateActiveTipPredecessor =
        tokenRecord.usedAt !== null &&
        successor !== null &&
        successor.usedAt === null &&
        successor.revokedAt === null &&
        successor.replacedByTokenId === null &&
        elapsedMs >= -REFRESH_CLOCK_SKEW_MS &&
        elapsedMs <= REFRESH_CONCURRENCY_GRACE_MS;

      if (isImmediateActiveTipPredecessor) {
        return {
          ok: false,
          error: new ConflictError(
            "Session token was just refreshed. Please retry with the latest token.",
            "REFRESH_CONFLICT",
          ),
        };
      }

      // Genuine replay (after grace window, non-tip ancestor, or revoked without active successor).
      await tx.mobileAuthSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: "REFRESH_TOKEN_REUSE" },
      });
      await tx.mobileRefreshToken.updateMany({
        where: { sessionId: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return {
        ok: false,
        error: new UnauthorizedError(
          "Refresh token reuse detected. Session has been revoked.",
          "REFRESH_TOKEN_REUSE",
        ),
      };
    }

    if (tokenRecord.expiresAt <= now) {
      await tx.mobileAuthSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: "REFRESH_TOKEN_EXPIRED" },
      });
      await tx.mobileRefreshToken.updateMany({
        where: { sessionId: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return {
        ok: false,
        error: new UnauthorizedError(
          "Refresh token has expired. Please sign in again.",
          "REFRESH_TOKEN_EXPIRED",
        ),
      };
    }

    // Block refresh and revoke session immediately when organization is restricted
    // before minting any successor refresh token.
    if (
      !session.organization ||
      session.organization.deletedAt !== null ||
      session.organization.status !== "ACTIVE"
    ) {
      await tx.mobileAuthSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: "ORGANIZATION_RESTRICTED" },
      });
      await tx.mobileRefreshToken.updateMany({
        where: { sessionId: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (session.organization?.status === "SUSPENDED") {
        return {
          ok: false,
          error: new ForbiddenError(
            "Your organization has been suspended. Please contact your platform administrator.",
            "ORGANIZATION_SUSPENDED",
          ),
        };
      }
      return {
        ok: false,
        error: new ForbiddenError(
          "Your organization is inactive or not found.",
          "ORGANIZATION_INACTIVE",
        ),
      };
    }

    // Consume current token and create its linear successor under the session lock.
    const { rawToken: nextRefreshToken, tokenHash: nextTokenHash } =
      generateMobileRefreshToken();

    const nextToken = await tx.mobileRefreshToken.create({
      data: {
        organizationId: session.organizationId,
        sessionId: session.id,
        tokenHash: nextTokenHash,
        generation: tokenRecord.generation + 1,
        // Keep the session's fixed absolute expiry so refreshes cannot extend indefinitely.
        expiresAt: session.expiresAt,
      },
      select: { id: true, expiresAt: true },
    });

    await tx.mobileRefreshToken.update({
      where: { id: tokenRecord.id },
      data: {
        usedAt: now,
        revokedAt: now,
        replacedByTokenId: nextToken.id,
      },
    });

    const updatedSession = await tx.mobileAuthSession.update({
      where: { id: session.id },
      data: {
        lastUsedAt: now,
        lastRefreshedAt: now,
      },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        deviceName: true,
        platform: true,
        appVersion: true,
        expiresAt: true,
        lastRefreshedAt: true,
      },
    });

    return {
      ok: true,
      session: updatedSession,
      refreshToken: nextRefreshToken,
      refreshTokenExpiresAt: nextToken.expiresAt,
    };
  });

  // Throw outside the transaction so any reuse/expiry revocation stays committed.
  if (!txResult.ok) {
    throw txResult.error;
  }

  let authContext: AuthContext;
  let driver: AuthenticatedDriverProfile;
  try {
    authContext = await resolveAuthContextForUserId(txResult.session.userId);
    if (authContext.organizationId !== txResult.session.organizationId) {
      throw new ForbiddenError("Organization membership has changed. Please sign in again.");
    }
    driver = requireDriverRole(authContext);
  } catch (err) {
    await revokeSessionInDb(
      txResult.session.id,
      "ACCOUNT_OR_DRIVER_INELIGIBLE",
      now,
    );
    throw err;
  }

  const { token: accessToken, expiresAt: accessTokenExpiresAt } =
    mintMobileAccessToken({
      sessionId: txResult.session.id,
      userId: authContext.userId,
      organizationId: authContext.organizationId,
      now,
    });

  return buildSafeAuthPayload({
    authContext,
    driver,
    accessToken,
    accessTokenExpiresAt,
    refreshToken: txResult.refreshToken,
    refreshTokenExpiresAt: txResult.refreshTokenExpiresAt,
    session: txResult.session,
  });
}

// ============================================================
// LOGOUT
// ============================================================

export async function revokeMobileSession(
  input: MobileLogoutInput,
): Promise<{ revoked: true; sessionId: string }> {
  const now = input.now ?? new Date();
  const refreshToken =
    typeof input.refreshToken === "string" ? input.refreshToken.trim() : "";
  const accessToken =
    typeof input.accessToken === "string" ? input.accessToken.trim() : "";

  let sessionIdFromRefresh: string | null = null;
  let sessionIdFromAccess: string | null = null;

  if (refreshToken) {
    if (!refreshToken.startsWith(MOBILE_REFRESH_TOKEN_PREFIX)) {
      throw new UnauthorizedError("Invalid refresh token.", "INVALID_REFRESH_TOKEN");
    }
    const tokenRecord = await prisma.mobileRefreshToken.findUnique({
      where: { tokenHash: hashMobileRefreshToken(refreshToken) },
      select: { sessionId: true },
    });
    if (tokenRecord) {
      sessionIdFromRefresh = tokenRecord.sessionId;
    }
  }

  if (accessToken) {
    const sigResult = verifyMobileAccessTokenSignature(accessToken, now, {
      allowExpired: true,
    });
    if (!sigResult.ok) {
      // Only fail if no valid refresh token matched either.
      if (!sessionIdFromRefresh) {
        throw new UnauthorizedError("Invalid authentication token.", "INVALID_TOKEN");
      }
    } else {
      const session = await prisma.mobileAuthSession.findUnique({
        where: { id: sigResult.payload.sid },
        select: { id: true, userId: true, organizationId: true },
      });
      if (
        session &&
        session.userId === sigResult.payload.sub &&
        session.organizationId === sigResult.payload.org
      ) {
        sessionIdFromAccess = session.id;
      }
    }
  }

  if (
    sessionIdFromRefresh &&
    sessionIdFromAccess &&
    sessionIdFromRefresh !== sessionIdFromAccess
  ) {
    throw new UnauthorizedError(
      "Provided credentials do not match the same session.",
      "INVALID_TOKEN",
    );
  }

  const targetSessionId = sessionIdFromRefresh ?? sessionIdFromAccess;
  if (!targetSessionId) {
    throw new UnauthorizedError(
      "Valid mobile session credentials are required to sign out.",
      "UNAUTHORIZED",
    );
  }

  await revokeSessionInDb(targetSessionId, "LOGOUT", now);
  try {
    await prisma.pushDeviceRegistration.updateMany({
      where: {
        mobileSessionId: targetSessionId,
        isActive: true,
      },
      data: {
        isActive: false,
        deactivatedAt: now,
        deactivationReason: "SESSION_REVOKED",
      },
    });
  } catch {
    // Push cleanup must never break mobile session logout.
  }
  return { revoked: true, sessionId: targetSessionId };
}
