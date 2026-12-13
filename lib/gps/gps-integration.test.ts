import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "bcryptjs";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  hasGpsReportsAuthority,
  hasOperationalGpsAuthority,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import {
  approvePrimaryRecovery,
  authenticatePersistentGpsDevice,
  clearManualSourceOverride,
  registerGpsDevice,
  setManualSourceOverride,
} from "./device-service";
import { processNormalizedGpsBatch } from "./ingestion-service";
import { subscribeOrganizationTrackingUpdates } from "./realtime-hub";
import { runGpsRetentionCleanup } from "./retention-service";
import { resolveDriverActiveTrackingSession } from "./smartphone-session-service";
import {
  getLiveFleetSnapshot,
  getOrganizationTripTrackingReports,
} from "./query-service";
import { finalizeTripTrackingSummary } from "./trip-summary-service";
import { startTrip, completeTrip } from "@/lib/driver-trip/trip-execution-service";
import { assertNoOtherActiveTripInTx } from "@/lib/trips/scheduling-service";
import { POST as ingestRoutePost } from "@/app/api/v1/gps/ingest/route";
import { forwardMoveetFrameToViFleet } from "@/scripts/moveet-gps-bridge.mjs";

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

async function cleanupTestOrganization(organizationId: string) {
  await prisma.alert.deleteMany({ where: { organizationId } });
  await prisma.tripCompletionReportRevision.deleteMany({
    where: { organizationId },
  });
  await prisma.tripCompletionReport.deleteMany({ where: { organizationId } });
  await prisma.tripInterruptionReport.deleteMany({ where: { organizationId } });
  await prisma.geofenceEvent.deleteMany({ where: { organizationId } });
  await prisma.geofence.deleteMany({ where: { organizationId } });
  await prisma.gPSDeviceAuditEvent.deleteMany({ where: { organizationId } });
  await prisma.gPSLocation.deleteMany({ where: { organizationId } });
  await prisma.tripTrackingSummary.deleteMany({ where: { organizationId } });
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

test("Categories B, C, D, E, F, G, H, I, J: Unified GPS ingestion, failover, trip lifecycle, smartphone tracking, RBAC, retention, and Moveet E2E", async () => {
  const suffix = uid("GPS");
  const org = await prisma.organization.create({
    data: {
      name: `GPS Integration Org ${suffix}`,
      code: suffix.slice(0, 20),
      status: "ACTIVE",
    },
  });

  try {
    await prisma.$executeRawUnsafe(
      `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
    );

    const dept = await prisma.department.create({
      data: { organizationId: org.id, name: "Logistics", status: "ACTIVE" },
    });

    const passwordHash = await hash("GpsTest#1234", 4);

    const [orgAdmin, viceOrgAdmin, tmUser, viceTmUser, driverUser, deptUser] =
      await Promise.all([
        prisma.user.create({
          data: {
            organizationId: org.id,
            firstName: "Org",
            lastName: "Admin",
            email: `org-admin-${suffix}@example.com`,
            passwordHash,
            role: "ORGANIZATION_ADMINISTRATOR",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: org.id,
            firstName: "Vice",
            lastName: "OrgAdmin",
            email: `vice-org-${suffix}@example.com`,
            passwordHash,
            role: "VICE_ORGANIZATION_ADMINISTRATOR",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: org.id,
            firstName: "Transport",
            lastName: "Manager",
            email: `tm-${suffix}@example.com`,
            passwordHash,
            role: "TRANSPORT_MANAGER",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: org.id,
            firstName: "Vice",
            lastName: "TM",
            email: `vice-tm-${suffix}@example.com`,
            passwordHash,
            role: "TRANSPORT_MANAGER",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: org.id,
            firstName: "Abebe",
            lastName: "Driver",
            email: `driver-${suffix}@example.com`,
            passwordHash,
            role: "DRIVER",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: org.id,
            departmentId: dept.id,
            firstName: "Dept",
            lastName: "User",
            email: `dept-${suffix}@example.com`,
            passwordHash,
            role: "DEPARTMENT_USER",
            status: "ACTIVE",
          },
        }),
      ]);

    // Create active Driver profile before assigning built-in driver role
    const driver = await prisma.driver.create({
      data: {
        organizationId: org.id,
        userId: driverUser.id,
        firstName: "Abebe",
        lastName: "Driver",
        licenseNumber: `LIC-${suffix}`,
        status: "ACTIVE",
      },
    });

    const roles = await prisma.organizationRole.findMany({
      where: { organizationId: org.id },
      select: { id: true, slug: true },
    });
    const roleBySlug = new Map<string, string>(roles.map((r) => [r.slug, r.id]));

    await prisma.userRoleAssignment.createMany({
      data: [
        {
          organizationId: org.id,
          userId: orgAdmin.id,
          roleId: roleBySlug.get("org-admin")!,
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          userId: viceOrgAdmin.id,
          roleId: roleBySlug.get("vice-org-admin")!,
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          userId: tmUser.id,
          roleId: roleBySlug.get("transport-manager")!,
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          userId: viceTmUser.id,
          roleId: roleBySlug.get("vice-transport-manager")!,
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          userId: driverUser.id,
          roleId: roleBySlug.get("driver")!,
          status: "ACTIVE",
        },
        {
          organizationId: org.id,
          userId: deptUser.id,
          roleId: roleBySlug.get("department-user")!,
          departmentId: dept.id,
          status: "ACTIVE",
        },
      ],
    });

    // Category G: Verify strict RBAC separation
    const [
      orgAdminCtx,
      viceOrgAdminCtx,
      tmCtx,
      viceTmCtx,
      driverCtx,
      deptCtx,
    ] = await Promise.all([
      resolveAuthorizationContextForUser(orgAdmin.id),
      resolveAuthorizationContextForUser(viceOrgAdmin.id),
      resolveAuthorizationContextForUser(tmUser.id),
      resolveAuthorizationContextForUser(viceTmUser.id),
      resolveAuthorizationContextForUser(driverUser.id),
      resolveAuthorizationContextForUser(deptUser.id),
    ]);

    assert.equal(hasOperationalGpsAuthority(tmCtx!, PERMISSIONS.GPS_VIEW), true);
    assert.equal(hasOperationalGpsAuthority(tmCtx!, PERMISSIONS.GPS_MANAGE), true);
    assert.equal(hasOperationalGpsAuthority(tmCtx!, PERMISSIONS.GPS_OVERRIDE), true);
    assert.equal(hasGpsReportsAuthority(tmCtx!), true);

    assert.equal(hasOperationalGpsAuthority(viceTmCtx!, PERMISSIONS.GPS_VIEW), true);
    assert.equal(hasOperationalGpsAuthority(viceTmCtx!, PERMISSIONS.GPS_MANAGE), true);
    assert.equal(hasOperationalGpsAuthority(viceTmCtx!, PERMISSIONS.GPS_OVERRIDE), true);

    // Org Admin & Vice Org Admin: read-only reports YES, operational live GPS NO
    assert.equal(hasGpsReportsAuthority(orgAdminCtx!), true);
    assert.equal(hasGpsReportsAuthority(viceOrgAdminCtx!), true);
    assert.equal(hasOperationalGpsAuthority(orgAdminCtx!, PERMISSIONS.GPS_VIEW), false);
    assert.equal(hasOperationalGpsAuthority(orgAdminCtx!, PERMISSIONS.GPS_MANAGE), false);
    assert.equal(hasOperationalGpsAuthority(viceOrgAdminCtx!, PERMISSIONS.GPS_OVERRIDE), false);

    assert.equal(hasOperationalGpsAuthority(driverCtx!, PERMISSIONS.GPS_VIEW), false);
    assert.equal(hasGpsReportsAuthority(driverCtx!), false);
    assert.equal(hasOperationalGpsAuthority(deptCtx!, PERMISSIONS.GPS_VIEW), false);
    assert.equal(hasGpsReportsAuthority(deptCtx!), false);

    // Provision Vehicle
    const vehicle = await prisma.vehicle.create({
      data: {
        organizationId: org.id,
        registrationNumber: `ET-${suffix.slice(-6)}`,
        make: "Toyota",
        model: "Land Cruiser",
        status: "ACTIVE",
        availability: "AVAILABLE",
      },
    });

    const actor = {
      userId: tmUser.id,
      actorLabel: "Transport Manager",
      organizationId: org.id,
    };

    // Register primary HARDWARE device and backup SIMULATOR device
    const { device: primaryHw, rawToken: hwToken } = await registerGpsDevice(
      {
        deviceIdentifier: `HW-${suffix}`,
        sourceType: "HARDWARE",
        vehicleId: vehicle.id,
        status: "ACTIVE",
        isPrimary: true,
        priority: 10,
        recoveryPolicy: "MANUAL",
        staleThresholdSeconds: 30,
      },
      actor,
    );

    const { device: backupSim, rawToken: simToken } = await registerGpsDevice(
      {
        deviceIdentifier: `SIM-${suffix}`,
        sourceType: "SIMULATOR",
        vehicleId: vehicle.id,
        status: "ACTIVE",
        isPrimary: false,
        priority: 50,
        recoveryPolicy: "MANUAL",
        staleThresholdSeconds: 60,
      },
      actor,
    );

    // Token authentication rejects invalid tokens and resolves bound device
    assert.equal(await authenticatePersistentGpsDevice("vf_gps_invalid_token"), null);
    const authHw = await authenticatePersistentGpsDevice(hwToken);
    assert.equal(authHw?.id, primaryHw.id);

    // Subscribe SSE hub listener to verify live emissions
    const sseEvents: string[] = [];
    const unsubscribe = subscribeOrganizationTrackingUpdates(org.id, (ev) => {
      sseEvents.push(ev.vehicleId);
    });

    try {
      // Category C: Independent vehicle tracking BEFORE any trip + Moveet E2E bridge through /api/v1/gps/ingest
      const tBefore = new Date();
      const simFrame = {
        type: "vehicles",
        data: [
          {
            id: "moveet-v1",
            name: vehicle.registrationNumber,
            type: "car",
            position: [9.005, 38.757],
            speed: 0,
            heading: 0,
            timestamp: tBefore.getTime() - 120_000,
          },
        ],
      };

      // Primary hardware sends first ping at t-60s
      const hwReq = new NextRequest("http://localhost:3000/api/v1/gps/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${hwToken}`,
        },
        body: JSON.stringify({
          latitude: 9.01,
          longitude: 38.76,
          timestamp: new Date(tBefore.getTime() - 60_000).toISOString(),
          speedKmh: 35,
          headingDeg: 90,
          externalEventId: "hw-1",
        }),
      });
      const hwRes = await ingestRoutePost(hwReq);
      assert.equal(hwRes.status, 200);
      const hwJson = await hwRes.json();
      assert.equal(hwJson.data.accepted, 1);
      assert.ok(sseEvents.includes(vehicle.id));

      // Duplicate externalEventId deduplicates idempotently
      const dupRes = await ingestRoutePost(
        new NextRequest("http://localhost:3000/api/v1/gps/ingest", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${hwToken}`,
          },
          body: JSON.stringify({
            latitude: 9.01,
            longitude: 38.76,
            timestamp: new Date(tBefore.getTime() - 60_000).toISOString(),
            speedKmh: 35,
            headingDeg: 90,
            externalEventId: "hw-1",
          }),
        }),
      );
      assert.equal(dupRes.status, 200);
      assert.equal((await dupRes.json()).data.deduplicated, 1);

      // Moveet bridge sends simulator ping while primary is healthy -> stored in GPSLocation,
      // does NOT usurp healthy primary source!
      const bridgeDeliveries = await forwardMoveetFrameToViFleet(simFrame, {
        tokenMap: { "moveet-v1": simToken },
        ingestUrl: "http://localhost:3000/api/v1/gps/ingest",
        nowMs: tBefore.getTime(),
        fetchImpl: async (url, init) =>
          ingestRoutePost(
            new NextRequest(String(url), {
              method: init?.method ?? "POST",
              headers: init?.headers,
              body: init?.body,
            }),
          ),
      });
      assert.equal(bridgeDeliveries.length, 1);
      assert.equal(bridgeDeliveries[0].status, 200);

      let state = await prisma.vehicleTrackingState.findUnique({
        where: { vehicleId: vehicle.id },
      });
      assert.equal(state?.activeGpsDeviceId, primaryHw.id);
      assert.equal(state?.activeTripId, null);

      // Category D: Failover when primary becomes STALE (simulate lastSeenAt 90s old > 30s threshold)
      await prisma.gPSDevice.update({
        where: { id: primaryHw.id },
        data: {
          lastSeenAt: new Date(Date.now() - 90_000),
          lastLocationAt: new Date(Date.now() - 90_000),
        },
      });

      const failoverRes = await processNormalizedGpsBatch(
        {
          organizationId: org.id,
          vehicleId: vehicle.id,
          sourceId: backupSim.id,
          sourceType: "SIMULATOR",
          gpsDeviceId: backupSim.id,
          trackingSessionId: null,
          driverId: null,
          expectedTripId: null,
          receivedAt: new Date(),
        },
        [
          {
            latitude: 9.012,
            longitude: 38.762,
            timestamp: new Date().toISOString(),
            speedKmh: 40,
            headingDeg: 45,
          },
        ],
      );
      assert.equal(failoverRes.accepted, 1);
      assert.equal(failoverRes.results[0].officialStateUpdated, true);

      state = await prisma.vehicleTrackingState.findUnique({
        where: { vehicleId: vehicle.id },
      });
      assert.equal(state?.activeGpsDeviceId, backupSim.id);
      assert.equal(state?.isFallbackActive, true);

      // Primary comes back with 3 healthy pings -> MANUAL recovery flags primaryRecoveredPending without flapping
      for (let i = 0; i < 3; i += 1) {
        await processNormalizedGpsBatch(
          {
            organizationId: org.id,
            vehicleId: vehicle.id,
            sourceId: primaryHw.id,
            sourceType: "HARDWARE",
            gpsDeviceId: primaryHw.id,
            trackingSessionId: null,
            driverId: null,
            expectedTripId: null,
            receivedAt: new Date(),
          },
          [
            {
              latitude: 9.013 + i * 0.001,
              longitude: 38.763 + i * 0.001,
              timestamp: new Date(Date.now() + i * 1000).toISOString(),
              speedKmh: 42,
              externalEventId: `recover-${i}`,
            },
          ],
        );
      }
      state = await prisma.vehicleTrackingState.findUnique({
        where: { vehicleId: vehicle.id },
      });
      assert.equal(state?.activeGpsDeviceId, backupSim.id);
      assert.equal(state?.primaryRecoveredPending, true);

      // Manager approves recovery -> primary authority restored
      await approvePrimaryRecovery(vehicle.id, actor);
      state = await prisma.vehicleTrackingState.findUnique({
        where: { vehicleId: vehicle.id },
      });
      assert.equal(state?.activeGpsDeviceId, primaryHw.id);
      assert.equal(state?.primaryRecoveredPending, false);

      // Manual override + clear
      await setManualSourceOverride(vehicle.id, backupSim.id, "Testing sim override", actor);
      state = await prisma.vehicleTrackingState.findUnique({
        where: { vehicleId: vehicle.id },
      });
      assert.equal(state?.manualOverrideDeviceId, backupSim.id);
      assert.equal(state?.activeGpsDeviceId, backupSim.id);

      await clearManualSourceOverride(vehicle.id, "End override test", actor);
      state = await prisma.vehicleTrackingState.findUnique({
        where: { vehicleId: vehicle.id },
      });
      assert.equal(state?.manualOverrideDeviceId, null);

      // Category E & F: Start scheduled trip -> hardware & smartphone pings associate to trip,
      // smartphone NEVER promotes to vehicle primary source, and duplicate active trip is blocked!
      const req1 = await prisma.transportationRequest.create({
        data: {
          organizationId: org.id,
          departmentId: dept.id,
          requestedById: deptUser.id,
          purpose: "GPS Trip Verification",
          description: "Test route",
          origin: "HQ",
          destination: "Airport",
          passengerCount: 2,
          requestedStart: new Date(Date.now() - 10 * 60_000),
          requestedEnd: new Date(Date.now() + 60 * 60_000),
          status: "APPROVED",
        },
      });

      const trip1 = await prisma.trip.create({
        data: {
          organizationId: org.id,
          transportationRequestId: req1.id,
          vehicleId: vehicle.id,
          driverId: driver.id,
          status: "SCHEDULED",
          scheduledStart: req1.requestedStart,
          scheduledEnd: req1.requestedEnd,
        },
      });

      const driverAuth = {
        userId: driverUser.id,
        userName: "Abebe Driver",
        userEmail: driverUser.email,
        organizationId: org.id,
        organizationName: org.name,
        role: "DRIVER" as const,
        permissions: driverCtx!.effectivePermissions,
        rbacContext: driverCtx,
        driver: {
          id: driver.id,
          userId: driverUser.id,
          organizationId: org.id,
          firstName: driver.firstName,
          lastName: driver.lastName,
          phone: driver.phone,
          licenseNumber: driver.licenseNumber,
          status: driver.status,
          preferredVehicleId: driver.preferredVehicleId,
        },
      };

      await startTrip(trip1.id, { startOdometer: 1000 }, driverAuth);

      // Application concurrency guard blocks starting a second IN_PROGRESS trip on same vehicle/driver
      const activeTripConflict = await prisma.$transaction((tx) =>
        assertNoOtherActiveTripInTx(tx, {
          organizationId: org.id,
          vehicleId: vehicle.id,
          driverId: driver.id,
          excludeTripId: "00000000-0000-0000-0000-000000000000",
        }),
      );
      assert.equal(activeTripConflict.ok, false);

      const req2 = await prisma.transportationRequest.create({
        data: {
          organizationId: org.id,
          departmentId: dept.id,
          requestedById: deptUser.id,
          purpose: "Concurrent Trip Should Fail Start",
          description: "Test route 2",
          origin: "HQ",
          destination: "Station",
          passengerCount: 1,
          requestedStart: new Date(Date.now() + 90 * 60_000),
          requestedEnd: new Date(Date.now() + 150 * 60_000),
          status: "APPROVED",
        },
      });
      const trip2 = await prisma.trip.create({
        data: {
          organizationId: org.id,
          transportationRequestId: req2.id,
          vehicleId: vehicle.id,
          driverId: driver.id,
          status: "SCHEDULED",
          scheduledStart: req2.requestedStart,
          scheduledEnd: req2.requestedEnd,
        },
      });
      await assert.rejects(() =>
        startTrip(trip2.id, { startOdometer: 1005 }, driverAuth),
      );

      // Smartphone session derives vehicle & trip from server; smartphone telemetry does NOT overwrite healthy primary
      const smCtx = await resolveDriverActiveTrackingSession(driverAuth, {
        clientSessionKey: "phone-tab-1",
        clientDeviceLabel: "Android Chrome",
      });
      assert.equal(smCtx.trip.id, trip1.id);
      assert.equal(smCtx.trip.vehicleId, vehicle.id);

      const smIngest = await processNormalizedGpsBatch(
        {
          organizationId: org.id,
          vehicleId: smCtx.trip.vehicleId,
          sourceId: smCtx.session.id,
          sourceType: "SMARTPHONE",
          gpsDeviceId: null,
          trackingSessionId: smCtx.session.id,
          driverId: driver.id,
          expectedTripId: smCtx.trip.id,
          receivedAt: new Date(),
        },
        [
          {
            latitude: 9.018,
            longitude: 38.768,
            timestamp: new Date().toISOString(),
            speedKmh: 50,
            accuracyM: 8,
            externalEventId: "sm-trip-1",
          },
        ],
      );
      assert.equal(smIngest.accepted, 1);
      assert.equal(smIngest.results[0].tripId, trip1.id);
      assert.equal(smIngest.results[0].officialStateUpdated, false);

      // Hardware pings during IN_PROGRESS trip associate with trip1 automatically
      const hwTripIngest = await processNormalizedGpsBatch(
        {
          organizationId: org.id,
          vehicleId: vehicle.id,
          sourceId: primaryHw.id,
          sourceType: "HARDWARE",
          gpsDeviceId: primaryHw.id,
          trackingSessionId: null,
          driverId: null,
          expectedTripId: null,
          receivedAt: new Date(),
        },
        [
          {
            latitude: 9.02,
            longitude: 38.77,
            timestamp: new Date(Date.now() + 5_000).toISOString(),
            speedKmh: 55,
            headingDeg: 110,
            externalEventId: "hw-trip-1",
          },
          {
            latitude: 9.025,
            longitude: 38.775,
            timestamp: new Date(Date.now() + 65_000).toISOString(),
            speedKmh: 60,
            headingDeg: 115,
            externalEventId: "hw-trip-2",
          },
        ],
      );
      assert.equal(hwTripIngest.accepted, 2);
      assert.equal(hwTripIngest.results[0].tripId, trip1.id);

      // Out-of-order hardware ping older than VehicleTrackingState.lastRecordedAt still saves to GPSLocation,
      // marked outOfOrder=true without regressing latest official coordinates!
      const oooRes = await processNormalizedGpsBatch(
        {
          organizationId: org.id,
          vehicleId: vehicle.id,
          sourceId: primaryHw.id,
          sourceType: "HARDWARE",
          gpsDeviceId: primaryHw.id,
          trackingSessionId: null,
          driverId: null,
          expectedTripId: null,
          receivedAt: new Date(),
        },
        [
          {
            latitude: 8.99,
            longitude: 38.74,
            timestamp: new Date(Date.now() - 25_000).toISOString(),
            externalEventId: "hw-ooo",
          },
        ],
      );
      assert.equal(oooRes.accepted, 1);
      assert.equal(oooRes.outOfOrder, 1);
      state = await prisma.vehicleTrackingState.findUnique({
        where: { vehicleId: vehicle.id },
      });
      assert.ok(Number(state?.latitude) > 9.02);

      // Live snapshot includes full org fleet with active trip info
      const snapshot = await getLiveFleetSnapshot(org.id);
      assert.equal(snapshot.length, 1);
      assert.equal(snapshot[0].activeTrip?.id, trip1.id);
      assert.equal(snapshot[0].trackingStatus, "LIVE");

      // Complete trip -> closes SmartphoneTrackingSession, creates TripTrackingSummary, clears activeTripId
      await completeTrip(
        trip1.id,
        {
          outcome: "SUCCESSFUL",
          endOdometer: 1012,
        },
        driverAuth,
      );

      const closedSession = await prisma.smartphoneTrackingSession.findUnique({
        where: { id: smCtx.session.id },
      });
      assert.equal(closedSession?.status, "ENDED");
      assert.equal(closedSession?.endReason, "TRIP_COMPLETED");

      // Smartphone ping AFTER trip completion is rejected safely without mutating state
      const postEndSm = await processNormalizedGpsBatch(
        {
          organizationId: org.id,
          vehicleId: vehicle.id,
          sourceId: smCtx.session.id,
          sourceType: "SMARTPHONE",
          gpsDeviceId: null,
          trackingSessionId: smCtx.session.id,
          driverId: driver.id,
          expectedTripId: trip1.id,
          receivedAt: new Date(),
        },
        [
          {
            latitude: 9.03,
            longitude: 38.78,
            timestamp: new Date(Date.now() + 6000).toISOString(),
          },
        ],
      );
      assert.equal(postEndSm.rejected, 1);

      // Finalize summary & verify Organization reports query
      await finalizeTripTrackingSummary(prisma, org.id, trip1.id);
      const reports = await getOrganizationTripTrackingReports(org.id);
      assert.equal(reports.total, 1);
      assert.ok((reports.summaries[0].pointCount ?? 0) >= 2);
      assert.ok((reports.summaries[0].gpsDistanceKm ?? 0) > 0);

      // Category H: Retention cleanup (35-day raw GPS purge sets GeofenceEvent.gpsLocationId -> NULL without losing event;
      // 70-day TripTrackingSummary purge removes only expired summaries).
      const oldLoc = await prisma.gPSLocation.create({
        data: {
          organizationId: org.id,
          vehicleId: vehicle.id,
          gpsDeviceId: primaryHw.id,
          sourceType: "HARDWARE",
          latitude: 9.0,
          longitude: 38.75,
          recordedAt: new Date(Date.now() - 40 * 86_400_000),
          receivedAt: new Date(Date.now() - 40 * 86_400_000),
        },
      });
      const fence = await prisma.geofence.create({
        data: {
          organizationId: org.id,
          name: "Test Depot",
          geometry: { type: "Polygon", coordinates: [] },
        },
      });
      const gfEvent = await prisma.geofenceEvent.create({
        data: {
          organizationId: org.id,
          geofenceId: fence.id,
          vehicleId: vehicle.id,
          gpsLocationId: oldLoc.id,
          eventType: "ENTRY",
          occurredAt: new Date(Date.now() - 40 * 86_400_000),
        },
      });

      const expiredTripReq = await prisma.transportationRequest.create({
        data: {
          organizationId: org.id,
          departmentId: dept.id,
          requestedById: deptUser.id,
          purpose: "Expired Summary Trip",
          description: "Old trip",
          origin: "A",
          destination: "B",
          passengerCount: 1,
          requestedStart: new Date(Date.now() - 75 * 86_400_000),
          requestedEnd: new Date(Date.now() - 74 * 86_400_000),
          status: "APPROVED",
        },
      });
      const expiredTrip = await prisma.trip.create({
        data: {
          organizationId: org.id,
          transportationRequestId: expiredTripReq.id,
          vehicleId: vehicle.id,
          driverId: driver.id,
          status: "COMPLETED",
          scheduledStart: expiredTripReq.requestedStart,
          scheduledEnd: expiredTripReq.requestedEnd,
        },
      });
      await prisma.tripTrackingSummary.create({
        data: {
          organizationId: org.id,
          tripId: expiredTrip.id,
          pointCount: 5,
          gpsDistanceKm: 1.5,
          finalizedAt: new Date(Date.now() - 72 * 86_400_000),
          expiresAt: new Date(Date.now() - 2 * 86_400_000),
        },
      });

      const purgeResult = await runGpsRetentionCleanup({
        organizationId: org.id,
      });
      assert.ok(purgeResult.rawLocationsDeleted >= 1);
      assert.equal(purgeResult.expiredSummariesDeleted, 1);

      // GeofenceEvent still exists with nullified gpsLocationId
      const preservedEvent = await prisma.geofenceEvent.findUnique({
        where: { id: gfEvent.id },
      });
      assert.ok(preservedEvent);
      assert.equal(preservedEvent?.gpsLocationId, null);

      // Non-expired TripTrackingSummary still preserved
      const remainingReports = await getOrganizationTripTrackingReports(org.id);
      assert.equal(remainingReports.total, 1);
    } finally {
      unsubscribe();
    }
  } finally {
    await cleanupTestOrganization(org.id);
  }
});
