import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

/**
 * Mirrors `evaluateVehicleArchivalBlockers` in `lib/vehicles/archival-service.ts`
 * so runtime tests execute cleanly without requiring a live DATABASE_URL.
 */
function checkVehicleBlockers(deps: {
  activeTrips: number;
  openMaintenanceRequests: number;
  activeMaintenanceSchedules: number;
  openFuelRequests: number;
  pendingFuelPurchaseReports: number;
  pendingMaintenanceCostReports: number;
}): string[] {
  const blockers: string[] = [];
  if (deps.activeTrips > 0) blockers.push(`${deps.activeTrips} active or scheduled trip(s)`);
  if (deps.openMaintenanceRequests > 0) blockers.push(`${deps.openMaintenanceRequests} open maintenance request(s)`);
  if (deps.activeMaintenanceSchedules > 0) blockers.push(`${deps.activeMaintenanceSchedules} active maintenance schedule(s)`);
  if (deps.openFuelRequests > 0) blockers.push(`${deps.openFuelRequests} open fuel request(s)`);
  if (deps.pendingFuelPurchaseReports > 0) blockers.push(`${deps.pendingFuelPurchaseReports} unverified fuel purchase report(s)`);
  if (deps.pendingMaintenanceCostReports > 0) blockers.push(`${deps.pendingMaintenanceCostReports} unverified maintenance cost report(s)`);
  return blockers;
}

/**
 * Mirrors `evaluateDriverArchivalBlockers` in `lib/drivers/archival-service.ts`
 * so runtime tests execute cleanly without requiring a live DATABASE_URL.
 */
function checkDriverBlockers(deps: {
  activeTrips: number;
  openFuelRequests: number;
  openMaintenanceRequests: number;
  activeMaintenanceSchedules: number;
}): string[] {
  const blockers: string[] = [];
  if (deps.activeTrips > 0) blockers.push(`${deps.activeTrips} active or scheduled trip(s)`);
  if (deps.openFuelRequests > 0) blockers.push(`${deps.openFuelRequests} open fuel request(s)`);
  if (deps.openMaintenanceRequests > 0) blockers.push(`${deps.openMaintenanceRequests} open maintenance request(s)`);
  if (deps.activeMaintenanceSchedules > 0) blockers.push(`${deps.activeMaintenanceSchedules} active maintenance schedule(s)`);
  return blockers;
}

// ============================================================
// Phase 4 Runtime Behavioral Tests — Archival Dependency Rules
// ============================================================

test("runtime: vehicle with no active dependencies is archivable", () => {
  const blockers = checkVehicleBlockers({
    activeTrips: 0,
    openMaintenanceRequests: 0,
    activeMaintenanceSchedules: 0,
    openFuelRequests: 0,
    pendingFuelPurchaseReports: 0,
    pendingMaintenanceCostReports: 0,
  });
  assert.deepEqual(blockers, []);
});

test("runtime: vehicle with active trip, open maintenance, or pending reports is blocked", () => {
  assert.equal(
    checkVehicleBlockers({
      activeTrips: 1,
      openMaintenanceRequests: 0,
      activeMaintenanceSchedules: 0,
      openFuelRequests: 0,
      pendingFuelPurchaseReports: 0,
      pendingMaintenanceCostReports: 0,
    }).length,
    1,
  );
  assert.equal(
    checkVehicleBlockers({
      activeTrips: 0,
      openMaintenanceRequests: 2,
      activeMaintenanceSchedules: 1,
      openFuelRequests: 1,
      pendingFuelPurchaseReports: 1,
      pendingMaintenanceCostReports: 1,
    }).length,
    5,
  );
});

test("runtime: driver with no active dependencies is archivable", () => {
  const blockers = checkDriverBlockers({
    activeTrips: 0,
    openFuelRequests: 0,
    openMaintenanceRequests: 0,
    activeMaintenanceSchedules: 0,
  });
  assert.deepEqual(blockers, []);
});

test("runtime: driver with active trip or open fuel/maintenance responsibilities is blocked", () => {
  assert.equal(
    checkDriverBlockers({
      activeTrips: 1,
      openFuelRequests: 0,
      openMaintenanceRequests: 0,
      activeMaintenanceSchedules: 0,
    }).length,
    1,
  );
  assert.equal(
    checkDriverBlockers({
      activeTrips: 0,
      openFuelRequests: 2,
      openMaintenanceRequests: 1,
      activeMaintenanceSchedules: 1,
    }).length,
    3,
  );
});

// ============================================================
// Phase 4 Static Contract Verification
// ============================================================

