import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ValidationError } from "@/lib/driver-trip/types";
import {
  createCustomRole,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import { getLatestTripSmartphoneLocation } from "./query-service";
import { handleTripLiveLocationGet } from "./trip-live-location-handler";

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

async function cleanupTestOrganization(organizationId: string) {
  await prisma.gPSLocation.deleteMany({ where: { organizationId } });
  await prisma.vehicleTrackingState.deleteMany({ where: { organizationId } });
  await prisma.smartphoneTrackingSession.deleteMany({ where: { organizationId } });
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
  await prisma.department.deleteMany({ where: { organizationId } });
  await prisma.organization.update({
    where: { id: organizationId },
    data: { status: "INACTIVE", deletedAt: new Date() },
  });
}

test("Trip-specific smartphone live location: query service & API security/contract", async () => {
  const sfxA = uid("TLLA");
  const sfxB = uid("TLLB");

  const [orgA, orgB] = await Promise.all([
    prisma.organization.create({
      data: {
        name: `Trip Live Loc Org A ${sfxA}`,
        code: sfxA.slice(0, 20),
        status: "ACTIVE",
      },
    }),
    prisma.organization.create({
      data: {
        name: `Trip Live Loc Org B ${sfxB}`,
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

    const passwordHash = await hash("TripLive#1234", 4);

    const [deptA1, deptA2, deptB1] = await Promise.all([
      prisma.department.create({
        data: { organizationId: orgA.id, name: "Operations A1", status: "ACTIVE" },
      }),
      prisma.department.create({
        data: { organizationId: orgA.id, name: "Finance A2", status: "ACTIVE" },
      }),
      prisma.department.create({
        data: { organizationId: orgB.id, name: "Operations B1", status: "ACTIVE" },
      }),
    ]);

    const [
      orgAdminA,
      tmA,
      deptScopedUserA1,
      noTripPermUserA,
      driverUserA,
      driverUserA2,
      driverUserA3,
      driverUserB,
    ] = await Promise.all([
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
          firstName: "Transport",
          lastName: "Manager",
          email: `tm-${sfxA}@example.com`,
          passwordHash,
          role: "TRANSPORT_MANAGER",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          departmentId: deptA1.id,
          firstName: "Scoped",
          lastName: "Viewer",
          email: `scoped-${sfxA}@example.com`,
          passwordHash,
          role: "CUSTOM",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          departmentId: deptA1.id,
          firstName: "NoPerm",
          lastName: "User",
          email: `noperm-${sfxA}@example.com`,
          passwordHash,
          role: "CUSTOM",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          firstName: "Driver",
          lastName: "Alpha",
          email: `drva-${sfxA}@example.com`,
          passwordHash,
          role: "DRIVER",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          firstName: "Driver",
          lastName: "Alpha2",
          email: `drva2-${sfxA}@example.com`,
          passwordHash,
          role: "DRIVER",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          firstName: "Driver",
          lastName: "Alpha3",
          email: `drva3-${sfxA}@example.com`,
          passwordHash,
          role: "DRIVER",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgB.id,
          firstName: "Driver",
          lastName: "Beta",
          email: `drvb-${sfxB}@example.com`,
          passwordHash,
          role: "DRIVER",
          status: "ACTIVE",
        },
      }),
    ]);

    const rolesA = await prisma.organizationRole.findMany({
      where: { organizationId: orgA.id },
      select: { id: true, slug: true },
    });
    const bySlugA = new Map(rolesA.map((r) => [r.slug, r.id]));

    const [deptTripViewRole, noTripPermRole] = await Promise.all([
      createCustomRole(orgA.id, orgAdminA.id, {
        name: `Dept Trips View ${sfxA}`,
        permissionCodes: [PERMISSIONS.TRIPS_VIEW],
        scopeAllowed: "DEPARTMENT_ONLY",
      }),
      createCustomRole(orgA.id, orgAdminA.id, {
        name: `Vehicles Only ${sfxA}`,
        permissionCodes: [PERMISSIONS.VEHICLES_VIEW],
      }),
    ]);

    await prisma.userRoleAssignment.createMany({
      data: [
        {
          organizationId: orgA.id,
          userId: orgAdminA.id,
          roleId: bySlugA.get("org-admin")!,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: tmA.id,
          roleId: bySlugA.get("transport-manager")!,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: deptScopedUserA1.id,
          roleId: deptTripViewRole.id,
          departmentId: deptA1.id,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: noTripPermUserA.id,
          roleId: noTripPermRole.id,
          status: "ACTIVE",
        },
      ],
    });

    const [vehicleA1, vehicleA2, vehicleA3, vehicleB1, driverA, driverA2, driverA3, driverB] =
      await Promise.all([
        prisma.vehicle.create({
          data: {
            organizationId: orgA.id,
            registrationNumber: `TLL-A1-${sfxA.slice(-4)}`,
            status: "ACTIVE",
            availability: "ASSIGNED",
          },
        }),
        prisma.vehicle.create({
          data: {
            organizationId: orgA.id,
            registrationNumber: `TLL-A2-${sfxA.slice(-4)}`,
            status: "ACTIVE",
            availability: "ASSIGNED",
          },
        }),
        prisma.vehicle.create({
          data: {
            organizationId: orgA.id,
            registrationNumber: `TLL-A3-${sfxA.slice(-4)}`,
            status: "ACTIVE",
            availability: "ASSIGNED",
          },
        }),
        prisma.vehicle.create({
          data: {
            organizationId: orgB.id,
            registrationNumber: `TLL-B1-${sfxB.slice(-4)}`,
            status: "ACTIVE",
            availability: "ASSIGNED",
          },
        }),
        prisma.driver.create({
          data: {
            organizationId: orgA.id,
            userId: driverUserA.id,
            firstName: "Driver",
            lastName: "Alpha",
            licenseNumber: `LIC-A-${sfxA.slice(-5)}`,
            status: "ACTIVE",
          },
        }),
        prisma.driver.create({
          data: {
            organizationId: orgA.id,
            userId: driverUserA2.id,
            firstName: "Driver",
            lastName: "Alpha2",
            licenseNumber: `LIC-A2-${sfxA.slice(-5)}`,
            status: "ACTIVE",
          },
        }),
        prisma.driver.create({
          data: {
            organizationId: orgA.id,
            userId: driverUserA3.id,
            firstName: "Driver",
            lastName: "Alpha3",
            licenseNumber: `LIC-A3-${sfxA.slice(-5)}`,
            status: "ACTIVE",
          },
        }),
        prisma.driver.create({
          data: {
            organizationId: orgB.id,
            userId: driverUserB.id,
            firstName: "Driver",
            lastName: "Beta",
            licenseNumber: `LIC-B-${sfxB.slice(-5)}`,
            status: "ACTIVE",
          },
        }),
      ]);

    const now = new Date();
    const start = new Date(now.getTime() - 60 * 60 * 1000);
    const end = new Date(now.getTime() + 60 * 60 * 1000);

    const makeTrip = async (params: {
      organizationId: string;
      departmentId: string;
      requestedById: string;
      vehicleId: string;
      driverId: string;
      purpose: string;
      status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
    }) => {
      const req = await prisma.transportationRequest.create({
        data: {
          organizationId: params.organizationId,
          departmentId: params.departmentId,
          requestedById: params.requestedById,
          purpose: params.purpose,
          description: `${params.purpose} (integration test)`,
          origin: "HQ",
          destination: "Field Site",
          requestedStart: start,
          requestedEnd: end,
          passengerCount: 2,
          status: "APPROVED",
        },
      });
      return prisma.trip.create({
        data: {
          organizationId: params.organizationId,
          transportationRequestId: req.id,
          vehicleId: params.vehicleId,
          driverId: params.driverId,
          scheduledStart: start,
          scheduledEnd: end,
          actualStart: params.status === "SCHEDULED" ? null : start,
          actualEnd:
            params.status === "COMPLETED" || params.status === "CANCELLED"
              ? now
              : null,
          status: params.status,
        },
      });
    };

    const [
      tripInProgressA1,
      tripNoLocationA1,
      tripOtherDeptA2,
      tripCompletedA1,
      tripCancelledA1,
      tripScheduledA1,
      tripOrgB,
    ] = await Promise.all([
      makeTrip({
        organizationId: orgA.id,
        departmentId: deptA1.id,
        requestedById: deptScopedUserA1.id,
        vehicleId: vehicleA1.id,
        driverId: driverA.id,
        purpose: "Active Trip with Smartphone GPS",
        status: "IN_PROGRESS",
      }),
      makeTrip({
        organizationId: orgA.id,
        departmentId: deptA1.id,
        requestedById: deptScopedUserA1.id,
        vehicleId: vehicleA2.id,
        driverId: driverA2.id,
        purpose: "Active Trip without Smartphone GPS",
        status: "IN_PROGRESS",
      }),
      makeTrip({
        organizationId: orgA.id,
        departmentId: deptA2.id,
        requestedById: orgAdminA.id,
        vehicleId: vehicleA3.id,
        driverId: driverA3.id,
        purpose: "Other Department Active Trip",
        status: "IN_PROGRESS",
      }),
      makeTrip({
        organizationId: orgA.id,
        departmentId: deptA1.id,
        requestedById: deptScopedUserA1.id,
        vehicleId: vehicleA1.id,
        driverId: driverA.id,
        purpose: "Completed Trip",
        status: "COMPLETED",
      }),
      makeTrip({
        organizationId: orgA.id,
        departmentId: deptA1.id,
        requestedById: deptScopedUserA1.id,
        vehicleId: vehicleA1.id,
        driverId: driverA.id,
        purpose: "Cancelled Trip",
        status: "CANCELLED",
      }),
      makeTrip({
        organizationId: orgA.id,
        departmentId: deptA1.id,
        requestedById: deptScopedUserA1.id,
        vehicleId: vehicleA1.id,
        driverId: driverA.id,
        purpose: "Scheduled Trip",
        status: "SCHEDULED",
      }),
      makeTrip({
        organizationId: orgB.id,
        departmentId: deptB1.id,
        requestedById: driverUserB.id,
        vehicleId: vehicleB1.id,
        driverId: driverB.id,
        purpose: "Foreign Org Active Trip",
        status: "IN_PROGRESS",
      }),
    ]);

    // Populate VehicleTrackingState with newer coordinates to verify it is NEVER used as smartphone source
    await prisma.vehicleTrackingState.create({
      data: {
        organizationId: orgA.id,
        vehicleId: vehicleA2.id,
        activeTripId: tripNoLocationA1.id,
        activeSourceType: "HARDWARE",
        trackingStatus: "LIVE",
        latitude: new Prisma.Decimal("9.9999999"),
        longitude: new Prisma.Decimal("38.9999999"),
        lastRecordedAt: new Date(now.getTime() + 10_000),
        lastReceivedAt: new Date(now.getTime() + 10_000),
      },
    });

    const t1 = new Date("2026-12-26T08:00:00.000Z");
    const t2 = new Date("2026-12-26T08:05:00.000Z");
    const t3 = new Date("2026-12-26T08:10:00.000Z");

    // 1. Older smartphone point with a NEWER receivedAt (late-arriving older fix)
    await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: vehicleA1.id,
        tripId: tripInProgressA1.id,
        sourceType: "SMARTPHONE",
        latitude: new Prisma.Decimal("9.0100000"),
        longitude: new Prisma.Decimal("38.7100000"),
        accuracy: new Prisma.Decimal("12.50"),
        recordedAt: t1,
        receivedAt: new Date("2026-12-26T08:20:00.000Z"),
      },
    });

    // 2. Newer smartphone point with identical recordedAt tie-break (two rows at t2)
    const tieFirst = await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: vehicleA1.id,
        tripId: tripInProgressA1.id,
        sourceType: "SMARTPHONE",
        latitude: new Prisma.Decimal("9.0200000"),
        longitude: new Prisma.Decimal("38.7200000"),
        accuracy: new Prisma.Decimal("20.00"),
        recordedAt: t2,
        receivedAt: new Date("2026-12-26T08:05:02.000Z"),
      },
    });
    const tieSecond = await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: vehicleA1.id,
        tripId: tripInProgressA1.id,
        sourceType: "SMARTPHONE",
        latitude: new Prisma.Decimal("9.0250000"),
        longitude: new Prisma.Decimal("38.7250000"),
        accuracy: new Prisma.Decimal("250.50"), // >150m must NOT be arbitrarily discarded
        speed: new Prisma.Decimal("42.50"),
        heading: new Prisma.Decimal("180.00"),
        altitude: new Prisma.Decimal("2355.00"),
        isMoving: true,
        recordedAt: t2,
        receivedAt: new Date("2026-12-26T08:05:01.000Z"),
      },
    });

    // 3. Even newer NON-SMARTPHONE points on the SAME trip (must be excluded)
    await prisma.gPSLocation.createMany({
      data: [
        {
          organizationId: orgA.id,
          vehicleId: vehicleA1.id,
          tripId: tripInProgressA1.id,
          sourceType: "HARDWARE",
          latitude: new Prisma.Decimal("9.0300000"),
          longitude: new Prisma.Decimal("38.7300000"),
          recordedAt: t3,
          receivedAt: t3,
        },
        {
          organizationId: orgA.id,
          vehicleId: vehicleA1.id,
          tripId: tripInProgressA1.id,
          sourceType: "OEM",
          latitude: new Prisma.Decimal("9.0310000"),
          longitude: new Prisma.Decimal("38.7310000"),
          recordedAt: t3,
          receivedAt: t3,
        },
        {
          organizationId: orgA.id,
          vehicleId: vehicleA1.id,
          tripId: tripInProgressA1.id,
          sourceType: "SIMULATOR",
          latitude: new Prisma.Decimal("9.0320000"),
          longitude: new Prisma.Decimal("38.7320000"),
          recordedAt: t3,
          receivedAt: t3,
        },
      ],
    });

    // 4. Newer SMARTPHONE point on ANOTHER trip (must not leak)
    await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: vehicleA3.id,
        tripId: tripOtherDeptA2.id,
        sourceType: "SMARTPHONE",
        latitude: new Prisma.Decimal("9.0400000"),
        longitude: new Prisma.Decimal("38.7400000"),
        recordedAt: t3,
        receivedAt: t3,
      },
    });

    // 5. HARDWARE point on tripNoLocationA1 (must still return location: null)
    await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: vehicleA2.id,
        tripId: tripNoLocationA1.id,
        sourceType: "HARDWARE",
        latitude: new Prisma.Decimal("9.0500000"),
        longitude: new Prisma.Decimal("38.7500000"),
        recordedAt: t3,
        receivedAt: t3,
      },
    });

    // 6. SMARTPHONE points on completed and cancelled trips (must NOT be returned as active)
    await prisma.gPSLocation.createMany({
      data: [
        {
          organizationId: orgA.id,
          vehicleId: vehicleA1.id,
          tripId: tripCompletedA1.id,
          sourceType: "SMARTPHONE",
          latitude: new Prisma.Decimal("9.0600000"),
          longitude: new Prisma.Decimal("38.7600000"),
          recordedAt: t3,
          receivedAt: t3,
        },
        {
          organizationId: orgA.id,
          vehicleId: vehicleA1.id,
          tripId: tripCancelledA1.id,
          sourceType: "SMARTPHONE",
          latitude: new Prisma.Decimal("9.0700000"),
          longitude: new Prisma.Decimal("38.7700000"),
          recordedAt: t3,
          receivedAt: t3,
        },
      ],
    });

    // 7. SMARTPHONE point in Org B
    await prisma.gPSLocation.create({
      data: {
        organizationId: orgB.id,
        vehicleId: vehicleB1.id,
        tripId: tripOrgB.id,
        sourceType: "SMARTPHONE",
        latitude: new Prisma.Decimal("8.9900000"),
        longitude: new Prisma.Decimal("38.8800000"),
        recordedAt: t3,
        receivedAt: t3,
      },
    });

    // ---- Service tests ----

    // Invalid UUID throws ValidationError
    await assert.rejects(
      () => getLatestTripSmartphoneLocation(orgA.id, "not-a-uuid"),
      (err: unknown) => err instanceof ValidationError && err.statusCode === 422,
    );

    // Latest smartphone position ordered by recordedAt DESC, id DESC (ignores newer receivedAt on older recordedAt, ignores non-SMARTPHONE, ignores other trips)
    const activeRes = await getLatestTripSmartphoneLocation(
      orgA.id,
      tripInProgressA1.id,
    );
    assert.ok(activeRes);
    assert.equal(activeRes.trip.id, tripInProgressA1.id);
    assert.equal(activeRes.trip.status, "IN_PROGRESS");
    assert.ok(activeRes.location);
    assert.ok(tieSecond.id > tieFirst.id);
    assert.equal(activeRes.location.id, tieSecond.id.toString());
    assert.equal(activeRes.location.tripId, tripInProgressA1.id);
    assert.equal(activeRes.location.sourceType, "SMARTPHONE");
    assert.equal(activeRes.location.latitude, 9.025);
    assert.equal(activeRes.location.longitude, 38.725);
    assert.equal(activeRes.location.recordedAt, t2.toISOString());
    assert.equal(
      activeRes.location.receivedAt,
      "2026-12-26T08:05:01.000Z",
    );
    assert.equal(activeRes.location.accuracyM, 250.5);
    assert.equal(activeRes.location.speedKmh, 42.5);
    assert.equal(activeRes.location.headingDeg, 180);
    assert.equal(activeRes.location.altitudeM, 2355);
    assert.equal(activeRes.location.isMoving, true);

    // Cross-org isolation: Org A cannot see Org B's trip
    const crossOrgRes = await getLatestTripSmartphoneLocation(
      orgA.id,
      tripOrgB.id,
    );
    assert.equal(crossOrgRes, null);

    // Missing SMARTPHONE GPS returns location: null (even with HARDWARE point & VehicleTrackingState)
    const noLocRes = await getLatestTripSmartphoneLocation(
      orgA.id,
      tripNoLocationA1.id,
    );
    assert.ok(noLocRes);
    assert.equal(noLocRes.trip.status, "IN_PROGRESS");
    assert.equal(noLocRes.location, null);

    // Non-IN_PROGRESS trips never return live location
    for (const [trip, expectedStatus] of [
      [tripCompletedA1, "COMPLETED"],
      [tripCancelledA1, "CANCELLED"],
      [tripScheduledA1, "SCHEDULED"],
    ] as const) {
      const res = await getLatestTripSmartphoneLocation(orgA.id, trip.id);
      assert.ok(res);
      assert.equal(res.trip.status, expectedStatus);
      assert.equal(res.location, null);
    }

    // ---- API handler tests ----

    const [tmCtxA, scopedCtxA1, noPermCtxA] = await Promise.all([
      resolveAuthorizationContextForUser(tmA.id),
      resolveAuthorizationContextForUser(deptScopedUserA1.id),
      resolveAuthorizationContextForUser(noTripPermUserA.id),
    ]);
    assert.ok(tmCtxA);
    assert.ok(scopedCtxA1);
    assert.ok(noPermCtxA);

    // 1. Unauthenticated -> 401
    const unauthRes = await handleTripLiveLocationGet(tripInProgressA1.id, {
      resolveAuthContext: async () => null,
    });
    assert.equal(unauthRes.status, 401);
    const unauthJson = await unauthRes.json();
    assert.equal(unauthJson.ok, false);
    assert.equal(unauthJson.code, "UNAUTHORIZED");

    // 2. Authenticated without trip permission -> 403
    const forbiddenRes = await handleTripLiveLocationGet(tripInProgressA1.id, {
      resolveAuthContext: async () => noPermCtxA,
    });
    assert.equal(forbiddenRes.status, 403);
    const forbiddenJson = await forbiddenRes.json();
    assert.equal(forbiddenJson.ok, false);
    assert.equal(forbiddenJson.code, "FORBIDDEN");

    // 3. Invalid tripId -> 422
    const invalidRes = await handleTripLiveLocationGet("bad-id", {
      resolveAuthContext: async () => tmCtxA,
    });
    assert.equal(invalidRes.status, 422);

    // 4. Org-wide Transport Manager gets AVAILABLE location
    const okRes = await handleTripLiveLocationGet(tripInProgressA1.id, {
      resolveAuthContext: async () => tmCtxA,
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.data.tripId, tripInProgressA1.id);
    assert.equal(okJson.data.tripStatus, "IN_PROGRESS");
    assert.equal(okJson.data.isLiveTrackable, true);
    assert.equal(okJson.data.availability, "AVAILABLE");
    assert.equal(okJson.data.location.latitude, 9.025);
    assert.equal(okJson.data.location.longitude, 38.725);
    assert.equal(okJson.data.location.sourceType, "SMARTPHONE");
    assert.equal(okJson.data.location.recordedAt, t2.toISOString());
    assert.equal(okJson.data.location.accuracyM, 250.5);
    // No driver PII leaked
    assert.equal("driver" in okJson.data, false);
    assert.equal("driverId" in okJson.data, false);

    // 5. Department-scoped user CAN access trip in their own department
    const scopedAllowRes = await handleTripLiveLocationGet(
      tripInProgressA1.id,
      {
        resolveAuthContext: async () => scopedCtxA1,
      },
    );
    assert.equal(scopedAllowRes.status, 200);
    const scopedAllowJson = await scopedAllowRes.json();
    assert.equal(scopedAllowJson.data.availability, "AVAILABLE");

    // 6. Department-scoped user gets 404 for trip in another department
    const scopedDenyRes = await handleTripLiveLocationGet(tripOtherDeptA2.id, {
      resolveAuthContext: async () => scopedCtxA1,
    });
    assert.equal(scopedDenyRes.status, 404);
    const scopedDenyJson = await scopedDenyRes.json();
    assert.equal(scopedDenyJson.ok, false);
    assert.equal(scopedDenyJson.code, "NOT_FOUND");

    // 7. Cross-org trip returns 404 (no existence leak)
    const crossOrgApiRes = await handleTripLiveLocationGet(tripOrgB.id, {
      resolveAuthContext: async () => tmCtxA,
    });
    assert.equal(crossOrgApiRes.status, 404);

    // 8. Missing smartphone GPS returns 200 NO_LOCATION
    const noLocApiRes = await handleTripLiveLocationGet(tripNoLocationA1.id, {
      resolveAuthContext: async () => tmCtxA,
    });
    assert.equal(noLocApiRes.status, 200);
    const noLocJson = await noLocApiRes.json();
    assert.equal(noLocJson.data.tripStatus, "IN_PROGRESS");
    assert.equal(noLocJson.data.isLiveTrackable, true);
    assert.equal(noLocJson.data.availability, "NO_LOCATION");
    assert.equal(noLocJson.data.location, null);

    // 9. Completed / Cancelled trips return 200 TRIP_NOT_IN_PROGRESS
    const completedApiRes = await handleTripLiveLocationGet(
      tripCompletedA1.id,
      {
        resolveAuthContext: async () => tmCtxA,
      },
    );
    assert.equal(completedApiRes.status, 200);
    const completedJson = await completedApiRes.json();
    assert.equal(completedJson.data.tripStatus, "COMPLETED");
    assert.equal(completedJson.data.isLiveTrackable, false);
    assert.equal(completedJson.data.availability, "TRIP_NOT_IN_PROGRESS");
    assert.equal(completedJson.data.location, null);

    const cancelledApiRes = await handleTripLiveLocationGet(
      tripCancelledA1.id,
      {
        resolveAuthContext: async () => tmCtxA,
      },
    );
    assert.equal(cancelledApiRes.status, 200);
    const cancelledJson = await cancelledApiRes.json();
    assert.equal(cancelledJson.data.tripStatus, "CANCELLED");
    assert.equal(cancelledJson.data.isLiveTrackable, false);
    assert.equal(cancelledJson.data.availability, "TRIP_NOT_IN_PROGRESS");
    assert.equal(cancelledJson.data.location, null);

    // 10. Unexpected DB error returns 500
    const serverErrRes = await handleTripLiveLocationGet(tripInProgressA1.id, {
      resolveAuthContext: async () => tmCtxA,
      loadLocation: async () => {
        throw new Error("Database connection lost");
      },
    });
    assert.equal(serverErrRes.status, 500);
    const serverErrJson = await serverErrRes.json();
    assert.equal(serverErrJson.ok, false);
    assert.equal(serverErrJson.code, "INTERNAL_SERVER_ERROR");
  } finally {
    await cleanupTestOrganization(orgA.id);
    await cleanupTestOrganization(orgB.id);
  }
});
