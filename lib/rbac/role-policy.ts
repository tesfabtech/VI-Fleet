import {
  isPlatformOnlyPermission,
  PERMISSIONS,
} from "./permissions";
import type {
  BuiltInRoleSlug,
  OrganizationPermissionCode,
  PermissionCode,
} from "./types";

/**
 * Global permission policy classification established for Issue #81.
 */
export type GlobalPermissionPolicy =
  | "PLATFORM_PROTECTED"
  | "SYSTEM_PROTECTED"
  | "ORGANIZATION_CUSTOMIZABLE";

/**
 * Classification of relationships between permissions.
 */
export type PermissionDependencyKind =
  | "AUTHORIZATION_DEPENDENCY"
  | "NAVIGATION_DEPENDENCY"
  | "USABILITY_RECOMMENDATION";

export interface PermissionDependencyRule {
  readonly kind: PermissionDependencyKind;
  readonly permissions: readonly OrganizationPermissionCode[];
  readonly description: string;
}

/**
 * Authoritative Phase 5 canonical default permission sets for all six built-in roles.
 *
 * Verified counts:
 * - org-admin:              27 (5 protected, 22 customizable)
 * - vice-org-admin:         22 (3 protected, 19 customizable default + 3 default-off customizable)
 * - transport-manager:      42 (16 protected, 26 customizable)
 * - vice-transport-manager: 42 (12 protected, 30 customizable)
 * - department-user:         3 (3 protected, 0 customizable)
 * - driver:                  9 (2 protected, 7 customizable)
 * Total default assignments: 145 (41 protected, 104 customizable default, 52 unique org permissions).
 * Total customizable policy pairs (including 3 default-off for vice-org-admin): 107.
 *
 * Excluded from all six built-in baselines:
 * - energy:view, energy:record, energy:request, energy:approve
 * - requests:delete
 * - platform:organizations:manage, platform:users:manage
 */
const ORG_ADMIN_CANONICAL_DEFAULTS: readonly OrganizationPermissionCode[] = [
  // Protected (5)
  PERMISSIONS.ORG_VIEW,
  PERMISSIONS.ORG_UPDATE,
  PERMISSIONS.ORG_ROLES_MANAGE,
  PERMISSIONS.ORG_ROLES_ASSIGN,
  PERMISSIONS.ORG_USERS_MANAGE,
  // Customizable (22)
  PERMISSIONS.ORG_DEPARTMENTS_MANAGE,
  PERMISSIONS.ORG_ARCHIVE_VIEW,
  PERMISSIONS.ORG_ARCHIVE_RESTORE,
  PERMISSIONS.ORG_ARCHIVE_DELETE,
  PERMISSIONS.VEHICLES_VIEW,
  PERMISSIONS.DRIVERS_VIEW,
  PERMISSIONS.REQUESTS_VIEW,
  PERMISSIONS.REQUESTS_APPROVE,
  PERMISSIONS.REQUESTS_REJECT,
  PERMISSIONS.TRIPS_VIEW,
  PERMISSIONS.MAINTENANCE_VIEW,
  PERMISSIONS.FUEL_REQUEST_VIEW,
  PERMISSIONS.FUEL_REQUEST_APPROVE,
  PERMISSIONS.FUEL_REQUEST_REJECT,
  PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
  PERMISSIONS.FUEL_PRICE_VIEW,
  PERMISSIONS.MAINTENANCE_REQUEST_VIEW,
  PERMISSIONS.MAINTENANCE_REQUEST_APPROVE,
  PERMISSIONS.MAINTENANCE_REQUEST_REJECT,
  PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW,
  PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW,
  PERMISSIONS.GPS_REPORTS_VIEW,
] as const;

const ARCHIVE_PERMISSIONS: readonly OrganizationPermissionCode[] = [
  PERMISSIONS.ORG_ARCHIVE_VIEW,
  PERMISSIONS.ORG_ARCHIVE_RESTORE,
  PERMISSIONS.ORG_ARCHIVE_DELETE,
] as const;

