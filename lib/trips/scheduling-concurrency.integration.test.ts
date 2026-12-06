import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import { encodeSpecialRequirements } from "@/lib/department-auth";
import { requireTransportManagerRole } from "@/lib/driver-trip/auth-context";
import { decideInterruptionReport } from "@/lib/driver-trip/interruption-review-service";
import { ForbiddenError } from "@/lib/driver-trip/types";
import {
  getAuthorizedTripDepartmentScope,
  hasScopedTripPermission,
  hasTransportDispatchAuthority,
} from "@/lib/trips/access";
import {
  findConflictingTripsForWindow,
  lockDriverRows,
  lockTransportationRequestRow,
  lockVehicleRows,
  recalculateVehicleAvailabilityInTx,
  validateTripAssignmentInTx,
} from "@/lib/trips/scheduling-service";
import { getAddisDayBounds } from "@/lib/trip-scheduling";
import { PERMISSIONS, resolveAuthorizationContextForUser } from "@/lib/rbac";
import {
  notifyApprovalCompletedAndTransportHandover,
  notifyRequestFlaggedUnfulfillable,
  notifyTransportManagerChangesRequested,
  recordApprovalDecision,
  requestChangesFromApprovedWorkflowInstance,
  resolveWorkflowForTransportationRequestSubmission,
  resubmitWorkflowInstance,
  startWorkflowInstance,
} from "@/lib/workflow";

function uniqueToken(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function createOrgWithBuiltInRoles(name: string) {
  const code = uniqueToken("ORG").slice(0, 20).toUpperCase();
  const org = await prisma.organization.create({
    data: { name, code, status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );
  return org;
}

async function createDept(organizationId: string, name: string) {
  return prisma.department.create({
    data: {
      organizationId,
      name: `${name}-${Math.floor(Math.random() * 10000)}`,
      status: "ACTIVE",
    },
  });
}

async function createUserWithBuiltInRole(params: {
  organizationId: string;
  departmentId?: string | null;
  role:
    | "ORGANIZATION_ADMINISTRATOR"
    | "TRANSPORT_MANAGER"
    | "DEPARTMENT_USER"
    | "DRIVER";
  status?: "ACTIVE" | "INACTIVE" | "SUSPENDED";
}) {
  const user = await prisma.user.create({
    data: {
      organizationId: params.organizationId,
      departmentId: params.departmentId ?? null,
      firstName: "Test",
      lastName: params.role,
      email: `${uniqueToken("u")}@example.com`,
      passwordHash: "hash",
      role: params.role,
      status: params.status ?? "ACTIVE",
    },
  });

  const slugMap: Record<string, string> = {
    ORGANIZATION_ADMINISTRATOR: "org-admin",
    TRANSPORT_MANAGER: "transport-manager",
    DEPARTMENT_USER: "department-user",
    DRIVER: "driver",
  };
  const orgRole = await prisma.organizationRole.findFirst({
    where: {
      organizationId: params.organizationId,
      slug: slugMap[params.role],
    },
  });
  if (orgRole && params.status !== "SUSPENDED" && params.status !== "INACTIVE") {
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: params.organizationId,
        userId: user.id,
        roleId: orgRole.id,
        departmentId: params.role === "DEPARTMENT_USER" ? params.departmentId ?? null : null,
        status: "ACTIVE",
      },
    });
  }

  return user;
}

async function createVehicle(params: {
  organizationId: string;
  seatingCapacity?: number;
  status?: "ACTIVE" | "MAINTENANCE" | "INACTIVE";
  availability?: "AVAILABLE" | "ASSIGNED" | "UNAVAILABLE";
}) {
  return prisma.vehicle.create({
    data: {
      organizationId: params.organizationId,
      registrationNumber: uniqueToken("REG").slice(0, 15).toUpperCase(),
      make: "Toyota",
      model: "LandCruiser",
      year: 2023,
      vehicleType: "SUV",
      fuelType: "DIESEL",
      seatingCapacity: params.seatingCapacity ?? 6,
      currentOdometer: 10000,
      status: params.status ?? "ACTIVE",
      availability: params.availability ?? "AVAILABLE",
    },
  });
}

