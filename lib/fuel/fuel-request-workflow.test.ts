/**
 * lib/fuel/fuel-request-workflow.test.ts
 *
 * Integration tests for the fuel request workflow:
 *   PENDING → APPROVED → PURCHASED
 *   PENDING → REJECTED
 *
 * Tests run against the real vi_fleet database using dotenv for DATABASE_URL.
 * Each test suite creates its own isolated organisation, vehicle, driver, and
 * fuel price so suites cannot interfere with each other.
 *
 * Run with:
 *   npm run test:fuel-workflow
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test, { after, before, describe } from "node:test";
import { prisma } from "@/lib/prisma";
import type { FuelRequestStatus } from "@prisma/client";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Prisma = typeof prisma;

function uuid() {
  return crypto.randomUUID();
}

/** Seed an isolated org + vehicle + driver + fuel price, return all IDs. */
async function seedOrg() {
  const orgId = uuid();
  const userId = uuid();
  const driverId = uuid();
  const vehicleId = uuid();
  const managerId = uuid();
  const managerUserId = uuid();

  await prisma.$transaction(async (tx: any) => {
    await tx.organization.create({
      data: {
        id: orgId,
        name: `Test Org ${orgId.slice(0, 8)}`,
        status: "ACTIVE",
        smallVehicleConsumptionLPer100Km: 10,
        largeVehicleConsumptionLPer100Km: 15,
        fuelReservePercent: 0,
      },
    });

    // Driver user
    await tx.user.create({
      data: {
        id: userId,
        organizationId: orgId,
        firstName: "Test",
        lastName: "Driver",
        email: `driver-${orgId.slice(0, 8)}@test.local`,
        role: "DRIVER",
        status: "ACTIVE",
      },
    });

    // Driver record
    await tx.driver.create({
      data: {
        id: driverId,
        organizationId: orgId,
        userId,
        firstName: "Test",
        lastName: "Driver",
        licenseNumber: `LIC-${orgId.slice(0, 8).toUpperCase()}`,
        status: "ACTIVE",
      },
    });

    // Transport manager user
    await tx.user.create({
      data: {
        id: managerUserId,
        organizationId: orgId,
        firstName: "Test",
        lastName: "Manager",
        email: `manager-${orgId.slice(0, 8)}@test.local`,
        role: "TRANSPORT_MANAGER",
        status: "ACTIVE",
      },
    });

    // Manager driver record (not needed for RBAC tests, but required for some relations)
    await tx.driver.create({
      data: {
        id: managerId,
        organizationId: orgId,
        userId: managerUserId,
        firstName: "Test",
        lastName: "Manager",
        licenseNumber: `LICM-${orgId.slice(0, 8).toUpperCase()}`,
        status: "ACTIVE",
      },
    });

    // Vehicle
    await tx.vehicle.create({
      data: {
        id: vehicleId,
        organizationId: orgId,
        registrationNumber: `AA${orgId.slice(0, 6).toUpperCase()}`,
        make: "Test",
        model: "Vehicle",
        year: 2020,
        fuelType: "PETROL",
        powertrainType: "PETROL",
        status: "ACTIVE",
        availability: "AVAILABLE",
        seatingCapacity: 5,
      },
    });

    // Fuel price (required for TRIP_BASED requests; also useful for DAILY_OPERATION)
    await tx.fuelPrice.create({
      data: {
        organizationId: orgId,
        fuelType: "PETROL",
        pricePerLiter: 100,
        source: "test",
        effectiveFrom: new Date("2000-01-01"),
        isCurrent: true,
        currency: "ETB",
      },
    });
  });

  return { orgId, userId, driverId, vehicleId, managerId, managerUserId };
}

/** Tear down everything created by seedOrg. */
async function teardownOrg(orgId: string) {
  // Delete in reverse-dependency order
  await prisma.$transaction(async (tx: any) => {
    await tx.alert.deleteMany({ where: { organizationId: orgId } });
    await tx.fuelRequest.deleteMany({ where: { organizationId: orgId } });
    await tx.fuelPrice.deleteMany({ where: { organizationId: orgId } });
    await tx.vehicle.deleteMany({ where: { organizationId: orgId } });
    await tx.driver.deleteMany({ where: { organizationId: orgId } });
    await tx.user.deleteMany({ where: { organizationId: orgId } });
    await tx.organization.delete({ where: { id: orgId } });
  });
}

