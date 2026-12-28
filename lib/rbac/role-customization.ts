import "server-only";

import { randomUUID } from "node:crypto";
import { PermissionOverrideAction, RolePermissionAuditAction } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "./authorization";
import { BUILT_IN_ROLES, isPlatformOnlyPermission, PERMISSIONS } from "./permissions";
import {
  CANONICAL_BUILT_IN_ROLE_DEFAULTS,
  classifyBuiltInPermissionDisplayState,
  getProtectedPermissionReason,
  isInactivePermission,
  isPermissionEligibleForBuiltInRole,
  isPermissionProtectedForBuiltInRole,
  type BuiltInPermissionDisplayState,
} from "./role-policy";
export {
  classifyBuiltInPermissionDisplayState,
  type BuiltInPermissionDisplayState,
};
import {
  acquireOrganizationRbacLock,
  assertOrganizationContinuityAfterMutation,
} from "./security-guards";
import {
  ForbiddenError,
  type AuthorizationContext,
  type BuiltInRoleSlug,
} from "./types";

export interface BuiltInPermissionItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string;
  state: BuiltInPermissionDisplayState;
  isCanonicalDefault: boolean;
  isEffective: boolean;
  isProtected: boolean;
  isEligible: boolean;
  isInactive: boolean;
  overrideAction: PermissionOverrideAction | null;
  protectedReason: string | null;
}

export interface BuiltInRoleAuditEntry {
  id: string;
  actorId: string | null;
  actorName: string;
  permissionCode: string;
  action: RolePermissionAuditAction;
  previousEffective: boolean;
  newEffective: boolean;
  batchId: string | null;
  createdAt: Date;
}

export interface BuiltInRoleCustomizationView {
  roleId: string;
  roleSlug: BuiltInRoleSlug;
  roleName: string;
  permissions: BuiltInPermissionItem[];
  groupedByCategory: Array<{
    category: string;
    permissions: BuiltInPermissionItem[];
  }>;
  summary: {
    canonicalDefaultCount: number;
    effectiveCount: number;
    protectedCount: number;
    explicitlyGrantedCount: number;
    explicitlyRevokedCount: number;
    availableToGrantCount: number;
    hasOverrides: boolean;
  };
  recentAuditEvents: BuiltInRoleAuditEntry[];
}

export interface RoleCustomizationMutationResult {
  roleId: string;
  roleSlug: BuiltInRoleSlug;
  changed: boolean;
  changedCount: number;
  batchId: string | null;
}

function isBuiltInRoleSlug(slug: string): slug is BuiltInRoleSlug {
  return (Object.values(BUILT_IN_ROLES) as string[]).includes(slug);
}

async function resolveAndAuthorizeManagerContext(
  organizationId: string,
  suppliedContext?: AuthorizationContext,
): Promise<AuthorizationContext> {
  const authContext =
    suppliedContext ?? (await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE));

  if (!authContext.organizationId && !authContext.isSystemAdministrator) {
    throw new ForbiddenError("Organization context is inactive.");
  }

  if (
    !authContext.isSystemAdministrator &&
    authContext.organizationId !== organizationId
  ) {
    throw new ForbiddenError("Cross-organization role customization is denied.");
  }

  if (
    !authContext.isSystemAdministrator &&
    !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
      organizationId,
    })
  ) {
    throw new ForbiddenError(
      "Organization-wide org:roles:manage permission is required.",
    );
  }

  return authContext;
}

/**
 * Loads the complete customization view for a built-in organization role,
 * combining canonical defaults, explicit overrides, effective RolePermission rows,
 * and recent append-only audit events.
 */
