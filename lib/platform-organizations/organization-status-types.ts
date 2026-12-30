import type { OrganizationStatus } from "@prisma/client";

export const ORGANIZATION_STATUS_REASON_MAX_LENGTH = 1000;

export const ALLOWED_ORGANIZATION_STATUSES = [
  "ACTIVE",
  "INACTIVE",
  "SUSPENDED",
] as const satisfies readonly OrganizationStatus[];

export type OrganizationLifecycleAction = {
  targetStatus: OrganizationStatus;
  label: string;
  confirmLabel: string;
  requiresReason: boolean;
  tone: "danger" | "warning" | "success";
  description: string;
  consequences: string;
};

/**
 * Authoritative lifecycle transition matrix:
 * - ACTIVE    -> INACTIVE, SUSPENDED
 * - INACTIVE  -> ACTIVE, SUSPENDED
 * - SUSPENDED -> ACTIVE
 *
 * Self-transitions and SUSPENDED -> INACTIVE are disallowed.
 */
export const ORGANIZATION_STATUS_TRANSITIONS: Record<
  OrganizationStatus,
  readonly OrganizationStatus[]
> = {
  ACTIVE: ["INACTIVE", "SUSPENDED"],
  INACTIVE: ["ACTIVE", "SUSPENDED"],
  SUSPENDED: ["ACTIVE"],
};

export function isOrganizationStatus(
  value: unknown,
): value is OrganizationStatus {
  return (
    typeof value === "string" &&
    (ALLOWED_ORGANIZATION_STATUSES as readonly string[]).includes(value)
  );
}

export function isValidOrganizationStatusTransition(
  currentStatus: OrganizationStatus,
  requestedStatus: OrganizationStatus,
): boolean {
  const allowed = ORGANIZATION_STATUS_TRANSITIONS[currentStatus];
  return allowed.includes(requestedStatus);
}

export function isReasonRequiredForStatus(
  targetStatus: OrganizationStatus,
): boolean {
  return targetStatus === "SUSPENDED";
}

export function getAllowedLifecycleActions(
  currentStatus: OrganizationStatus,
): OrganizationLifecycleAction[] {
  return ORGANIZATION_STATUS_TRANSITIONS[currentStatus].map((targetStatus) => {
    switch (targetStatus) {
      case "INACTIVE":
        return {
          targetStatus: "INACTIVE",
          label: "Deactivate",
          confirmLabel: "Confirm deactivation",
          requiresReason: false,
          tone: "warning",
          description: "Deactivate this organization.",
          consequences:
            "Organization users will immediately lose access to VI-Fleet across web, mobile, and protected APIs. All organization records and user data will be preserved.",
        };
      case "SUSPENDED":
        return {
          targetStatus: "SUSPENDED",
          label: "Suspend",
          confirmLabel: "Confirm suspension",
          requiresReason: true,
          tone: "danger",
          description: "Temporarily restrict this organization.",
          consequences:
            "Organization users will immediately be blocked from web, mobile, and protected APIs. Existing mobile sessions will fail validation and refresh. A reason is required and permanently recorded in the audit history.",
        };
      case "ACTIVE":
        return {
          targetStatus: "ACTIVE",
          label: "Reactivate",
          confirmLabel: "Confirm reactivation",
          requiresReason: false,
          tone: "success",
          description: "Restore access for this organization.",
          consequences:
            "Organization users will regain access according to normal authentication and RBAC rules. All existing users, roles, departments, vehicles, trips, and records remain intact.",
        };
    }
  });
}

export type OrganizationStatusErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "INVALID_TRANSITION"
  | "REASON_REQUIRED"
  | "CONFLICT"
  | "INTERNAL_ERROR";

export class OrganizationStatusError extends Error {
  readonly code: OrganizationStatusErrorCode;
  readonly statusCode: number;

  constructor(
    code: OrganizationStatusErrorCode,
    message: string,
    statusCode: number,
  ) {
    super(message);
    this.name = "OrganizationStatusError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export type OrganizationStatusChangeInput = {
  organizationId: string;
  newStatus: string;
  reason?: string | null;
  /**
   * Optional optimistic-concurrency hint sent by the UI representing the status
   * the administrator was viewing. NEVER trusted as the authoritative previous
   * status — the server always locks and reads the real status from PostgreSQL.
   */
  expectedCurrentStatus?: string | null;
};

export type OrganizationStatusHistoryItem = {
  id: string;
  organizationId: string;
  previousStatus: OrganizationStatus;
  newStatus: OrganizationStatus;
  changedById: string;
  changedByName: string;
  changedByEmail: string | null;
  reason: string | null;
  createdAt: Date;
};

export type OrganizationStatusChangeResult = {
  organizationId: string;
  organizationName: string;
  previousStatus: OrganizationStatus;
  newStatus: OrganizationStatus;
  auditId: string;
  changedById: string;
  reason: string | null;
  createdAt: Date;
};

export type OrganizationStatusActionState = {
  success: boolean;
  message: string;
  errorCode?: OrganizationStatusErrorCode;
  updatedStatus?: OrganizationStatus;
  auditId?: string;
};

export function validateOrganizationStatusReason(
  newStatus: OrganizationStatus,
  rawReason: unknown,
): { ok: true; reason: string | null } | { ok: false; code: OrganizationStatusErrorCode; message: string } {
  if (rawReason === undefined || rawReason === null) {
    if (isReasonRequiredForStatus(newStatus)) {
      return {
        ok: false,
        code: "REASON_REQUIRED",
        message: "A non-empty reason is required to suspend an organization.",
      };
    }
    return { ok: true, reason: null };
  }

  if (typeof rawReason !== "string") {
    return {
      ok: false,
      code: "INVALID_INPUT",
      message: "Reason must be plain text.",
    };
  }

  const trimmed = rawReason.trim();
  if (trimmed.length === 0) {
    if (isReasonRequiredForStatus(newStatus)) {
      return {
        ok: false,
        code: "REASON_REQUIRED",
        message: "A non-empty reason is required to suspend an organization.",
      };
    }
    return { ok: true, reason: null };
  }

  if (trimmed.length > ORGANIZATION_STATUS_REASON_MAX_LENGTH) {
    return {
      ok: false,
      code: "INVALID_INPUT",
      message: `Reason must be ${ORGANIZATION_STATUS_REASON_MAX_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, reason: trimmed };
}