const VICE_ORG_ADMIN_CANONICAL_DEFAULTS: readonly OrganizationPermissionCode[] =
  ORG_ADMIN_CANONICAL_DEFAULTS.filter(
    (code) =>
      code !== PERMISSIONS.ORG_UPDATE &&
      code !== PERMISSIONS.ORG_ROLES_MANAGE &&
      !ARCHIVE_PERMISSIONS.includes(code),
  );

const TRANSPORT_MANAGER_CANONICAL_DEFAULTS: readonly OrganizationPermissionCode[] = [
  // Protected (16)
  PERMISSIONS.VEHICLES_VIEW,
  PERMISSIONS.VEHICLES_CREATE,
  PERMISSIONS.VEHICLES_UPDATE,
  PERMISSIONS.DRIVERS_VIEW,
  PERMISSIONS.DRIVERS_CREATE,
  PERMISSIONS.DRIVERS_UPDATE,
  PERMISSIONS.REQUESTS_VIEW,
  PERMISSIONS.REQUESTS_APPROVE,
  PERMISSIONS.REQUESTS_REJECT,
  PERMISSIONS.TRIPS_VIEW,
  PERMISSIONS.TRIPS_DISPATCH,
  PERMISSIONS.TRIPS_CANCEL,
  PERMISSIONS.GPS_VIEW,
  PERMISSIONS.GPS_MANAGE,
  PERMISSIONS.GPS_OVERRIDE,
  PERMISSIONS.GPS_REPORTS_VIEW,
  // Customizable (26)
  PERMISSIONS.ORG_VIEW,
  PERMISSIONS.VEHICLES_DELETE,
  PERMISSIONS.DRIVERS_DELETE,
  PERMISSIONS.TRIPS_EXECUTE,
  PERMISSIONS.MAINTENANCE_VIEW,
  PERMISSIONS.MAINTENANCE_CREATE,
  PERMISSIONS.MAINTENANCE_UPDATE,
  PERMISSIONS.MAINTENANCE_DELETE,
  PERMISSIONS.FUEL_MANAGE,
  PERMISSIONS.FUEL_REQUEST_CREATE,
  PERMISSIONS.FUEL_REQUEST_VIEW,
  PERMISSIONS.FUEL_REQUEST_APPROVE,
  PERMISSIONS.FUEL_REQUEST_REJECT,
  PERMISSIONS.FUEL_PURCHASE_REPORT_CREATE,
  PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
  PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
  PERMISSIONS.FUEL_PRICE_VIEW,
  PERMISSIONS.FUEL_PRICE_MANAGE,
  PERMISSIONS.MAINTENANCE_REQUEST_CREATE,
  PERMISSIONS.MAINTENANCE_REQUEST_VIEW,
  PERMISSIONS.MAINTENANCE_REQUEST_APPROVE,
  PERMISSIONS.MAINTENANCE_REQUEST_REJECT,
  PERMISSIONS.MAINTENANCE_COST_REPORT_CREATE,
  PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW,
  PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY,
  PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW,
] as const;

export const CANONICAL_BUILT_IN_ROLE_DEFAULTS: Readonly<
  Record<BuiltInRoleSlug, readonly OrganizationPermissionCode[]>
> = {
  "org-admin": ORG_ADMIN_CANONICAL_DEFAULTS,
  "vice-org-admin": VICE_ORG_ADMIN_CANONICAL_DEFAULTS,
  "transport-manager": TRANSPORT_MANAGER_CANONICAL_DEFAULTS,
  "vice-transport-manager": TRANSPORT_MANAGER_CANONICAL_DEFAULTS,
  "department-user": [
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.REQUESTS_CANCEL,
  ],
  driver: [
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_EXECUTE,
    PERMISSIONS.FUEL_REQUEST_CREATE,
    PERMISSIONS.FUEL_REQUEST_VIEW,
    PERMISSIONS.FUEL_PURCHASE_REPORT_CREATE,
    PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
    PERMISSIONS.MAINTENANCE_REQUEST_CREATE,
    PERMISSIONS.MAINTENANCE_REQUEST_VIEW,
    PERMISSIONS.MAINTENANCE_COST_REPORT_CREATE,
  ],
} as const;