export async function getBuiltInRoleCustomizationView(
  organizationId: string,
  roleId: string,
): Promise<BuiltInRoleCustomizationView | null> {
  const role = await prisma.organizationRole.findFirst({
    where: {
      id: roleId,
      organizationId,
      roleType: "BUILT_IN",
      deletedAt: null,
    },
    select: {
      id: true,
      slug: true,
      name: true,
    },
  });

  if (!role || !isBuiltInRoleSlug(role.slug)) {
    return null;
  }

  const roleSlug = role.slug;
  const canonicalSet = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS[roleSlug]);

  const [catalogPermissions, effectiveRows, overrides, auditRows] =
    await Promise.all([
      prisma.permission.findMany({
        where: { isPlatformOnly: false },
        orderBy: [{ category: "asc" }, { code: "asc" }],
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          category: true,
        },
      }),
      prisma.rolePermission.findMany({
        where: { organizationId, roleId },
        select: { permissionId: true },
      }),
      prisma.rolePermissionOverride.findMany({
        where: { organizationId, roleId },
        select: { permissionId: true, action: true },
      }),
      prisma.rolePermissionAuditEvent.findMany({
        where: { organizationId, roleId },
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          actor: {
            select: {
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      }),
    ]);

  const effectiveSet = new Set(effectiveRows.map((r) => r.permissionId));
  const overrideMap = new Map<string, PermissionOverrideAction>(
    overrides.map((o) => [o.permissionId, o.action]),
  );

  const permissions: BuiltInPermissionItem[] = catalogPermissions.map((perm) => {
    const isCanonicalDefault = canonicalSet.has(perm.code);
    const overrideAction = overrideMap.get(perm.id) ?? null;
    const classified = classifyBuiltInPermissionDisplayState({
      roleSlug,
      permissionCode: perm.code,
      isCanonicalDefault,
      overrideAction,
    });
    const isEffective = effectiveSet.has(perm.id);

    return {
      id: perm.id,
      code: perm.code,
      name: perm.name,
      description: perm.description,
      category: perm.category,
      state: classified.state,
      isCanonicalDefault,
      isEffective,
      isProtected: classified.isProtected,
      isEligible: classified.isEligible,
      isInactive: isInactivePermission(perm.code),
      overrideAction,
      protectedReason: classified.protectedReason,
    };
  });

  const categoryMap = new Map<string, BuiltInPermissionItem[]>();
  for (const item of permissions) {
    const existing = categoryMap.get(item.category);
    if (existing) {
      existing.push(item);
    } else {
      categoryMap.set(item.category, [item]);
    }
  }

  const groupedByCategory = Array.from(categoryMap.entries()).map(
    ([category, items]) => ({ category, permissions: items }),
  );

  const summary = {
    canonicalDefaultCount: canonicalSet.size,
    effectiveCount: effectiveSet.size,
    protectedCount: permissions.filter((p) => p.state === "PROTECTED").length,
    explicitlyGrantedCount: permissions.filter(
      (p) => p.state === "EXPLICITLY_GRANTED",
    ).length,
    explicitlyRevokedCount: permissions.filter(
      (p) => p.state === "EXPLICITLY_REVOKED",
    ).length,
    availableToGrantCount: permissions.filter(
      (p) => p.state === "AVAILABLE_TO_GRANT",
    ).length,
    hasOverrides: overrides.length > 0,
  };

  const recentAuditEvents: BuiltInRoleAuditEntry[] = auditRows.map((evt) => ({
    id: evt.id,
    actorId: evt.actorId,
    actorName: evt.actor
      ? [evt.actor.firstName, evt.actor.lastName].filter(Boolean).join(" ") ||
        evt.actor.email ||
        "Administrator"
      : "System",
    permissionCode: evt.permissionCode,
    action: evt.action,
    previousEffective: evt.previousEffective,
    newEffective: evt.newEffective,
    batchId: evt.batchId,
    createdAt: evt.createdAt,
  }));

  return {
    roleId: role.id,
    roleSlug,
    roleName: role.name,
    permissions,
    groupedByCategory,
    summary,
    recentAuditEvents,
  };
}

/**
 * Grants an eligible customizable permission to a built-in role.
 *
 * - If the permission is a canonical default that was previously revoked, removes the REVOKE override.
 * - If the permission is a non-default eligible permission, creates/upserts a GRANT override.
 * - Synchronizes `role_permissions` via the trusted SECURITY DEFINER function.
 * - Writes an append-only audit event and enforces continuity safeguards in the same transaction.
 */
