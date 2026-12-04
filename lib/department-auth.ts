import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { TransportationRequestStatus, TripStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getAuthorizationContext,
  PERMISSIONS,
  type AuthorizationContext,
} from "@/lib/rbac";

export type DepartmentUserContext = {
  userId: string;
  userName: string;
  userEmail: string;
  organizationId: string;
  organizationName: string;
  departmentId: string;
  departmentName: string;
  authorizedDepartmentIds?: string[] | "ALL";
};

export type DepartmentAuthResult =
  | { ok: true; ctx: DepartmentUserContext }
  | { ok: false; reason: "UNAUTH" | "FORBIDDEN" };

export const isUuid = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value.trim(),
  );

/**
 * Resolves department context strictly constrained by authorized permission scopes.
 *
 * Rules:
 * 1. Never select authContext.departmentId unless it exists within the authorized department scope.
 * 2. For an array returned by getAuthorizedDepartmentIds(), only select a department whose ID is in that array.
 * 3. For "ALL", allow selection of an active department within the authenticated organization.
 * 4. For an empty array, deny access immediately (never fall back to user's default department).
 * 5. Scope is evaluated strictly against the requested permission code.
 * 6. Preserves tenant isolation (organizationId) and active department checks (status: ACTIVE, deletedAt: null).
 */