/**
 * Approved role-specific protected permissions (41 total across the 6 built-in roles).
 * Protected permissions cannot be revoked or overridden on their designated built-in role.
 */
export const PROTECTED_BUILT_IN_ROLE_PERMISSIONS: Readonly<
  Record<BuiltInRoleSlug, readonly OrganizationPermissionCode[]>
> = {
  "org-admin": [
    PERMISSIONS.ORG_VIEW,
    PERMISSIONS.ORG_UPDATE,
    PERMISSIONS.ORG_ROLES_MANAGE,
    PERMISSIONS.ORG_ROLES_ASSIGN,
    PERMISSIONS.ORG_USERS_MANAGE,
  ],
  "vice-org-admin": [
    PERMISSIONS.ORG_VIEW,
    PERMISSIONS.ORG_ROLES_ASSIGN,
    PERMISSIONS.ORG_USERS_MANAGE,
  ],
  "transport-manager": [
    PERMISSIONS.VEHICLES_VIEW,
    PERMISSIONS.VEHICLES_CREATE,
    PERMISSIONS.VEHICLES_UPDATE,
    PERMISSIONS.DRIVERS_VIEW,
    PERMISSIONS.DRIVERS_CREATE,
    PERMISSIONS.DRIVERS_UPDATE,
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_APPROVE,
    PERMISSIONS.REQUESTS_REJECT,
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_DISPATCH,
    PERMISSIONS.TRIPS_CANCEL,
    PERMISSIONS.GPS_VIEW,
    PERMISSIONS.GPS_MANAGE,
    PERMISSIONS.GPS_OVERRIDE,
    PERMISSIONS.GPS_REPORTS_VIEW,
  ],
  "vice-transport-manager": [
    PERMISSIONS.VEHICLES_VIEW,
    PERMISSIONS.VEHICLES_CREATE,
    PERMISSIONS.VEHICLES_UPDATE,
    PERMISSIONS.DRIVERS_VIEW,
    PERMISSIONS.DRIVERS_CREATE,
    PERMISSIONS.DRIVERS_UPDATE,
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_APPROVE,
    PERMISSIONS.REQUESTS_REJECT,
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_DISPATCH,
    PERMISSIONS.TRIPS_CANCEL,
  ],
  "department-user": [
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.REQUESTS_CANCEL,
  ],
  driver: [
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_EXECUTE,
  ],
} as const;

/**
 * Permissions that are NOT granted by default on a built-in role, but ARE
 * explicitly eligible to be granted/revoked via built-in role customization.
 */
export const CUSTOMIZABLE_DEFAULT_OFF_PERMISSIONS: Readonly<
  Record<BuiltInRoleSlug, readonly OrganizationPermissionCode[]>
> = {
  "org-admin": [],
  "vice-org-admin": ARCHIVE_PERMISSIONS,
  "transport-manager": [],
  "vice-transport-manager": [],
  "department-user": [],
  driver: [],
} as const;

/**
 * Approved role-specific customizable permissions (104 customizable defaults + 3 default-off = 107 total).
 * Only permissions listed here may be granted or revoked via built-in role customization.
 */
export const CUSTOMIZABLE_BUILT_IN_ROLE_PERMISSIONS: Readonly<
  Record<BuiltInRoleSlug, readonly OrganizationPermissionCode[]>