export async function grantBuiltInRolePermission(
  organizationId: string,
  roleId: string,
  permissionCode: string,
  suppliedContext?: AuthorizationContext,
): Promise<RoleCustomizationMutationResult> {
  const authContext = await resolveAndAuthorizeManagerContext(
    organizationId,
    suppliedContext,
  );

  if (isPlatformOnlyPermission(permissionCode)) {
    throw new ForbiddenError(
      "Platform-only permissions can never be assigned to organization roles.",
    );
  }

  return prisma.$transaction(async (tx) => {
    await acquireOrganizationRbacLock(tx, organizationId);

    const role = await tx.organizationRole.findFirst({
      where: {
        id: roleId,
        organizationId,
        roleType: "BUILT_IN",
        deletedAt: null,
      },
      select: { id: true, slug: true },
    });

    if (!role || !isBuiltInRoleSlug(role.slug)) {
      throw new Error("Built-in role not found in this organization.");
    }

    const roleSlug = role.slug;

    if (isPermissionProtectedForBuiltInRole(roleSlug, permissionCode)) {
      throw new ForbiddenError(
        getProtectedPermissionReason(roleSlug, permissionCode) ??
          "Protected permissions cannot be modified on this built-in role.",
      );
    }

    if (!isPermissionEligibleForBuiltInRole(roleSlug, permissionCode)) {
      throw new ForbiddenError(
        `Permission "${permissionCode}" is not eligible for customization on built-in role "${roleSlug}".`,
      );
    }

    const permission = await tx.permission.findUnique({
      where: { code: permissionCode },
      select: { id: true, code: true, isPlatformOnly: true },
    });

    if (!permission || permission.isPlatformOnly) {
      throw new ForbiddenError(
        `Permission "${permissionCode}" is invalid or platform-only.`,
      );
    }

    const isCanonicalDefault =
      CANONICAL_BUILT_IN_ROLE_DEFAULTS[roleSlug].includes(
        permission.code as (typeof CANONICAL_BUILT_IN_ROLE_DEFAULTS)[BuiltInRoleSlug][number],
      );

    const existingEffective = await tx.rolePermission.findUnique({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId: permission.id,
        },
      },
      select: { id: true },
    });
    const previousEffective = Boolean(existingEffective);

    if (isCanonicalDefault) {
      await tx.rolePermissionOverride.deleteMany({
        where: {
          organizationId,
          roleId: role.id,
          permissionId: permission.id,
        },
      });
    } else {
      await tx.rolePermissionOverride.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        create: {
          organizationId,
          roleId: role.id,
          permissionId: permission.id,
          action: PermissionOverrideAction.GRANT,
        },
        update: {
          action: PermissionOverrideAction.GRANT,
        },
      });
    }

    await tx.$executeRaw`SELECT sync_built_in_role_effective_permissions(${organizationId}::uuid, ${role.id}::uuid)`;

    const changed = !previousEffective;
    if (changed) {
      await tx.rolePermissionAuditEvent.create({
        data: {
          organizationId,
          actorId: authContext.userId,
          roleId: role.id,
          roleSlug,
          permissionId: permission.id,
          permissionCode: permission.code,
          action: RolePermissionAuditAction.GRANT,
          previousEffective,
          newEffective: true,
        },
      });
    }

    await assertOrganizationContinuityAfterMutation(tx, organizationId);

    return {
      roleId: role.id,
      roleSlug,
      changed,
      changedCount: changed ? 1 : 0,
      batchId: null,
    };
  });
}

/**
 * Revokes an eligible customizable permission from a built-in role.
 *
 * - Rejects protected permissions and non-eligible permissions.
 * - If the permission is a canonical default, creates/upserts a REVOKE override.
 * - If the permission is a non-default customizable permission, deletes any GRANT override.
 * - Synchronizes `role_permissions` via the trusted SECURITY DEFINER function.
 * - Writes an append-only audit event and enforces continuity safeguards in the same transaction.
 */
export async function revokeBuiltInRolePermission(
  organizationId: string,
  roleId: string,
  permissionCode: string,
  suppliedContext?: AuthorizationContext,
): Promise<RoleCustomizationMutationResult> {
  const authContext = await resolveAndAuthorizeManagerContext(
    organizationId,
    suppliedContext,
  );

  if (isPlatformOnlyPermission(permissionCode)) {
    throw new ForbiddenError(
      "Platform-only permissions cannot be managed on organization roles.",
    );
  }

  return prisma.$transaction(async (tx) => {
    await acquireOrganizationRbacLock(tx, organizationId);

    const role = await tx.organizationRole.findFirst({
      where: {
        id: roleId,
        organizationId,
        roleType: "BUILT_IN",
        deletedAt: null,
      },
      select: { id: true, slug: true },
    });

    if (!role || !isBuiltInRoleSlug(role.slug)) {
      throw new Error("Built-in role not found in this organization.");
    }

    const roleSlug = role.slug;

    if (isPermissionProtectedForBuiltInRole(roleSlug, permissionCode)) {
      throw new ForbiddenError(
        getProtectedPermissionReason(roleSlug, permissionCode) ??
          "Protected permissions cannot be revoked on this built-in role.",
      );
    }

    if (!isPermissionEligibleForBuiltInRole(roleSlug, permissionCode)) {
      throw new ForbiddenError(
        `Permission "${permissionCode}" is not eligible for customization on built-in role "${roleSlug}".`,
      );
    }

    const permission = await tx.permission.findUnique({
      where: { code: permissionCode },
      select: { id: true, code: true, isPlatformOnly: true },
    });

    if (!permission || permission.isPlatformOnly) {
      throw new ForbiddenError(
        `Permission "${permissionCode}" is invalid or platform-only.`,
      );
    }

    const isCanonicalDefault =
      CANONICAL_BUILT_IN_ROLE_DEFAULTS[roleSlug].includes(
        permission.code as (typeof CANONICAL_BUILT_IN_ROLE_DEFAULTS)[BuiltInRoleSlug][number],
      );

    const existingEffective = await tx.rolePermission.findUnique({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId: permission.id,
        },
      },
      select: { id: true },
    });
    const previousEffective = Boolean(existingEffective);

    if (isCanonicalDefault) {
      await tx.rolePermissionOverride.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        create: {
          organizationId,
          roleId: role.id,
          permissionId: permission.id,
          action: PermissionOverrideAction.REVOKE,
        },
        update: {
          action: PermissionOverrideAction.REVOKE,
        },
      });
    } else {
      await tx.rolePermissionOverride.deleteMany({
        where: {
          organizationId,
          roleId: role.id,
          permissionId: permission.id,
        },
      });
    }

    await tx.$executeRaw`SELECT sync_built_in_role_effective_permissions(${organizationId}::uuid, ${role.id}::uuid)`;

    const changed = previousEffective;
    if (changed) {
      await tx.rolePermissionAuditEvent.create({
        data: {
          organizationId,
          actorId: authContext.userId,
          roleId: role.id,
          roleSlug,
          permissionId: permission.id,
          permissionCode: permission.code,
          action: RolePermissionAuditAction.REVOKE,
          previousEffective,
          newEffective: false,
        },
      });
    }

    await assertOrganizationContinuityAfterMutation(tx, organizationId);

    return {
      roleId: role.id,
      roleSlug,
      changed,
      changedCount: changed ? 1 : 0,
      batchId: null,
    };
  });
}