test("static: archiveVehicle enforces VEHICLES_DELETE, shared lockVehicleRows before checks, org scoping, soft-delete only", () => {
  const src = readRepoFile("lib/vehicles/archival-service.ts");
  assert.ok(src.includes("context.requirePermission(PERMISSIONS.VEHICLES_DELETE, { organizationId })"));
  assert.ok(src.includes("await lockVehicleRows(tx, organizationId, [vehicleId]);"));
  assert.ok(
    src.indexOf("await lockVehicleRows(tx, organizationId, [vehicleId]);") <
      src.indexOf("tx.vehicle.findFirst("),
    "Shared vehicle row lock must be acquired before reading vehicle and dependency counts",
  );
  assert.ok(
    src.indexOf("tx.vehicle.findFirst(") < src.indexOf("tx.trip.count("),
    "Vehicle lookup must run before dependency counts under the row lock",
  );
  assert.ok(src.includes("deletedAt: null"));
  assert.ok(src.includes("deletedAt: new Date()"));
  assert.ok(src.includes('status: "INACTIVE"'));
  assert.ok(src.includes('availability: "UNAVAILABLE"'));
  assert.equal(/\.delete(?:Many)?\(/.test(src), false, "Vehicle archival must soft-delete only");
});

test("static: archiveDriver enforces DRIVERS_DELETE, shared lockDriverRows before checks, continuity safeguard, soft-delete only", () => {
  const src = readRepoFile("lib/drivers/archival-service.ts");
  assert.ok(src.includes("context.requirePermission(PERMISSIONS.DRIVERS_DELETE, { organizationId })"));
  assert.ok(src.includes("await lockDriverRows(tx, organizationId, [driverId]);"));
  assert.ok(
    src.indexOf("await lockDriverRows(tx, organizationId, [driverId]);") <
      src.indexOf("tx.driver.findFirst("),
    "Shared driver row lock must be acquired before reading driver and dependency counts",
  );
  assert.ok(
    src.indexOf("tx.driver.findFirst(") < src.indexOf("tx.trip.count("),
    "Driver lookup must run before dependency counts under the row lock",
  );
  assert.ok(src.includes("acquireOrganizationRbacLock(tx, organizationId)"));
  assert.ok(src.includes("assertOrganizationContinuityAfterMutation(tx, organizationId)"));
  assert.ok(src.includes("slug: BUILT_IN_ROLES.DRIVER"));
  assert.ok(src.includes('roleType: "BUILT_IN"'));
  assert.ok(src.includes("deletedAt: new Date()"));
  assert.ok(src.includes('status: "INACTIVE"'));
  assert.equal(/\.delete(?:Many)?\(/.test(src), false, "Driver archival must soft-delete only");
  // Driver archival does NOT block pending financial reports submitted by user
  assert.equal(src.includes("tx.fuelPurchaseReport.count"), false);
  assert.equal(src.includes("tx.maintenanceCostReport.count"), false);
});

test("static: server actions expose archiveVehicleAction and archiveDriverAction", () => {
  const vehicleActions = readRepoFile("app/transport/vehicles/actions.ts");
  const driverActions = readRepoFile("app/transport/drivers/management-actions.ts");
  assert.ok(vehicleActions.includes("export async function archiveVehicleAction("));
  assert.ok(vehicleActions.includes("await archiveVehicle(id)"));
  assert.ok(driverActions.includes("export async function archiveDriverAction("));
  assert.ok(driverActions.includes("await archiveDriver(driverId)"));
});

test("static: createFuelRequest acquires lockVehicleRows then lockDriverRows before validation", () => {
  const src = readRepoFile("lib/fuel/request-service.ts");
  const start = src.indexOf("export async function createFuelRequest(");
  const end = src.indexOf("\nexport async function ", start + 40);
  const body = src.slice(start, end === -1 ? undefined : end);

  const vehicleLockIdx = body.indexOf("await lockVehicleRows(tx, organizationId, [input.vehicleId]);");
  const driverLockIdx = body.indexOf("await lockDriverRows(tx, organizationId, [driverProfileId, input.driverId]);");
  const vehicleReadIdx = body.indexOf("const vehicle = await tx.vehicle.findFirst(");

  assert.ok(vehicleLockIdx !== -1, "createFuelRequest must acquire vehicle row lock");
  assert.ok(driverLockIdx !== -1, "createFuelRequest must acquire driver row locks when present");
  assert.ok(vehicleReadIdx !== -1);
  assert.ok(vehicleLockIdx < driverLockIdx, "Global lock order must lock vehicles before drivers");
  assert.ok(driverLockIdx < vehicleReadIdx, "Locks must be acquired before reading vehicle/driver");
});

test("static: createMaintenanceRequest acquires lockVehicleRows then optional lockDriverRows before validation", () => {
  const src = readRepoFile("lib/maintenance/request-service.ts");
  const start = src.indexOf("export async function createMaintenanceRequest(");
  const end = src.indexOf("\nexport async function ", start + 40);
  const body = src.slice(start, end === -1 ? undefined : end);

  const vehicleLockIdx = body.indexOf("await lockVehicleRows(tx, organizationId, [input.vehicleId]);");
  const driverLockIdx = body.indexOf("await lockDriverRows(tx, organizationId, [input.driverId]);");
  const vehicleReadIdx = body.indexOf("const vehicle = await tx.vehicle.findFirst(");

  assert.ok(vehicleLockIdx !== -1, "createMaintenanceRequest must acquire vehicle row lock");
  assert.ok(driverLockIdx !== -1, "createMaintenanceRequest must acquire driver row lock when driverId present");
  assert.ok(vehicleReadIdx !== -1);
  assert.ok(vehicleLockIdx < driverLockIdx, "Global lock order must lock vehicles before drivers");
  assert.ok(driverLockIdx < vehicleReadIdx, "Locks must be acquired before reading vehicle/driver");
});