> = {
  "org-admin": ORG_ADMIN_CANONICAL_DEFAULTS.filter(
    (code) => !PROTECTED_BUILT_IN_ROLE_PERMISSIONS["org-admin"].includes(code),
  ),
  "vice-org-admin": [
    ...VICE_ORG_ADMIN_CANONICAL_DEFAULTS.filter(
      (code) => !PROTECTED_BUILT_IN_ROLE_PERMISSIONS["vice-org-admin"].includes(code),
    ),
    ...CUSTOMIZABLE_DEFAULT_OFF_PERMISSIONS["vice-org-admin"],
  ],
  "transport-manager": TRANSPORT_MANAGER_CANONICAL_DEFAULTS.filter(
    (code) =>
      !PROTECTED_BUILT_IN_ROLE_PERMISSIONS["transport-manager"].includes(code),
  ),
  "vice-transport-manager": TRANSPORT_MANAGER_CANONICAL_DEFAULTS.filter(
    (code) =>
      !PROTECTED_BUILT_IN_ROLE_PERMISSIONS["vice-transport-manager"].includes(code),
  ),
  "department-user": [],
  driver: [
    PERMISSIONS.FUEL_REQUEST_CREATE,
    PERMISSIONS.FUEL_REQUEST_VIEW,
    PERMISSIONS.FUEL_PURCHASE_REPORT_CREATE,
    PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
    PERMISSIONS.MAINTENANCE_REQUEST_CREATE,
    PERMISSIONS.MAINTENANCE_REQUEST_VIEW,
    PERMISSIONS.MAINTENANCE_COST_REPORT_CREATE,
  ],
} as const;

/**
 * Reasons explaining why specific permissions are protected on a built-in role.
 */
export const PROTECTED_PERMISSION_REASONS: Readonly<
  Partial<Record<BuiltInRoleSlug, Readonly<Partial<Record<OrganizationPermissionCode, string>>>>>
> = {
  "org-admin": {
    [PERMISSIONS.ORG_VIEW]:
      "Required for Organization Administrator workspace access and administrative recovery.",
    [PERMISSIONS.ORG_UPDATE]:
      "Required for Organization Administrator settings and governance control.",
    [PERMISSIONS.ORG_ROLES_MANAGE]:
      "Required to manage roles, permissions, and restore built-in defaults.",
    [PERMISSIONS.ORG_ROLES_ASSIGN]:
      "Required to assign roles and recover administrative access for existing users.",
    [PERMISSIONS.ORG_USERS_MANAGE]:
      "Required alongside role assignment to invite replacement administrator accounts.",
  },
  "vice-org-admin": {
    [PERMISSIONS.ORG_VIEW]:
      "Required for Vice Organization Administrator workspace access.",
    [PERMISSIONS.ORG_ROLES_ASSIGN]:
      "Required for delegated role assignment (excluding Vice Organization Admin).",
    [PERMISSIONS.ORG_USERS_MANAGE]:
      "Required for delegated user management and invitation workflows.",
  },
  "transport-manager": {
    [PERMISSIONS.VEHICLES_VIEW]: "Core fleet visibility required for transport operations.",
    [PERMISSIONS.VEHICLES_CREATE]: "Core vehicle registration authority for Transport Manager.",
    [PERMISSIONS.VEHICLES_UPDATE]: "Core vehicle management authority for Transport Manager.",
    [PERMISSIONS.DRIVERS_VIEW]: "Core driver visibility required for dispatch operations.",
    [PERMISSIONS.DRIVERS_CREATE]: "Core driver onboarding authority for Transport Manager.",
    [PERMISSIONS.DRIVERS_UPDATE]: "Core driver management authority for Transport Manager.",
    [PERMISSIONS.REQUESTS_VIEW]: "Required to view transportation requests awaiting handover.",
    [PERMISSIONS.REQUESTS_APPROVE]: "Required for transportation request approval stages.",
    [PERMISSIONS.REQUESTS_REJECT]: "Required for transportation request rejection stages.",
    [PERMISSIONS.TRIPS_VIEW]: "Required to view active and scheduled trips.",
    [PERMISSIONS.TRIPS_DISPATCH]:
      "Required to preserve the Transport Manager's final transportation handover and assignment authority.",
    [PERMISSIONS.TRIPS_CANCEL]: "Required for operational trip cancellation authority.",
    [PERMISSIONS.GPS_VIEW]: "Protected live GPS tracking visibility for Transport Manager.",
    [PERMISSIONS.GPS_MANAGE]: "Protected GPS device and geofence management for Transport Manager.",
    [PERMISSIONS.GPS_OVERRIDE]: "Protected manual GPS source override authority for Transport Manager.",
    [PERMISSIONS.GPS_REPORTS_VIEW]: "Protected GPS tracking summary reports for Transport Manager.",
  },
  "vice-transport-manager": {
    [PERMISSIONS.VEHICLES_VIEW]: "Core fleet visibility required for backup transport operations.",
    [PERMISSIONS.VEHICLES_CREATE]: "Core vehicle registration authority for backup operations.",
    [PERMISSIONS.VEHICLES_UPDATE]: "Core vehicle management authority for backup operations.",
    [PERMISSIONS.DRIVERS_VIEW]: "Core driver visibility required for backup dispatch operations.",
    [PERMISSIONS.DRIVERS_CREATE]: "Core driver onboarding authority for backup operations.",
    [PERMISSIONS.DRIVERS_UPDATE]: "Core driver management authority for backup operations.",
    [PERMISSIONS.REQUESTS_VIEW]: "Required to view transportation requests awaiting handover.",
    [PERMISSIONS.REQUESTS_APPROVE]: "Required for transportation request approval stages.",
    [PERMISSIONS.REQUESTS_REJECT]: "Required for transportation request rejection stages.",
    [PERMISSIONS.TRIPS_VIEW]: "Required to view active and scheduled trips.",
    [PERMISSIONS.TRIPS_DISPATCH]:
      "Required to preserve the Vice Transport Manager's backup dispatch authority.",
    [PERMISSIONS.TRIPS_CANCEL]: "Required for backup trip cancellation authority.",
  },
  "department-user": {
    [PERMISSIONS.REQUESTS_VIEW]: "Core department-scoped request viewing capability.",
    [PERMISSIONS.REQUESTS_CREATE]: "Core department-scoped request submission capability.",
    [PERMISSIONS.REQUESTS_CANCEL]: "Core department-scoped request cancellation capability.",
  },
  driver: {
    [PERMISSIONS.TRIPS_VIEW]: "Core assigned trip viewing capability for Driver.",
    [PERMISSIONS.TRIPS_EXECUTE]:
      "Required to preserve the Driver role's core trip execution capability.",
  },
} as const;

