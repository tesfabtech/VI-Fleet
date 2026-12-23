import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { hash } from "bcryptjs";
import type { GeoJsonPolygonGeometry } from "@/lib/geofences/geometry";
import {
  getGeofenceAlertBadgeInfo,
  resolveNotificationPrimaryUrl,
} from "@/lib/gps/deep-link";
import {
  getHeaderNotificationsForActor,
  markHeaderNotificationsReadForActor,
} from "@/lib/notifications/service";
import { prisma } from "@/lib/prisma";
import {
  createCustomRole,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

const POLY: GeoJsonPolygonGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [38.74, 9.0],
      [38.76, 9.0],
      [38.76, 9.02],
      [38.74, 9.02],
      [38.74, 9.0],
    ],
  ],
};

async function cleanupOrg(organizationId: string) {
  await prisma.alert.deleteMany({ where: { organizationId } });
  await prisma.geofenceEvent.deleteMany({ where: { organizationId } });
  await prisma.geofenceVehicleState.deleteMany({ where: { organizationId } });
  await prisma.geofenceVehicleAssignment.deleteMany({ where: { organizationId } });
  await prisma.geofence.deleteMany({ where: { organizationId } });
  await prisma.vehicle.deleteMany({ where: { organizationId } });
  await prisma.userRoleAssignment.deleteMany({ where: { organizationId } });
  await prisma.organizationRole.deleteMany({
    where: { organizationId, roleType: "CUSTOM" },
  });
  await prisma.user.deleteMany({ where: { organizationId } });
  await prisma.department.deleteMany({ where: { organizationId } });
  await prisma.organization.update({
    where: { id: organizationId },
    data: { status: "INACTIVE", deletedAt: new Date() },
  });
}

test("Notification badge colors and primary navigation URL resolution", () => {
  assert.deepEqual(
    getGeofenceAlertBadgeInfo({
      alertType: "GEOFENCE_RESTRICTED_ENTRY_VIOLATION",
      restrictionRule: "NO_ENTRY",
    }),
    { label: "NO_ENTRY Violation", tone: "red" },
  );
  assert.deepEqual(
    getGeofenceAlertBadgeInfo({
      alertType: "GEOFENCE_RESTRICTED_EXIT_VIOLATION",
      restrictionRule: "NO_EXIT",
    }),
    { label: "NO_EXIT Violation", tone: "amber" },
  );
  assert.deepEqual(
    getGeofenceAlertBadgeInfo({
      alertType: "GEOFENCE_ENTRY",
      restrictionRule: null,
    }),
    { label: "Operational Entry", tone: "blue" },
  );

  // With gps:view and vehicle context -> Live Tracking deep link with alertId
  assert.equal(
    resolveNotificationPrimaryUrl(
      {
        id: "alert-1",
        alertType: "GEOFENCE_RESTRICTED_ENTRY_VIOLATION",
        vehicleId: "veh-1",
        geofenceId: "gf-1",
        geofenceDeleted: false,
        entityType: "GEOFENCE_EVENT",
        actionUrl: "/transport/geofencing?geofenceId=gf-1",
      },
      { canViewLiveTracking: true },
    ),
    "/transport/tracking?vehicleId=veh-1&focusGeofenceId=gf-1&alertId=alert-1",
  );

  // Deleted geofence omits focusGeofenceId while keeping vehicleId + alertId
  assert.equal(
    resolveNotificationPrimaryUrl(
      {
        id: "alert-2",
        alertType: "GEOFENCE_EXIT",
        vehicleId: "veh-1",
        geofenceId: "gf-deleted",
        geofenceDeleted: true,
        entityType: "GEOFENCE_EVENT",
        actionUrl: null,
      },
      { canViewLiveTracking: true },
    ),
    "/transport/tracking?vehicleId=veh-1&alertId=alert-2",
  );

  // Missing vehicle context falls back cleanly to geofencing zone
  assert.equal(
    resolveNotificationPrimaryUrl(
      {
        id: "alert-3",
        alertType: "GEOFENCE_ENTRY",
        vehicleId: null,
        geofenceId: "gf-1",
        geofenceDeleted: false,
        entityType: "GEOFENCE_EVENT",
        actionUrl: null,
      },
      { canViewLiveTracking: true },
    ),
    "/transport/geofencing?geofenceId=gf-1",
  );

  // Non-geofence notifications keep their own actionUrl unchanged
  assert.equal(
    resolveNotificationPrimaryUrl(
      {
        id: "alert-4",
        alertType: "REQUEST_APPROVED_FOR_DISPATCH",
        vehicleId: null,
        geofenceId: null,
        entityType: "TRANSPORTATION_REQUEST",
        actionUrl: "/transport/trips/schedule/req-1",
      },
      { canViewLiveTracking: true },
    ),
    "/transport/trips/schedule/req-1",
  );
});