async function createDriver(params: {
  organizationId: string;
  userId?: string | null;
  status?: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  licenseDaysFromNow?: number;
}) {
  const expiry = new Date(
    Date.now() + (params.licenseDaysFromNow ?? 180) * 24 * 3600_000,
  );
  return prisma.driver.create({
    data: {
      organizationId: params.organizationId,
      userId: params.userId ?? null,
      firstName: "Driver",
      lastName: uniqueToken("D").slice(0, 12),
      licenseNumber: uniqueToken("LIC").slice(0, 18),
      licenseExpiryDate: expiry,
      status: params.status ?? "ACTIVE",
    },
  });
}

async function createApprovedRequestFixture(params: {
  organizationId: string;
  departmentId: string;
  requesterId: string;
  approverId: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  passengerCount?: number;
}) {
  return prisma.$transaction(async (tx) => {
    const resolution = await resolveWorkflowForTransportationRequestSubmission({
      organizationId: params.organizationId,
      rawCategory: "NORMAL",
      userId: params.requesterId,
      departmentId: params.departmentId,
      tx,
    });

    const request = await tx.transportationRequest.create({
      data: {
        organizationId: params.organizationId,
        departmentId: params.departmentId,
        requestedById: params.requesterId,
        category: resolution.category,
        purpose: uniqueToken("Mission"),
        description: "Integration test transportation request",
        origin: "HQ",
        destination: "Field Office",
        passengerCount: params.passengerCount ?? 3,
        requestedStart: params.scheduledStart,
        requestedEnd: params.scheduledEnd,
        specialRequirements: encodeSpecialRequirements({
          tripType: "ONE_WAY",
          priority: "STANDARD",
          vehiclePreference: "ANY",
          contactName: "Requester",
          contactPhone: "+251911000000",
          cargoDetails: "",
          extraRequirements: "",
        }),
        status: "PENDING",
      },
    });

    const started = await startWorkflowInstance({
      organizationId: params.organizationId,
      workflowType: "TRANSPORTATION_REQUEST",
      category: resolution.category,
      initiatingRoleId: resolution.matchedInitiatingRoleId,
      entityType: "TRANSPORTATION_REQUEST",
      entityId: request.id,
      requesterId: params.requesterId,
      departmentId: params.departmentId,
      tx,
      resolvedWorkflow: resolution.workflow,
    });

    await recordApprovalDecision({
      organizationId: params.organizationId,
      instanceId: started.instance.id,
      approverId: params.approverId,
      decisionType: "APPROVE",
      comment: "Approved in fixture",
      tx,
    });

    const approvedRequest = await tx.transportationRequest.update({
      where: { id: request.id },
      data: { status: "APPROVED", reviewedById: params.approverId },
    });

    return { request: approvedRequest, instanceId: started.instance.id };
  });
}

