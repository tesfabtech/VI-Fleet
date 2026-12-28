import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";
import {
  UnauthorizedError,
  ForbiddenError,
  type AuthContext,
  type AuthenticatedDriverProfile,
} from "./types";
import { resolveAuthorizationContextForUser, PERMISSIONS } from "@/lib/rbac";
import {
  isMobileAccessToken,
  verifyMobileAccessTokenAndSession,
} from "@/lib/mobile-auth/service";

export async function resolveAuthContextForUserId(
  userId: string,
  options?: {
    expectedOrganizationId?: string;
    mobileSessionId?: string;
  },
): Promise<AuthContext> {
  // Resolve user, active organization, and driver profile from DB (never trust client payload)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          status: true,
          deletedAt: true,
        },
      },
      driver: {
        select: {
          id: true,
          userId: true,
          organizationId: true,
          firstName: true,
          lastName: true,
          phone: true,
          licenseNumber: true,
          status: true,
          preferredVehicleId: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!user || user.deletedAt !== null || user.status !== "ACTIVE") {
    throw new UnauthorizedError("Account is inactive or has been suspended.");
  }

  if (
    !user.organizationId ||
    !user.organization ||
    user.organization.deletedAt !== null ||
    user.organization.status !== "ACTIVE"
  ) {
    if (user.organization?.status === "SUSPENDED") {
      throw new ForbiddenError(
        "Your organization has been suspended. Please contact your platform administrator.",
        "ORGANIZATION_SUSPENDED",
      );
    }
    throw new ForbiddenError(
      "Your organization is inactive or not found.",
      "ORGANIZATION_INACTIVE",
    );
  }

  if (
    options?.expectedOrganizationId &&
    user.organizationId !== options.expectedOrganizationId
  ) {
    throw new UnauthorizedError(
      "Session organization mismatch. Please sign in again.",
      "SESSION_REVOKED",
    );
  }

  const rbacContext = await resolveAuthorizationContextForUser(user.id);
  const permissions = rbacContext?.effectivePermissions ?? new Set<string>();

  let driverProfile: AuthenticatedDriverProfile | null = null;
  if (user.role === "DRIVER" || permissions.has(PERMISSIONS.TRIPS_EXECUTE)) {
    if (
      user.driver &&
      user.driver.deletedAt === null &&
      user.driver.status === "ACTIVE" &&
      user.driver.organizationId === user.organizationId
    ) {
      driverProfile = {
        id: user.driver.id,
        userId: user.id,
        organizationId: user.organizationId,
        firstName: user.driver.firstName,
        lastName: user.driver.lastName,
        phone: user.driver.phone,
        licenseNumber: user.driver.licenseNumber,
        status: user.driver.status,
        preferredVehicleId: user.driver.preferredVehicleId,
      };
    }
  }

  const userName =
    [user.firstName, user.middleName, user.lastName].filter(Boolean).join(" ").trim() ||
    user.email ||
    "User";

  return {
    userId: user.id,
    userName,
    userEmail: user.email,
    role: user.role,
    organizationId: user.organizationId,
    organizationName: user.organization.name,
    driver: driverProfile,
    permissions,
    rbacContext,
    mobileSessionId: options?.mobileSessionId ?? null,
  };
}

export async function resolveAuthContext(
  req?: Request | NextRequest,
): Promise<AuthContext> {
  let userId: string | null = null;
  let expectedOrganizationId: string | undefined;
  let mobileSessionId: string | undefined;

  // 1. Check Authorization: Bearer header for mobile / API requests
  const authHeader = req?.headers?.get("authorization");
  if (authHeader && /^bearer(\s|$)/i.test(authHeader.trim())) {
    const rawToken = authHeader.trim().slice(6).trim();
    if (!rawToken) {
      throw new UnauthorizedError(
        "Missing authentication token.",
        "INVALID_TOKEN",
      );
    }

    // 1a. Native mobile access token (verified against HMAC signature + DB session)
    if (isMobileAccessToken(rawToken)) {
      const mobileSession = await verifyMobileAccessTokenAndSession(rawToken);
      userId = mobileSession.userId;
      expectedOrganizationId = mobileSession.organizationId;
      mobileSessionId = mobileSession.sessionId;
    } else {
      // 1b. Existing Auth.js / NextAuth Bearer token compatibility
      let decodedSub: string | null = null;
      try {
        const secret =
          process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "";
        if (secret && req && "cookies" in req) {
          const decoded = await getToken({
            req: req as NextRequest,
            secret,
          });
          if (decoded?.sub) {
            decodedSub = decoded.sub;
          }
        }
      } catch (err) {
        console.warn("Failed to decode Bearer token:", err);
      }

      if (!decodedSub) {
        throw new UnauthorizedError(
          "Session expired or invalid authentication token. Please sign in.",
          "INVALID_TOKEN",
        );
      }

      userId = decodedSub;
    }
  }

  // 2. Fall back to standard Auth.js session cookie (only when no Bearer header is sent)
  if (!userId) {
    const session = await auth();
    if (session?.user?.id) {
      userId = session.user.id;
    }
  }

  if (!userId) {
    throw new UnauthorizedError(
      "Session expired or invalid authentication token. Please sign in.",
    );
  }

  // 3. Resolve user, organization, RBAC, and driver profile from DB
  return resolveAuthContextForUserId(userId, {
    expectedOrganizationId,
    mobileSessionId,
  });
}

export { requireDriverRole, requireTransportManagerRole } from "./role-guards";
