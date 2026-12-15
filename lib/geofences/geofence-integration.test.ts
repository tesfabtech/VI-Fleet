import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "bcryptjs";
import { NextRequest } from "next/server";
import { POST as ingestRoutePost } from "@/app/api/v1/gps/ingest/route";
import { prisma } from "@/lib/prisma";
import {
  hasOperationalGpsAuthority,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import { registerGpsDevice } from "@/lib/gps/device-service";
import { processNormalizedGpsBatch } from "@/lib/gps/ingestion-service";
import { evaluateGeofencesForAcceptedFixes } from "./evaluation-service";
import { buildGeofencesGeoJson } from "./map-helpers";
import {
  createGeofence,
  getOrganizationGeofenceById,
  hardDeleteGeofence,
  listOrganizationGeofenceEvents,
  listOrganizationGeofences,
  setGeofenceStatus,
  softDeleteGeofence,
  updateGeofence,
} from "./service";
import type { GeoJsonPolygonGeometry } from "./geometry";

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

// Box A: [38.74..38.76, 9.00..9.02]
const ZONE_A: GeoJsonPolygonGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [38.74, 9.00],
      [38.76, 9.00],
      [38.76, 9.02],
      [38.74, 9.02],
      [38.74, 9.00],
    ],
  ],
};

// Box B (restricted zone just east of Box A): [38.78..38.80, 9.00..9.02]
const ZONE_B: GeoJsonPolygonGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [38.78, 9.00],
      [38.80, 9.00],
      [38.80, 9.02],
      [38.78, 9.02],
      [38.78, 9.00],
    ],
  ],
};

