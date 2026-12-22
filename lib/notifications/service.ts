import "server-only";

import type {
  GeofencePurpose,
  GeofenceRestrictionRule,
  Prisma,
} from "@prisma/client";
import {
  isGeofenceAlertItem,
  resolveNotificationPrimaryUrl,
  type NotificationCapabilities,
} from "@/lib/gps/deep-link";
import { prisma } from "@/lib/prisma";
import {
  hasGpsReportsAuthority,
  hasOperationalGpsAuthority,
  hasTransportDispatchAuthority,
  PERMISSIONS,
  type AuthorizationContext,
} from "@/lib/rbac";

export interface HeaderNotificationDTO {
  id: string;
  alertType: string;
  severity: string;
  title: string;
  message: string;
  vehicleId: string | null;
  geofenceId: string | null;
  entityType: string | null;
  entityId: string | null;
  actionUrl: string | null;
  readAt: string | null;
  acknowledgedAt: string | null;
  occurredAt: string;
  vehicleRegistrationNumber: string | null;
  vehicleLabel: string | null;
  geofenceName: string | null;
  geofencePurpose: GeofencePurpose | null;
  restrictionRule: GeofenceRestrictionRule | null;
  geofenceDeleted: boolean;
}

export interface HeaderNotificationsPayload {
  unreadCount: number;
  notifications: HeaderNotificationDTO[];
  capabilities: NotificationCapabilities;
}

function buildNotificationAlertWhere(
  organizationId: string,
  userId: string,
  canViewLiveTracking: boolean,
): Prisma.AlertWhereInput {
  const baseWhere: Prisma.AlertWhereInput = {
    organizationId,
    recipientUserId: userId,
    deletedAt: null,
  };

  if (canViewLiveTracking) {
    return baseWhere;
  }

  return {
    ...baseWhere,
    NOT: {
      OR: [
        { entityType: "GEOFENCE_EVENT" },
        { alertType: { startsWith: "GEOFENCE_" } },
      ],
    },
  };
}

function inferRestrictionRule(
  alertType: string,
  geofenceRestrictionRule: GeofenceRestrictionRule | null | undefined,
): GeofenceRestrictionRule | null {
  if (geofenceRestrictionRule) return geofenceRestrictionRule;
  if (alertType === "GEOFENCE_RESTRICTED_ENTRY_VIOLATION") return "NO_ENTRY";
  if (alertType === "GEOFENCE_RESTRICTED_EXIT_VIOLATION") return "NO_EXIT";
  return null;
}