/**
 * Legacy energy permissions retained in the catalog (excluded from all 6 target baselines).
 */
export const INACTIVE_PERMISSIONS: ReadonlySet<OrganizationPermissionCode> =
  new Set<OrganizationPermissionCode>([
    PERMISSIONS.ENERGY_VIEW,
    PERMISSIONS.ENERGY_RECORD,
    PERMISSIONS.ENERGY_REQUEST,
    PERMISSIONS.ENERGY_APPROVE,
  ]);

const SYSTEM_PROTECTED_ON_ANY_ROLE: ReadonlySet<string> = new Set(
  Object.values(PROTECTED_BUILT_IN_ROLE_PERMISSIONS).flat(),
);

/**
 * Verified backend authorization dependencies and documented navigation dependencies.
 */
export const PERMISSION_DEPENDENCIES: readonly PermissionDependencyRule[] = [
  {
    kind: "AUTHORIZATION_DEPENDENCY",
    permissions: [PERMISSIONS.ORG_USERS_MANAGE, PERMISSIONS.ORG_ROLES_ASSIGN],
    description:
      "Inviting new organization users, resending invitations, and managing transport manager invitations require both permissions.",
  },
  {
    kind: "NAVIGATION_DEPENDENCY",
    permissions: [PERMISSIONS.ORG_VIEW],
    description:
      "Built-in org-admin navigation enters the organization workspace shell via org:view.",
  },
  {
    kind: "NAVIGATION_DEPENDENCY",
    permissions: [PERMISSIONS.ORG_ARCHIVE_VIEW],
    description:
      "The Archive management UI page requires org:archive:view before displaying restore or permanent-delete controls.",
  },
] as const;

