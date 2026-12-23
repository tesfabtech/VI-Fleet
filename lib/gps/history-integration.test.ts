import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "bcryptjs";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { NotFoundError, ValidationError } from "@/lib/driver-trip/types";
import {
  buildOrganizationNavigation,
  buildTransportNavigation,
} from "@/lib/navigation";
import { buildCustomRoleNavigation } from "@/lib/workspace";
import {
  createCustomRole,
  hasGpsReportsAuthority,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import { authorizeGpsReportsAccess } from "./access";
import { registerGpsDevice } from "./device-service";
import {
  getVehicleHistoricalRoute,
  handleHistoricalRouteGet,
} from "./history-service";

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

async function cleanupTestOrganization(
  organizationId: string,
  extraUserIds: string[] = [],
) {
  await prisma.alert.deleteMany({ where: { organizationId } });
  await prisma.geofenceEvent.deleteMany({ where: { organizationId } });
  await prisma.geofenceVehicleState.deleteMany({ where: { organizationId } });
  await prisma.geofenceVehicleAssignment.deleteMany({ where: { organizationId } });
  await prisma.geofence.deleteMany({ where: { organizationId } });
  await prisma.gPSDeviceAuditEvent.deleteMany({ where: { organizationId } });
  await prisma.gPSLocation.deleteMany({ where: { organizationId } });
  await prisma.tripTrackingSummary.deleteMany({ where: { organizationId } });
  await prisma.vehicleTrackingState.deleteMany({ where: { organizationId } });
  await prisma.gPSDevice.deleteMany({ where: { organizationId } });
  await prisma.tripStatusHistory.deleteMany({ where: { organizationId } });
  await prisma.trip.deleteMany({ where: { organizationId } });
  await prisma.transportationRequest.deleteMany({ where: { organizationId } });
  await prisma.driver.deleteMany({ where: { organizationId } });
  await prisma.vehicle.deleteMany({ where: { organizationId } });
  await prisma.userRoleAssignment.deleteMany({ where: { organizationId } });
  await prisma.organizationRole.deleteMany({
    where: { organizationId, roleType: "CUSTOM" },
  });
  await prisma.user.deleteMany({ where: { organizationId } });
  if (extraUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: extraUserIds } } });
  }
  await prisma.department.deleteMany({ where: { organizationId } });
  await prisma.organization.update({
    where: { id: organizationId },
    data: { status: "INACTIVE", deletedAt: new Date() },
  });
}

