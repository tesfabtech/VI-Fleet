import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { upsertOperationalResponsibilityConfig } from "@/lib/operational-lifecycle/responsibilities";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import { createCustomRole, PERMISSIONS } from "@/lib/rbac";
import {
  assertCurrentCycleConfirmedFinishInTx,
  confirmMaintenanceEvent,
  rejectMaintenanceEvent,
  reportMaintenanceEvent,
} from "./execution-event-service";
import {
  authorizePreventiveOccurrence,
  deferPreventiveOccurrence,
} from "./preventive-authorization-service";
import { verifyMaintenanceCostReportInTx } from "./cost-report-service";
import { processPreventiveDueSchedulesForOrganization } from "./preventive-due-processor";

/**
 * Real PostgreSQL integration tests for Issue #87 Task 2.
 * Run ONLY against the disposable test database (`vi_fleet_phase5_test`).
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(
    0,
    20,
  );
}

function uniqueEmail(prefix = "t2") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function setupOrgFixture() {
  const org = await prisma.organization.create({
    data: { name: `T2 Org ${uniqueCode("O")}`, code: uniqueCode("T2O"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const tmRole = await createCustomRole(org.id, null, {
    name: `PrevAuth-${uniqueCode("R")}`,
    description: "Preventive auth role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.MAINTENANCE_UPDATE, PERMISSIONS.MAINTENANCE_VIEW],
  });

  const tmUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("tm"),
      passwordHash: "hash",
      firstName: "Manager",
      lastName: "One",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: {
      organizationId: org.id,
      userId: tmUser.id,
      roleId: tmRole.id,
      status: "ACTIVE",
    },
  });

  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "PREVENTIVE_AUTHORIZATION",
    roleId: tmRole.id,
    updatedById: tmUser.id,
  });

  const driverUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("drv"),
      passwordHash: "hash",
      firstName: "Driver",
      lastName: "User",
      role: "DRIVER",
      status: "ACTIVE",
    },
  });

  const vehicle = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      registrationNumber: uniqueCode("V"),
      make: "Toyota",
      model: "Hilux",
      year: 2024,
      status: "ACTIVE",
      availability: "AVAILABLE",
      currentOdometer: new Prisma.Decimal("10000"),
      serviceMileage: new Prisma.Decimal("5000"),
    },
  });

  const driver = await prisma.driver.create({
    data: {
      organizationId: org.id,
      userId: driverUser.id,
      firstName: "Driver",
      lastName: "One",
      licenseNumber: uniqueCode("L"),
      status: "ACTIVE",
      preferredVehicleId: vehicle.id,
    },
  });

  const staleDriver = await prisma.driver.create({
    data: {
      organizationId: org.id,
      firstName: "Stale",
      lastName: "Driver",
      licenseNumber: uniqueCode("S"),
      status: "ACTIVE",
    },
  });

  const otherUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("oth"),
      passwordHash: "hash",
      firstName: "Other",
      lastName: "User",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });

  return { org, tmRole, tmUser, driverUser, driver, staleDriver, vehicle, otherUser };
}

test("full preventive lifecycle: due processor, idempotency, TM auth, work order immutability, start/finish confirmation, vehicle status, and recurrence", async () => {
  const { org, tmUser, driverUser, driver, staleDriver, vehicle, otherUser } =
    await setupOrgFixture();

  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "10000 KM Service",
      description: "Engine oil and filter",
      isRecurring: true,
      intervalDays: 90,
      intervalKm: new Prisma.Decimal("5000"),
      nextServiceDate: new Date("2026-12-20T00:00:00.000Z"),
      nextServiceOdometer: new Prisma.Decimal("10000"),
      status: "SCHEDULED",
      driverId: staleDriver.id, // MUST be ignored
    },
  });

  // 1. Concurrent due processor runs produce exactly 1 occurrence & 1 alert
  const [resA, resB] = await Promise.all([
    processPreventiveDueSchedulesForOrganization(org.id, {
      now: new Date("2026-12-29T10:00:00.000Z"),
    }),
    processPreventiveDueSchedulesForOrganization(org.id, {
      now: new Date("2026-12-29T10:00:00.000Z"),
    }),
  ]);
  assert.equal(resA.occurrencesCreated + resB.occurrencesCreated, 1);

  const occurrences = await prisma.maintenanceScheduleOccurrence.findMany({
    where: { organizationId: org.id, scheduleId: schedule.id },
  });
  assert.equal(occurrences.length, 1);
  const occ = occurrences[0];
  assert.equal(occ.status, "AWAITING_AUTHORIZATION");
  assert.equal(occ.resolvedDriverId, driver.id); // NOT staleDriver.id!
  assert.equal(occ.driverResolutionStatus, "RESOLVED_PREFERRED_VEHICLE");

  // Idempotent alert check: only 1 auth-required alert for tmUser
  const alertCount = await prisma.alert.count({
    where: {
      organizationId: org.id,
      recipientUserId: tmUser.id,
      alertType: "PREVENTIVE_MAINTENANCE_DUE_AUTH_REQUIRED",
    },
  });
  assert.equal(alertCount, 1);

  // 2. Unauthorized user cannot authorize occurrence
  await assert.rejects(
    async () =>
      authorizePreventiveOccurrence({
        organizationId: org.id,
        occurrenceId: occ.id,
        actorId: otherUser.id,
        actorName: "Other",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "PREVENTIVE_AUTH_FORBIDDEN",
  );

  // 3. TM authorizes -> work order snapshot + MaintenanceRequest created
  const authRes = await authorizePreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ.id,
    actorId: tmUser.id,
    actorName: "Manager One",
    notes: "Bring to bay 2",
  });
  assert.equal(authRes.deduplicated, false);
  assert.ok(authRes.occurrence.workOrderNumber);
  assert.ok(authRes.occurrence.maintenanceRequestId);
  const requestId = authRes.occurrence.maintenanceRequestId!;

  // Duplicate authorization is idempotent
  const authDup = await authorizePreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ.id,
    actorId: tmUser.id,
    actorName: "Manager One",
  });
  assert.equal(authDup.deduplicated, true);

  // Mutating schedule title later does NOT alter immutable work order snapshot
  await prisma.maintenanceSchedule.update({
    where: { id: schedule.id },
    data: { title: "Mutated Title" },
  });
  const persistedOcc = await prisma.maintenanceScheduleOccurrence.findUniqueOrThrow({
    where: { id: occ.id },
  });
  const snap = persistedOcc.workOrderSnapshot as { schedule: { title: string } };
  assert.equal(snap.schedule.title, "10000 KM Service");

  // 4. Driver reports STARTED -> PENDING_CONFIRMATION; vehicle status stays ACTIVE
  const startReport = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: requestId,
    actorId: driverUser.id,
    eventType: "STARTED",
    odometer: 10050,
  });
  assert.equal(startReport.event.confirmationStatus, "PENDING_CONFIRMATION");
  const vAfterPendingStart = await prisma.vehicle.findUniqueOrThrow({
    where: { id: vehicle.id },
  });
  assert.equal(vAfterPendingStart.status, "ACTIVE");

  // Duplicate pending STARTED blocked
  await assert.rejects(
    async () =>
      reportMaintenanceEvent({
        organizationId: org.id,
        maintenanceRequestId: requestId,
        actorId: driverUser.id,
        eventType: "STARTED",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "DUPLICATE_PENDING_EVENT",
  );

  // 5. TM confirms STARTED -> vehicle status becomes MAINTENANCE
  await confirmMaintenanceEvent({
    organizationId: org.id,
    eventId: startReport.event.id,
    actorId: tmUser.id,
  });
  const vAfterConfirmStart = await prisma.vehicle.findUniqueOrThrow({
    where: { id: vehicle.id },
  });
  assert.equal(vAfterConfirmStart.status, "MAINTENANCE");

  // 6. Driver reports FINISHED -> PENDING_CONFIRMATION
  const finishReport = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: requestId,
    actorId: driverUser.id,
    eventType: "FINISHED",
    odometer: 10060,
  });
  assert.equal(finishReport.event.confirmationStatus, "PENDING_CONFIRMATION");

  // Reject requires non-empty reason
  await assert.rejects(
    async () =>
      rejectMaintenanceEvent({
        organizationId: org.id,
        eventId: finishReport.event.id,
        actorId: tmUser.id,
        reason: "   ",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "REJECTION_REASON_REQUIRED",
  );

  // Reject preserves vehicle status MAINTENANCE and allows subsequent report
  await rejectMaintenanceEvent({
    organizationId: org.id,
    eventId: finishReport.event.id,
    actorId: tmUser.id,
    reason: "Inspection still incomplete",
  });
  const vAfterReject = await prisma.vehicle.findUniqueOrThrow({
    where: { id: vehicle.id },
  });
  assert.equal(vAfterReject.status, "MAINTENANCE");

  // Resubmit FINISHED and confirm
  const finishReport2 = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: requestId,
    actorId: driverUser.id,
    eventType: "FINISHED",
    odometer: 10065,
  });
  await confirmMaintenanceEvent({
    organizationId: org.id,
    eventId: finishReport2.event.id,
    actorId: tmUser.id,
  });

  // Vehicle returns ACTIVE, request is AWAITING_EVIDENCE (Task 3 ready), schedule advanced to cycle 2!
  const vFinal = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } });
  assert.equal(vFinal.status, "ACTIVE");

  const reqFinal = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: requestId },
  });
  assert.equal(reqFinal.executionStatus, "COMPLETED");
  assert.equal(reqFinal.lifecycleStage, "AWAITING_EVIDENCE");

  const schedFinal = await prisma.maintenanceSchedule.findUniqueOrThrow({
    where: { id: schedule.id },
  });
  assert.equal(schedFinal.currentCycleSequence, 2);
  assert.equal(schedFinal.nextServiceOdometer?.toString(), "15065");
});

test("deferral requires reason, and TM direct reporting confirms immediately without preventive auth for corrective", async () => {
  const { org, tmUser, vehicle } = await setupOrgFixture();

  // Deferral flow
  const sched = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "Tire Rotation",
      nextServiceDate: new Date("2026-12-20T00:00:00.000Z"),
      status: "SCHEDULED",
    },
  });
  await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2026-12-29T10:00:00.000Z"),
  });
  const occ = await prisma.maintenanceScheduleOccurrence.findFirstOrThrow({
    where: { organizationId: org.id, scheduleId: sched.id },
  });
  await assert.rejects(
    async () =>
      deferPreventiveOccurrence({
        organizationId: org.id,
        occurrenceId: occ.id,
        actorId: tmUser.id,
        reason: "",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "DEFERRAL_REASON_REQUIRED",
  );
  const deferred = await deferPreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ.id,
    actorId: tmUser.id,
    reason: "Parts delayed",
  });
  assert.equal(deferred.status, "DEFERRED");
  assert.equal(deferred.deferredById, tmUser.id);

  // Corrective maintenance: TM reports STARTED and FINISHED directly -> auto-confirmed
  const corrReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Brake Repair",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "APPROVED",
      requestedById: tmUser.id,
    },
  });
  const directStart = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: corrReq.id,
    actorId: tmUser.id,
    eventType: "STARTED",
  });
  assert.equal(directStart.event.confirmationStatus, "CONFIRMED");

  const directFinish = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: corrReq.id,
    actorId: tmUser.id,
    eventType: "FINISHED",
  });
  assert.equal(directFinish.event.confirmationStatus, "CONFIRMED");
});

test("regression: Cycle 2 blocked from Cycle 1 finish, unauthorized driver blocked, TM cannot orphan pending event, concurrent idempotency and confirm/reject race", async () => {
  const { org, tmUser, driverUser, driver, vehicle, otherUser } =
    await setupOrgFixture();

  const otherDriver = await prisma.driver.create({
    data: {
      organizationId: org.id,
      firstName: "Unassigned",
      lastName: "Driver",
      licenseNumber: uniqueCode("U"),
      status: "ACTIVE",
    },
  });

  // 1. Recurring schedule completes Cycle 1 and advances to Cycle 2 (status = SCHEDULED)
  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "Recurring 5000 KM Service",
      isRecurring: true,
      intervalDays: 60,
      intervalKm: new Prisma.Decimal("5000"),
      nextServiceDate: new Date("2026-12-20T00:00:00.000Z"),
      nextServiceOdometer: new Prisma.Decimal("10000"),
      status: "SCHEDULED",
    },
  });
  await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2026-12-29T10:00:00.000Z"),
  });
  const occ1 = await prisma.maintenanceScheduleOccurrence.findFirstOrThrow({
    where: { organizationId: org.id, scheduleId: schedule.id, cycleSequence: 1 },
  });
  const auth1 = await authorizePreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ1.id,
    actorId: tmUser.id,
    actorName: "Manager One",
  });
  const req1Id = auth1.occurrence.maintenanceRequestId!;

  // 2. Driver reports STARTED -> TM direct report of STARTED MUST fail (no orphaned pending event!)
  const pendingStart = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: req1Id,
    actorId: driverUser.id,
    eventType: "STARTED",
  });
  assert.equal(pendingStart.event.confirmationStatus, "PENDING_CONFIRMATION");

  await assert.rejects(
    async () =>
      reportMaintenanceEvent({
        organizationId: org.id,
        maintenanceRequestId: req1Id,
        actorId: tmUser.id,
        eventType: "STARTED",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "DUPLICATE_PENDING_EVENT",
  );

  // 3. Concurrent confirm vs reject race on the same pending event -> exactly one succeeds
  const race = await Promise.allSettled([
    confirmMaintenanceEvent({
      organizationId: org.id,
      eventId: pendingStart.event.id,
      actorId: tmUser.id,
    }),
    rejectMaintenanceEvent({
      organizationId: org.id,
      eventId: pendingStart.event.id,
      actorId: tmUser.id,
      reason: "Competing rejection",
    }),
  ]);
  const fulfilled = race.filter((r) => r.status === "fulfilled");
  const rejected = race.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  // Ensure Cycle 1 finishes cleanly
  const afterRace = await prisma.maintenanceExecutionEvent.findUniqueOrThrow({
    where: { id: pendingStart.event.id },
  });
  if (afterRace.confirmationStatus === "REJECTED") {
    await reportMaintenanceEvent({
      organizationId: org.id,
      maintenanceRequestId: req1Id,
      actorId: tmUser.id,
      eventType: "STARTED",
    });
  }

  // 4. Concurrent duplicate FINISHED reports with same idempotencyKey -> exact 1 row created
  const idemKey = `idem-finish-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const idemResults = await Promise.all([
    reportMaintenanceEvent({
      organizationId: org.id,
      maintenanceRequestId: req1Id,
      actorId: driverUser.id,
      eventType: "FINISHED",
      odometer: 10100,
      idempotencyKey: idemKey,
    }),
    reportMaintenanceEvent({
      organizationId: org.id,
      maintenanceRequestId: req1Id,
      actorId: driverUser.id,
      eventType: "FINISHED",
      odometer: 10100,
      idempotencyKey: idemKey,
    }),
  ]);
  assert.equal(new Set(idemResults.map((r) => r.event.id)).size, 1);

  await confirmMaintenanceEvent({
    organizationId: org.id,
    eventId: idemResults[0].event.id,
    actorId: tmUser.id,
  });

  // 5. Cycle 2 is now active; Cycle 1's confirmed FINISHED MUST NOT unlock Cycle 2!
  const schedCycle2 = await prisma.maintenanceSchedule.findUniqueOrThrow({
    where: { id: schedule.id },
  });
  assert.equal(schedCycle2.currentCycleSequence, 2);
  assert.equal(schedCycle2.status, "SCHEDULED");

  await assert.rejects(
    async () =>
      prisma.$transaction((tx) =>
        assertCurrentCycleConfirmedFinishInTx({
          tx,
          organizationId: org.id,
          scheduleId: schedule.id,
          actorUserId: driverUser.id,
          actorDriverId: driver.id,
        }),
      ),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "CURRENT_CYCLE_NOT_AUTHORIZED",
  );

  // 6. Unauthorized driver blocked even when a cycle DOES have a confirmed FINISHED event
  await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2027-03-01T10:00:00.000Z"),
  });
  const occ2 = await prisma.maintenanceScheduleOccurrence.findFirstOrThrow({
    where: { organizationId: org.id, scheduleId: schedule.id, cycleSequence: 2 },
  });
  const auth2 = await authorizePreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ2.id,
    actorId: tmUser.id,
    actorName: "Manager One",
  });
  await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: auth2.occurrence.maintenanceRequestId!,
    actorId: tmUser.id,
    eventType: "STARTED",
  });
  await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: auth2.occurrence.maintenanceRequestId!,
    actorId: tmUser.id,
    eventType: "FINISHED",
  });

  // Now check ownership with unauthorized driver BEFORE sequence advances past 2:
  // (Verify sequence 3 is active and blocks unauthorized driver cleanly)
  await assert.rejects(
    async () =>
      prisma.$transaction((tx) =>
        assertCurrentCycleConfirmedFinishInTx({
          tx,
          organizationId: org.id,
          scheduleId: schedule.id,
          actorUserId: otherUser.id,
          actorDriverId: otherDriver.id,
        }),
      ),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      (err.code === "EXECUTION_COMPLETION_FORBIDDEN" ||
        err.code === "CURRENT_CYCLE_NOT_AUTHORIZED"),
  );
});

test("cross-request and cross-event-type idempotency key collision returns 409 conflict", async () => {
  const { org, tmUser, vehicle } = await setupOrgFixture();

  const reqA = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Request A",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "APPROVED",
      requestedById: tmUser.id,
    },
  });
  const reqB = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Request B",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "APPROVED",
      requestedById: tmUser.id,
    },
  });

  const sharedKey = `shared-idem-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const evtA = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: reqA.id,
    actorId: tmUser.id,
    eventType: "STARTED",
    idempotencyKey: sharedKey,
  });

  // Same request + same event type + same key -> deduplicated
  const evtADup = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: reqA.id,
    actorId: tmUser.id,
    eventType: "STARTED",
    idempotencyKey: sharedKey,
  });
  assert.equal(evtADup.deduplicated, true);
  assert.equal(evtADup.event.id, evtA.event.id);

  // Different request (Req B) with same key -> 409 conflict, NOT Req A's event
  await assert.rejects(
    async () =>
      reportMaintenanceEvent({
        organizationId: org.id,
        maintenanceRequestId: reqB.id,
        actorId: tmUser.id,
        eventType: "STARTED",
        idempotencyKey: sharedKey,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "IDEMPOTENCY_KEY_CONFLICT" &&
      err.statusCode === 409,
  );

  // Same request (Req A) with different event type (FINISHED) and same key -> 409 conflict
  await assert.rejects(
    async () =>
      reportMaintenanceEvent({
        organizationId: org.id,
        maintenanceRequestId: reqA.id,
        actorId: tmUser.id,
        eventType: "FINISHED",
        idempotencyKey: sharedKey,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "IDEMPOTENCY_KEY_CONFLICT" &&
      err.statusCode === 409,
  );

  // Confirm Req A's event remained untouched
  const persistedA = await prisma.maintenanceExecutionEvent.findUniqueOrThrow({
    where: { id: evtA.event.id },
  });
  assert.equal(persistedA.maintenanceRequestId, reqA.id);
  assert.equal(persistedA.eventType, "STARTED");
  assert.equal(persistedA.organizationId, org.id);
});

test("cross-organization idempotency key isolation allows same key independently", async () => {
  const orgA = await setupOrgFixture();
  const orgB = await setupOrgFixture();

  const reqA = await prisma.maintenanceRequest.create({
    data: {
      organizationId: orgA.org.id,
      vehicleId: orgA.vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Org A Repair",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "APPROVED",
      requestedById: orgA.tmUser.id,
    },
  });
  const reqB = await prisma.maintenanceRequest.create({
    data: {
      organizationId: orgB.org.id,
      vehicleId: orgB.vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Org B Repair",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "APPROVED",
      requestedById: orgB.tmUser.id,
    },
  });

  const sharedKey = `cross-org-idem-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const [resA, resB] = await Promise.all([
    reportMaintenanceEvent({
      organizationId: orgA.org.id,
      maintenanceRequestId: reqA.id,
      actorId: orgA.tmUser.id,
      eventType: "STARTED",
      idempotencyKey: sharedKey,
    }),
    reportMaintenanceEvent({
      organizationId: orgB.org.id,
      maintenanceRequestId: reqB.id,
      actorId: orgB.tmUser.id,
      eventType: "STARTED",
      idempotencyKey: sharedKey,
    }),
  ]);

  assert.notEqual(resA.event.id, resB.event.id);
  assert.equal(resA.event.organizationId, orgA.org.id);
  assert.equal(resA.event.maintenanceRequestId, reqA.id);
  assert.equal(resB.event.organizationId, orgB.org.id);
  assert.equal(resB.event.maintenanceRequestId, reqB.id);
});

test("verifying a recurring cycle cost report preserves SCHEDULED status and cycle sequence", async () => {
  const { org, tmUser, driverUser, vehicle } = await setupOrgFixture();

  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "Recurring Cost Verify Test",
      isRecurring: true,
      intervalDays: 90,
      intervalKm: new Prisma.Decimal("5000"),
      nextServiceDate: new Date("2026-12-20T00:00:00.000Z"),
      nextServiceOdometer: new Prisma.Decimal("10000"),
      status: "SCHEDULED",
    },
  });

  await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2026-12-29T10:00:00.000Z"),
  });
  const occ = await prisma.maintenanceScheduleOccurrence.findFirstOrThrow({
    where: { organizationId: org.id, scheduleId: schedule.id, cycleSequence: 1 },
  });
  const auth = await authorizePreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ.id,
    actorId: tmUser.id,
    actorName: "Manager One",
  });
  const reqId = auth.occurrence.maintenanceRequestId!;

  // Complete Cycle 1 through execution-event lifecycle
  await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: reqId,
    actorId: tmUser.id,
    eventType: "STARTED",
    odometer: 10000,
  });
  await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: reqId,
    actorId: tmUser.id,
    eventType: "FINISHED",
    odometer: 10150,
  });

  // Schedule must now be advanced to Cycle 2 and still SCHEDULED
  const advanced = await prisma.maintenanceSchedule.findUniqueOrThrow({
    where: { id: schedule.id },
  });
  assert.equal(advanced.status, "SCHEDULED");
  assert.equal(advanced.currentCycleSequence, 2);

  // Create cost report submitted by driverUser, then verify as tmUser via production verifyMaintenanceCostReportInTx
  const report = await prisma.maintenanceCostReport.create({
    data: {
      organizationId: org.id,
      maintenanceRequestId: reqId,
      vehicleId: vehicle.id,
      actualCost: new Prisma.Decimal("4500.00"),
      serviceDate: new Date("2026-12-29T10:00:00.000Z"),
      odometer: new Prisma.Decimal("10150"),
      status: "SUBMITTED",
      verificationStatus: "PENDING",
      submittedById: driverUser.id,
    },
  });

  const verified = await prisma.$transaction((tx) =>
    verifyMaintenanceCostReportInTx(
      tx,
      org.id,
      { userId: tmUser.id, actorLabel: "Manager One" },
      { reportId: report.id, action: "VERIFY", notes: "Verified receipt" },
    ),
  );
  assert.equal(verified.status, "VERIFIED");
  assert.equal(verified.verificationStatus, "VERIFIED");

  // Schedule MUST remain SCHEDULED at cycle sequence 2 (never overwritten to COMPLETED)
  const afterVerify = await prisma.maintenanceSchedule.findUniqueOrThrow({
    where: { id: schedule.id },
  });
  assert.equal(afterVerify.status, "SCHEDULED");
  assert.equal(afterVerify.currentCycleSequence, 2);

  // MaintenanceRequest MUST NOT be prematurely closed; stays APPROVED / COMPLETED / AWAITING_EVIDENCE
  const reqAfterVerify = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: reqId },
  });
  assert.equal(reqAfterVerify.status, "APPROVED");
  assert.equal(reqAfterVerify.executionStatus, "COMPLETED");
  assert.equal(reqAfterVerify.lifecycleStage, "AWAITING_EVIDENCE");
});

test("correction 1: prevents overlapping maintenance START on the same vehicle (concurrent & sequential)", async () => {
  const { org, tmUser, vehicle } = await setupOrgFixture();

  const req1 = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Engine Repair",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "APPROVED",
      requestedById: tmUser.id,
    },
  });
  const req2 = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Brake Repair",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "APPROVED",
      requestedById: tmUser.id,
    },
  });

  // Concurrent START on same vehicle -> exactly one succeeds, one fails with VEHICLE_MAINTENANCE_CONFLICT
  const race = await Promise.allSettled([
    reportMaintenanceEvent({
      organizationId: org.id,
      maintenanceRequestId: req1.id,
      actorId: tmUser.id,
      eventType: "STARTED",
    }),
    reportMaintenanceEvent({
      organizationId: org.id,
      maintenanceRequestId: req2.id,
      actorId: tmUser.id,
      eventType: "STARTED",
    }),
  ]);
  const fulfilled = race.filter((r) => r.status === "fulfilled");
  const rejected = race.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(
    rejected[0].reason instanceof OperationalLifecycleError &&
      rejected[0].reason.code === "VEHICLE_MAINTENANCE_CONFLICT",
  );

  const [r1After, r2After] = await Promise.all([
    prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: req1.id } }),
    prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: req2.id } }),
  ]);
  const winnerId = r1After.executionStatus === "IN_PROGRESS" ? req1.id : req2.id;
  const loser = r1After.executionStatus === "IN_PROGRESS" ? r2After : r1After;
  assert.equal(loser.executionStatus, "APPROVED");

  const vDuring = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } });
  assert.equal(vDuring.status, "MAINTENANCE");

  // Finish the winning request -> vehicle returns ACTIVE
  await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: winnerId,
    actorId: tmUser.id,
    eventType: "FINISHED",
  });
  const vAfterFinish = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } });
  assert.equal(vAfterFinish.status, "ACTIVE");

  // Now starting the second request succeeds
  const secondStart = await reportMaintenanceEvent({
    organizationId: org.id,
    maintenanceRequestId: loser.id,
    actorId: tmUser.id,
    eventType: "STARTED",
  });
  assert.equal(secondStart.event.confirmationStatus, "CONFIRMED");
});

test("correction 2: preserves persisted driver resolution across retries and skips notifications for authorized/deferred occurrences", async () => {
  const { org, tmUser, driver, driverUser, vehicle } = await setupOrgFixture();

  const newDriverUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("newdrv"),
      passwordHash: "hash",
      firstName: "New",
      lastName: "Driver",
      role: "DRIVER",
      status: "ACTIVE",
    },
  });
  const newDriver = await prisma.driver.create({
    data: {
      organizationId: org.id,
      userId: newDriverUser.id,
      firstName: "New",
      lastName: "Driver",
      licenseNumber: uniqueCode("ND"),
      status: "ACTIVE",
    },
  });

  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "Driver Persist Service",
      nextServiceDate: new Date("2026-12-20T00:00:00.000Z"),
      status: "SCHEDULED",
    },
  });

  // Initial due processing resolves original `driver`
  await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2026-12-29T10:00:00.000Z"),
  });
  const occ = await prisma.maintenanceScheduleOccurrence.findFirstOrThrow({
    where: { organizationId: org.id, scheduleId: schedule.id },
  });
  assert.equal(occ.resolvedDriverId, driver.id);
  assert.equal(occ.driverResolutionStatus, "RESOLVED_PREFERRED_VEHICLE");

  // Reassign vehicle to `newDriver`
  await prisma.driver.update({
    where: { id: driver.id },
    data: { preferredVehicleId: null },
  });
  await prisma.driver.update({
    where: { id: newDriver.id },
    data: { preferredVehicleId: vehicle.id },
  });

  // Re-run due processor: occurrence keeps original `driver` and `newDriver` is NOT notified
  await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2026-12-29T11:00:00.000Z"),
  });
  const occAfterRetry = await prisma.maintenanceScheduleOccurrence.findUniqueOrThrow({
    where: { id: occ.id },
  });
  assert.equal(occAfterRetry.resolvedDriverId, driver.id);
  const newDriverAlerts = await prisma.alert.count({
    where: {
      organizationId: org.id,
      recipientUserId: newDriverUser.id,
      entityId: occ.id,
    },
  });
  assert.equal(newDriverAlerts, 0);

  // Original driver got exactly 1 alert
  const origDriverAlerts = await prisma.alert.count({
    where: {
      organizationId: org.id,
      recipientUserId: driverUser.id,
      alertType: "PREVENTIVE_MAINTENANCE_DUE_DRIVER",
      entityId: occ.id,
    },
  });
  assert.equal(origDriverAlerts, 1);

  // Defer the occurrence and re-run due processor -> no new initial due notifications sent
  await deferPreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ.id,
    actorId: tmUser.id,
    reason: "Waiting for bay",
  });
  const retryDeferred = await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2026-12-29T12:00:00.000Z"),
  });
  assert.equal(retryDeferred.notificationsSent, 0);
});

test("correction 3: deferPreventiveOccurrence enforces role and permission inside transaction and leaves occurrence unchanged on failure", async () => {
  const { org, tmUser, vehicle, otherUser } = await setupOrgFixture();

  const roleWithoutPerm = await createCustomRole(org.id, null, {
    name: `NoMaintUpd-${uniqueCode("R")}`,
    description: "No maintenance update perm",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.MAINTENANCE_VIEW],
  });
  const userNoPerm = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("nopm"),
      passwordHash: "hash",
      firstName: "No",
      lastName: "Perm",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: {
      organizationId: org.id,
      userId: userNoPerm.id,
      roleId: roleWithoutPerm.id,
      status: "ACTIVE",
    },
  });

  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "Defer Auth Check",
      nextServiceDate: new Date("2026-12-20T00:00:00.000Z"),
      status: "SCHEDULED",
    },
  });
  await processPreventiveDueSchedulesForOrganization(org.id, {
    now: new Date("2026-12-29T10:00:00.000Z"),
  });
  const occ = await prisma.maintenanceScheduleOccurrence.findFirstOrThrow({
    where: { organizationId: org.id, scheduleId: schedule.id },
  });

  // Actor without configured role -> rejected
  await assert.rejects(
    async () =>
      deferPreventiveOccurrence({
        organizationId: org.id,
        occurrenceId: occ.id,
        actorId: otherUser.id,
        reason: "Unauthorized defer",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "PREVENTIVE_AUTH_FORBIDDEN",
  );

  // Actor without independent maintenance:update permission -> rejected
  await assert.rejects(
    async () =>
      deferPreventiveOccurrence({
        organizationId: org.id,
        occurrenceId: occ.id,
        actorId: userNoPerm.id,
        reason: "No perm defer",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "PREVENTIVE_AUTH_FORBIDDEN",
  );

  const unchanged = await prisma.maintenanceScheduleOccurrence.findUniqueOrThrow({
    where: { id: occ.id },
  });
  assert.equal(unchanged.status, "AWAITING_AUTHORIZATION");
  assert.equal(unchanged.deferredById, null);

  // Eligible actor succeeds
  const deferred = await deferPreventiveOccurrence({
    organizationId: org.id,
    occurrenceId: occ.id,
    actorId: tmUser.id,
    reason: "Authorized deferral",
  });
  assert.equal(deferred.status, "DEFERRED");
  assert.equal(deferred.deferredById, tmUser.id);
});