export function getGlobalPermissionPolicy(
  permissionCode: string,
): GlobalPermissionPolicy {
  if (isPlatformOnlyPermission(permissionCode)) {
    return "PLATFORM_PROTECTED";
  }
  if (SYSTEM_PROTECTED_ON_ANY_ROLE.has(permissionCode)) {
    return "SYSTEM_PROTECTED";
  }
  return "ORGANIZATION_CUSTOMIZABLE";
}

export function isInactivePermission(permissionCode: string): boolean {
  return INACTIVE_PERMISSIONS.has(permissionCode as OrganizationPermissionCode);
}

export function getBuiltInRoleDefaultPermissions(
  roleSlug: BuiltInRoleSlug,
): readonly OrganizationPermissionCode[] {
  return CANONICAL_BUILT_IN_ROLE_DEFAULTS[roleSlug];
}

export function isPermissionProtectedForBuiltInRole(
  roleSlug: BuiltInRoleSlug,
  permissionCode: string,
): boolean {
  if (isPlatformOnlyPermission(permissionCode)) {
    return true;
  }
  const protectedList = PROTECTED_BUILT_IN_ROLE_PERMISSIONS[roleSlug];
  return Boolean(
    protectedList?.includes(permissionCode as OrganizationPermissionCode),
  );
}

export function isPermissionCustomizableForBuiltInRole(
  roleSlug: BuiltInRoleSlug,
  permissionCode: PermissionCode | string,
): boolean {
  if (isPlatformOnlyPermission(permissionCode)) {
    return false;
  }
  const customizableList = CUSTOMIZABLE_BUILT_IN_ROLE_PERMISSIONS[roleSlug];
  return Boolean(
    customizableList?.includes(permissionCode as OrganizationPermissionCode),
  );
}

export function isPermissionEligibleForBuiltInRole(
  roleSlug: BuiltInRoleSlug,
  permissionCode: string,
): boolean {
  return isPermissionCustomizableForBuiltInRole(roleSlug, permissionCode);
}

export function getProtectedPermissionReason(
  roleSlug: BuiltInRoleSlug,
  permissionCode: string,
): string | null {
  if (isPlatformOnlyPermission(permissionCode)) {
    return "Platform-only permissions can never be assigned to organization roles.";
  }
  const reason =
    PROTECTED_PERMISSION_REASONS[roleSlug]?.[
      permissionCode as OrganizationPermissionCode
    ];
  if (reason) {
    return reason;
  }
  if (!isPermissionCustomizableForBuiltInRole(roleSlug, permissionCode)) {
    return "This permission is not part of the approved customizable set for this built-in role.";
  }
  return null;
}

export interface RoleBaselineDiff {
  added: string[];
  removed: string[];
  unchanged: string[];
}

/**
 * Compares a built-in role's current effective permission codes against its canonical baseline.
 */
export function compareRolePermissionsToBaseline(
  roleSlug: BuiltInRoleSlug,
  effectiveCodes: Iterable<string>,
): RoleBaselineDiff {
  const baseline = new Set<string>(CANONICAL_BUILT_IN_ROLE_DEFAULTS[roleSlug]);
  const effective = new Set<string>(effectiveCodes);

  const added: string[] = [];
  const removed: string[] = [];
  const unchanged: string[] = [];

  for (const code of effective) {
    if (baseline.has(code)) {
      unchanged.push(code);
    } else {
      added.push(code);
    }
  }
  for (const code of baseline) {
    if (!effective.has(code)) {
      removed.push(code);
    }
  }

  added.sort();
  removed.sort();
  unchanged.sort();
  return { added, removed, unchanged };
}

/**
 * Pure effective-state resolution matching the approved Phase 5 mapping table.
 */