export async function getHeaderNotificationsForActor(params: {
  organizationId: string;
  userId: string;
  authContext: AuthorizationContext | null | undefined;
}): Promise<HeaderNotificationsPayload> {
  const { organizationId, userId, authContext } = params;

  const canDispatch = hasTransportDispatchAuthority(authContext);
  const canViewLiveTracking = hasOperationalGpsAuthority(
    authContext,
    PERMISSIONS.GPS_VIEW,
  );
  const canViewGpsReports = hasGpsReportsAuthority(authContext);
  const canViewOrgRequests = Boolean(
    authContext?.hasPermission(PERMISSIONS.ORG_VIEW) &&
      authContext?.hasPermission(PERMISSIONS.REQUESTS_VIEW),
  );

  const alertWhere = buildNotificationAlertWhere(
    organizationId,
    userId,
    canViewLiveTracking,
  );

  const [rawNotifications, unreadCount] = await Promise.all([
    prisma.alert.findMany({
      where: alertWhere,
      orderBy: { occurredAt: "desc" },
      take: 25,
      select: {
        id: true,
        alertType: true,
        severity: true,
        title: true,
        message: true,
        vehicleId: true,
        geofenceId: true,
        entityType: true,
        entityId: true,
        actionUrl: true,
        readAt: true,
        acknowledgedAt: true,
        occurredAt: true,
        vehicle: {
          select: {
            registrationNumber: true,
            make: true,
            model: true,
          },
        },
        geofence: {
          select: {
            name: true,
            purpose: true,
            restrictionRule: true,
            deletedAt: true,
          },
        },
      },
    }),
    prisma.alert.count({
      where: {
        ...alertWhere,
        readAt: null,
      },
    }),
  ]);

  const notifications: HeaderNotificationDTO[] = rawNotifications.map((n) => {
    const isGeofence = isGeofenceAlertItem(n);
    const geofenceDeleted = Boolean(n.geofence?.deletedAt);
    const vehicleMakeModel = n.vehicle
      ? [n.vehicle.make, n.vehicle.model].filter(Boolean).join(" ")
      : "";
    const vehicleLabel = n.vehicle
      ? [n.vehicle.registrationNumber, vehicleMakeModel]
          .filter(Boolean)
          .join(" • ")
      : null;

    let title = n.title;
    let message = n.message;
    let actionUrl = n.actionUrl;

    if (n.alertType === "REQUEST_APPROVED_FOR_DISPATCH" && !canDispatch) {
      const targetUrl =
        n.entityId && canViewOrgRequests
          ? `/organization/requests/${n.entityId}`
          : n.entityId
            ? `/department/requests/${n.entityId}`
            : "/organization/requests";
      title = n.title.replace(
        /^(\[URGENT\]\s*)?Approved for Dispatch:/i,
        "$1Request Approved — Ready for Scheduling:",
      );
      message = `${n.message} Awaiting Transport Manager driver & vehicle assignment.`;
      actionUrl = targetUrl;
    } else if (isGeofence) {
      actionUrl = resolveNotificationPrimaryUrl(
        {
          id: n.id,
          alertType: n.alertType,
          vehicleId: n.vehicleId,
          geofenceId: n.geofenceId,
          geofenceDeleted,
          entityType: n.entityType,
          actionUrl: n.actionUrl,
        },
        { canViewLiveTracking },
      );
    }

    return {
      id: n.id,
      alertType: n.alertType,
      severity: n.severity,
      title,
      message,
      vehicleId: n.vehicleId,
      geofenceId: n.geofenceId,
      entityType: n.entityType,
      entityId: n.entityId,
      actionUrl,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      acknowledgedAt: n.acknowledgedAt ? n.acknowledgedAt.toISOString() : null,
      occurredAt: n.occurredAt.toISOString(),
      vehicleRegistrationNumber: n.vehicle?.registrationNumber ?? null,
      vehicleLabel,
      geofenceName: n.geofence?.name ?? null,
      geofencePurpose: n.geofence?.purpose ?? null,
      restrictionRule: isGeofence
        ? inferRestrictionRule(n.alertType, n.geofence?.restrictionRule)
        : null,
      geofenceDeleted,
    };
  });

  return {
    unreadCount,
    notifications,
    capabilities: {
      canViewLiveTracking,
      canViewGpsReports,
    },
  };
}

export async function markHeaderNotificationsReadForActor(params: {
  organizationId: string;
  userId: string;
  authContext: AuthorizationContext | null | undefined;
  notificationId?: string;
  markAll?: boolean;
}): Promise<{ ok: true; unreadCount: number }> {
  const { organizationId, userId, authContext, notificationId, markAll } = params;
  const canViewLiveTracking = hasOperationalGpsAuthority(
    authContext,
    PERMISSIONS.GPS_VIEW,
  );
  const baseWhere = buildNotificationAlertWhere(
    organizationId,
    userId,
    canViewLiveTracking,
  );
  const now = new Date();

  const targetWhere: Prisma.AlertWhereInput = markAll
    ? {
        ...baseWhere,
        readAt: null,
      }
    : {
        ...baseWhere,
        id: notificationId,
        readAt: null,
      };

  await prisma.$transaction(async (tx) => {
    await tx.alert.updateMany({
      where: targetWhere,
      data: { readAt: now },
    });

    // Also transition OPEN alerts to ACKNOWLEDGED when the recipient opens/marks them read.
    await tx.alert.updateMany({
      where: {
        ...baseWhere,
        ...(markAll ? {} : { id: notificationId }),
        status: "OPEN",
        acknowledgedAt: null,
      },
      data: {
        status: "ACKNOWLEDGED",
        acknowledgedAt: now,
      },
    });
  });

  const unreadCount = await prisma.alert.count({
    where: {
      ...baseWhere,
      readAt: null,
    },
  });

  return { ok: true, unreadCount };
}