export async function resolveDepartmentUserContext(
  authContext: AuthorizationContext | null,
  permission: string = PERMISSIONS.REQUESTS_VIEW,
  targetDeptId?: string | null,
  db: { department: typeof prisma.department } = prisma,
): Promise<DepartmentAuthResult> {
  if (!authContext) {
    return { ok: false as const, reason: "UNAUTH" as const };
  }

  if (authContext.isSystemAdministrator || !authContext.organizationId) {
    return { ok: false as const, reason: "FORBIDDEN" as const };
  }

  const authorizedDepts = authContext.getAuthorizedDepartmentIds(permission);

  // Requirement 4: For an empty array, deny access. Never fall back to user's default department.
  if (Array.isArray(authorizedDepts) && authorizedDepts.length === 0) {
    return { ok: false as const, reason: "FORBIDDEN" as const };
  }

  let department: { id: string; name: string } | null = null;

  if (Array.isArray(authorizedDepts)) {
    // Requirement 1 & 2: Only select candidate if it exists in the authorized array
    const candidateId =
      targetDeptId && authorizedDepts.includes(targetDeptId)
        ? targetDeptId
        : authContext.departmentId && authorizedDepts.includes(authContext.departmentId)
          ? authContext.departmentId
          : null;

    if (candidateId) {
      department = await db.department.findFirst({
        where: {
          id: candidateId,
          organizationId: authContext.organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
        select: { id: true, name: true },
      });
    }

    // If candidateId was inactive or not in authorized scope, pick an active department from authorizedDepts
    if (!department) {
      department = await db.department.findFirst({
        where: {
          id: { in: authorizedDepts },
          organizationId: authContext.organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      });
    }
  } else if (authorizedDepts === "ALL") {
    // Requirement 3: For ALL, allow selection of an active department within authenticated organization
    const candidateId = targetDeptId ?? authContext.departmentId;
    if (candidateId) {
      department = await db.department.findFirst({
        where: {
          id: candidateId,
          organizationId: authContext.organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
        select: { id: true, name: true },
      });
    }

    if (!department) {
      department = await db.department.findFirst({
        where: {
          organizationId: authContext.organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      });
    }
  }

  if (!department) {
    return { ok: false as const, reason: "FORBIDDEN" as const };
  }

  return {
    ok: true as const,
    ctx: {
      userId: authContext.userId,
      userName: authContext.userName,
      userEmail: authContext.userEmail ?? "",
      organizationId: authContext.organizationId,
      organizationName: authContext.organizationName ?? "Organization",
      departmentId: department.id,
      departmentName: department.name,
      authorizedDepartmentIds: authorizedDepts,
    },
  };
}

const getCachedDepartmentAuth = cache(
  async (
    permission: string = PERMISSIONS.REQUESTS_VIEW,
    targetDeptId?: string | null,
  ): Promise<DepartmentAuthResult> => {
    const authContext = await getAuthorizationContext();
    return resolveDepartmentUserContext(authContext, permission, targetDeptId);
  },
);

export async function getDepartmentUserContext(
  permission: string = PERMISSIONS.REQUESTS_VIEW,
  targetDeptId?: string | null,
): Promise<DepartmentAuthResult> {
  return getCachedDepartmentAuth(permission, targetDeptId);
}

export async function requireDepartmentUserContext(
  permission: string = PERMISSIONS.REQUESTS_VIEW,
  targetDeptId?: string | null,
): Promise<DepartmentUserContext> {
  const res = await getDepartmentUserContext(permission, targetDeptId);
  if (!res.ok) {
    if (res.reason === "UNAUTH") redirect("/login");
    notFound();
  }
  return res.ctx;
}

export async function requireDepartmentActionContext(
  permission: string = PERMISSIONS.REQUESTS_VIEW,
  targetDeptId?: string | null,
) {
  const res = await getDepartmentUserContext(permission, targetDeptId);
  if (!res.ok) {
    return {
      ok: false as const,
      error:
        res.reason === "UNAUTH"
          ? "Session expired. Please sign in again."
          : "Unauthorized department request action.",
    };
  }
  return { ok: true as const, ctx: res.ctx };
}

export const canDirectUpdateTransportationRequest = (
  status: TransportationRequestStatus,
  deletedAt?: Date | null,
  hasWorkflowInstance = false,
) => !deletedAt && status === "PENDING" && !hasWorkflowInstance;

export const canEditTransportationRequest = (
  status: TransportationRequestStatus,
  deletedAt?: Date | null,
  hasWorkflowInstance = false,
) =>
  !deletedAt &&
  (status === "CHANGES_REQUESTED" ||
    (status === "PENDING" && !hasWorkflowInstance));

export const canCancelTransportationRequest = (
  status: TransportationRequestStatus,
  tripStatus?: TripStatus | null,
  deletedAt?: Date | null,
) =>
  !deletedAt &&
  (status === "PENDING" ||
    status === "CHANGES_REQUESTED" ||
    (status === "APPROVED" && (!tripStatus || tripStatus === "SCHEDULED")));

export const canSoftDeleteTransportationRequest = (
  status: TransportationRequestStatus,
  tripStatus?: TripStatus | null,
  deletedAt?: Date | null,
) => {
  if (deletedAt) return false;
  if (status === "PENDING" || status === "REJECTED" || status === "CANCELLED") {
    return !tripStatus || tripStatus === "CANCELLED" || tripStatus === "COMPLETED";
  }
  if (status === "APPROVED") {
    return tripStatus === "CANCELLED" || tripStatus === "COMPLETED";
  }
  return false;
};

export const canHardDeleteTransportationRequest = (
  tripStatus?: TripStatus | null,
  deletedAt?: Date | null,
) => Boolean(deletedAt) && (!tripStatus || tripStatus === "CANCELLED");

export const canReviewTransportationRequest = (
  status: TransportationRequestStatus,
  deletedAt?: Date | null,
  hasWorkflowInstance = false,
) => !deletedAt && !hasWorkflowInstance && status === "PENDING";

export type TripTypeOption = "ROUND_TRIP" | "ONE_WAY";
export type PriorityOption = "STANDARD" | "URGENT";
export type VehiclePreferenceOption =
  | "ANY"
  | "SEDAN"
  | "SUV_4X4"
  | "MINIBUS"
  | "BUS"
  | "PICKUP_CARGO";

export type StructuredRequestMeta = {
  tripType: TripTypeOption;
  priority: PriorityOption;
  vehiclePreference: VehiclePreferenceOption;
  contactName: string;
  contactPhone: string;
  cargoDetails: string;
  extraRequirements: string;
  adminReviewNote?: string;
  transportFlagReason?: string;
};

const META_PREFIX = "[VI-META]";
const cleanPipe = (val: string) => val.replace(/[|\n\r]/g, " ").trim();

export function encodeSpecialRequirements(meta: StructuredRequestMeta): string {
  const parts = [
    `TRIP_TYPE=${meta.tripType}`,
    `PRIORITY=${meta.priority}`,
    `VEHICLE_PREF=${meta.vehiclePreference}`,
    `CONTACT_NAME=${cleanPipe(meta.contactName)}`,
    `CONTACT_PHONE=${cleanPipe(meta.contactPhone)}`,
    `CARGO=${cleanPipe(meta.cargoDetails)}`,
  ];
  if (meta.adminReviewNote?.trim()) {
    parts.push(`ADMIN_NOTE=${cleanPipe(meta.adminReviewNote)}`);
  }
  if (meta.transportFlagReason?.trim()) {
    parts.push(`TRANSPORT_FLAG=${cleanPipe(meta.transportFlagReason)}`);
  }
  const header = parts.join("|");
  const body = meta.extraRequirements.trim();
  return body ? `${META_PREFIX}${header}\n${body}` : `${META_PREFIX}${header}`;
}

export function decodeSpecialRequirements(
  raw?: string | null,
): StructuredRequestMeta {
  if (!raw?.startsWith(META_PREFIX)) {
    return {
      tripType: "ROUND_TRIP",
      priority: "STANDARD",
      vehiclePreference: "ANY",
      contactName: "",
      contactPhone: "",
      cargoDetails: "",
      extraRequirements: raw?.trim() ?? "",
      adminReviewNote: "",
      transportFlagReason: "",
    };
  }

  const [firstLine, ...rest] = raw.slice(META_PREFIX.length).split("\n");
  const map = Object.fromEntries(
    firstLine.split("|").map((p) => {
      const i = p.indexOf("=");
      return i > 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : ["", ""];
    }),
  );

  const vehicles: VehiclePreferenceOption[] = [
    "ANY",
    "SEDAN",
    "SUV_4X4",
    "MINIBUS",
    "BUS",
    "PICKUP_CARGO",
  ];

  return {
    tripType: map.TRIP_TYPE === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
    priority: map.PRIORITY === "URGENT" ? "URGENT" : "STANDARD",
    vehiclePreference: vehicles.includes(map.VEHICLE_PREF as VehiclePreferenceOption)
      ? (map.VEHICLE_PREF as VehiclePreferenceOption)
      : "ANY",
    contactName: map.CONTACT_NAME ?? "",
    contactPhone: map.CONTACT_PHONE ?? "",
    cargoDetails: map.CARGO ?? "",
    extraRequirements: rest.join("\n").trim(),
    adminReviewNote: map.ADMIN_NOTE ?? "",
    transportFlagReason: map.TRANSPORT_FLAG ?? "",
  };
}

export { formatAddisDateTime, toAddisDateTimeLocalValue, formatWaitingDuration } from "./date-format";