test("5.4 Workflow & Request Lifecycle: TM change request preserves Cycle 1 history across Cycle 2 resubmission, and UNFULFILLABLE notifies non-null recipients", async () => {
  const org = await createOrgWithBuiltInRoles("Issue 64 Lifecycle Org");
  const dept = await createDept(org.id, "Operations");
  const requester = await createUserWithBuiltInRole({
    organizationId: org.id,
    departmentId: dept.id,
    role: "DEPARTMENT_USER",
  });
  const approver = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "ORGANIZATION_ADMINISTRATOR",
  });
  const tm = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });

  const start = new Date(Date.now() + 24 * 3600_000);
  const end = new Date(start.getTime() + 3 * 3600_000);

  const { request, instanceId } = await createApprovedRequestFixture({
    organizationId: org.id,
    departmentId: dept.id,
    requesterId: requester.id,
    approverId: approver.id,
    scheduledStart: start,
    scheduledEnd: end,
  });

  // 1. TM requests changes on APPROVED request -> moves to CHANGES_REQUESTED
  await prisma.$transaction(async (tx) => {
    await requestChangesFromApprovedWorkflowInstance({
      organizationId: org.id,
      instanceId,
      actorId: tm.id,
      actorName: "Transport Manager",
      reason: "Shift timing needs confirmation from requester",
      tx,
    });

    await tx.transportationRequest.update({
      where: { id: request.id },
      data: {
        status: "CHANGES_REQUESTED",
        specialRequirements: encodeSpecialRequirements({
          tripType: "ONE_WAY",
          priority: "STANDARD",
          vehiclePreference: "ANY",
          contactName: "Requester",
          contactPhone: "+251911000000",
          cargoDetails: "",
          extraRequirements: "",
          transportChangeReason:
            "Shift timing needs confirmation from requester",
        }),
      },
    });

    await notifyTransportManagerChangesRequested({
      tx,
      organizationId: org.id,
      requestId: request.id,
      requestPurpose: request.purpose,
      requesterId: requester.id,
      actorId: tm.id,
      actorName: "Transport Manager",
      reason: "Shift timing needs confirmation from requester",
      instanceId,
    });
  });

  // Resubmit -> creates Cycle 2 while preserving Cycle 1 approval decisions
  const cycle2 = await prisma.$transaction(async (tx) => {
    const res = await resubmitWorkflowInstance({
      organizationId: org.id,
      instanceId,
      requesterId: requester.id,
      tx,
    });
    await tx.transportationRequest.update({
      where: { id: request.id },
      data: { status: "PENDING" },
    });
    return res;
  });
  assert.equal(cycle2.cycle.cycleNumber, 2);

  const decisionsBeforeReapproval = await prisma.approvalDecision.findMany({
    where: { stageInstance: { instanceId } },
  });
  assert.equal(decisionsBeforeReapproval.length, 1);

  // Approve Cycle 2, then flag UNFULFILLABLE -> verifies non-null alerts & history intact
  await prisma.$transaction(async (tx) => {
    await recordApprovalDecision({
      organizationId: org.id,
      instanceId,
      approverId: approver.id,
      decisionType: "APPROVE",
      comment: "Cycle 2 approved",
      tx,
    });
    await tx.transportationRequest.update({
      where: { id: request.id },
      data: { status: "UNFULFILLABLE" },
    });
    await notifyRequestFlaggedUnfulfillable({
      tx,
      organizationId: org.id,
      departmentId: dept.id,
      requestId: request.id,
      requestPurpose: request.purpose,
      origin: request.origin,
      destination: request.destination,
      requesterId: requester.id,
      reviewedById: approver.id,
      actorId: tm.id,
      actorName: "Transport Manager",
      reason: "No vehicles with sufficient seating capacity available.",
    });
  });

  const finalDecisions = await prisma.approvalDecision.findMany({
    where: { stageInstance: { instanceId } },
  });
  assert.equal(finalDecisions.length, 2);

  const unfulfillableAlerts = await prisma.alert.findMany({
    where: {
      organizationId: org.id,
      entityId: request.id,
      alertType: "DISPATCH_UNFULFILLABLE",
    },
  });
  assert.ok(unfulfillableAlerts.length >= 2);
  for (const alert of unfulfillableAlerts) {
    assert.ok(alert.recipientUserId, "recipientUserId must never be null");
  }
});

