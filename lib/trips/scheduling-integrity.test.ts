import assert from "node:assert/strict";
import test from "node:test";
import {
  computeNextVehicleAvailability,
  doesAddisDateOverlapWindow,
  doesTripOverlapWindowWithBuffer,
  evaluateDriverCandidate,
  evaluateVehicleCandidate,
  getAddisDateKey,
  getAddisDayBounds,
  getBufferedWindow,
  getEffectiveTripWindow,
  TURNAROUND_BUFFER_MINUTES,
  validateTripScheduleWindow,
  windowsOverlapWithBuffer,
  type DriverEvaluationInput,
  type VehicleEvaluationInput,
} from "@/lib/trip-scheduling";
import { validateVehicleTripState } from "@/lib/vehicles/business-logic";
import {
  canCancelTransportationRequest,
  canEditTransportationRequest,
  canSoftDeleteTransportationRequest,
  decodeSpecialRequirements,
  encodeSpecialRequirements,
} from "@/lib/requests/request-rules";
import { parseAddisDateTime } from "@/lib/request-schedule";
import { requireTransportManagerRole } from "@/lib/driver-trip/role-guards";
import { ForbiddenError, type AuthContext } from "@/lib/driver-trip/types";
import {
  evaluateAssignmentPermission,
  hasTransportDispatchAuthority,
} from "@/lib/rbac/permission-eval";
import type { AuthorizationContext } from "@/lib/rbac/types";
import { PERMISSIONS } from "@/lib/rbac/permissions";

// Reference instant: 2026-12-05 10:00:00 EAT (UTC+3) = 2026-12-05T07:00:00.000Z
const NOW = new Date("2026-12-05T07:00:00.000Z");

function baseDriver(
  overrides: Partial<DriverEvaluationInput> = {},
): DriverEvaluationInput {
  return {
    id: "drv-1",
    firstName: "Abebe",
    lastName: "Kebede",
    phone: "+251911000001",
    licenseNumber: "ET-LIC-1001",
    licenseExpiryDate: new Date("2027-06-30T00:00:00.000Z"),
    status: "ACTIVE",
    userId: "usr-1",
    user: { id: "usr-1", status: "ACTIVE", deletedAt: null },
    overlappingTrips: [],
    overlappingUnavailabilities: [],
    weeklyTripCount: 1,
    ...overrides,
  };
}

function baseVehicle(
  overrides: Partial<VehicleEvaluationInput> = {},
): VehicleEvaluationInput {
  return {
    id: "veh-1",
    registrationNumber: "ET-3-10001",
    make: "Toyota",
    model: "Hiace",
    vehicleType: "Minibus",
    status: "ACTIVE",
    availability: "AVAILABLE",
    seatingCapacity: 14,
    currentOdometer: 45000,
    overlappingTrips: [],
    scheduledMaintenances: [],
    weeklyTripCount: 1,
    ...overrides,
  };
}

// ============================================================
// 5.1 DRIVER ELIGIBILITY TESTS
// ============================================================

test("5.1 Driver eligibility: active driver with valid license and active user is eligible", () => {
  const tripEnd = parseAddisDateTime("2026-12-06T16:00")!;
  const res = evaluateDriverCandidate(baseDriver(), tripEnd, NOW);
  assert.equal(res.eligible, true);
  assert.deepEqual(res.reasons, []);
});

test("5.1 Driver eligibility: rejects INACTIVE and SUSPENDED drivers", () => {
  const tripEnd = parseAddisDateTime("2026-12-06T16:00")!;

  const inactive = evaluateDriverCandidate(
    baseDriver({ status: "INACTIVE" }),
    tripEnd,
    NOW,
  );
  assert.equal(inactive.eligible, false);
  assert.ok(inactive.reasons.some((r) => r.includes("INACTIVE")));

  const suspended = evaluateDriverCandidate(
    baseDriver({ status: "SUSPENDED" }),
    tripEnd,
    NOW,
  );
  assert.equal(suspended.eligible, false);
  assert.ok(suspended.reasons.some((r) => r.includes("SUSPENDED")));
});

