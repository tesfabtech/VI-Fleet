import { createHmac, timingSafeEqual } from "node:crypto";

export const RESUBMIT_COOKIE_NAME = "vf_app_resubmit";
export const RESUBMIT_TTL_SECONDS = 30 * 60; // 30 minutes

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface ResubmitTokenPayload {
  applicationId: string;
  exp: number;
}

export function getResubmitSigningSecret(overrideSecret?: string): string {
  const secret =
    overrideSecret ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error(
      "Missing authentication signing secret (AUTH_SECRET / NEXTAUTH_SECRET) for resubmission tokens.",
    );
  }
  return secret;
}

function getOptionalResubmitSigningSecret(overrideSecret?: string): string | null {
  const secret =
    overrideSecret ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret || secret.trim().length < 16) {
    return null;
  }
  return secret;
}

export function signResubmitToken(
  applicationId: string,
  options?: { nowMs?: number; ttlSeconds?: number; secret?: string },
): string {
  if (!UUID_PATTERN.test(applicationId)) {
    throw new Error("Invalid applicationId for resubmission token.");
  }

  const secret = getResubmitSigningSecret(options?.secret);
  const nowMs = options?.nowMs ?? Date.now();
  const ttlSeconds = options?.ttlSeconds ?? RESUBMIT_TTL_SECONDS;
  const payload: ResubmitTokenPayload = {
    applicationId,
    exp: nowMs + ttlSeconds * 1000,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signature = createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}

export function verifyResubmitToken(
  rawToken: string | undefined | null,
  options?: { nowMs?: number; secret?: string },
): ResubmitTokenPayload | null {
  if (!rawToken || typeof rawToken !== "string") {
    return null;
  }

  const secret = getOptionalResubmitSigningSecret(options?.secret);
  if (!secret) {
    return null;
  }

  const parts = rawToken.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as unknown;

    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    const applicationId = record.applicationId;
    const exp = record.exp;

    if (typeof applicationId !== "string" || !UUID_PATTERN.test(applicationId)) {
      return null;
    }
    if (typeof exp !== "number" || !Number.isFinite(exp)) {
      return null;
    }

    const nowMs = options?.nowMs ?? Date.now();
    if (exp <= nowMs) {
      return null;
    }

    // Reject unexpectedly distant expiration timestamps
    if (exp - nowMs > RESUBMIT_TTL_SECONDS * 1000 + 60_000) {
      return null;
    }

    return { applicationId, exp };
  } catch {
    return null;
  }
}

export function getResubmitCookieOptions(maxAgeSeconds = RESUBMIT_TTL_SECONDS): {
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