test("5.7 Concurrency: Simultaneous transactions racing for same vehicle serialize via row locks so strictly one wins", async () => {
  const org = await createOrgWithBuiltInRoles("Issue 64 Concurrency Org");
  const dept = await createDept(org.id, "Field");
  const requester = await createUserWithBuiltInRole({
    organizationId: org.id,
    departmentId: dept.id,
    role: "DEPARTMENT_USER",
  });
  const approver = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "ORGANIZATION_ADMINISTRATOR",
  });
  const sharedVehicle = await createVehicle({ organizationId: org.id });
  const driverA = await createDriver({ organizationId: org.id });
  const driverB = await createDriver({ organizationId: org.id });

  const start = new Date(Date.now() + 48 * 3600_000);
  const end = new Date(start.getTime() + 2 * 3600_000);

  const reqA = await createApprovedRequestFixture({
    organizationId: org.id,
    departmentId: dept.id,
    requesterId: requester.id,
    approverId: approver.id,
    scheduledStart: start,
    scheduledEnd: end,
  });
  const reqB = await createApprovedRequestFixture({
    organizationId: org.id,
    departmentId: dept.id,
    requesterId: requester.id,
    approverId: approver.id,
    scheduledStart: start,
    scheduledEnd: end,
  });

  const attemptSchedule = (
    requestId: string,
    driverId: string,
    delayBeforeCommitMs: number,
  ) =>
    prisma.$transaction(async (tx) => {
      await lockTransportationRequestRow(tx, org.id, requestId);
      await lockVehicleRows(tx, org.id, [sharedVehicle.id]);
      await lockDriverRows(tx, org.id, [driverId]);

      if (delayBeforeCommitMs > 0) {
        await new Promise((r) => setTimeout(r, delayBeforeCommitMs));
      }

      const validation = await validateTripAssignmentInTx(tx, {
        organizationId: org.id,
        vehicleId: sharedVehicle.id,
        driverId,
        scheduledStart: start,
        scheduledEnd: end,
        passengerCount: 3,
        vehiclePreference: "ANY",
      });

      if (!validation.ok) {
        return { won: false, error: validation.error };
      }

      const trip = await tx.trip.create({
        data: {
          organizationId: org.id,
          transportationRequestId: requestId,
          vehicleId: sharedVehicle.id,
          driverId,
          scheduledStart: start,
          scheduledEnd: end,
          status: "SCHEDULED",
        },
      });
      await recalculateVehicleAvailabilityInTx(tx, org.id, sharedVehicle.id);
      return { won: true, tripId: trip.id };
    });

  const [res1, res2] = await Promise.all([
    attemptSchedule(reqA.request.id, driverA.id, 30),
    attemptSchedule(reqB.request.id, driverB.id, 0),
  ]);

  const winners = [res1, res2].filter((r) => r.won);
  const losers = [res1, res2].filter((r) => !r.won);
  assert.equal(winners.length, 1);
  assert.equal(losers.length, 1);

  const createdTrips = await prisma.trip.findMany({
    where: { organizationId: org.id, vehicleId: sharedVehicle.id, deletedAt: null },
  });
  assert.equal(createdTrips.length, 1);
});

