import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { hash } from "bcryptjs";
import { NextRequest } from "next/server";
import { authorizeOperationalGpsAccess } from "@/lib/gps/access";
import { buildCustomRoleNavigation } from "@/lib/workspace";
import {
  buildOrganizationNavigation,
  buildTransportNavigation,
} from "@/lib/navigation";
import { prisma } from "@/lib/prisma";
import {
  createCustomRole,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import {
  handleGeofenceDelete,
  handleGeofenceDetailGet,
  handleGeofenceEventsGet,
  handleGeofencePatch,
  handleGeofencesGet,
  handleGeofencesPost,
} from "./api-handlers";
import type { GeoJsonPolygonGeometry } from "./geometry";

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

const VALID_POLY: GeoJsonPolygonGeometry = {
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

test("Task 2 Extraction: Geofencing RBAC (view vs manage vs override), API CRUD/events & sidebar gating", async () => {
  const sfxA = uid("GFXA");
  const sfxB = uid("GFXB");

  const [orgA, orgB] = await Promise.all([
    prisma.organization.create({
      data: {
        name: `Geofence Extract Org A ${sfxA}`,
        code: sfxA.slice(0, 20),
        status: "ACTIVE",
      },
    }),
    prisma.organization.create({
      data: {
        name: `Geofence Extract Org B ${sfxB}`,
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

    const passwordHash = await hash("GfExt#1234", 4);
    const [orgAdmin, viewOnlyUser, managerUser, reportsOnlyUser, sysAdmin] =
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
            firstName: "Gps",
            lastName: "Viewer",
            email: `view-${sfxA}@example.com`,
            passwordHash,
            role: "CUSTOM",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "Zone",
            lastName: "Manager",
            email: `mgr-${sfxA}@example.com`,
            passwordHash,
            role: "CUSTOM",
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            organizationId: orgA.id,
            firstName: "Report",
            lastName: "Viewer",
            email: `rep-${sfxA}@example.com`,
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

    const oaRoleA = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: orgA.id, slug: "org-admin" },
    });

    const [viewRole, manageRole, reportsRole] = await Promise.all([
      createCustomRole(orgA.id, orgAdmin.id, {
        name: `GPS View Only ${sfxA}`,
        permissionCodes: [PERMISSIONS.GPS_VIEW],
      }),
      createCustomRole(orgA.id, orgAdmin.id, {
        name: `Geofence Manager ${sfxA}`,
        permissionCodes: [
          PERMISSIONS.GPS_VIEW,
          PERMISSIONS.GPS_MANAGE,
          PERMISSIONS.GPS_REPORTS_VIEW,
        ],
      }),
      createCustomRole(orgA.id, orgAdmin.id, {
        name: `GPS Reports Only ${sfxA}`,
        permissionCodes: [PERMISSIONS.GPS_REPORTS_VIEW],
      }),
    ]);

    await prisma.userRoleAssignment.createMany({
      data: [
        {
          organizationId: orgA.id,
          userId: orgAdmin.id,
          roleId: oaRoleA.id,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: viewOnlyUser.id,
          roleId: viewRole.id,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: managerUser.id,
          roleId: manageRole.id,
          status: "ACTIVE",
        },
        {
          organizationId: orgA.id,
          userId: reportsOnlyUser.id,
          roleId: reportsRole.id,
          status: "ACTIVE",
        },
      ],
    });

    const [oaCtx, viewCtx, mgrCtx, reportsCtx, sysCtx] = await Promise.all([
      resolveAuthorizationContextForUser(orgAdmin.id),
      resolveAuthorizationContextForUser(viewOnlyUser.id),
      resolveAuthorizationContextForUser(managerUser.id),
      resolveAuthorizationContextForUser(reportsOnlyUser.id),
      resolveAuthorizationContextForUser(sysAdmin.id),
    ]);

    // 1. Sidebar visibility matrix across all 3 dedicated entries
    const viewNav = buildCustomRoleNavigation(viewCtx!);
    assert.equal(viewNav.some((i) => i.href === "/transport/tracking"), true);
    assert.equal(viewNav.some((i) => i.href === "/transport/geofencing"), true);
    assert.equal(viewNav.some((i) => i.href === "/transport/trip-history"), false);

    const repNav = buildCustomRoleNavigation(reportsCtx!);
    assert.equal(repNav.some((i) => i.href === "/transport/tracking"), false);
    assert.equal(repNav.some((i) => i.href === "/transport/geofencing"), false);
    assert.equal(repNav.some((i) => i.href === "/transport/trip-history"), true);

    const mgrNav = buildCustomRoleNavigation(mgrCtx!);
    assert.equal(mgrNav.some((i) => i.href === "/transport/tracking"), true);
    assert.equal(mgrNav.some((i) => i.href === "/transport/geofencing"), true);
    assert.equal(mgrNav.some((i) => i.href === "/transport/trip-history"), true);

    const oaNav = buildOrganizationNavigation(oaCtx!);
    assert.equal(oaNav.some((i) => i.href === "/transport/trip-history"), true);
    assert.equal(oaNav.some((i) => i.href === "/transport/geofencing"), false);

    const sysNav = buildTransportNavigation(sysCtx!);
    assert.equal(sysNav.some((i) => i.href === "/transport/geofencing"), false);
    assert.equal(sysNav.some((i) => i.href === "/transport/tracking"), false);

    // 2. Preserve gps:override separation (custom manage role lacks gps:override)
    assert.equal(
      authorizeOperationalGpsAccess(mgrCtx, PERMISSIONS.GPS_OVERRIDE),
      null,
    );
    assert.notEqual(
      authorizeOperationalGpsAccess(mgrCtx, PERMISSIONS.GPS_MANAGE),
      null,
    );

    const [vehicleA, vehicleB] = await Promise.all([
      prisma.vehicle.create({
        data: {
          organizationId: orgA.id,
          registrationNumber: `G1-${sfxA.slice(-5)}`,
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
      prisma.vehicle.create({
        data: {
          organizationId: orgB.id,
          registrationNumber: `G2-${sfxB.slice(-5)}`,
          status: "ACTIVE",
          availability: "AVAILABLE",
        },
      }),
    ]);

    const viewResolver = async (perm: typeof PERMISSIONS.GPS_VIEW | typeof PERMISSIONS.GPS_MANAGE) =>
      authorizeOperationalGpsAccess(viewCtx, perm);
    const mgrResolver = async (perm: typeof PERMISSIONS.GPS_VIEW | typeof PERMISSIONS.GPS_MANAGE) =>
      authorizeOperationalGpsAccess(mgrCtx, perm);
    const oaResolver = async (perm: typeof PERMISSIONS.GPS_VIEW | typeof PERMISSIONS.GPS_MANAGE) =>
      authorizeOperationalGpsAccess(oaCtx, perm);

    // 3. Read vs Manage API guard checks
    const readAsViewer = await handleGeofencesGet(
      new NextRequest("http://localhost:3000/api/v1/transport/geofences?includeVehicles=1"),
      viewResolver,
    );
    assert.equal(readAsViewer.status, 200);
    const viewerJson = (await readAsViewer.json()) as {
      data: { vehicles: Array<{ id: string }> };
    };
    assert.deepEqual(
      viewerJson.data.vehicles.map((v) => v.id),
      [vehicleA.id],
    );

    const readAsOrgAdmin = await handleGeofencesGet(
      new NextRequest("http://localhost:3000/api/v1/transport/geofences"),
      oaResolver,
    );
    assert.equal(readAsOrgAdmin.status, 403);

    const postAsViewer = await handleGeofencesPost(
      new NextRequest("http://localhost:3000/api/v1/transport/geofences", {
        method: "POST",
        body: JSON.stringify({
          name: "Viewer Should Fail",
          geometry: VALID_POLY,
          purpose: "OPERATIONAL",
        }),
      }),
      viewResolver,
    );
    assert.equal(postAsViewer.status, 403);

    // Invalid polygon validation -> 422
    const invalidPolyPost = await handleGeofencesPost(
      new NextRequest("http://localhost:3000/api/v1/transport/geofences", {
        method: "POST",
        body: JSON.stringify({
          name: "Invalid Poly",
          geometry: { type: "Point", coordinates: [38.75, 9.01] },
          purpose: "OPERATIONAL",
        }),
      }),
      mgrResolver,
    );
    assert.equal(invalidPolyPost.status, 422);

    // Cross-org vehicle rejected -> 422
    const crossOrgVehiclePost = await handleGeofencesPost(
      new NextRequest("http://localhost:3000/api/v1/transport/geofences", {
        method: "POST",
        body: JSON.stringify({
          name: "Cross Org Vehicle",
          geometry: VALID_POLY,
          purpose: "RESTRICTED",
          restrictionRule: "NO_ENTRY",
          vehicleScope: "SELECTED_VEHICLES",
          assignedVehicleIds: [vehicleB.id],
        }),
      }),
      mgrResolver,
    );
    assert.equal(crossOrgVehiclePost.status, 422);

    // Create valid geofence as custom GPS_MANAGE role -> 201
    const createRes = await handleGeofencesPost(
      new NextRequest("http://localhost:3000/api/v1/transport/geofences", {
        method: "POST",
        body: JSON.stringify({
          name: "Custom Managed Zone",
          description: "Depot perimeter",
          geometry: VALID_POLY,
          purpose: "RESTRICTED",
          restrictionRule: "NO_ENTRY",
          vehicleScope: "SELECTED_VEHICLES",
          assignedVehicleIds: [vehicleA.id],
        }),
      }),
      mgrResolver,
    );
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as {
      data: { geofence: { id: string; name: string } };
    };
    const gfId = createdJson.data.geofence.id;

    // Seed an event to verify events API pagination & filtering
    await prisma.geofenceEvent.create({
      data: {
        organizationId: orgA.id,
        geofenceId: gfId,
        vehicleId: vehicleA.id,
        eventType: "ENTRY",
        violationType: "NO_ENTRY",
        isInferredPassThrough: true,
        occurredAt: new Date("2026-12-20T08:00:00Z"),
        idempotencyKey: `ext-evt-${sfxA}`,
      },
    });

    // PATCH denied for view-only, allowed for manager
    const patchAsViewer = await handleGeofencePatch(
      new NextRequest(`http://localhost:3000/api/v1/transport/geofences/${gfId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Renamed" }),
      }),
      gfId,
      viewResolver,
    );
    assert.equal(patchAsViewer.status, 403);

    const patchAsMgr = await handleGeofencePatch(
      new NextRequest(`http://localhost:3000/api/v1/transport/geofences/${gfId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Renamed Restricted Zone", status: "INACTIVE" }),
      }),
      gfId,
      mgrResolver,
    );
    assert.equal(patchAsMgr.status, 200);

    // Events endpoint with filtering & pagination
    const evtsRes = await handleGeofenceEventsGet(
      new NextRequest(
        `http://localhost:3000/api/v1/transport/geofences/events?geofenceId=${gfId}&violationType=NO_ENTRY&page=1&pageSize=10`,
      ),
      viewResolver,
    );
    assert.equal(evtsRes.status, 200);
    const evtsJson = (await evtsRes.json()) as {
      data: { totalCount: number; events: Array<{ isInferredPassThrough: boolean }> };
    };
    assert.equal(evtsJson.data.totalCount, 1);
    assert.equal(evtsJson.data.events[0].isInferredPassThrough, true);

    // Soft-delete preserves events, detail GET subsequently 404
    const delAsViewer = await handleGeofenceDelete(
      new NextRequest(`http://localhost:3000/api/v1/transport/geofences/${gfId}`, {
        method: "DELETE",
      }),
      gfId,
      viewResolver,
    );
    assert.equal(delAsViewer.status, 403);

    const delAsMgr = await handleGeofenceDelete(
      new NextRequest(`http://localhost:3000/api/v1/transport/geofences/${gfId}`, {
        method: "DELETE",
      }),
      gfId,
      mgrResolver,
    );
    assert.equal(delAsMgr.status, 200);

    const detailAfterDel = await handleGeofenceDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/transport/geofences/${gfId}`),
      gfId,
      viewResolver,
    );
    assert.equal(detailAfterDel.status, 404);
  } finally {
    await cleanupTestOrganization(orgA.id, sysAdminId ? [sysAdminId] : []);
    await cleanupTestOrganization(orgB.id);
  }
});

test("Task 2 Regression Guard: Live Tracking and Geofencing workspaces remain cleanly decoupled", async () => {
  const root = process.cwd();
  const [trackingPageSrc, trackingWsSrc, geofencingPageSrc, geofencingWsSrc] =
    await Promise.all([
      fs.readFile(path.join(root, "app/transport/tracking/page.tsx"), "utf8"),
      fs.readFile(
        path.join(root, "components/tracking/live-tracking-workspace.tsx"),
        "utf8",
      ),
      fs.readFile(path.join(root, "app/transport/geofencing/page.tsx"), "utf8"),
      fs.readFile(
        path.join(root, "components/tracking/geofencing-workspace.tsx"),
        "utf8",
      ),
    ]);

  // Live Tracking must stay free of embedded geofence CRUD/events UI & SSR full-list fetching
  assert.equal(trackingPageSrc.includes("listOrganizationGeofences"), false);
  assert.equal(trackingWsSrc.includes("GeofenceListPanel"), false);
  assert.equal(trackingWsSrc.includes("GeofenceEditorPanel"), false);
  assert.equal(trackingWsSrc.includes("GeofenceEventsPanel"), false);
  // Optional read-only "Zones" eye toggle must default OFF and fetch lazily only when toggled ON
  assert.ok(trackingWsSrc.includes("useState(false)"));
  assert.ok(trackingWsSrc.includes("handleToggleZones"));

  // Live Tracking keeps SSE, polling, map, and device management
  assert.ok(trackingWsSrc.includes("/api/v1/transport/tracking/stream"));
  assert.ok(trackingWsSrc.includes("/api/v1/transport/tracking/vehicles"));
  assert.ok(trackingWsSrc.includes("DeviceManagementPanel"));

  // Dedicated Geofencing page must NOT open live SSE/polling or load live fleet snapshots
  assert.equal(geofencingPageSrc.includes("getLiveFleetSnapshot"), false);
  assert.equal(geofencingWsSrc.includes("EventSource"), false);
  assert.equal(geofencingWsSrc.includes("/api/v1/transport/tracking/stream"), false);
  assert.ok(geofencingWsSrc.includes("GeofenceListPanel"));
  assert.ok(geofencingWsSrc.includes("GeofenceEditorPanel"));
  assert.ok(geofencingWsSrc.includes("GeofenceEventsPanel"));
});