test("5.1 Driver eligibility: rejects expired license and license expiring before trip end in Addis Ababa timezone", () => {
  // Already expired yesterday (2026-12-04 vs NOW 2026-12-05 10:00 EAT)
  const tripEnd = parseAddisDateTime("2026-12-06T12:00")!;
  const expired = evaluateDriverCandidate(
    baseDriver({ licenseExpiryDate: new Date("2026-12-04T00:00:00.000Z") }),
    tripEnd,
    NOW,
  );
  assert.equal(expired.eligible, false);
  assert.ok(expired.reasons.some((r) => r.includes("expired")));

  // Valid today (2026-12-05), but trip ends on 2026-12-06 01:00 EAT (after 2026-12-05 23:59:59.999 EAT)
  const earlyMorningNextDayEnd = parseAddisDateTime("2026-12-06T01:00")!;
  const expiresBeforeEnd = evaluateDriverCandidate(
    baseDriver({ licenseExpiryDate: new Date("2026-12-05T00:00:00.000Z") }),
    earlyMorningNextDayEnd,
    NOW,
  );
  assert.equal(expiresBeforeEnd.eligible, false);
  assert.ok(expiresBeforeEnd.reasons.some((r) => r.includes("expires before trip ends")));

  // Valid through end of 2026-12-05 EAT (2026-12-05 23:00 EAT)
  const sameDayNightEnd = parseAddisDateTime("2026-12-05T23:00")!;
  const validSameDay = evaluateDriverCandidate(
    baseDriver({ licenseExpiryDate: new Date("2026-12-05T00:00:00.000Z") }),
    sameDayNightEnd,
    NOW,
  );
  assert.equal(validSameDay.eligible, true);
});

test("5.1 Driver eligibility: rejects suspended, inactive, or deleted linked user accounts", () => {
  const tripEnd = parseAddisDateTime("2026-12-06T16:00")!;

  const suspendedUser = evaluateDriverCandidate(
    baseDriver({
      user: { id: "usr-1", status: "SUSPENDED", deletedAt: null },
    }),
    tripEnd,
    NOW,
  );
  assert.equal(suspendedUser.eligible, false);
  assert.ok(suspendedUser.reasons.some((r) => r.includes("SUSPENDED")));

  const inactiveUser = evaluateDriverCandidate(
    baseDriver({
      user: { id: "usr-1", status: "INACTIVE", deletedAt: null },
    }),
    tripEnd,
    NOW,
  );
  assert.equal(inactiveUser.eligible, false);
  assert.ok(inactiveUser.reasons.some((r) => r.includes("INACTIVE")));

  const deletedUser = evaluateDriverCandidate(
    baseDriver({
      user: { id: "usr-1", status: "ACTIVE", deletedAt: new Date("2026-12-01T00:00:00.000Z") },
    }),
    tripEnd,
    NOW,
  );
  assert.equal(deletedUser.eligible, false);
  assert.ok(deletedUser.reasons.some((r) => r.includes("deleted")));
});

test("5.1 Driver eligibility: rejects overlapping scheduled/in-progress trips and leave/unavailability", () => {
  const tripEnd = parseAddisDateTime("2026-12-06T16:00")!;

  const tripOverlap = evaluateDriverCandidate(
    baseDriver({
      overlappingTrips: [
        {
          id: "t-other",
          scheduledStart: parseAddisDateTime("2026-12-06T13:00")!,
          scheduledEnd: parseAddisDateTime("2026-12-06T15:00")!,
          destination: "Adama",
          status: "SCHEDULED",
        },
      ],
    }),
    tripEnd,
    NOW,
  );
  assert.equal(tripOverlap.eligible, false);
  assert.ok(tripOverlap.reasons.some((r) => r.includes("turnaround window")));

  const inProgressOverlap = evaluateDriverCandidate(
    baseDriver({
      overlappingTrips: [
        {
          id: "t-active",
          scheduledStart: parseAddisDateTime("2026-12-05T07:00")!,
          scheduledEnd: parseAddisDateTime("2026-12-05T09:00")!,
          destination: "Bishoftu",
          status: "IN_PROGRESS",
        },
      ],
    }),
    tripEnd,
    NOW,
  );
  assert.equal(inProgressOverlap.eligible, false);
  assert.ok(inProgressOverlap.reasons.some((r) => r.includes("IN_PROGRESS")));

  const leaveOverlap = evaluateDriverCandidate(
    baseDriver({
      overlappingUnavailabilities: [
        {
          id: "u-1",
          type: "LEAVE",
          startAt: parseAddisDateTime("2026-12-06T08:00")!,
          endAt: parseAddisDateTime("2026-12-07T18:00")!,
          reason: "Annual leave",
        },
      ],
    }),
    tripEnd,
    NOW,
  );
  assert.equal(leaveOverlap.eligible, false);
  assert.ok(leaveOverlap.reasons.some((r) => r.includes("LEAVE: Annual leave")));
});