test("5.7b Concurrency & Integrity: Scheduled trip vs SCHEDULED maintenance & DriverUnavailability conflict under locks", async () => {
  const org = await createOrgWithBuiltInRoles("Issue 64 Maint Unavail Org");
  const dept = await createDept(org.id, "Support");
  const requester = await createUserWithBuiltInRole({
    organizationId: org.id,
    departmentId: dept.id,
    role: "DEPARTMENT_USER",
  });
  const approver = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "ORGANIZATION_ADMINISTRATOR",
  });
  const tm = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });

  const vehicle = await createVehicle({ organizationId: org.id });
  const driver = await createDriver({ organizationId: org.id });

  const tripStart = new Date(Date.now() + 72 * 3600_000);
  const tripEnd = new Date(tripStart.getTime() + 2 * 3600_000);

  const req = await createApprovedRequestFixture({
    organizationId: org.id,
    departmentId: dept.id,
    requesterId: requester.id,
    approverId: approver.id,
    scheduledStart: tripStart,
    scheduledEnd: tripEnd,
  });

  // Schedule the trip
  await prisma.$transaction(async (tx) => {
    await lockTransportationRequestRow(tx, org.id, req.request.id);
    await lockVehicleRows(tx, org.id, [vehicle.id]);
    await lockDriverRows(tx, org.id, [driver.id]);
    const validation = await validateTripAssignmentInTx(tx, {
      organizationId: org.id,
      vehicleId: vehicle.id,
      driverId: driver.id,
      scheduledStart: tripStart,
      scheduledEnd: tripEnd,
      passengerCount: 2,
      vehiclePreference: "ANY",
    });
    assert.equal(validation.ok, true);
    await tx.trip.create({
      data: {
        organizationId: org.id,
        transportationRequestId: req.request.id,
        vehicleId: vehicle.id,
        driverId: driver.id,
        scheduledStart: tripStart,
        scheduledEnd: tripEnd,
        status: "SCHEDULED",
      },
    });
  });

  // Scheduling maintenance on same Addis Ababa day must detect trip conflict
  const { dayStart, dayEndExclusive } = getAddisDayBounds(tripStart);
  const maintConflicts = await findConflictingTripsForWindow(prisma, {
    organizationId: org.id,
    vehicleId: vehicle.id,
    windowStart: dayStart,
    windowEnd: dayEndExclusive,
    useTurnaroundBuffer: false,
  });
  assert.equal(maintConflicts.length, 1);

  // DriverUnavailability overlapping the trip must detect trip conflict
  const unavailConflicts = await findConflictingTripsForWindow(prisma, {
    organizationId: org.id,
    driverId: driver.id,
    windowStart: tripStart,
    windowEnd: tripEnd,
    useTurnaroundBuffer: true,
  });
  assert.equal(unavailConflicts.length, 1);

  // Non-overlapping unavailability succeeds and blocks later trip in same window
  const leaveStart = new Date(tripEnd.getTime() + 24 * 3600_000);
  const leaveEnd = new Date(leaveStart.getTime() + 4 * 3600_000);
  await prisma.driverUnavailability.create({
    data: {
      organizationId: org.id,
      driverId: driver.id,
      type: "LEAVE",
      startAt: leaveStart,
      endAt: leaveEnd,
      reason: "Annual leave",
      createdById: tm.id,
    },
  });

  const blockedCheck = await validateTripAssignmentInTx(prisma, {
    organizationId: org.id,
    vehicleId: vehicle.id,
    driverId: driver.id,
    scheduledStart: leaveStart,
    scheduledEnd: leaveEnd,
    passengerCount: 2,
    vehiclePreference: "ANY",
  });
  assert.equal(blockedCheck.ok, false);
});