/**
 * Restores an individual built-in role to its exact canonical VI-Fleet default
 * permissions by deleting all overrides for that role and synchronizing effective rows.
 * Writes one append-only RESTORE_DEFAULT audit event per changed permission sharing a batchId.
 */
export async function restoreBuiltInRoleDefaults(
  organizationId: string,
  roleId: string,
  suppliedContext?: AuthorizationContext,
): Promise<RoleCustomizationMutationResult> {
  const authContext = await resolveAndAuthorizeManagerContext(
    organizationId,
    suppliedContext,
  );

  return prisma.$transaction(async (tx) => {
    await acquireOrganizationRbacLock(tx, organizationId);

    const role = await tx.organizationRole.findFirst({
      where: {
        id: roleId,
        organizationId,
        roleType: "BUILT_IN",
        deletedAt: null,
      },
      select: { id: true, slug: true },
    });

    if (!role || !isBuiltInRoleSlug(role.slug)) {
      throw new Error("Built-in role not found in this organization.");
    }

    const roleSlug = role.slug;
    const canonicalSet = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS[roleSlug]);

    const [beforeEffectiveRows, catalogPermissions] = await Promise.all([
      tx.rolePermission.findMany({
        where: { organizationId, roleId: role.id },
        select: { permissionId: true },
      }),
      tx.permission.findMany({
        where: { isPlatformOnly: false },
        select: { id: true, code: true },
      }),
    ]);

    const beforeSet = new Set(beforeEffectiveRows.map((r) => r.permissionId));

    await tx.rolePermissionOverride.deleteMany({
      where: { organizationId, roleId: role.id },
    });

    await tx.$executeRaw`SELECT sync_built_in_role_effective_permissions(${organizationId}::uuid, ${role.id}::uuid)`;

    const afterEffectiveRows = await tx.rolePermission.findMany({
      where: { organizationId, roleId: role.id },
      select: { permissionId: true },
    });
    const afterSet = new Set(afterEffectiveRows.map((r) => r.permissionId));

    const batchId = randomUUID();
    const auditPayloads = [];

    for (const perm of catalogPermissions) {
      const previousEffective = beforeSet.has(perm.id);
      const newEffective = afterSet.has(perm.id);
      if (previousEffective !== newEffective) {
        auditPayloads.push({
          organizationId,
          actorId: authContext.userId,
          roleId: role.id,
          roleSlug,
          permissionId: perm.id,
          permissionCode: perm.code,
          action: RolePermissionAuditAction.RESTORE_DEFAULT,
          previousEffective,
          newEffective,
          batchId,
          metadata: {
            isCanonicalDefault: canonicalSet.has(perm.code),
          },
        });
      }
    }

    if (auditPayloads.length > 0) {
      await tx.rolePermissionAuditEvent.createMany({
        data: auditPayloads,
      });
    }

    await assertOrganizationContinuityAfterMutation(tx, organizationId);

    return {
      roleId: role.id,
      roleSlug,
      changed: auditPayloads.length > 0,
      changedCount: auditPayloads.length,
      batchId: auditPayloads.length > 0 ? batchId : null,
    };
  });
}
