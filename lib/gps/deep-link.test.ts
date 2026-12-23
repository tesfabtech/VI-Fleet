import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { hash } from "bcryptjs";
import { buildFocusGeofenceGeoJson, buildGeofencesGeoJson } from "@/lib/geofences/map-helpers";
import type { GeoJsonPolygonGeometry } from "@/lib/geofences/geometry";
import {
  getOrganizationAlertFocusContext,
  getOrganizationGeofenceById,
} from "@/lib/geofences/service";
import type { GeofenceDTO } from "@/lib/geofences/types";
import {
  buildGeofencingVehicleUrl,
  buildReplayMomentUrl,
  buildTrackLiveUrl,
  getFocusGeofenceColor,
  isGeofenceAlertItem,
  resolveHistoryAtWindow,
  resolveInitialPlaybackMs,
} from "@/lib/gps/deep-link";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  createCustomRole,
  hasGpsReportsAuthority,
  hasOperationalGpsAuthority,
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

function makeTestGeofenceDto(overrides: Partial<GeofenceDTO> = {}): GeofenceDTO {
  return {
    id: overrides.id ?? "11111111-1111-4111-8111-111111111111",
    organizationId: overrides.organizationId ?? "22222222-2222-4222-8222-222222222222",
    name: overrides.name ?? "Zone A",
    description: null,
    geometry: POLY,
    status: "ACTIVE",
    purpose: overrides.purpose ?? "OPERATIONAL",
    restrictionRule: overrides.restrictionRule ?? null,
    vehicleScope: "ALL_ORGANIZATION_VEHICLES",
    assignedVehicles: [],
    alertOnEntry: true,
    alertOnExit: true,
    violationAlertEnabled: true,
    violationAlertSeverity: "CRITICAL",
    insideVehicleCount: 0,
    eventCount: 0,
    createdById: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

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

test("Deep-link URL builders, focus colors, and GeoJSON overlay helpers", () => {
  assert.equal(
    buildTrackLiveUrl({
      vehicleId: "veh-1",
      focusGeofenceId: "gf-1",
      alertId: "alert-1",
    }),
    "/transport/tracking?vehicleId=veh-1&focusGeofenceId=gf-1&alertId=alert-1",
  );
  assert.equal(
    buildTrackLiveUrl({ vehicleId: "veh-1" }),
    "/transport/tracking?vehicleId=veh-1",
  );
  assert.equal(
    buildReplayMomentUrl({
      vehicleId: "veh-1",
      atIso: "2026-12-20T08:15:00.000Z",
    }),
    "/transport/trip-history?vehicleId=veh-1&at=2026-12-20T08%3A15%3A00.000Z",
  );
  assert.equal(
    buildGeofencingVehicleUrl("veh-1"),
    "/transport/geofencing?vehicleId=veh-1",
  );

  // Focus Fence palette requirements
  assert.equal(getFocusGeofenceColor("OPERATIONAL", null), "#0EA5E9");
  assert.equal(getFocusGeofenceColor("RESTRICTED", "NO_ENTRY"), "#EF4444");
  assert.equal(getFocusGeofenceColor("RESTRICTED", "NO_EXIT"), "#F59E0B");

  assert.equal(
    isGeofenceAlertItem({ alertType: "GEOFENCE_ENTRY" }),
    true,
  );
  assert.equal(
    isGeofenceAlertItem({ alertType: "GENERIC", entityType: "GEOFENCE_EVENT" }),
    true,
  );
  assert.equal(
    isGeofenceAlertItem({ alertType: "LICENSE_EXPIRY" }),
    false,
  );

  // Focus GeoJSON & duplicate-exclusion check
  const gf1 = makeTestGeofenceDto({ id: "gf-1", purpose: "OPERATIONAL" });
  const gf2 = makeTestGeofenceDto({
    id: "gf-2",
    purpose: "RESTRICTED",
    restrictionRule: "NO_EXIT",
  });

  const focusFc = buildFocusGeofenceGeoJson(gf2);
  assert.equal(focusFc.features.length, 1);
  assert.equal(focusFc.features[0].properties.color, "#F59E0B");

  const emptyFocusFc = buildFocusGeofenceGeoJson(null);
  assert.equal(emptyFocusFc.features.length, 0);

  const zonesFc = buildGeofencesGeoJson([gf1, gf2], {
    excludeGeofenceId: "gf-2",
  });
  assert.equal(zonesFc.features.length, 1);
  assert.equal(zonesFc.features[0].properties.geofenceId, "gf-1");
});

test("Trip history `at` timestamp parser and playback cursor clamping", () => {
  assert.equal(resolveHistoryAtWindow(null), null);
  assert.equal(resolveHistoryAtWindow(""), null);
  assert.equal(resolveHistoryAtWindow("not-a-timestamp"), null);

  const win = resolveHistoryAtWindow("2026-12-20T10:00:00.000Z");
  assert.ok(win);
  assert.equal(win.targetIso, "2026-12-20T10:00:00.000Z");
  assert.equal(win.start.toISOString(), "2026-12-20T08:00:00.000Z");
  assert.equal(win.end.toISOString(), "2026-12-20T12:00:00.000Z");

  const s = Date.parse("2026-12-20T09:00:00.000Z");
  const e = Date.parse("2026-12-20T11:00:00.000Z");
  assert.equal(resolveInitialPlaybackMs(s, e, "2026-12-20T10:00:00.000Z"), Date.parse("2026-12-20T10:00:00.000Z"));
  assert.equal(resolveInitialPlaybackMs(s, e, "2026-12-20T07:00:00.000Z"), s);
  assert.equal(resolveInitialPlaybackMs(s, e, "2026-12-20T13:00:00.000Z"), e);
  assert.equal(resolveInitialPlaybackMs(s, e, "invalid"), s);
  assert.equal(resolveInitialPlaybackMs(null, null, "2026-12-20T10:00:00.000Z"), 0);
});

test("Cross-org isolation and RBAC permission gating for deep-link targets", async () => {
  const sfxA = uid("dla");
  const sfxB = uid("dlb");

  const [orgA, orgB] = await Promise.all([
    prisma.organization.create({
      data: {
        name: `DeepLink Org A ${sfxA}`,
        code: sfxA.toUpperCase().slice(0, 20),
        status: "ACTIVE",
      },
    }),
    prisma.organization.create({
      data: {
        name: `DeepLink Org B ${sfxB}`,
        code: sfxB.toUpperCase().slice(0, 20),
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

    const passwordHash = await hash("Password123!", 4);
    const [oaUserA, viewUserA, reportsUserA, otherUserA] = await Promise.all([
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          firstName: "OA",
          lastName: "User",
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
          firstName: "Reports",
          lastName: "User",
          email: `rep-${sfxA}@example.com`,
          passwordHash,
          role: "CUSTOM",
          status: "ACTIVE",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgA.id,
          firstName: "Other",
          lastName: "User",
          email: `other-${sfxA}@example.com`,
          passwordHash,
          role: "CUSTOM",
          status: "ACTIVE",
        },
      }),
    ]);

    const [viewRole, reportsRole] = await Promise.all([
      createCustomRole(orgA.id, oaUserA.id, {
        name: `Track View Only ${sfxA}`,
        permissionCodes: [PERMISSIONS.GPS_VIEW],
      }),
      createCustomRole(orgA.id, oaUserA.id, {
        name: `Replay Only ${sfxA}`,
        permissionCodes: [PERMISSIONS.GPS_REPORTS_VIEW],
      }),
    ]);

    await prisma.userRoleAssignment.createMany({
      data: [
        { organizationId: orgA.id, userId: viewUserA.id, roleId: viewRole.id, status: "ACTIVE" },
        { organizationId: orgA.id, userId: reportsUserA.id, roleId: reportsRole.id, status: "ACTIVE" },
      ],
    });

    const [viewCtx, reportsCtx] = await Promise.all([
      resolveAuthorizationContextForUser(viewUserA.id),
      resolveAuthorizationContextForUser(reportsUserA.id),
    ]);

    // Permission gating: Track Live (gps:view) vs Replay (gps:reports:view)
    assert.equal(hasOperationalGpsAuthority(viewCtx, PERMISSIONS.GPS_VIEW), true);
    assert.equal(hasGpsReportsAuthority(viewCtx), false);
    assert.equal(hasOperationalGpsAuthority(reportsCtx, PERMISSIONS.GPS_VIEW), false);
    assert.equal(hasGpsReportsAuthority(reportsCtx), true);

    const [vehA, vehB, gfA, gfDeletedA, gfB] = await Promise.all([
      prisma.vehicle.create({
        data: {
          organizationId: orgA.id,
          registrationNumber: `DLA-${sfxA.slice(-5)}`,
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.vehicle.create({
        data: {
          organizationId: orgB.id,
          registrationNumber: `DLB-${sfxB.slice(-5)}`,
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.geofence.create({
        data: {
          organizationId: orgA.id,
          name: "Restricted Gate A",
          geometry: POLY as unknown as Prisma.InputJsonValue,
          status: "ACTIVE",
          purpose: "RESTRICTED",
          restrictionRule: "NO_ENTRY",
        },
      }),
      prisma.geofence.create({
        data: {
          organizationId: orgA.id,
          name: "Deleted Gate A",
          geometry: POLY as unknown as Prisma.InputJsonValue,
          status: "INACTIVE",
          purpose: "OPERATIONAL",
          deletedAt: new Date(),
        },
      }),
      prisma.geofence.create({
        data: {
          organizationId: orgB.id,
          name: "Foreign Gate B",
          geometry: POLY as unknown as Prisma.InputJsonValue,
          status: "ACTIVE",
          purpose: "RESTRICTED",
          restrictionRule: "NO_EXIT",
        },
      }),
    ]);

    // Focus geofence org & validity guards
    assert.equal(await getOrganizationGeofenceById(orgA.id, "invalid-uuid"), null);
    assert.equal(await getOrganizationGeofenceById(orgA.id, gfB.id), null);
    assert.equal(await getOrganizationGeofenceById(orgA.id, gfDeletedA.id), null);
    const ownedGf = await getOrganizationGeofenceById(orgA.id, gfA.id);
    assert.equal(ownedGf?.id, gfA.id);
    assert.equal(ownedGf?.restrictionRule, "NO_ENTRY");

    // Alerts across orgs / users / soft-delete
    const [alertA, otherUserAlertA, deletedAlertA, alertB] = await Promise.all([
      prisma.alert.create({
        data: {
          organizationId: orgA.id,
          vehicleId: vehA.id,
          geofenceId: gfA.id,
          recipientUserId: viewUserA.id,
          alertType: "GEOFENCE_RESTRICTED_ENTRY_VIOLATION",
          severity: "CRITICAL",
          title: "Restricted Zone Breach",
          message: "Entered Restricted Gate A",
          entityType: "GEOFENCE_EVENT",
          occurredAt: new Date("2026-12-20T09:30:00.000Z"),
        },
      }),
      prisma.alert.create({
        data: {
          organizationId: orgA.id,
          vehicleId: vehA.id,
          geofenceId: gfA.id,
          recipientUserId: otherUserA.id,
          alertType: "GEOFENCE_RESTRICTED_ENTRY_VIOLATION",
          severity: "CRITICAL",
          title: "Private Alert",
          message: "Another user only",
          occurredAt: new Date("2026-12-20T09:31:00.000Z"),
        },
      }),
      prisma.alert.create({
        data: {
          organizationId: orgA.id,
          vehicleId: vehA.id,
          geofenceId: gfA.id,
          recipientUserId: viewUserA.id,
          alertType: "GEOFENCE_ENTRY",
          severity: "INFO",
          title: "Deleted Alert",
          message: "Archived",
          occurredAt: new Date("2026-12-20T09:32:00.000Z"),
          deletedAt: new Date(),
        },
      }),
      prisma.alert.create({
        data: {
          organizationId: orgB.id,
          vehicleId: vehB.id,
          geofenceId: gfB.id,
          recipientUserId: null,
          alertType: "GEOFENCE_RESTRICTED_EXIT_VIOLATION",
          severity: "WARNING",
          title: "Foreign Org Alert",
          message: "Cross-org alert",
          occurredAt: new Date("2026-12-20T09:33:00.000Z"),
        },
      }),
    ]);

    assert.equal(await getOrganizationAlertFocusContext(orgA.id, viewUserA.id, "bad-id"), null);
    assert.equal(await getOrganizationAlertFocusContext(orgA.id, viewUserA.id, alertB.id), null);
    assert.equal(await getOrganizationAlertFocusContext(orgA.id, viewUserA.id, otherUserAlertA.id), null);
    assert.equal(await getOrganizationAlertFocusContext(orgA.id, viewUserA.id, deletedAlertA.id), null);

    const validFocus = await getOrganizationAlertFocusContext(orgA.id, viewUserA.id, alertA.id);
    assert.ok(validFocus);
    assert.equal(validFocus.id, alertA.id);
    assert.equal(validFocus.vehicleId, vehA.id);
    assert.equal(validFocus.geofenceId, gfA.id);
    assert.equal(validFocus.purpose, "RESTRICTED");
    assert.equal(validFocus.restrictionRule, "NO_ENTRY");
  } finally {
    await cleanupOrg(orgA.id);
    await cleanupOrg(orgB.id);
  }
});

test("Zones toggle defaults OFF, no SSR geofence dump, and Live Tracking SSE/fullscreen intact", async () => {
  const root = process.cwd();
  const [trackingPageSrc, trackingWsSrc, liveMapSrc] = await Promise.all([
    fs.readFile(path.join(root, "app/transport/tracking/page.tsx"), "utf8"),
    fs.readFile(path.join(root, "components/tracking/live-tracking-workspace.tsx"), "utf8"),
    fs.readFile(path.join(root, "components/tracking/live-fleet-map.tsx"), "utf8"),
  ]);

  // SSR page never dumps all geofences and validates single deep-link params org-scoped
  assert.equal(trackingPageSrc.includes("listOrganizationGeofences"), false);
  assert.ok(trackingPageSrc.includes("getOrganizationGeofenceById"));
  assert.ok(trackingPageSrc.includes("getOrganizationAlertFocusContext"));
  assert.ok(trackingPageSrc.includes("hasGpsReportsAuthority"));

  // Workspace defaults zones OFF, fetches lazily on toggle, retains SSE/polling & fullscreen
  assert.ok(trackingWsSrc.includes("const [zonesVisible, setZonesVisible] = useState(false)"));
  assert.ok(trackingWsSrc.includes("/api/v1/transport/geofences?status=ACTIVE"));
  assert.ok(trackingWsSrc.includes("/api/v1/transport/tracking/stream"));
  assert.ok(trackingWsSrc.includes("toggleFullscreen"));
  assert.equal(trackingWsSrc.includes("GeofenceListPanel"), false);
  assert.equal(trackingWsSrc.includes("GeofenceEditorPanel"), false);
  assert.equal(trackingWsSrc.includes("GeofenceEventsPanel"), false);

  // Map handles dragstart (originalEvent) for followVehicle, resize(), styledata, and focus fence layer
  assert.ok(liveMapSrc.includes("vi-fleet-geofence-focus"));
  assert.ok(liveMapSrc.includes("evt.originalEvent"));
  assert.ok(liveMapSrc.includes("onFollowVehicleChangeRef.current?.(false)"));
  assert.ok(liveMapSrc.includes("styledata"));
  assert.ok(liveMapSrc.includes("map.resize()"));
});
