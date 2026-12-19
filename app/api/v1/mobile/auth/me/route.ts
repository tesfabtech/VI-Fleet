import { NextRequest } from "next/server";
import { resolveAuthContext, requireDriverRole } from "@/lib/driver-trip/auth-context";
import { UnauthorizedError } from "@/lib/driver-trip/types";
import { jsonNoStoreError, jsonNoStoreSuccess } from "@/lib/mobile-auth/http";
import { getMobileSessionMetadata } from "@/lib/mobile-auth/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);
    const driver = requireDriverRole(authContext);

    if (!authContext.mobileSessionId) {
      throw new UnauthorizedError(
        "A valid mobile session token is required.",
        "INVALID_TOKEN",
      );
    }

    const session = await getMobileSessionMetadata(authContext.mobileSessionId);
    if (!session || session.revokedAt !== null) {
      throw new UnauthorizedError(
        "Session has been revoked. Please sign in again.",
        "SESSION_REVOKED",
      );
    }

    return jsonNoStoreSuccess({
      session: {
        id: session.id,
        deviceName: session.deviceName,
        platform: session.platform,
        appVersion: session.appVersion,
        expiresAt: session.expiresAt.toISOString(),
        lastRefreshedAt: session.lastRefreshedAt
          ? session.lastRefreshedAt.toISOString()
          : null,
      },
      user: {
        id: authContext.userId,
        name: authContext.userName,
        email: authContext.userEmail,
        role: authContext.role,
      },
      organization: {
        id: authContext.organizationId,
        name: authContext.organizationName,
      },
      driver,
    });
  } catch (err) {
    return jsonNoStoreError(err);
  }
}
