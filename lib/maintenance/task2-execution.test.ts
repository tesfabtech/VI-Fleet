import assert from "node:assert/strict";
import test from "node:test";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import { resolveCurrentDriverFromCandidates } from "./driver-resolution";
import { validateExecutionEventState } from "./execution-event-service";
import {
  computeNextRecurringTargets,
  evaluateScheduleDueState,
} from "./preventive-due-processor";
import { computeVehicleStatusOnMaintenanceEvent } from "./vehicle-status";
import { buildWorkOrderSnapshot, generateWorkOrderNumber } from "./work-order";

test("evaluateScheduleDueState handles calendar due/overdue and mileage due/overdue", () => {
  const now = new Date("2026-12-29T10:00:00.000Z");

  assert.deepEqual(
    evaluateScheduleDueState({
      status: "SCHEDULED",
      maintenanceType: "PREVENTIVE",
      deletedAt: null,
      nextServiceDate: new Date("2026-12-20T00:00:00.000Z"),
      nextServiceOdometer: null,
      currentOdometer: null,
      serviceMileage: null,
      now,
    }),
    { isDue: true, reason: "DATE_OVERDUE" },
  );

  assert.deepEqual(
    evaluateScheduleDueState({
      status: "SCHEDULED",
      maintenanceType: "PREVENTIVE",
      deletedAt: null,
      nextServiceDate: new Date("2026-12-29T00:00:00.000Z"),
      nextServiceOdometer: null,
      currentOdometer: null,
      serviceMileage: null,
      now,
    }),
    { isDue: true, reason: "DATE_DUE" },
  );

  assert.deepEqual(
    evaluateScheduleDueState({
      status: "SCHEDULED",
      maintenanceType: "PREVENTIVE",
      deletedAt: null,
      nextServiceDate: null,
      nextServiceOdometer: 10000,
      currentOdometer: 9600,
      serviceMileage: 5000,
      now,
    }),
    { isDue: true, reason: "MILEAGE_DUE" },
  );

  assert.deepEqual(
    evaluateScheduleDueState({
      status: "SCHEDULED",
      maintenanceType: "PREVENTIVE",
      deletedAt: null,
      nextServiceDate: null,
      nextServiceOdometer: 10000,
      currentOdometer: 10100,
      serviceMileage: 5000,
      now,
    }),
    { isDue: true, reason: "MILEAGE_OVERDUE" },
  );

  // Non-preventive or non-scheduled never due
  assert.equal(
    evaluateScheduleDueState({
      status: "SCHEDULED",
      maintenanceType: "CORRECTIVE",
      deletedAt: null,
      nextServiceDate: new Date("2026-12-01T00:00:00.000Z"),
      nextServiceOdometer: null,
      currentOdometer: null,
      serviceMileage: null,
      now,
    }).isDue,
    false,
  );
  assert.equal(
    evaluateScheduleDueState({
      status: "COMPLETED",
      maintenanceType: "PREVENTIVE",
      deletedAt: null,
      nextServiceDate: new Date("2026-12-01T00:00:00.000Z"),
      nextServiceOdometer: null,
      currentOdometer: null,
      serviceMileage: null,
      now,
    }).isDue,
    false,
  );
});

test("computeNextRecurringTargets advances from actual completed service date and odometer", () => {
  const completedDate = new Date("2026-12-29T00:00:00.000Z");

  const oneTime = computeNextRecurringTargets({
    isRecurring: false,
    intervalDays: 90,
    intervalKm: 5000,
    completedDate,
    completedOdometer: 10200,
    currentCycleSequence: 1,
  });
  assert.equal(oneTime.advance, false);
  assert.equal(oneTime.nextCycleSequence, 1);

  const recurring = computeNextRecurringTargets({
    isRecurring: true,
    intervalDays: 30,
    intervalKm: 5000,
    completedDate,
    completedOdometer: 10200,
    currentCycleSequence: 2,
  });
  assert.equal(recurring.advance, true);
  assert.equal(recurring.nextCycleSequence, 3);
  assert.equal(recurring.nextServiceDate?.toISOString().slice(0, 10), "2027-01-28");
  assert.equal(recurring.nextServiceOdometer?.toString(), "15200");
});

test("resolveCurrentDriverFromCandidates enforces active-trip precedence and ambiguity handling", () => {
  const d1 = { id: "d1", userId: "u1", fullName: "Driver One" };
  const d2 = { id: "d2", userId: "u2", fullName: "Driver Two" };
  const d3 = { id: "d3", userId: "u3", fullName: "Driver Three" };

  // Active trip wins even over multiple preferred drivers
  const tripWins = resolveCurrentDriverFromCandidates({
    activeTripDrivers: [d1],
    preferredDrivers: [d2, d3],
  });
  assert.equal(tripWins.status, "RESOLVED_ACTIVE_TRIP");
  assert.equal(tripWins.driver?.id, "d1");

  // Multiple active trip drivers -> AMBIGUOUS (never pick arbitrarily)
  const tripAmbig = resolveCurrentDriverFromCandidates({
    activeTripDrivers: [d1, d2],
    preferredDrivers: [d3],
  });
  assert.equal(tripAmbig.status, "AMBIGUOUS");
  assert.equal(tripAmbig.driver, null);

  // Fallback to single preferred driver
  const pref = resolveCurrentDriverFromCandidates({
    activeTripDrivers: [],
    preferredDrivers: [d2],
  });
  assert.equal(pref.status, "RESOLVED_PREFERRED_VEHICLE");
  assert.equal(pref.driver?.id, "d2");

  // Multiple preferred drivers -> AMBIGUOUS
  const prefAmbig = resolveCurrentDriverFromCandidates({
    activeTripDrivers: [],
    preferredDrivers: [d2, d3],
  });
  assert.equal(prefAmbig.status, "AMBIGUOUS");
  assert.equal(prefAmbig.driver, null);

  // None
  const none = resolveCurrentDriverFromCandidates({
    activeTripDrivers: [],
    preferredDrivers: [],
  });
  assert.equal(none.status, "NONE");
  assert.equal(none.driver, null);
});