test("Header notifications: geofence alerts, badge count, org isolation, permission gating & mark-read", async () => {
  const sfxA = uid("NFA");
  const sfxB = uid("NFB");

  const [orgA, orgB] = await Promise.all([
    prisma.organization.create({
      data: {
        name: `Notif Org A ${sfxA}`,
        code: sfxA.slice(0, 20),
        status: "ACTIVE",
      },
    }),
    prisma.organization.create({
      data: {
        name: `Notif Org B ${sfxB}`,
        code: sfxB.slice(0, 20),
        status: "ACTIVE",
      },
    }),
  ]);

  try {
    await Promise.all([
      prisma.$executeRawUnsafe(
        `SELECT provision_organization_built_in_roles('${orgA.id}'::uuid);`,
      ),
      prisma.$executeRawUnsafe(
        `SELECT provision_organization_built_in_roles('${orgB.id}'::uuid);`,
      ),
    ]);

    const passwordHash = await hash("Notif#1234", 4);
    const [oaA, viewUserA, viewAndReportsUserA, noGpsUserA, tmB] =
      await Promise.all([
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "Org",
            lastName: "Admin",
            email: `oa-${sfxA}@example.com`,
            passwordHash,
            role: "ORGANIZATION_ADMINISTRATOR",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "View",
            lastName: "User",
            email: `view-${sfxA}@example.com`,
            passwordHash,
            role: "CUSTOM",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "FullGps",
            lastName: "User",
            email: `full-${sfxA}@example.com`,
            passwordHash,
            role: "CUSTOM",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "NoGps",
            lastName: "User",
            email: `nogps-${sfxA}@example.com`,
            passwordHash,
            role: "CUSTOM",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgB.id,
            firstName: "TM",
            lastName: "B",
            email: `tmb-${sfxB}@example.com`,
            passwordHash,
            role: "TRANSPORT_MANAGER",
            status: "ACTIVE",
          },
        }),
      ]);

    const tmRoleB = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: orgB.id, slug: "transport-manager" },
    });

    const [viewOnlyRole, viewAndReportsRole, requestsOnlyRole] =
      await Promise.all([
        createCustomRole(orgA.id, oaA.id, {
          name: `Custom GPS Viewer ${sfxA}`,
          permissionCodes: [PERMISSIONS.GPS_VIEW],
        }),
        createCustomRole(orgA.id, oaA.id, {
          name: `Custom GPS + Reports ${sfxA}`,
          permissionCodes: [PERMISSIONS.GPS_VIEW, PERMISSIONS.GPS_REPORTS_VIEW],
        }),
        createCustomRole(orgA.id, oaA.id, {
          name: `Custom Requests Only ${sfxA}`,
          permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
        }),
      ]);

    await prisma.userRoleAssignment.createMany({
      data: [
        { organizationId: orgA.id, userId: viewUserA.id, roleId: viewOnlyRole.id, status: "ACTIVE" },
        { organizationId: orgA.id, userId: viewAndReportsUserA.id, roleId: viewAndReportsRole.id, status: "ACTIVE" },
        { organizationId: orgA.id, userId: noGpsUserA.id, roleId: requestsOnlyRole.id, status: "ACTIVE" },
        { organizationId: orgB.id, userId: tmB.id, roleId: tmRoleB.id, status: "ACTIVE" },
      ],
    });

    const [viewCtx, fullCtx, noGpsCtx, tmBCtx] = await Promise.all([
      resolveAuthorizationContextForUser(viewUserA.id),
      resolveAuthorizationContextForUser(viewAndReportsUserA.id),
      resolveAuthorizationContextForUser(noGpsUserA.id),
      resolveAuthorizationContextForUser(tmB.id),
    ]);

    const [vehA, vehB, gfEntryA, gfExitA, gfOpA, gfB] = await Promise.all([
      prisma.vehicle.create({
        data: {
          organizationId: orgA.id,
          registrationNumber: `AA-${sfxA.slice(-5)}`,
          make: "Toyota",
          model: "Hilux",
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.vehicle.create({
        data: {
          organizationId: orgB.id,
          registrationNumber: `BB-${sfxB.slice(-5)}`,
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.geofence.create({
        data: {
          organizationId: orgA.id,
          name: "Restricted Airfield",
          geometry: POLY as unknown as Prisma.InputJsonValue,
          status: "ACTIVE",
          purpose: "RESTRICTED",
          restrictionRule: "NO_ENTRY",
        },
      }),
      prisma.geofence.create({
        data: {
          organizationId: orgA.id,
          name: "Night Yard",
          geometry: POLY as unknown as Prisma.InputJsonValue,
          status: "ACTIVE",
          purpose: "RESTRICTED",
          restrictionRule: "NO_EXIT",
        },
      }),
      prisma.geofence.create({
        data: {
          organizationId: orgA.id,
          name: "HQ Depot",
          geometry: POLY as unknown as Prisma.InputJsonValue,
          status: "ACTIVE",
          purpose: "OPERATIONAL",
        },
      }),
      prisma.geofence.create({
        data: {
          organizationId: orgB.id,
          name: "Org B Yard",
          geometry: POLY as unknown as Prisma.InputJsonValue,
          status: "ACTIVE",
          purpose: "RESTRICTED",
          restrictionRule: "NO_ENTRY",
        },
      }),
    ]);

    const [gfNoEntryAlert, gfNoExitAlert, nonGfAlertForView, deletedGfAlert, foreignAlertB, staleGfForNoGps, reqAlertForNoGps, fullUserAlert] =
      await Promise.all([
        prisma.alert.create({
          data: {
            organizationId: orgA.id,
            vehicleId: vehA.id,
            geofenceId: gfEntryA.id,
            recipientUserId: viewUserA.id,
            alertType: "GEOFENCE_RESTRICTED_ENTRY_VIOLATION",
            severity: "CRITICAL",
            title: "Restricted zone entry",
            message: "Entered Restricted Airfield",
            entityType: "GEOFENCE_EVENT",
            actionUrl: "/transport/geofencing",
            occurredAt: new Date("2026-12-20T10:03:00.000Z"),
          },
        }),
        prisma.alert.create({
          data: {
            organizationId: orgA.id,
            vehicleId: vehA.id,
            geofenceId: gfExitA.id,
            recipientUserId: viewUserA.id,
            alertType: "GEOFENCE_RESTRICTED_EXIT_VIOLATION",
            severity: "WARNING",
            title: "Restricted zone exit",
            message: "Exited Night Yard",
            entityType: "GEOFENCE_EVENT",
            actionUrl: "/transport/geofencing",
            occurredAt: new Date("2026-12-20T10:02:00.000Z"),
          },
        }),
        prisma.alert.create({
          data: {
            organizationId: orgA.id,
            recipientUserId: viewUserA.id,
            alertType: "REQUEST_SUBMITTED",
            severity: "INFO",
            title: "Request submitted",
            message: "Normal workflow notification",
            entityType: "TRANSPORTATION_REQUEST",
            entityId: "req-1",
            actionUrl: "/department/requests/req-1",
            occurredAt: new Date("2026-12-20T10:01:00.000Z"),
          },
        }),
        prisma.alert.create({
          data: {
            organizationId: orgA.id,
            vehicleId: vehA.id,
            geofenceId: gfOpA.id,
            recipientUserId: viewUserA.id,
            alertType: "GEOFENCE_ENTRY",
            severity: "INFO",
            title: "Soft-deleted alert",
            message: "Should not appear",
            entityType: "GEOFENCE_EVENT",
            occurredAt: new Date("2026-12-20T10:04:00.000Z"),
            deletedAt: new Date(),
          },
        }),
        prisma.alert.create({
          data: {
            organizationId: orgB.id,
            vehicleId: vehB.id,
            geofenceId: gfB.id,
            recipientUserId: tmB.id,
            alertType: "GEOFENCE_RESTRICTED_ENTRY_VIOLATION",
            severity: "CRITICAL",
            title: "Org B Violation",
            message: "Foreign org alert",
            entityType: "GEOFENCE_EVENT",
            occurredAt: new Date("2026-12-20T10:05:00.000Z"),
          },
        }),
        prisma.alert.create({
          data: {
            organizationId: orgA.id,
            vehicleId: vehA.id,
            geofenceId: gfOpA.id,
            recipientUserId: noGpsUserA.id,
            alertType: "GEOFENCE_ENTRY",
            severity: "INFO",
            title: "Stale geofence alert",
            message: "Should be gated without gps:view",
            entityType: "GEOFENCE_EVENT",
            occurredAt: new Date("2026-12-20T10:05:00.000Z"),
          },
        }),
        prisma.alert.create({
          data: {
            organizationId: orgA.id,
            recipientUserId: noGpsUserA.id,
            alertType: "REQUEST_APPROVED",
            severity: "INFO",
            title: "Request approved",
            message: "Department approval complete",
            entityType: "TRANSPORTATION_REQUEST",
            entityId: "req-2",
            actionUrl: "/department/requests/req-2",
            occurredAt: new Date("2026-12-20T10:04:00.000Z"),
          },
        }),
        prisma.alert.create({
          data: {
            organizationId: orgA.id,
            vehicleId: vehA.id,
            geofenceId: gfOpA.id,
            recipientUserId: viewAndReportsUserA.id,
            alertType: "GEOFENCE_ENTRY",
            severity: "INFO",
            title: "Operational Depot Entry",
            message: "Entered HQ Depot",
            entityType: "GEOFENCE_EVENT",
            occurredAt: new Date("2026-12-20T10:06:00.000Z"),
          },
        }),
      ]);

    // 1. Custom gps:view-only user receives geofence alerts + non-geofence alert, correct metadata & unread count
    const viewPayload = await getHeaderNotificationsForActor({
      organizationId: orgA.id,
      userId: viewUserA.id,
      authContext: viewCtx,
    });
    assert.equal(viewPayload.unreadCount, 3);
    assert.equal(viewPayload.notifications.length, 3);
    assert.equal(viewPayload.capabilities.canViewLiveTracking, true);
    assert.equal(viewPayload.capabilities.canViewGpsReports, false);

    assert.equal(viewPayload.notifications[0].id, gfNoEntryAlert.id);
    assert.equal(viewPayload.notifications[0].restrictionRule, "NO_ENTRY");
    assert.equal(viewPayload.notifications[0].geofenceName, "Restricted Airfield");
    assert.equal(viewPayload.notifications[0].vehicleRegistrationNumber, vehA.registrationNumber);
    assert.equal(
      viewPayload.notifications[0].actionUrl,
      `/transport/tracking?vehicleId=${vehA.id}&focusGeofenceId=${gfEntryA.id}&alertId=${gfNoEntryAlert.id}`,
    );

    assert.equal(viewPayload.notifications[1].id, gfNoExitAlert.id);
    assert.equal(viewPayload.notifications[1].restrictionRule, "NO_EXIT");
    assert.equal(viewPayload.notifications[1].geofenceName, "Night Yard");

    // Non-geofence notification preserved intact
    assert.equal(viewPayload.notifications[2].id, nonGfAlertForView.id);
    assert.equal(viewPayload.notifications[2].actionUrl, "/department/requests/req-1");
    assert.equal(
      viewPayload.notifications.some((n) => n.id === deletedGfAlert.id),
      false,
    );
    assert.equal(
      viewPayload.notifications.some((n) => n.id === foreignAlertB.id),
      false,
    );

    // 2. Custom role with gps:view + gps:reports:view gets Replay capability too
    const fullPayload = await getHeaderNotificationsForActor({
      organizationId: orgA.id,
      userId: viewAndReportsUserA.id,
      authContext: fullCtx,
    });
    assert.equal(fullPayload.unreadCount, 1);
    assert.equal(fullPayload.capabilities.canViewLiveTracking, true);
    assert.equal(fullPayload.capabilities.canViewGpsReports, true);
    assert.equal(fullPayload.notifications[0].id, fullUserAlert.id);

    // 3. User without gps:view NEVER sees geofence alerts even if targeted, while keeping non-geofence alerts
    const noGpsPayload = await getHeaderNotificationsForActor({
      organizationId: orgA.id,
      userId: noGpsUserA.id,
      authContext: noGpsCtx,
    });
    assert.equal(noGpsPayload.unreadCount, 1);
    assert.equal(noGpsPayload.capabilities.canViewLiveTracking, false);
    assert.deepEqual(
      noGpsPayload.notifications.map((n) => n.id),
      [reqAlertForNoGps.id],
    );
    assert.equal(
      noGpsPayload.notifications.some((n) => n.id === staleGfForNoGps.id),
      false,
    );

    // 4. Cross-org mark-read attempt from Org A cannot touch Org B alert
    const crossOrgMark = await markHeaderNotificationsReadForActor({
      organizationId: orgA.id,
      userId: viewUserA.id,
      authContext: viewCtx,
      notificationId: foreignAlertB.id,
    });
    assert.equal(crossOrgMark.unreadCount, 3);
    const foreignCheck = await prisma.alert.findUniqueOrThrow({
      where: { id: foreignAlertB.id },
    });
    assert.equal(foreignCheck.readAt, null);
    assert.equal(foreignCheck.status, "OPEN");

    // Org B's own TM sees its alert untouched
    const orgBPayload = await getHeaderNotificationsForActor({
      organizationId: orgB.id,
      userId: tmB.id,
      authContext: tmBCtx,
    });
    assert.equal(orgBPayload.unreadCount, 1);
    assert.equal(orgBPayload.notifications[0].id, foreignAlertB.id);

    // 5. Clicking geofence notification marks it read + acknowledged and updates unread count accurately
    const afterClickOne = await markHeaderNotificationsReadForActor({
      organizationId: orgA.id,
      userId: viewUserA.id,
      authContext: viewCtx,
      notificationId: gfNoEntryAlert.id,
    });
    assert.equal(afterClickOne.unreadCount, 2);

    const updatedGfAlert = await prisma.alert.findUniqueOrThrow({
      where: { id: gfNoEntryAlert.id },
    });
    assert.notEqual(updatedGfAlert.readAt, null);
    assert.notEqual(updatedGfAlert.acknowledgedAt, null);
    assert.equal(updatedGfAlert.status, "ACKNOWLEDGED");

    // Other notifications remain unread until marked
    const untouchedReqAlert = await prisma.alert.findUniqueOrThrow({
      where: { id: nonGfAlertForView.id },
    });
    assert.equal(untouchedReqAlert.readAt, null);
  } finally {
    await cleanupOrg(orgA.id);
    await cleanupOrg(orgB.id);
  }
});
