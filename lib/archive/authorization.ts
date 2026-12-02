import "server-only";

import { prisma } from "@/lib/prisma";
import {
  ForbiddenError,
  getAuthorizationContext,
  PERMISSIONS,
  UnauthorizedError,
  type AuthorizationContext,
} from "@/lib/rbac";
import type { ArchiveActor, ArchiveCategory } from "./types";
import { ArchiveError } from "./types";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ARCHIVE_ACTION_PERMISSION_MAP = {
  view: PERMISSIONS.ORG_ARCHIVE_VIEW,
  restore: PERMISSIONS.ORG_ARCHIVE_RESTORE,
  delete: PERMISSIONS.ORG_ARCHIVE_DELETE,
} as const;

const SOFT_DELETE_PERMISSION_MAP: Record<ArchiveCategory, string> = {
  USER: PERMISSIONS.ORG_USERS_MANAGE,
  DEPARTMENT: PERMISSIONS.ORG_DEPARTMENTS_MANAGE,
  CUSTOM_ROLE: PERMISSIONS.ORG_ROLES_MANAGE,
};

async function resolveVerifiedActor(
  requiredPermission: string,
  providedContext?: AuthorizationContext | null,
): Promise<ArchiveActor> {
  const authContext =
    providedContext !== undefined
      ? providedContext
      : await getAuthorizationContext();

  if (!authContext?.userId) {
    throw new UnauthorizedError("Authentication required.");
  }

  if (authContext.isSystemAdministrator || !authContext.organizationId) {
    throw new ForbiddenError(
      "Archive operations require an active organization membership.",
    );
  }

  const organizationId = authContext.organizationId;

  // Enforce database-authoritative permission at organization-wide scope.
  authContext.requirePermission(requiredPermission, { organizationId });

  const organization = await prisma.organization.findFirst({
    where: {
      id: organizationId,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
    },
  });

  if (!organization) {
    throw new ArchiveError(
      "ORGANIZATION_INACTIVE",
      "Your organization is inactive. Archive operations are unavailable.",
    );
  }

  return {
    userId: authContext.userId,
    userName: authContext.userName,
    organizationId: organization.id,
    organizationName: organization.name,
    authContext,
  };
}

/**
 * Enforces RBAC authorization for Archive viewing, restoration, and permanent deletion.
 */
export async function requireArchiveAccess(
  action: keyof typeof ARCHIVE_ACTION_PERMISSION_MAP,
  providedContext?: AuthorizationContext | null,
): Promise<ArchiveActor> {
  return resolveVerifiedActor(
    ARCHIVE_ACTION_PERMISSION_MAP[action],
    providedContext,
  );
}

/**
 * Enforces RBAC authorization for soft-deleting an entity from its management view.
 */
export async function requireSoftDeleteAccess(
  category: ArchiveCategory,
  providedContext?: AuthorizationContext | null,
): Promise<ArchiveActor> {
  return resolveVerifiedActor(
    SOFT_DELETE_PERMISSION_MAP[category],
    providedContext,
  );
}