export function resolveEffectiveRolePermissionState(
  isCanonicalDefault: boolean,
  overrideAction: "GRANT" | "REVOKE" | null,
): { effective: boolean; isBaseline: boolean } {
  if (isCanonicalDefault) {
    if (overrideAction === "REVOKE") {
      return { effective: false, isBaseline: false };
    }
    return { effective: true, isBaseline: true };
  }
  if (overrideAction === "GRANT") {
    return { effective: true, isBaseline: false };
  }
  return { effective: false, isBaseline: false };
}

export type BuiltInPermissionDisplayState =
  | "PROTECTED"
  | "DEFAULT_ENABLED"
  | "EXPLICITLY_GRANTED"
  | "EXPLICITLY_REVOKED"
  | "AVAILABLE_TO_GRANT"
  | "NOT_ELIGIBLE";

/**
 * Classifies a single permission's display state for a built-in role customization view.
 */
export function classifyBuiltInPermissionDisplayState(input: {
  roleSlug: BuiltInRoleSlug;
  permissionCode: string;
  isCanonicalDefault: boolean;
  overrideAction: "GRANT" | "REVOKE" | null;
}): {
  state: BuiltInPermissionDisplayState;
  effective: boolean;
  isProtected: boolean;
  isEligible: boolean;
  protectedReason: string | null;
} {
  const isProtected = isPermissionProtectedForBuiltInRole(
    input.roleSlug,
    input.permissionCode,
  );
  const isEligible = isPermissionEligibleForBuiltInRole(
    input.roleSlug,
    input.permissionCode,
  );
  const resolved = resolveEffectiveRolePermissionState(
    input.isCanonicalDefault,
    isProtected ? null : input.overrideAction,
  );
  const protectedReason = getProtectedPermissionReason(
    input.roleSlug,
    input.permissionCode,
  );

  if (isProtected) {
    return {
      state: "PROTECTED",
      effective: input.isCanonicalDefault || resolved.effective,
      isProtected: true,
      isEligible: false,
      protectedReason,
    };
  }

  if (input.isCanonicalDefault) {
    if (input.overrideAction === "REVOKE") {
      return {
        state: "EXPLICITLY_REVOKED",
        effective: false,
        isProtected: false,
        isEligible,
        protectedReason: null,
      };
    }
    return {
      state: "DEFAULT_ENABLED",
      effective: true,
      isProtected: false,
      isEligible,
      protectedReason: null,
    };
  }

  if (input.overrideAction === "GRANT") {
    return {
      state: "EXPLICITLY_GRANTED",
      effective: true,
      isProtected: false,
      isEligible,
      protectedReason: null,
    };
  }

  if (isEligible) {
    return {
      state: "AVAILABLE_TO_GRANT",
      effective: false,
      isProtected: false,
      isEligible: true,
      protectedReason: null,
    };
  }

  return {
    state: "NOT_ELIGIBLE",
    effective: false,
    isProtected: false,
    isEligible: false,
    protectedReason,
  };
}

export interface GroupedBuiltInPermissions<T> {
  protectedPermissions: T[];
  grantedPermissions: T[];
  eligiblePermissions: T[];
}

/**
 * Partitions built-in role permissions into the three UI display sections in exact order:
 *   1. Protected (immutable; no actions)
 *   2. Granted (currently effective AND explicitly eligible for customization)
 *   3. Eligible (not currently effective AND explicitly eligible for customization)
 *
 * Permissions that are neither protected nor explicitly eligible are excluded.
 */
export function groupBuiltInPermissionsForDisplay<
  T extends { isProtected: boolean; isEligible: boolean; isEffective: boolean },
>(items: readonly T[]): GroupedBuiltInPermissions<T> {
  const protectedPermissions: T[] = [];
  const grantedPermissions: T[] = [];
  const eligiblePermissions: T[] = [];

  for (const item of items) {
    if (item.isProtected) {
      protectedPermissions.push(item);
    } else if (item.isEligible && item.isEffective) {
      grantedPermissions.push(item);
    } else if (item.isEligible && !item.isEffective) {
      eligiblePermissions.push(item);
    }
  }

  return {
    protectedPermissions,
    grantedPermissions,
    eligiblePermissions,
  };
}