// ============================================================
// 5.2 VEHICLE ELIGIBILITY & ADDIS ABABA MAINTENANCE TESTS
// ============================================================

test("5.2 Vehicle eligibility: validates status, availability, seating capacity, and PICKUP_CARGO override", () => {
  const wStart = parseAddisDateTime("2026-12-06T09:00")!;
  const wEnd = parseAddisDateTime("2026-12-06T12:00")!;

  assert.equal(
    evaluateVehicleCandidate(baseVehicle(), 10, "ANY", {
      windowStart: wStart,
      windowEnd: wEnd,
      now: NOW,
    }).eligible,
    true,
  );

  assert.equal(
    evaluateVehicleCandidate(baseVehicle({ status: "INACTIVE" }), 4, "ANY", {
      windowStart: wStart,
      windowEnd: wEnd,
      now: NOW,
    }).eligible,
    false,
  );

  assert.equal(
    evaluateVehicleCandidate(baseVehicle({ status: "MAINTENANCE" }), 4, "ANY", {
      windowStart: wStart,
      windowEnd: wEnd,
      now: NOW,
    }).eligible,
    false,
  );

  assert.equal(
    evaluateVehicleCandidate(
      baseVehicle({ availability: "UNAVAILABLE" }),
      4,
      "ANY",
      { windowStart: wStart, windowEnd: wEnd, now: NOW },
    ).eligible,
    false,
  );

  const tooSmall = evaluateVehicleCandidate(
    baseVehicle({ seatingCapacity: 4 }),
    8,
    "ANY",
    { windowStart: wStart, windowEnd: wEnd, now: NOW },
  );
  assert.equal(tooSmall.eligible, false);
  assert.ok(tooSmall.reasons.some((r) => r.includes("Seats 4")));

  const cargoOverride = evaluateVehicleCandidate(
    baseVehicle({ seatingCapacity: 2, vehicleType: "Pickup" }),
    8,
    "PICKUP_CARGO",
    { windowStart: wStart, windowEnd: wEnd, now: NOW },
  );
  assert.equal(cargoOverride.eligible, true);
});

test("5.2 Vehicle eligibility: Addis Ababa local calendar day for maintenance (critical 00:00–02:59 EAT window)", () => {
  // Maintenance scheduled on 2026-12-06 (date-only).
  // In Addis Ababa (UTC+3), 2026-12-06 00:00:00 EAT is 2026-12-05T21:00:00Z!
  const maintDate = new Date("2026-12-06T00:00:00.000Z");

  // Trip at 2026-12-06 00:30 – 02:30 EAT (= 2026-12-05T21:30Z – 23:30Z, which is Dec 5 in UTC!)
  const earlyEatStart = parseAddisDateTime("2026-12-06T00:30")!;
  const earlyEatEnd = parseAddisDateTime("2026-12-06T02:30")!;
  assert.equal(getAddisDateKey(earlyEatStart), "2026-12-06");
  assert.equal(
    doesAddisDateOverlapWindow(maintDate, earlyEatStart, earlyEatEnd),
    true,
  );

  const blockedEarlyEat = evaluateVehicleCandidate(
    baseVehicle({
      scheduledMaintenances: [
        {
          title: "Brake Inspection",
          date: maintDate,
          status: "SCHEDULED",
          nextOdometer: null,
        },
      ],
    }),
    4,
    "ANY",
    { windowStart: earlyEatStart, windowEnd: earlyEatEnd, now: NOW },
  );
  assert.equal(blockedEarlyEat.eligible, false);
  assert.ok(blockedEarlyEat.reasons.some((r) => r.includes("Brake Inspection")));

  // Trip ending at exact midnight 2026-12-05 20:00 – 2026-12-06 00:00 EAT does NOT enter Dec 6
  const prevNightStart = parseAddisDateTime("2026-12-05T20:00")!;
  const prevNightEnd = parseAddisDateTime("2026-12-06T00:00")!;
  assert.equal(
    doesAddisDateOverlapWindow(maintDate, prevNightStart, prevNightEnd),
    false,
  );

  // Completed or cancelled maintenance records must NOT block
  const completedMaint = evaluateVehicleCandidate(
    baseVehicle({
      scheduledMaintenances: [
        {
          title: "Done Service",
          date: maintDate,
          status: "COMPLETED",
          nextOdometer: null,
        },
        {
          title: "Cancelled Service",
          date: maintDate,
          status: "CANCELLED",
          nextOdometer: null,
        },
      ],
    }),
    4,
    "ANY",
    { windowStart: earlyEatStart, windowEnd: earlyEatEnd, now: NOW },
  );
  assert.equal(completedMaint.eligible, true);
});