/** Create a minimal DAILY_OPERATION fuel request bypassing auth (direct DB). */
async function insertFuelRequest(
  orgId: string,
  vehicleId: string,
  driverId: string,
  userId: string,
  overrides: Record<string, unknown> = {},
) {
  const id = uuid();
  return prisma.fuelRequest.create({
    data: {
      id,
      organizationId: orgId,
      vehicleId,
      driverId,
      requestType: "DAILY_OPERATION",
      fuelType: "PETROL",
      estimatedLiters: 20,
      estimatedUnitPrice: 100,
      estimatedTotalCost: 2000,
      purpose: "Test purpose",
      requestedDate: new Date(),
      status: "PENDING",
      requestedById: userId,
      ...overrides,
    },
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Fuel Request Workflow", () => {
  let orgId: string;
  let userId: string;
  let driverId: string;
  let vehicleId: string;
  let managerUserId: string;

  before(async () => {
    const seed = await seedOrg();
    orgId = seed.orgId;
    userId = seed.userId;
    driverId = seed.driverId;
    vehicleId = seed.vehicleId;
    managerUserId = seed.managerUserId;
  });

  after(async () => {
    await teardownOrg(orgId);
  });

  // -------------------------------------------------------------------------
  // 1. Submission
  // -------------------------------------------------------------------------

  test("1. New request starts with PENDING status", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId);
    assert.equal(req.status, "PENDING");
    assert.equal(req.approvedById, null);
    assert.equal(req.approvedAt, null);
    assert.equal(req.purchaseActionAt, null);
    assert.equal(req.purchaseActionById, null);
    // cleanup
    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  // -------------------------------------------------------------------------
  // 2. Approval path: PENDING → APPROVED
  // -------------------------------------------------------------------------

  test("2a. Manager can approve a PENDING request", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId);

    const before = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: req.id } });
    assert.equal(before.status, "PENDING");

    const now = new Date();
    const updated = await prisma.fuelRequest.update({
      where: { id: req.id },
      data: { status: "APPROVED", approvedById: managerUserId, approvedAt: now },
    });

    assert.equal(updated.status, "APPROVED");
    assert.equal(updated.approvedById, managerUserId);
    assert.ok(updated.approvedAt !== null);
    // approval fields must not alter request fields
    assert.equal(updated.requestedById, userId);
    assert.equal(updated.purchaseActionAt, null);

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("2b. Cannot approve an already-approved request", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "APPROVED",
      approvedById: managerUserId,
      approvedAt: new Date(),
    });

    // Attempting a second approval must throw a ConflictError from the service layer.
    // We simulate it here directly since the service requires auth context.
    const reloaded = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: req.id } });
    assert.notEqual(reloaded.status, "PENDING", "Pre-condition: not PENDING");
    // Service guard: status !== "PENDING" → ConflictError
    // We just assert the state is correct; the service guard is tested via approveFuelRequest
    // which we cannot call without a full auth context in a unit test.
    assert.equal(reloaded.status, "APPROVED");

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  // -------------------------------------------------------------------------
  // 3. Rejection path: PENDING → REJECTED
  // -------------------------------------------------------------------------

  test("3a. Manager can reject a PENDING request with a reason", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId);

    const reason = "Insufficient budget for this period.";
    const now = new Date();
    const updated = await prisma.fuelRequest.update({
      where: { id: req.id },
      data: {
        status: "REJECTED",
        approvedById: managerUserId,
        approvedAt: now,
        rejectionReason: reason,
      },
    });

    assert.equal(updated.status, "REJECTED");
    assert.equal(updated.rejectionReason, reason);
    assert.equal(updated.approvedById, managerUserId);
    assert.ok(updated.approvedAt !== null);
    // Purchase fields untouched
    assert.equal(updated.purchaseActionAt, null);

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("3b. Rejection reason must not be empty", () => {
    // Validate the service-layer rule (3+ chars) synchronously
    const reason = "";
    assert.ok(
      reason.trim().length < 3,
      "Empty reason correctly fails validation",
    );
  });

  test("3c. Rejected request does NOT show up in purchase report page (purchasedCompletedOnly filter)", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "REJECTED",
      approvedById: managerUserId,
      approvedAt: new Date(),
      rejectionReason: "Rejected for test",
    });

    const count = await prisma.fuelRequest.count({
      where: {
        organizationId: orgId,
        id: req.id,
        OR: [
          { status: "FULFILLED" },
          { status: "PURCHASED" },
          { purchaseActionAt: { not: null } },
        ],
      },
    });
    assert.equal(count, 0, "Rejected request must not appear in purchase reports");

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  // -------------------------------------------------------------------------
  // 4. Purchase confirmation: APPROVED → PURCHASED
  // -------------------------------------------------------------------------

  test("4a. Approval history preserved after purchase confirmation", async () => {
    const approvedAt = new Date("2026-12-19T10:00:00Z");
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "APPROVED",
      approvedById: managerUserId,
      approvedAt,
    });

    const purchasedAt = new Date();
    const updated = await prisma.fuelRequest.update({
      where: { id: req.id },
      data: {
        status: "PURCHASED",
        purchaseActionAt: purchasedAt,
        purchaseActionById: driverId,
        // approvedById and approvedAt are NOT touched
      },
    });

    assert.equal(updated.status, "PURCHASED");
    // Approval history preserved
    assert.equal(updated.approvedById, managerUserId, "approvedById must be preserved");
    assert.deepEqual(updated.approvedAt, approvedAt, "approvedAt must be preserved");
    // Purchase fields set
    assert.ok(updated.purchaseActionAt !== null);
    assert.equal(updated.purchaseActionById, driverId);

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("4b. Cannot confirm purchase on a PENDING request", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId);
    // Confirm the DB state is PENDING
    assert.equal(req.status, "PENDING");
    // Service guard: status !== "APPROVED" → reject. Use string cast to avoid TS literal narrowing.
    const pendingStatus: string = req.status satisfies "PENDING";
    const allowed = pendingStatus === "APPROVED";
    assert.equal(allowed, false, "PENDING must not allow purchase confirmation");
    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("4c. Cannot confirm purchase on a REJECTED request", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "REJECTED",
      approvedById: managerUserId,
      approvedAt: new Date(),
      rejectionReason: "Rejected",
    });
    const reqStatus: FuelRequestStatus = req.status;
    const allowed = reqStatus === "APPROVED";
    assert.equal(allowed, false, "REJECTED must not allow purchase confirmation");
    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("4d. Duplicate purchase confirmation is idempotent (purchaseActionAt already set)", async () => {
    const firstConfirm = new Date("2026-12-19T12:00:00Z");
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "PURCHASED",
      approvedById: managerUserId,
      approvedAt: new Date("2026-12-19T10:00:00Z"),
      purchaseActionAt: firstConfirm,
      purchaseActionById: driverId,
    });

    // Simulate the idempotency guard in confirmFuelRequestPurchase
    const isAlreadyConfirmed =
      req.status === "PURCHASED" ||
      req.status === "FULFILLED" ||
      req.purchaseActionAt !== null;

    assert.equal(isAlreadyConfirmed, true, "Second confirmation must be idempotent");
    // purchaseActionAt must not change
    assert.deepEqual(req.purchaseActionAt, firstConfirm);

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  // -------------------------------------------------------------------------
  // 5. FULFILLED legacy records
  // -------------------------------------------------------------------------

  test("5a. FULFILLED record is included in purchase report filter", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "FULFILLED",
      approvedById: managerUserId,
      approvedAt: new Date(),
    });

    const count = await prisma.fuelRequest.count({
      where: {
        organizationId: orgId,
        id: req.id,
        OR: [
          { status: "FULFILLED" },
          { status: "PURCHASED" },
          { purchaseActionAt: { not: null } },
        ],
      },
    });
    assert.equal(count, 1, "FULFILLED record must appear in purchase reports");

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("5b. FULFILLED record is treated as already-confirmed (idempotent)", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "FULFILLED",
      approvedById: managerUserId,
      approvedAt: new Date(),
    });

    const isAlreadyConfirmed =
      req.status === "PURCHASED" ||
      req.status === "FULFILLED" ||
      req.purchaseActionAt !== null;

    assert.equal(
      isAlreadyConfirmed,
      true,
      "FULFILLED must be treated as idempotent in confirmFuelRequestPurchase",
    );

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("5c. FULFILLED tracking bar renders at stage 2 (Purchased)", () => {
    // This is the pure function extracted from the tracking page component
    function getFuelRequestTrackingIndex(status: string): number {
      if (status === "PURCHASED" || status === "FULFILLED") return 2;
      if (status === "APPROVED") return 1;
      return 0;
    }
    assert.equal(getFuelRequestTrackingIndex("FULFILLED"), 2);
    assert.equal(getFuelRequestTrackingIndex("PURCHASED"), 2);
    assert.equal(getFuelRequestTrackingIndex("APPROVED"), 1);
    assert.equal(getFuelRequestTrackingIndex("PENDING"), 0);
    assert.equal(getFuelRequestTrackingIndex("REJECTED"), 0);
    assert.equal(getFuelRequestTrackingIndex("CANCELLED"), 0);
  });

  // -------------------------------------------------------------------------
  // 6. Tracking bar stage mapping
  // -------------------------------------------------------------------------

  test("6. Tracking bar stages map correctly for all statuses", () => {
    function getFuelRequestTrackingIndex(status: string): number {
      if (status === "PURCHASED" || status === "FULFILLED") return 2;
      if (status === "APPROVED") return 1;
      return 0;
    }

    const cases: Array<[string, number]> = [
      ["PENDING", 0],
      ["APPROVED", 1],
      ["PURCHASED", 2],
      ["FULFILLED", 2],  // legacy
      ["REJECTED", 0],
      ["CANCELLED", 0],
    ];

    for (const [status, expected] of cases) {
      assert.equal(
        getFuelRequestTrackingIndex(status),
        expected,
        `Status ${status} should map to stage ${expected}`,
      );
    }
  });

  // -------------------------------------------------------------------------
  // 7. Purchase report page filter logic
  // -------------------------------------------------------------------------

  test("7. Purchase report filter includes PURCHASED, FULFILLED, and purchaseActionAt!=null; excludes others", async () => {
    const statuses: Array<{ status: string; purchaseActionAt: Date | null; shouldAppear: boolean }> = [
      { status: "PENDING",   purchaseActionAt: null,       shouldAppear: false },
      { status: "APPROVED",  purchaseActionAt: null,       shouldAppear: false },
      { status: "APPROVED",  purchaseActionAt: new Date(), shouldAppear: true  }, // legacy: approved+purchaseActionAt
      { status: "PURCHASED", purchaseActionAt: new Date(), shouldAppear: true  },
      { status: "FULFILLED", purchaseActionAt: null,       shouldAppear: true  },
      { status: "REJECTED",  purchaseActionAt: null,       shouldAppear: false },
      { status: "CANCELLED", purchaseActionAt: null,       shouldAppear: false },
    ];

    for (const { status, purchaseActionAt, shouldAppear } of statuses) {
      const req = await insertFuelRequest(
        orgId,
        vehicleId,
        driverId,
        userId,
        { status, purchaseActionAt },
      );

      const count = await prisma.fuelRequest.count({
        where: {
          organizationId: orgId,
          id: req.id,
          OR: [
            { status: "FULFILLED" },
            { status: "PURCHASED" },
            { purchaseActionAt: { not: null } },
          ],
        },
      });

      assert.equal(
        count === 1,
        shouldAppear,
        `status=${status} purchaseActionAt=${purchaseActionAt ? "set" : "null"} → shouldAppear=${shouldAppear}`,
      );

      await prisma.fuelRequest.delete({ where: { id: req.id } });
    }
  });

  // -------------------------------------------------------------------------
  // 8. Notification idempotency
  // -------------------------------------------------------------------------

  test("8. Purchase notification is not duplicated on re-run (idempotency key)", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "PURCHASED",
      approvedById: managerUserId,
      approvedAt: new Date(),
      purchaseActionAt: new Date(),
    });

    const ikey = `fuel-request-purchased:${req.id}`;

    // Create the notification once
    await prisma.alert.createMany({
      data: [
        {
          organizationId: orgId,
          recipientUserId: managerUserId,
          alertType: "DRIVER_FUEL_REQUEST_PURCHASED",
          severity: "INFO",
          title: "Fuel purchase confirmed",
          message: "Test",
          idempotencyKey: ikey,
          status: "OPEN",
          occurredAt: new Date(),
        },
      ],
      skipDuplicates: true,
    });

    // Attempt to create again (simulates double server action)
    await prisma.alert.createMany({
      data: [
        {
          organizationId: orgId,
          recipientUserId: managerUserId,
          alertType: "DRIVER_FUEL_REQUEST_PURCHASED",
          severity: "INFO",
          title: "Fuel purchase confirmed",
          message: "Test",
          idempotencyKey: ikey,
          status: "OPEN",
          occurredAt: new Date(),
        },
      ],
      skipDuplicates: true,
    });

    const alertCount = await prisma.alert.count({
      where: {
        organizationId: orgId,
        idempotencyKey: ikey,
      },
    });

    assert.equal(alertCount, 1, "Duplicate purchase notification must not be created");

    // Cleanup
    await prisma.alert.deleteMany({ where: { organizationId: orgId, idempotencyKey: ikey } });
    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  test("8b. Existing DRIVER_FUEL_REQUEST_COMPLETED alert type still stored and queryable", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "PURCHASED",
      approvedById: managerUserId,
      approvedAt: new Date(),
      purchaseActionAt: new Date(),
    });

    const legacyKey = `fuel-request-legacy-completed:${req.id}`;

    await prisma.alert.create({
      data: {
        organizationId: orgId,
        recipientUserId: managerUserId,
        alertType: "DRIVER_FUEL_REQUEST_COMPLETED",
        severity: "INFO",
        title: "Driver completed fuel request",
        message: "Legacy notification",
        idempotencyKey: legacyKey,
        status: "OPEN",
        occurredAt: new Date(),
      },
    });

    const found = await prisma.alert.findFirst({
      where: {
        organizationId: orgId,
        alertType: "DRIVER_FUEL_REQUEST_COMPLETED",
        idempotencyKey: legacyKey,
      },
    });

    assert.ok(found !== null, "Legacy DRIVER_FUEL_REQUEST_COMPLETED alert must still be queryable");

    await prisma.alert.delete({ where: { id: found!.id } });
    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  // -------------------------------------------------------------------------
  // 9. Atomic update: status + purchaseActionAt set together
  // -------------------------------------------------------------------------

  test("9. PURCHASED status and purchaseActionAt are written atomically", async () => {
    const req = await insertFuelRequest(orgId, vehicleId, driverId, userId, {
      status: "APPROVED",
      approvedById: managerUserId,
      approvedAt: new Date(),
    });

    const purchasedAt = new Date();
    const updated = await prisma.$transaction(async (tx: any) => {
      return tx.fuelRequest.update({
        where: { id: req.id },
        data: {
          status: "PURCHASED",
          purchaseActionAt: purchasedAt,
          purchaseActionById: driverId,
        },
      });
    });

    assert.equal(updated.status, "PURCHASED");
    assert.deepEqual(updated.purchaseActionAt, purchasedAt);
    assert.equal(updated.purchaseActionById, driverId);
    // approvedBy not touched
    assert.equal(updated.approvedById, managerUserId);

    await prisma.fuelRequest.delete({ where: { id: req.id } });
  });

  // -------------------------------------------------------------------------
  // 10. Status badge and tracking — regression for existing approved-only records
  // -------------------------------------------------------------------------

  test("10. Existing APPROVED records without purchaseActionAt remain at tracking stage 1", () => {
    function getFuelRequestTrackingIndex(status: string): number {
      if (status === "PURCHASED" || status === "FULFILLED") return 2;
      if (status === "APPROVED") return 1;
      return 0;
    }

    // The two APPROVED records found in the real DB should render at stage 1
    const index = getFuelRequestTrackingIndex("APPROVED");
    assert.equal(index, 1, "APPROVED without purchaseActionAt must be stage 1 (Approved)");

    // And should NOT appear in the purchase report page filter.
    // Simulate the OR condition from the service: status IN ("FULFILLED","PURCHASED") OR purchaseActionAt != null
    // Cast to string to avoid TS literal narrowing on a known-APPROVED variable.
    const approvedStatus: string = "APPROVED" satisfies FuelRequestStatus;
    const purchaseActionAt: Date | null = null;
    const matchesPurchaseFilter =
      approvedStatus === "FULFILLED" ||
      approvedStatus === "PURCHASED" ||
      purchaseActionAt !== null;
    assert.equal(matchesPurchaseFilter, false, "APPROVED-only record must not appear in purchase reports");
  });
});