async function cleanupTestOrganization(organizationId: string, extraUserIds: string[] = []) {
  await prisma.alert.deleteMany({ where: { organizationId } });
  await prisma.geofenceEvent.deleteMany({ where: { organizationId } });
  await prisma.geofenceVehicleState.deleteMany({ where: { organizationId } });
  await prisma.geofenceVehicleAssignment.deleteMany({ where: { organizationId } });
  await prisma.geofence.deleteMany({ where: { organizationId } });
  await prisma.gPSDeviceAuditEvent.deleteMany({ where: { organizationId } });
  await prisma.gPSLocation.deleteMany({ where: { organizationId } });
  await prisma.vehicleTrackingState.deleteMany({ where: { organizationId } });
  await prisma.gPSDevice.deleteMany({ where: { organizationId } });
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

test("Phase 6 Integration: Operational/Restricted geofencing, state transitions, sparse crossing, re-baselining, concurrency & tenant isolation", async () => {
  const suffix = uid("GF");
  const suffixB = uid("GFB");

  const [orgA, orgB] = await Promise.all([
    prisma.organization.create({
      data: {
        name: `Geofence Org A ${suffix}`,
        code: suffix.slice(0, 20),
        status: "ACTIVE",
      },
    }),
    prisma.organization.create({
      data: {
        name: `Geofence Org B ${suffixB}`,
        code: suffixB.slice(0, 20),
        status: "ACTIVE",
      },
    }),
  ]);

  let extraSysAdminId: string | null = null;
  try {
    await prisma.$executeRawUnsafe(
      `SELECT provision_organization_built_in_roles('${orgA.id}'::uuid);`,
    );
    await prisma.$executeRawUnsafe(
      `SELECT provision_organization_built_in_roles('${orgB.id}'::uuid);`,
    );

    const passwordHash = await hash("GfTest#1234", 4);
    const deptA = await prisma.department.create({
      data: { organizationId: orgA.id, name: "Operations", status: "ACTIVE" },
    });

    const [tmUser, orgAdminUser, deptUser, sysAdminUser] = await Promise.all([
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          firstName: "Fleet",
          lastName: "Manager",
          email: `tm-${suffix}@example.com`,
          passwordHash,
          role: "TRANSPORT_MANAGER",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          firstName: "Org",
          lastName: "Admin",
          email: `oa-${suffix}@example.com`,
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
          lastName: "Dispatcher",
          email: `dept-${suffix}@example.com`,
          passwordHash,
          role: "DEPARTMENT_USER",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: null,
          firstName: "Platform",
          lastName: "Admin",
          email: `sys-${suffix}@example.com`,
          passwordHash,
          role: "SYSTEM_ADMINISTRATOR",
          status: "ACTIVE",
        },
      }),
    ]);
    extraSysAdminId = sysAdminUser.id;

    const rolesA = await prisma.organizationRole.findMany({
      where: { organizationId: orgA.id },
      select: { id: true, slug: true },
    });
    const roleMap = new Map(rolesA.map((r) => [r.slug, r.id]));

    await prisma.userRoleAssignment.createMany({
      data: [
        {
          organizationId: orgA.id,
          userId: tmUser.id,
          roleId: roleMap.get("transport-manager")!,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: orgAdminUser.id,
          roleId: roleMap.get("org-admin")!,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: deptUser.id,
          roleId: roleMap.get("department-user")!,
          departmentId: deptA.id,
          status: "ACTIVE",
        },
      ],
    });

    // RBAC checks
    const [tmCtx, oaCtx, deptCtx, sysCtx] = await Promise.all([
      resolveAuthorizationContextForUser(tmUser.id),
      resolveAuthorizationContextForUser(orgAdminUser.id),
      resolveAuthorizationContextForUser(deptUser.id),
      resolveAuthorizationContextForUser(sysAdminUser.id),
    ]);
    assert.equal(hasOperationalGpsAuthority(tmCtx, PERMISSIONS.GPS_VIEW), true);
    assert.equal(hasOperationalGpsAuthority(tmCtx, PERMISSIONS.GPS_MANAGE), true);
    assert.equal(hasOperationalGpsAuthority(oaCtx, PERMISSIONS.GPS_VIEW), false);
    assert.equal(hasOperationalGpsAuthority(oaCtx, PERMISSIONS.GPS_MANAGE), false);
    assert.equal(hasOperationalGpsAuthority(deptCtx, PERMISSIONS.GPS_VIEW), false);
    assert.equal(hasOperationalGpsAuthority(sysCtx, PERMISSIONS.GPS_VIEW), false);

    // Create vehicles in Org A and Org B
    const [vehicle1, vehicle2, vehicleOrgB] = await Promise.all([
      prisma.vehicle.create({
        data: {
          organizationId: orgA.id,
          registrationNumber: `AA-${suffix.slice(-5)}`,
          make: "Toyota",
          model: "Hilux",
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.vehicle.create({
        data: {
          organizationId: orgA.id,
          registrationNumber: `BB-${suffix.slice(-5)}`,
          make: "Isuzu",
          model: "D-Max",
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.vehicle.create({
        data: {
          organizationId: orgB.id,
          registrationNumber: `OB-${suffix.slice(-5)}`,
          make: "Ford",
          model: "Ranger",
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
    ]);

    const actorA = {
      userId: tmUser.id,
      actorLabel: "Transport Manager",
      organizationId: orgA.id,
    };

    const reg1 = await registerGpsDevice(
      {
        deviceIdentifier: `DEV-1-${suffix}`,
        sourceType: "SIMULATOR",
        vehicleId: vehicle1.id,
        status: "ACTIVE",
        isPrimary: true,
      },
      actorA,
    );
    const reg2 = await registerGpsDevice(
      {
        deviceIdentifier: `DEV-2-${suffix}`,
        sourceType: "SIMULATOR",
        vehicleId: vehicle2.id,
        status: "ACTIVE",
        isPrimary: true,
      },
      actorA,
    );

    // Cross-org vehicle assignment must fail
    await assert.rejects(
      () =>
        createGeofence(orgA.id, tmUser.id, {
          name: "IDOR Test Zone",
          geometry: ZONE_A,
          purpose: "RESTRICTED",
          restrictionRule: "NO_ENTRY",
          vehicleScope: "SELECTED_VEHICLES",
          assignedVehicleIds: [vehicleOrgB.id],
        }),
      /do not belong to this organization/i,
    );

    // 1. Operational Zone (ALL_ORGANIZATION_VEHICLES, alertOnEntry=true, alertOnExit=false)
    const opZone = await createGeofence(orgA.id, tmUser.id, {
      name: "  Depot Zone A  ",
      description: "Main hub",
      geometry: ZONE_A,
      purpose: "OPERATIONAL",
      vehicleScope: "ALL_ORGANIZATION_VEHICLES",
      alertOnEntry: true,
      alertOnExit: false,
    });
    assert.equal(opZone.name, "Depot Zone A");

    // 2. Restricted NO_ENTRY Zone (SELECTED_VEHICLES: only vehicle1!)
    const restrictedNoEntry = await createGeofence(orgA.id, tmUser.id, {
      name: "Airfield Restricted",
      geometry: ZONE_B,
      purpose: "RESTRICTED",
      restrictionRule: "NO_ENTRY",
      vehicleScope: "SELECTED_VEHICLES",
      assignedVehicleIds: [vehicle1.id],
      violationAlertEnabled: true,
      violationAlertSeverity: "CRITICAL",
    });

    // Cross-org read/update isolation
    assert.equal(await getOrganizationGeofenceById(orgB.id, opZone.id), null);
    assert.equal((await listOrganizationGeofences(orgB.id)).length, 0);

    const ctx1 = {
      organizationId: orgA.id,
      vehicleId: vehicle1.id,
      sourceId: reg1.device.id,
      gpsDeviceId: reg1.device.id,
      sourceType: "SIMULATOR" as const,
      trackingSessionId: null,
      driverId: null,
      tripId: null,
      expectedTripId: null,
      receivedAt: new Date(),
    };
    const ctx2 = {
      organizationId: orgA.id,
      vehicleId: vehicle2.id,
      sourceId: reg2.device.id,
      gpsDeviceId: reg2.device.id,
      sourceType: "SIMULATOR" as const,
      trackingSessionId: null,
      driverId: null,
      tripId: null,
      expectedTripId: null,
      receivedAt: new Date(),
    };

    const t0 = new Date(Date.now() - 120_000);
    const ts = (offsetSec: number) =>
      new Date(t0.getTime() + offsetSec * 1000).toISOString();

    // First observation OUTSIDE both zones -> initializes baseline silently (0 events)
    await processNormalizedGpsBatch(ctx1, [
      { latitude: 9.01, longitude: 38.73, timestamp: ts(0), externalEventId: "k1-0" },
    ]);
    // Also vehicle2 starts OUTSIDE Zone A
    await processNormalizedGpsBatch(ctx2, [
      { latitude: 9.01, longitude: 38.73, timestamp: ts(0), externalEventId: "k2-0" },
    ]);

    let eventsRes = await listOrganizationGeofenceEvents(orgA.id);
    assert.equal(eventsRes.totalCount, 0);

    // Move vehicle1 INSIDE Zone A (t+10s), stay INSIDE (t+20s), then EXIT to OUTSIDE (t+30s), stay OUTSIDE (t+40s)
    // Plus retry same externalEventId k1-1 -> deduplicated!
    await processNormalizedGpsBatch(ctx1, [
      { latitude: 9.01, longitude: 38.75, timestamp: ts(10), externalEventId: "k1-1" },
      { latitude: 9.01, longitude: 38.75, timestamp: ts(10), externalEventId: "k1-1" }, // retry duplicate
      { latitude: 9.015, longitude: 38.755, timestamp: ts(20), externalEventId: "k1-2" }, // still inside
      { latitude: 9.01, longitude: 38.77, timestamp: ts(30), externalEventId: "k1-3" }, // exited to 38.77 (between A and B)
      { latitude: 9.01, longitude: 38.772, timestamp: ts(40), externalEventId: "k1-4" }, // still outside
    ]);

    // Late out-of-order fix (t+25 <= lastEvaluatedAt=t+40) & poor accuracy ping (accuracyM=350 > 150) inside Zone B -> both ignored!
    await processNormalizedGpsBatch(ctx1, [
      { latitude: 9.015, longitude: 38.79, timestamp: ts(25), externalEventId: "k1-ooo" },
      { latitude: 9.01, longitude: 38.79, accuracyM: 350, timestamp: ts(45), externalEventId: "k1-bad-acc" },
    ]);

    eventsRes = await listOrganizationGeofenceEvents(orgA.id, { vehicleId: vehicle1.id });
    assert.equal(eventsRes.totalCount, 2); // 1 ENTRY + 1 EXIT in Zone A
    const entryEvt = eventsRes.events.find((e) => e.eventType === "ENTRY");
    const exitEvt = eventsRes.events.find((e) => e.eventType === "EXIT");
    assert.ok(entryEvt);
    assert.ok(exitEvt);
    assert.equal(entryEvt.geofenceId, opZone.id);
    assert.equal(entryEvt.violationType, null);
    assert.equal(exitEvt.geofenceId, opZone.id);

    // Alerts: 1 GEOFENCE_ENTRY alert (alertOnEntry=true), 0 GEOFENCE_EXIT alert (alertOnExit=false)
    const alertsAfterOp = await prisma.alert.findMany({
      where: { organizationId: orgA.id, geofenceId: opZone.id },
    });
    assert.equal(alertsAfterOp.length, 1);
    assert.equal(alertsAfterOp[0].alertType, "GEOFENCE_ENTRY");
    assert.equal(alertsAfterOp[0].recipientUserId, tmUser.id);
    assert.equal(alertsAfterOp[0].entityType, "GEOFENCE_EVENT");
    assert.equal(alertsAfterOp[0].entityId, entryEvt.id);

    // Sparse-sample segment crossing across RESTRICTED NO_ENTRY (Zone B: 38.78..38.80)
    // vehicle1 is at lng=38.772 (OUTSIDE, t+40s); jumps directly to lng=38.81 (OUTSIDE, t+60s)
    // and then jumps INSIDE Zone B at t+70s (re-entry) -> verify both inferred crossing and direct entry!
    await processNormalizedGpsBatch(ctx1, [
      { latitude: 9.01, longitude: 38.81, timestamp: ts(60), externalEventId: "k1-skip" },
    ]);

    const afterSkip = await listOrganizationGeofenceEvents(orgA.id, {
      geofenceId: restrictedNoEntry.id,
    });
    assert.equal(afterSkip.totalCount, 1);
    assert.equal(afterSkip.events[0].eventType, "ENTRY");
    assert.equal(afterSkip.events[0].violationType, "NO_ENTRY");
    assert.equal(afterSkip.events[0].isInferredPassThrough, true);

    const stateAfterSkip = await prisma.geofenceVehicleState.findUniqueOrThrow({
      where: {
        organizationId_geofenceId_vehicleId: {
          organizationId: orgA.id,
          geofenceId: restrictedNoEntry.id,
          vehicleId: vehicle1.id,
        },
      },
    });
    assert.equal(stateAfterSkip.positionStatus, "OUTSIDE");

    // Verify unassigned vehicle2 entering Zone B produces ZERO events for Zone B!
    await processNormalizedGpsBatch(ctx2, [
      { latitude: 9.01, longitude: 38.79, timestamp: ts(65), externalEventId: "k2-unassigned" },
    ]);
    const zoneBForV2 = await listOrganizationGeofenceEvents(orgA.id, {
      geofenceId: restrictedNoEntry.id,
      vehicleId: vehicle2.id,
    });
    assert.equal(zoneBForV2.totalCount, 0);

    // Check vehicle2 ALSO skips Zone A (OPERATIONAL) OUTSIDE -> OUTSIDE -> NO inferred pass-through!
    await processNormalizedGpsBatch(ctx2, [
      { latitude: 9.01, longitude: 38.73, timestamp: ts(70), externalEventId: "k2-back" },
    ]);
    const zoneAForV2 = await listOrganizationGeofenceEvents(orgA.id, {
      geofenceId: opZone.id,
      vehicleId: vehicle2.id,
    });
    assert.equal(zoneAForV2.totalCount, 0);

    // Re-baselining test:
    // Move vehicle1 INSIDE Zone B at t+80s -> then switch Zone B to NO_EXIT while vehicle1 is INSIDE -> must NOT synthesize false events!
    // Wait: first test deactivation while INSIDE -> must NOT synthesize EXIT!
    await processNormalizedGpsBatch(ctx1, [
      { latitude: 9.01, longitude: 38.79, timestamp: ts(80), externalEventId: "k1-enter-b" },
    ]);
    const eventsBeforeDeactivate = (
      await listOrganizationGeofenceEvents(orgA.id, { geofenceId: restrictedNoEntry.id })
    ).totalCount;
    assert.equal(eventsBeforeDeactivate, 2); // 1 inferred pass-through + 1 actual entry

    await setGeofenceStatus(orgA.id, restrictedNoEntry.id, "INACTIVE");
    // Move vehicle1 OUTSIDE Zone B while inactive at t+90s -> ignored while inactive
    await processNormalizedGpsBatch(ctx1, [
      { latitude: 9.01, longitude: 38.82, timestamp: ts(90), externalEventId: "k1-exit-inactive" },
    ]);
    // Re-activate Zone B -> re-baselines vehicle1 at lng=38.82 (OUTSIDE) without generating false EXIT!
    await setGeofenceStatus(orgA.id, restrictedNoEntry.id, "ACTIVE");

    const stateAfterReactivate = await prisma.geofenceVehicleState.findUniqueOrThrow({
      where: {
        organizationId_geofenceId_vehicleId: {
          organizationId: orgA.id,
          geofenceId: restrictedNoEntry.id,
          vehicleId: vehicle1.id,
        },
      },
    });
    assert.equal(stateAfterReactivate.positionStatus, "OUTSIDE");
    assert.equal(
      (await listOrganizationGeofenceEvents(orgA.id, { geofenceId: restrictedNoEntry.id })).totalCount,
      eventsBeforeDeactivate,
    );

    // NO_EXIT with violationAlertEnabled = false -> STILL persists GeofenceEvent with violationType=NO_EXIT, ZERO alerts!
    await updateGeofence(orgA.id, restrictedNoEntry.id, {
      restrictionRule: "NO_EXIT",
      violationAlertEnabled: false,
      assignedVehicleIds: [vehicle1.id, vehicle2.id], // vehicle2 is currently at 38.73 (OUTSIDE), vehicle1 at 38.82 (OUTSIDE)
    });
    await processNormalizedGpsBatch(ctx1, [
      { latitude: 9.01, longitude: 38.79, timestamp: ts(100), externalEventId: "k1-in-noexit" },
      { latitude: 9.01, longitude: 38.82, timestamp: ts(110), externalEventId: "k1-out-noexit" },
    ]);
    const noExitViolations = await listOrganizationGeofenceEvents(orgA.id, {
      geofenceId: restrictedNoEntry.id,
      violationType: "NO_EXIT",
    });
    assert.equal(noExitViolations.totalCount, 1);
    const noExitAlerts = await prisma.alert.findMany({
      where: {
        organizationId: orgA.id,
        geofenceId: restrictedNoEntry.id,
        alertType: "GEOFENCE_RESTRICTED_EXIT_VIOLATION",
      },
    });
    assert.equal(noExitAlerts.length, 0);

    // Concurrent evaluation test with Promise.all on identical GPSLocation (retry / multi-worker race)
    const concurrentLoc = await prisma.gPSLocation.create({
      data: {
        organizationId: orgA.id,
        vehicleId: vehicle1.id,
        gpsDeviceId: reg1.device.id,
        sourceType: "SIMULATOR",
        latitude: 9.01,
        longitude: 38.75, // Inside opZone again!
        recordedAt: new Date(t0.getTime() + 120_000),
      },
    });
    const concurrentResults = await Promise.all([
      evaluateGeofencesForAcceptedFixes(orgA.id, vehicle1.id, [
        {
          gpsLocationId: concurrentLoc.id,
          latitude: 9.01,
          longitude: 38.75,
          accuracyM: 5,
          recordedAt: concurrentLoc.recordedAt,
        },
      ]),
      evaluateGeofencesForAcceptedFixes(orgA.id, vehicle1.id, [
        {
          gpsLocationId: concurrentLoc.id,
          latitude: 9.01,
          longitude: 38.75,
          accuracyM: 5,
          recordedAt: concurrentLoc.recordedAt,
        },
      ]),
    ]);
    const totalConcurrentCreated =
      concurrentResults[0].createdEvents + concurrentResults[1].createdEvents;
    assert.equal(totalConcurrentCreated, 1);

    // Hard-delete blocked when events exist; soft-delete preserves event history
    await assert.rejects(
      () => hardDeleteGeofence(orgA.id, opZone.id),
      /historical geofence events/i,
    );
    await softDeleteGeofence(orgA.id, opZone.id);
    assert.equal(await getOrganizationGeofenceById(orgA.id, opZone.id), null);

    // Event history preserved even after soft-delete!
    const preservedHistory = await listOrganizationGeofenceEvents(orgA.id, {
      geofenceId: opZone.id,
    });
    assert.ok(preservedHistory.totalCount >= 3);
    assert.equal(preservedHistory.events[0].geofenceDeleted, true);

    // E2E HTTP /api/v1/gps/ingest route verification (simulator trajectory: outside -> entry -> inside -> exit -> re-entry)
    const simZone = await createGeofence(orgA.id, tmUser.id, {
      name: "Simulator Loop Zone",
      geometry: ZONE_A,
      purpose: "OPERATIONAL",
      vehicleScope: "SELECTED_VEHICLES",
      assignedVehicleIds: [vehicle2.id],
      alertOnEntry: true,
      alertOnExit: true,
    });

    // Verify GeoJSON overlay builder emits active zones accurately
    const overlayGeoJson = buildGeofencesGeoJson(
      await listOrganizationGeofences(orgA.id),
      { selectedGeofenceId: simZone.id },
    );
    assert.ok(
      overlayGeoJson.features.some(
        (f) => f.properties.geofenceId === simZone.id && f.properties.isSelected,
      ),
    );

    const simTrajectory = [
      { lat: 9.01, lng: 38.73, offsetSec: 200 }, // baseline OUTSIDE (established already)
      { lat: 9.01, lng: 38.75, offsetSec: 210 }, // ENTRY
      { lat: 9.012, lng: 38.752, offsetSec: 220 }, // staying INSIDE
      { lat: 9.01, lng: 38.73, offsetSec: 230 }, // EXIT
      { lat: 9.01, lng: 38.75, offsetSec: 240 }, // RE-ENTRY
    ];
    for (const step of simTrajectory) {
      const req = new NextRequest("http://localhost:3000/api/v1/gps/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${reg2.rawToken}`,
        },
        body: JSON.stringify({
          latitude: step.lat,
          longitude: step.lng,
          speedKmh: 35,
          timestamp: ts(step.offsetSec),
          externalEventId: `sim-loop-${step.offsetSec}`,
        }),
      });
      const res = await ingestRoutePost(req);
      assert.equal(res.status, 200);
    }

    const simLoopEvents = await listOrganizationGeofenceEvents(orgA.id, {
      geofenceId: simZone.id,
      vehicleId: vehicle2.id,
    });
    assert.equal(simLoopEvents.totalCount, 3);
    assert.deepEqual(
      simLoopEvents.events.map((e) => e.eventType).reverse(),
      ["ENTRY", "EXIT", "ENTRY"],
    );
  } finally {
    await cleanupTestOrganization(orgA.id, extraSysAdminId ? [extraSysAdminId] : []);
    await cleanupTestOrganization(orgB.id);
  }
});