test("work order number and immutable snapshot builder preserve required fields", () => {
  const issuedAt = new Date("2026-12-29T10:00:00.000Z");
  const num = generateWorkOrderNumber({
    scheduleId: "12345678-aaaa-bbbb-cccc-1234567890ab",
    cycleSequence: 4,
    issuedAt,
  });
  assert.equal(num, "WO-20261229-12345678-C004");

  const snap = buildWorkOrderSnapshot({
    workOrderNumber: num,
    organization: { id: "org-1", name: "Acme Fleet" },
    vehicle: {
      id: "veh-1",
      registrationNumber: "AA-12345",
      make: "Toyota",
      model: "Hilux",
      year: 2024,
      currentOdometer: "10000",
    },
    schedule: {
      id: "sched-1",
      title: "Oil Change",
      description: "Full synthetic",
      maintenanceType: "PREVENTIVE",
      isRecurring: true,
      intervalDays: 90,
      intervalKm: "5000",
    },
    occurrence: {
      id: "occ-1",
      cycleKey: "schedule:sched-1:cycle:4",
      cycleSequence: 4,
      dueDate: "2026-12-29",
      dueOdometer: "10000",
      detectedAt: issuedAt.toISOString(),
    },
    authorization: {
      authorizedById: "tm-1",
      authorizedByName: "Manager",
      authorizedByRoleId: "role-tm",
      authorizedByRoleName: "Transport Manager",
      authorizedAt: issuedAt.toISOString(),
      notes: "Proceed",
    },
    assignedExecutor: {
      driverId: "d-1",
      driverName: "Driver One",
      driverResolutionStatus: "RESOLVED_ACTIVE_TRIP",
      personnelUserId: null,
      personnelName: null,
    },
    maintenanceRequestId: "req-1",
    instructions: "Proceed",
  });
  assert.equal(snap.schemaVersion, 1);
  assert.equal(snap.workOrderNumber, num);
  assert.equal(snap.schedule.title, "Oil Change");
});

test("validateExecutionEventState prevents skipping STARTED before FINISHED", () => {
  assert.doesNotThrow(() =>
    validateExecutionEventState({
      requestStatus: "APPROVED",
      executionStatus: "SCHEDULED",
      eventType: "STARTED",
    }),
  );
  assert.throws(
    () =>
      validateExecutionEventState({
        requestStatus: "APPROVED",
        executionStatus: "APPROVED",
        eventType: "FINISHED",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "START_CONFIRMATION_REQUIRED",
  );
  assert.throws(
    () =>
      validateExecutionEventState({
        requestStatus: "PENDING",
        executionStatus: "APPROVED",
        eventType: "STARTED",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "INVALID_EXECUTION_STATE",
  );
});

test("computeVehicleStatusOnMaintenanceEvent prevents invalid and premature status changes", () => {
  assert.deepEqual(
    computeVehicleStatusOnMaintenanceEvent({
      currentStatus: "ACTIVE",
      action: "START",
      otherActiveMaintenanceCount: 0,
    }).nextStatus,
    "MAINTENANCE",
  );
  assert.throws(
    () =>
      computeVehicleStatusOnMaintenanceEvent({
        currentStatus: "INACTIVE",
        action: "START",
        otherActiveMaintenanceCount: 0,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "INVALID_VEHICLE_STATUS_TRANSITION",
  );
  // INACTIVE preserved on FINISH
  assert.equal(
    computeVehicleStatusOnMaintenanceEvent({
      currentStatus: "INACTIVE",
      action: "FINISH",
      otherActiveMaintenanceCount: 0,
    }).nextStatus,
    "INACTIVE",
  );
  // Other active maintenance keeps MAINTENANCE
  assert.equal(
    computeVehicleStatusOnMaintenanceEvent({
      currentStatus: "MAINTENANCE",
      action: "FINISH",
      otherActiveMaintenanceCount: 1,
    }).nextStatus,
    "MAINTENANCE",
  );
  // Last finish returns ACTIVE
  assert.equal(
    computeVehicleStatusOnMaintenanceEvent({
      currentStatus: "MAINTENANCE",
      action: "FINISH",
      otherActiveMaintenanceCount: 0,
    }).nextStatus,
    "ACTIVE",
  );
});