test("5.5 Interruption Reassignment: Enforces shared eligibility & prevents concurrent resolution races", async () => {
  const org = await createOrgWithBuiltInRoles("Issue 64 Interruption Org");
  const dept = await createDept(org.id, "Logistics");
  const requester = await createUserWithBuiltInRole({
    organizationId: org.id,
    departmentId: dept.id,
    role: "DEPARTMENT_USER",
  });
  const approver = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "ORGANIZATION_ADMINISTRATOR",
  });
  const tm = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });
  const tmRbac = await resolveAuthorizationContextForUser(tm.id);

  const origVehicle = await createVehicle({ organizationId: org.id });
  const origDriver = await createDriver({ organizationId: org.id });
  const badDriver = await createDriver({
    organizationId: org.id,
    licenseDaysFromNow: -5,
  });
  const goodDriver = await createDriver({ organizationId: org.id });
  const goodVehicle = await createVehicle({ organizationId: org.id });

  const start = new Date(Date.now() - 3600_000);
  const end = new Date(Date.now() + 2 * 3600_000);

  const { request } = await createApprovedRequestFixture({
    organizationId: org.id,
    departmentId: dept.id,
    requesterId: requester.id,
    approverId: approver.id,
    scheduledStart: start,
    scheduledEnd: end,
  });

  const trip = await prisma.trip.create({
    data: {
      organizationId: org.id,
      transportationRequestId: request.id,
      vehicleId: origVehicle.id,
      driverId: origDriver.id,
      scheduledStart: start,
      scheduledEnd: end,
      actualStart: start,
      status: "IN_PROGRESS",
    },
  });

  const report = await prisma.tripInterruptionReport.create({
    data: {
      organizationId: org.id,
      tripId: trip.id,
      reportedByDriverId: origDriver.id,
      category: "VEHICLE_BREAKDOWN",
      description: "Engine issue reported",
      status: "PENDING_REVIEW",
    },
  });

  const tmAuth = {
    userId: tm.id,
    userName: "TM User",
    userEmail: tm.email,
    role: tm.role,
    organizationId: org.id,
    organizationName: org.name,
    rbacContext: tmRbac,
  };

  // Reassignment to driver with expired license fails validation
  await assert.rejects(() =>
    decideInterruptionReport(
      report.id,
      {
        decision: "REASSIGN",
        newVehicleId: goodVehicle.id,
        newDriverId: badDriver.id,
      },
      tmAuth,
    ),
  );

  // Two concurrent resolution attempts -> strictly 1 succeeds, 1 conflicts
  const results = await Promise.allSettled([
    decideInterruptionReport(
      report.id,
      {
        decision: "REASSIGN",
        newVehicleId: goodVehicle.id,
        newDriverId: goodDriver.id,
      },
      tmAuth,
    ),
    decideInterruptionReport(
      report.id,
      { decision: "RESUME", resolutionNotes: "Resume attempt" },
      tmAuth,
    ),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
});