test("5.2 Vehicle eligibility: enforces maintenance schedule nextServiceDate and nextServiceOdometer", () => {
  const wStart = parseAddisDateTime("2026-12-06T09:00")!;
  const wEnd = parseAddisDateTime("2026-12-06T12:00")!;

  // Overdue odometer
  const odoOverdue = evaluateVehicleCandidate(
    baseVehicle({
      currentOdometer: 50000,
      scheduledMaintenances: [
        {
          title: "50k Service",
          date: null,
          status: "SCHEDULED",
          nextServiceDate: null,
          nextOdometer: 50000,
        },
      ],
    }),
    4,
    "ANY",
    { windowStart: wStart, windowEnd: wEnd, now: NOW },
  );
  assert.equal(odoOverdue.eligible, false);
  assert.ok(odoOverdue.reasons.some((r) => r.includes("50000 km")));

  // Overdue nextServiceDate (2026-12-04 < today 2026-12-05)
  const dateOverdue = evaluateVehicleCandidate(
    baseVehicle({
      scheduledMaintenances: [
        {
          title: "Annual Inspection",
          date: null,
          status: "SCHEDULED",
          nextServiceDate: new Date("2026-12-04T00:00:00.000Z"),
          nextOdometer: null,
        },
      ],
    }),
    4,
    "ANY",
    { windowStart: wStart, windowEnd: wEnd, now: NOW },
  );
  assert.equal(dateOverdue.eligible, false);
  assert.ok(dateOverdue.reasons.some((r) => r.includes("overdue since 2026-12-04")));

  // Service due before trip ends (due Dec 06, trip runs Dec 06 - Dec 08)
  const multiDayEnd = parseAddisDateTime("2026-12-08T12:00")!;
  const dueBeforeTripEnds = evaluateVehicleCandidate(
    baseVehicle({
      scheduledMaintenances: [
        {
          title: "Tire Rotation",
          date: null,
          status: "SCHEDULED",
          nextServiceDate: new Date("2026-12-06T00:00:00.000Z"),
          nextOdometer: null,
        },
      ],
    }),
    4,
    "ANY",
    { windowStart: wStart, windowEnd: multiDayEnd, now: NOW },
  );
  assert.equal(dueBeforeTripEnds.eligible, false);
  assert.ok(dueBeforeTripEnds.reasons.some((r) => r.includes("due on 2026-12-06")));

  // Completed schedule is ignored
  const completedSched = evaluateVehicleCandidate(
    baseVehicle({
      currentOdometer: 60000,
      scheduledMaintenances: [
        {
          title: "Old Service",
          date: null,
          status: "COMPLETED",
          nextServiceDate: new Date("2026-12-01T00:00:00.000Z"),
          nextOdometer: 50000,
        },
      ],
    }),
    4,
    "ANY",
    { windowStart: wStart, windowEnd: wEnd, now: NOW },
  );
  assert.equal(completedSched.eligible, true);
});

// ============================================================
// 5.3 SCHEDULING CONFLICT, TURNAROUND & DURATION TESTS
// ============================================================