test("Historical Trip Routes Integration: scoping, trip-to-vehicle check, deterministic tie-breaking, pagination, expired summary & RBAC", async () => {
  const sfxA = uid("HISTA");
  const sfxB = uid("HISTB");

  const [orgA, orgB] = await Promise.all([
    prisma.organization.create({
      data: {
        name: `History Org A ${sfxA}`,
        code: sfxA.slice(0, 20),
        status: "ACTIVE",
      },
    }),
    prisma.organization.create({
      data: {
        name: `History Org B ${sfxB}`,
        code: sfxB.slice(0, 20),
        status: "ACTIVE",
      },
    }),
  ]);

  let sysAdminId: string | null = null;
  try {
    await Promise.all([
      prisma.$executeRawUnsafe(
        `SELECT provision_organization_built_in_roles('${orgA.id}'::uuid);`,
      ),
      prisma.$executeRawUnsafe(
        `SELECT provision_organization_built_in_roles('${orgB.id}'::uuid);`,
      ),
    ]);

    const passwordHash = await hash("HistTest#1234", 4);
    const deptA = await prisma.department.create({
      data: { organizationId: orgA.id, name: "Logistics", status: "ACTIVE" },
    });

    const [orgAdmin, deptUser, customAllowedUser, customDeniedUser, sysAdmin] =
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
            departmentId: deptA.id,
            firstName: "Dept",
            lastName: "User",
            email: `dept-${sfxA}@example.com`,
            passwordHash,
            role: "DEPARTMENT_USER",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "Reports",
            lastName: "Analyst",
            email: `custom-allow-${sfxA}@example.com`,
            passwordHash,
            role: "CUSTOM",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "Fuel",
            lastName: "Clerk",
            email: `custom-deny-${sfxA}@example.com`,
            passwordHash,
            role: "CUSTOM",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: null,
            firstName: "Sys",
            lastName: "Admin",
            email: `sys-${sfxA}@example.com`,
            passwordHash,
            role: "SYSTEM_ADMINISTRATOR",
            status: "ACTIVE",
          },
        }),
      ]);
    sysAdminId = sysAdmin.id;

    const rolesA = await prisma.organizationRole.findMany({
      where: { organizationId: orgA.id },
      select: { id: true, slug: true },
    });
    const bySlug = new Map(rolesA.map((r) => [r.slug, r.id]));

    const [customReportsRole, customNoReportsRole] = await Promise.all([
      createCustomRole(orgA.id, orgAdmin.id, {
        name: `Reports Only Role ${sfxA}`,
        permissionCodes: [PERMISSIONS.GPS_REPORTS_VIEW],
      }),
      createCustomRole(orgA.id, orgAdmin.id, {
        name: `Vehicles View Only ${sfxA}`,
        permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
      }),
    ]);

    await prisma.userRoleAssignment.createMany({
      data: [
        {
          organizationId: orgA.id,
          userId: orgAdmin.id,
          roleId: bySlug.get("org-admin")!,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: deptUser.id,
          roleId: bySlug.get("department-user")!,
          departmentId: deptA.id,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: customAllowedUser.id,
          roleId: customReportsRole.id,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: customDeniedUser.id,
          roleId: customNoReportsRole.id,
          status: "ACTIVE",
        },
      ],
    });

    // RBAC & sidebar permission verification
    const [oaCtx, deptCtx, customAllowCtx, customDenyCtx, sysCtx] =
      await Promise.all([
        resolveAuthorizationContextForUser(orgAdmin.id),
        resolveAuthorizationContextForUser(deptUser.id),
        resolveAuthorizationContextForUser(customAllowedUser.id),
        resolveAuthorizationContextForUser(customDeniedUser.id),
        resolveAuthorizationContextForUser(sysAdmin.id),
      ]);

    assert.equal(hasGpsReportsAuthority(oaCtx!), true);
    assert.equal(hasGpsReportsAuthority(customAllowCtx!), true);
    assert.equal(hasGpsReportsAuthority(customDenyCtx!), false);
    assert.equal(hasGpsReportsAuthority(deptCtx!), false);
    assert.equal(hasGpsReportsAuthority(sysCtx!), false);

    assert.ok(
      buildCustomRoleNavigation(customAllowCtx!).some(
        (item) => item.href === "/transport/trip-history",
      ),
    );
    assert.equal(
      buildCustomRoleNavigation(customDenyCtx!).some(
        (item) => item.href === "/transport/trip-history",
      ),
      false,
    );
    assert.ok(
      buildOrganizationNavigation(oaCtx!).some(
        (item) => item.href === "/transport/trip-history",
      ),
    );
    assert.equal(
      buildTransportNavigation(sysCtx!).some(
        (item) => item.href === "/transport/trip-history",
      ),
      false,
    );

    // API RBAC denial without gps:reports:view, plus custom role allowed
    const denyApiReq = new NextRequest(
      `http://localhost:3000/api/v1/organization/reports/tracking/history?vehicleId=11111111-1111-4111-8111-111111111111`,
    );
    const unauthRes = await handleHistoricalRouteGet(denyApiReq, async () => null);
    assert.equal(unauthRes.status, 403);
    const customDenyRes = await handleHistoricalRouteGet(denyApiReq, async () =>
      authorizeGpsReportsAccess(customDenyCtx),
    );
    assert.equal(customDenyRes.status, 403);
    const sysDenyRes = await handleHistoricalRouteGet(denyApiReq, async () =>
      authorizeGpsReportsAccess(sysCtx),
    );
    assert.equal(sysDenyRes.status, 403);

    // Create Vehicles, Driver, and Trips
    const [v1, v2, vOrgB, driver] = await Promise.all([
      prisma.vehicle.create({
        data: {
          organizationId: orgA.id,
          registrationNumber: `H1-${sfxA.slice(-5)}`,
          make: "Toyota",
          model: "Hilux",
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.vehicle.create({
        data: {
          organizationId: orgA.id,
          registrationNumber: `H2-${sfxA.slice(-5)}`,
          make: "Isuzu",
          model: "NPR",
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.vehicle.create({
        data: {
          organizationId: orgB.id,
          registrationNumber: `HB-${sfxB.slice(-5)}`,
          make: "Ford",
          model: "Ranger",
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.driver.create({
        data: {
          organizationId: orgA.id,
          firstName: "Bekele",
          lastName: "Tadesse",
          licenseNumber: `LIC-${sfxA}`,
          status: "ACTIVE",
        },
      }),
    ]);

    const reg1 = await registerGpsDevice(
      {
        deviceIdentifier: `DEV-H1-${sfxA}`,
        sourceType: "HARDWARE",
        vehicleId: v1.id,
        status: "ACTIVE",
        isPrimary: true,
      },
      {
        userId: orgAdmin.id,
        actorLabel: "Org Admin",
        organizationId: orgA.id,
      },
    );

    const [req1, req2] = await Promise.all([
      prisma.transportationRequest.create({
        data: {
          organizationId: orgA.id,
          departmentId: deptA.id,
          requestedById: deptUser.id,
          purpose: "Medical Supply Run",
          description: "Routine clinic supply delivery",
          origin: "Addis HQ",
          destination: "Adama Clinic",
          passengerCount: 2,
          requestedStart: new Date("2026-12-10T06:00:00Z"),
          requestedEnd: new Date("2026-12-10T10:00:00Z"),
          status: "APPROVED",
        },
      }),
      prisma.transportationRequest.create({
        data: {
          organizationId: orgA.id,
          departmentId: deptA.id,
          requestedById: deptUser.id,
          purpose: "Expired Historical Trip",
          description: "Archived regional dispatch run",
          origin: "Addis HQ",
          destination: "Hawassa Hub",
          passengerCount: 1,
          requestedStart: new Date("2026-10-01T06:00:00Z"),
          requestedEnd: new Date("2026-10-01T10:00:00Z"),
          status: "APPROVED",
        },
      }),
    ]);

    const [tripV1, expiredTripV2] = await Promise.all([
      prisma.trip.create({
        data: {
          organizationId: orgA.id,
          transportationRequestId: req1.id,
          vehicleId: v1.id,
          driverId: driver.id,
          scheduledStart: req1.requestedStart,
          scheduledEnd: req1.requestedEnd,
          actualStart: new Date("2026-12-10T06:05:00Z"),
          actualEnd: new Date("2026-12-10T09:15:00Z"),
          status: "COMPLETED",
        },
      }),
      prisma.trip.create({
        data: {
          organizationId: orgA.id,
          transportationRequestId: req2.id,
          vehicleId: v2.id,
          driverId: driver.id,
          scheduledStart: req2.requestedStart,
          scheduledEnd: req2.requestedEnd,
          actualStart: new Date("2026-10-01T06:00:00Z"),
          actualEnd: new Date("2026-10-01T09:00:00Z"),
          status: "COMPLETED",
        },
      }),
    ]);

    await prisma.tripTrackingSummary.create({
      data: {
        organizationId: orgA.id,
        tripId: expiredTripV2.id,
        pointCount: 18,
        firstRecordedAt: new Date("2026-10-01T06:00:00Z"),
        lastRecordedAt: new Date("2026-10-01T09:00:00Z"),
        startLatitude: 9.01,
        startLongitude: 38.75,
        endLatitude: 7.05,
        endLongitude: 38.47,
        gpsDistanceKm: 274.5,
        maxSpeedKmh: 82,
        avgSpeedKmh: 61,
        movingDurationSeconds: 9800,
        stationaryDurationSeconds: 1000,
        routeGeometry: {
          type: "LineString",
          coordinates: [
            [38.75, 9.01],
            [38.47, 7.05],
          ],
        },
        sourceTypesUsed: ["HARDWARE"],
        finalizedAt: new Date("2026-10-01T09:02:00Z"),
        expiresAt: new Date("2026-12-30T09:02:00Z"),
      },
    });

    // Insert 4 GPS locations for v1/tripV1 including identical timestamp tie-breaker check
    const sameTs = new Date("2026-12-10T06:10:00Z");
    const loc1 = await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: v1.id,
        gpsDeviceId: reg1.device.id,
        tripId: tripV1.id,
        sourceType: "HARDWARE",
        latitude: 9.01,
        longitude: 38.75,
        speed: 30,
        heading: 100,
        recordedAt: sameTs,
      },
    });
    const loc2 = await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: v1.id,
        gpsDeviceId: null,
        tripId: tripV1.id,
        sourceType: "SIMULATOR",
        latitude: 9.02,
        longitude: 38.76,
        speed: 45,
        heading: 110,
        recordedAt: sameTs, // Identical timestamp -> must tie-break after loc1 by id ASC!
      },
    });
    const locEarly = await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: v1.id,
        gpsDeviceId: reg1.device.id,
        tripId: tripV1.id,
        sourceType: "HARDWARE",
        latitude: 9.005,
        longitude: 38.745,
        recordedAt: new Date("2026-12-10T06:06:00Z"),
      },
    });
    const locLate = await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: v1.id,
        gpsDeviceId: reg1.device.id,
        tripId: tripV1.id,
        sourceType: "HARDWARE",
        latitude: 9.04,
        longitude: 38.79,
        recordedAt: new Date("2026-12-10T06:30:00Z"),
      },
    });

    // Cross-org vehicle rejected cleanly (both service and API 404)
    await assert.rejects(
      () => getVehicleHistoricalRoute(orgA.id, { vehicleId: vOrgB.id }),
      NotFoundError,
    );
    const crossOrgApiRes = await handleHistoricalRouteGet(
      new NextRequest(
        `http://localhost:3000/api/v1/organization/reports/tracking/history?vehicleId=${vOrgB.id}`,
      ),
      async () => authorizeGpsReportsAccess(customAllowCtx),
    );
    assert.equal(crossOrgApiRes.status, 404);

    // Custom role WITH gps:reports:view receives 200 OK from API
    const customAllowApiRes = await handleHistoricalRouteGet(
      new NextRequest(
        `http://localhost:3000/api/v1/organization/reports/tracking/history?vehicleId=${v1.id}&tripId=${tripV1.id}`,
      ),
      async () => authorizeGpsReportsAccess(customAllowCtx),
    );
    assert.equal(customAllowApiRes.status, 200);

    // Trip belonging to another vehicle in same org rejected cleanly
    await assert.rejects(
      () =>
        getVehicleHistoricalRoute(orgA.id, {
          vehicleId: v1.id,
          tripId: expiredTripV2.id,
        }),
      ValidationError,
    );

    // Chronological ordering + id tie-breaking
    const fullRoute = await getVehicleHistoricalRoute(orgA.id, {
      vehicleId: v1.id,
      tripId: tripV1.id,
    });
    assert.equal(fullRoute.rawGpsStatus, "AVAILABLE");
    assert.equal(fullRoute.pagination.totalCount, 4);
    assert.equal(fullRoute.pagination.hasMore, false);
    assert.equal(fullRoute.trip?.driver?.firstName, "Bekele");
    assert.deepEqual(
      fullRoute.points.map((p) => p.id),
      [
        locEarly.id.toString(),
        loc1.id.toString(),
        loc2.id.toString(),
        locLate.id.toString(),
      ],
    );

    // Bounded pagination check
    const page1 = await getVehicleHistoricalRoute(orgA.id, {
      vehicleId: v1.id,
      tripId: tripV1.id,
      limit: 2,
      offset: 0,
    });
    assert.equal(page1.pagination.returnedCount, 2);
    assert.equal(page1.pagination.totalCount, 4);
    assert.equal(page1.pagination.hasMore, true);

    const page2 = await getVehicleHistoricalRoute(orgA.id, {
      vehicleId: v1.id,
      tripId: tripV1.id,
      limit: 2,
      offset: 2,
    });
    assert.equal(page2.pagination.returnedCount, 2);
    assert.equal(page2.pagination.hasMore, false);

    // Empty time window returns clean EMPTY status
    const emptyRoute = await getVehicleHistoricalRoute(orgA.id, {
      vehicleId: v1.id,
      start: "2026-12-01T00:00:00Z",
      end: "2026-12-02T00:00:00Z",
    });
    assert.equal(emptyRoute.points.length, 0);
    assert.equal(emptyRoute.rawGpsStatus, "EMPTY");

    // Expired raw GPS with retained 70-day summary
    const expiredSummaryRoute = await getVehicleHistoricalRoute(orgA.id, {
      vehicleId: v2.id,
      tripId: expiredTripV2.id,
    });
    assert.equal(expiredSummaryRoute.points.length, 0);
    assert.equal(expiredSummaryRoute.rawGpsStatus, "EXPIRED_SUMMARY_ONLY");
    assert.equal(expiredSummaryRoute.trip?.trackingSummary?.pointCount, 18);
    assert.equal(
      expiredSummaryRoute.trip?.trackingSummary?.routeGeometry?.coordinates.length,
      2,
    );
  } finally {
    await cleanupTestOrganization(orgA.id, sysAdminId ? [sysAdminId] : []);
    await cleanupTestOrganization(orgB.id);
  }
});