test("5.8 RBAC & Department Scope: Legacy role string without DB RBAC fails and dept-scoped role isolates departments", async () => {
  const org = await createOrgWithBuiltInRoles("Issue 64 RBAC Scope Org");
  const deptA = await createDept(org.id, "Dept A");
  const deptB = await createDept(org.id, "Dept B");

  const customRole = await prisma.organizationRole.create({
    data: {
      organizationId: org.id,
      name: "Dept A Dispatcher",
      slug: uniqueToken("dept-dispatcher"),
      scopeAllowed: "DEPARTMENT_ONLY",
      roleType: "CUSTOM",
      status: "ACTIVE",
    },
  });

  const permRecords = await prisma.permission.findMany({
    where: {
      code: {
        in: [PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_DISPATCH],
      },
    },
  });
  for (const perm of permRecords) {
    await prisma.rolePermission.create({
      data: {
        organizationId: org.id,
        roleId: customRole.id,
        permissionId: perm.id,
      },
    });
  }

  const scopedUser = await createUserWithBuiltInRole({
    organizationId: org.id,
    departmentId: null,
    role: "TRANSPORT_MANAGER",
  });
  // Remove built-in transport-manager assignment so only Dept A custom role remains
  await prisma.userRoleAssignment.deleteMany({
    where: { organizationId: org.id, userId: scopedUser.id },
  });
  await prisma.userRoleAssignment.create({
    data: {
      organizationId: org.id,
      userId: scopedUser.id,
      roleId: customRole.id,
      departmentId: deptA.id,
      status: "ACTIVE",
    },
  });

  const scopedRbac = await resolveAuthorizationContextForUser(scopedUser.id);
  assert.ok(scopedRbac, "Expected AuthorizationContext for active user");
  const scope = getAuthorizedTripDepartmentScope(scopedRbac, [
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_DISPATCH,
  ]);
  assert.deepEqual(scope, [deptA.id]);
  assert.equal(
    hasScopedTripPermission(scopedRbac, PERMISSIONS.TRIPS_DISPATCH, org.id, deptA.id),
    true,
  );
  assert.equal(
    hasScopedTripPermission(scopedRbac, PERMISSIONS.TRIPS_DISPATCH, org.id, deptB.id),
    false,
  );

  // User with legacy TRANSPORT_MANAGER role string but null/empty RBAC context fails strictly
  assert.throws(
    () =>
      requireTransportManagerRole(
        {
          userId: scopedUser.id,
          userName: "Legacy",
          userEmail: scopedUser.email,
          role: "TRANSPORT_MANAGER",
          organizationId: org.id,
          organizationName: org.name,
          rbacContext: null,
        },
        "dispatch",
      ),
    ForbiddenError,
  );

  // Built-in Organization Administrator cannot assign/schedule trips and receives only informational approval alerts
  const orgAdminUser = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "ORGANIZATION_ADMINISTRATOR",
  });
  const tmUser = await createUserWithBuiltInRole({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });
  const deptUser = await createUserWithBuiltInRole({
    organizationId: org.id,
    departmentId: deptA.id,
    role: "DEPARTMENT_USER",
  });

  const orgAdminRbac = await resolveAuthorizationContextForUser(orgAdminUser.id);
  const tmRbac = await resolveAuthorizationContextForUser(tmUser.id);
  assert.ok(orgAdminRbac);
  assert.ok(tmRbac);
  assert.equal(hasTransportDispatchAuthority(orgAdminRbac), false);
  assert.equal(hasTransportDispatchAuthority(tmRbac), true);
  assert.throws(
    () =>
      requireTransportManagerRole(
        {
          userId: orgAdminUser.id,
          userName: "Org Admin",
          userEmail: orgAdminUser.email,
          role: "ORGANIZATION_ADMINISTRATOR",
          organizationId: org.id,
          organizationName: org.name,
          rbacContext: orgAdminRbac,
        },
        "dispatch",
      ),
    ForbiddenError,
  );

  const reqStart = new Date(Date.now() + 96 * 3600_000);
  const reqEnd = new Date(reqStart.getTime() + 2 * 3600_000);
  const approvedFixture = await createApprovedRequestFixture({
    organizationId: org.id,
    departmentId: deptA.id,
    requesterId: deptUser.id,
    approverId: orgAdminUser.id,
    scheduledStart: reqStart,
    scheduledEnd: reqEnd,
  });

  await prisma.$transaction(async (tx) => {
    await notifyApprovalCompletedAndTransportHandover({
      tx,
      organizationId: org.id,
      instanceId: approvedFixture.instanceId,
      cycleNumber: 1,
      actorName: "Org Admin",
      requesterId: deptUser.id,
      departmentId: deptA.id,
      departmentName: deptA.name,
      requestPurpose: approvedFixture.request.purpose,
      origin: approvedFixture.request.origin,
      destination: approvedFixture.request.destination,
      passengerCount: approvedFixture.request.passengerCount,
      requestEntityId: approvedFixture.request.id,
    });
  });

  const adminAlerts = await prisma.alert.findMany({
    where: {
      organizationId: org.id,
      recipientUserId: orgAdminUser.id,
      entityId: approvedFixture.request.id,
    },
  });
  assert.equal(
    adminAlerts.some((a) => a.alertType === "REQUEST_APPROVED_FOR_DISPATCH"),
    false,
  );
  const adminInfoAlert = adminAlerts.find(
    (a) => a.alertType === "WORKFLOW_REQUEST_APPROVED",
  );
  assert.ok(adminInfoAlert);
  assert.equal(
    adminInfoAlert.actionUrl,
    `/organization/requests/${approvedFixture.request.id}`,
  );

  const tmAlerts = await prisma.alert.findMany({
    where: {
      organizationId: org.id,
      recipientUserId: tmUser.id,
      entityId: approvedFixture.request.id,
      alertType: "REQUEST_APPROVED_FOR_DISPATCH",
    },
  });
  assert.equal(tmAlerts.length, 1);
  assert.equal(
    tmAlerts[0].actionUrl,
    `/transport/trips/schedule/${approvedFixture.request.id}`,
  );
});