test("5.3 Scheduling conflict: enforces exact 30-minute turnaround boundary and overdue IN_PROGRESS extension", () => {
  const tripAStart = parseAddisDateTime("2026-12-06T08:00")!;
  const tripAEnd = parseAddisDateTime("2026-12-06T10:00")!;

  // Exactly 30 minutes gap (10:30 start) -> ALLOWED
  assert.equal(
    windowsOverlapWithBuffer(
      tripAStart,
      tripAEnd,
      parseAddisDateTime("2026-12-06T10:30")!,
      parseAddisDateTime("2026-12-06T12:00")!,
      TURNAROUND_BUFFER_MINUTES,
    ),
    false,
  );

  // 29 minutes gap (10:29 start) -> CONFLICT
  assert.equal(
    windowsOverlapWithBuffer(
      tripAStart,
      tripAEnd,
      parseAddisDateTime("2026-12-06T10:29")!,
      parseAddisDateTime("2026-12-06T12:00")!,
      TURNAROUND_BUFFER_MINUTES,
    ),
    true,
  );

  // Overdue IN_PROGRESS trip: originally 06:00–08:00 EAT, now is 10:00 EAT, actualEnd is null
  const overdueTrip = {
    status: "IN_PROGRESS" as const,
    scheduledStart: parseAddisDateTime("2026-12-05T06:00")!,
    scheduledEnd: parseAddisDateTime("2026-12-05T08:00")!,
    actualStart: parseAddisDateTime("2026-12-05T06:05")!,
    actualEnd: null,
  };
  const effective = getEffectiveTripWindow(overdueTrip, NOW); // NOW = 2026-12-05 10:00 EAT
  assert.equal(effective.end.getTime(), NOW.getTime());

  // Proposed trip 10:15–12:00 EAT (within 30m of NOW=10:00) -> CONFLICT!
  assert.equal(
    doesTripOverlapWindowWithBuffer(
      overdueTrip,
      parseAddisDateTime("2026-12-05T10:15")!,
      parseAddisDateTime("2026-12-05T12:00")!,
      NOW,
    ),
    true,
  );

  // Proposed trip 10:30–12:00 EAT (exactly 30m after NOW=10:00) -> ALLOWED!
  assert.equal(
    doesTripOverlapWindowWithBuffer(
      overdueTrip,
      parseAddisDateTime("2026-12-05T10:30")!,
      parseAddisDateTime("2026-12-05T12:00")!,
      NOW,
    ),
    false,
  );
});

test("5.3 Scheduling date validation: enforces one-calendar-month rule (no 14-day cap) and rejects past scheduling", () => {
  // 20-day trip (>14 days, <1 month) -> ALLOWED
  const twentyDays = validateTripScheduleWindow({
    scheduledStart: "2026-12-06T09:00",
    scheduledEnd: "2026-12-26T09:00",
    mode: "schedule",
    now: NOW,
  });
  assert.equal(twentyDays.ok, true);

  // Exact 1 calendar month -> ALLOWED
  const exactMonth = validateTripScheduleWindow({
    scheduledStart: "2026-12-06T09:00",
    scheduledEnd: "2027-01-06T09:00",
    mode: "schedule",
    now: NOW,
  });
  assert.equal(exactMonth.ok, true);

  // 1 minute over 1 calendar month -> REJECTED
  const overMonth = validateTripScheduleWindow({
    scheduledStart: "2026-12-06T09:00",
    scheduledEnd: "2027-01-06T09:01",
    mode: "schedule",
    now: NOW,
  });
  assert.equal(overMonth.ok, false);
  assert.equal(overMonth.error, "Single trip duration cannot exceed 1 month.");

  // Past start on schedule -> REJECTED
  const pastSchedule = validateTripScheduleWindow({
    scheduledStart: "2026-12-05T09:00",
    scheduledEnd: "2026-12-05T12:00",
    mode: "schedule",
    now: NOW,
  });
  assert.equal(pastSchedule.ok, false);
  assert.ok(pastSchedule.error?.includes("past"));

  // Reassign keeping original start time allowed; moving to past rejected
  const origStart = parseAddisDateTime("2026-12-05T09:30")!;
  const reassignSameStart = validateTripScheduleWindow({
    scheduledStart: "2026-12-05T09:30",
    scheduledEnd: "2026-12-05T12:30",
    mode: "reassign",
    originalScheduledStart: origStart,
    now: NOW,
  });
  assert.equal(reassignSameStart.ok, true);

  const reassignEarlierPast = validateTripScheduleWindow({
    scheduledStart: "2026-12-05T09:00",
    scheduledEnd: "2026-12-05T12:30",
    mode: "reassign",
    originalScheduledStart: origStart,
    now: NOW,
  });
  assert.equal(reassignEarlierPast.ok, false);

  // Buffered window helpers preserve 30m semantics
  const { bufferedStart, bufferedEnd } = getBufferedWindow(origStart, parseAddisDateTime("2026-12-05T12:30")!);
  assert.equal(origStart.getTime() - bufferedStart.getTime(), 30 * 60_000);
  assert.equal(bufferedEnd.getTime() - parseAddisDateTime("2026-12-05T12:30")!.getTime(), 30 * 60_000);
});

// ============================================================
// 5.6 VEHICLE AVAILABILITY LIFECYCLE TESTS
// ============================================================

test("5.6 Vehicle availability: computes availability accurately across scheduled, in-progress, maintenance, and UNAVAILABLE states", () => {
  // Scheduling or starting a trip -> ASSIGNED
  assert.equal(
    computeNextVehicleAvailability({
      status: "ACTIVE",
      currentAvailability: "AVAILABLE",
      activeScheduledOrInProgressTripCount: 1,
      hasActiveMaintenanceRestrictionNow: false,
    }),
    "ASSIGNED",
  );

  // Completing/cancelling a trip with another SCHEDULED trip remaining -> stays ASSIGNED
  assert.equal(
    computeNextVehicleAvailability({
      status: "ACTIVE",
      currentAvailability: "ASSIGNED",
      activeScheduledOrInProgressTripCount: 1,
      hasActiveMaintenanceRestrictionNow: false,
    }),
    "ASSIGNED",
  );

  // Completing/cancelling last trip when ACTIVE & no maintenance -> AVAILABLE
  assert.equal(
    computeNextVehicleAvailability({
      status: "ACTIVE",
      currentAvailability: "ASSIGNED",
      activeScheduledOrInProgressTripCount: 0,
      hasActiveMaintenanceRestrictionNow: false,
    }),
    "AVAILABLE",
  );

  // Deliberate UNAVAILABLE must NEVER be overwritten with AVAILABLE
  assert.equal(
    computeNextVehicleAvailability({
      status: "ACTIVE",
      currentAvailability: "UNAVAILABLE",
      activeScheduledOrInProgressTripCount: 0,
      hasActiveMaintenanceRestrictionNow: false,
    }),
    "UNAVAILABLE",
  );

  // Vehicle in MAINTENANCE or INACTIVE -> UNAVAILABLE
  assert.equal(
    computeNextVehicleAvailability({
      status: "MAINTENANCE",
      currentAvailability: "ASSIGNED",
      activeScheduledOrInProgressTripCount: 0,
      hasActiveMaintenanceRestrictionNow: false,
    }),
    "UNAVAILABLE",
  );

  // Vehicle with maintenance restriction today or overdue -> UNAVAILABLE
  assert.equal(
    computeNextVehicleAvailability({
      status: "ACTIVE",
      currentAvailability: "ASSIGNED",
      activeScheduledOrInProgressTripCount: 0,
      hasActiveMaintenanceRestrictionNow: true,
    }),
    "UNAVAILABLE",
  );

  // validateVehicleTripState aligns with scheduled/in-progress assignment
  assert.deepEqual(validateVehicleTripState("ACTIVE", "ASSIGNED", 1), {});
});

// ============================================================
// 5.4 / 5.8 REQUEST LIFECYCLE HELPERS & AUTHORIZATION TESTS
// ============================================================

test("5.4 Request lifecycle helpers handle UNFULFILLABLE and CHANGES_REQUESTED states cleanly", () => {
  assert.equal(canCancelTransportationRequest("UNFULFILLABLE", null, null), true);
  assert.equal(canSoftDeleteTransportationRequest("UNFULFILLABLE", null, null), true);
  assert.equal(canCancelTransportationRequest("APPROVED", "IN_PROGRESS", null), false);
  assert.equal(canEditTransportationRequest("CHANGES_REQUESTED", null, true), true);

  const encoded = encodeSpecialRequirements({
    tripType: "ROUND_TRIP",
    priority: "STANDARD",
    vehiclePreference: "ANY",
    contactName: "Tester",
    contactPhone: "+251911000000",
    cargoDetails: "",
    extraRequirements: "",
    transportChangeReason: "Need smaller passenger count",
    transportFlagReason: "No bus free",
  });
  const decoded = decodeSpecialRequirements(encoded);
  assert.equal(decoded.transportChangeReason, "Need smaller passenger count");
  assert.equal(decoded.transportFlagReason, "No bus free");
});

test("5.8 Authorization: requireTransportManagerRole enforces RBAC context strictly without legacy role bypass", () => {
  // Mock context WITHOUT rbacContext (even with legacy role TRANSPORT_MANAGER) must be REJECTED
  const legacyOnlyCtx: AuthContext = {
    userId: "u-1",
    userName: "Legacy TM",
    userEmail: "tm@example.com",
    role: "TRANSPORT_MANAGER",
    organizationId: "org-1",
    organizationName: "Org 1",
    driver: null,
    permissions: new Set([PERMISSIONS.TRIPS_DISPATCH]),
    rbacContext: null,
  };
  assert.throws(
    () => requireTransportManagerRole(legacyOnlyCtx, "dispatch", "dept-1"),
    (err: unknown) => err instanceof ForbiddenError,
  );

  // Department-scoped custom role must only pass for its authorized department
  const deptScopedAssignment = {
    id: "a1",
    roleId: "r1",
    roleSlug: "dept-dispatcher",
    roleName: "Dept Dispatcher",
    scope: { type: "DEPARTMENT" as const, departmentId: "dept-A" },
    permissions: new Set([PERMISSIONS.TRIPS_DISPATCH, PERMISSIONS.TRIPS_CANCEL]),
  };
  assert.equal(
    evaluateAssignmentPermission(
      deptScopedAssignment,
      PERMISSIONS.TRIPS_DISPATCH,
      { organizationId: "org-1", departmentId: "dept-A" },
      "org-1",
    ),
    true,
  );
  assert.equal(
    evaluateAssignmentPermission(
      deptScopedAssignment,
      PERMISSIONS.TRIPS_DISPATCH,
      { organizationId: "org-1", departmentId: "dept-B" },
      "org-1",
    ),
    false,
  );
  // Cross-organization must always fail
  assert.equal(
    evaluateAssignmentPermission(
      deptScopedAssignment,
      PERMISSIONS.TRIPS_DISPATCH,
      { organizationId: "org-2", departmentId: "dept-A" },
      "org-1",
    ),
    false,
  );

  // Check getAddisDayBounds sanity for 00:00 EAT
  const bounds = getAddisDayBounds(new Date("2026-12-06T00:00:00.000Z"));
  assert.equal(bounds.dayStart.toISOString(), "2026-12-05T21:00:00.000Z");
  assert.equal(bounds.dayEndExclusive.toISOString(), "2026-12-06T21:00:00.000Z");

  // Organization Administrator (without Transport Manager or custom dispatch role) cannot dispatch trips
  const orgAdminAuthz: AuthorizationContext = {
    userId: "admin-1",
    userEmail: "admin@example.com",
    userName: "Org Admin",
    legacyRole: "ORGANIZATION_ADMINISTRATOR",
    organizationId: "org-1",
    organizationName: "Org 1",
    departmentId: null,
    isSystemAdministrator: false,
    assignments: [
      {
        id: "a-admin",
        roleId: "r-admin",
        roleSlug: "org-admin",
        roleName: "Organization Administrator",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([
          PERMISSIONS.ORG_VIEW,
          PERMISSIONS.REQUESTS_VIEW,
          PERMISSIONS.TRIPS_DISPATCH,
        ]),
      },
    ],
    effectivePermissions: new Set([
      PERMISSIONS.ORG_VIEW,
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.TRIPS_DISPATCH,
    ]),
    hasPermission: () => true,
    requirePermission: () => {},
    requireResourceAccess: (_perm, r) => r as NonNullable<typeof r>,
    getAuthorizedDepartmentIds: () => "ALL",
  };
  assert.equal(hasTransportDispatchAuthority(orgAdminAuthz), false);
  assert.throws(
    () =>
      requireTransportManagerRole(
        {
          userId: "admin-1",
          userName: "Org Admin",
          userEmail: "admin@example.com",
          role: "ORGANIZATION_ADMINISTRATOR",
          organizationId: "org-1",
          organizationName: "Org 1",
          rbacContext: orgAdminAuthz,
        },
        "dispatch",
      ),
    ForbiddenError,
  );
});
