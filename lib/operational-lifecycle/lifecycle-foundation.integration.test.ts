import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createCustomRole, PERMISSIONS } from "@/lib/rbac";
import { createScheduleOccurrenceFoundation } from "./occurrences";
import {
  evaluateEvidenceVerifierEligibility,
  evaluatePreventiveAuthorizerEligibility,
  getEligibleUsersForRoleAndPermission,
  resolveEvidenceVerificationRole,
  upsertOperationalResponsibilityConfig,
} from "./responsibilities";
import { OperationalLifecycleError } from "./types";

/**
 * Real PostgreSQL integration tests for Issue #87 Task 1.
 * Run ONLY against the disposable test database (`vi_fleet_phase5_test`).
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(
    0,
    20,
  );
}

function uniqueEmail(prefix = "i87") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function createTestOrg(name: string) {
  const org = await prisma.organization.create({
    data: {
      name,
      code: uniqueCode("I87"),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );
  return org;
}

async function createVehicleAndDrivers(organizationId: string) {
  const vehicle = await prisma.vehicle.create({
    data: {
      organizationId,
      registrationNumber: uniqueCode("VEH"),
      make: "Toyota",
      model: "Hilux",
      year: 2024,
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });
  const otherVehicle = await prisma.vehicle.create({
    data: {
      organizationId,
      registrationNumber: uniqueCode("OTH"),
      make: "Isuzu",
      model: "D-Max",
      year: 2024,
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });
  const staleDriver = await prisma.driver.create({
    data: {
      organizationId,
      firstName: "Stale",
      lastName: "Driver",
      licenseNumber: uniqueCode("STL"),
      status: "ACTIVE",
      preferredVehicleId: vehicle.id,
    },
  });
  const currentDriver = await prisma.driver.create({
    data: {
      organizationId,
      firstName: "Current",
      lastName: "Driver",
      licenseNumber: uniqueCode("CUR"),
      status: "ACTIVE",
      preferredVehicleId: vehicle.id,
    },
  });
  const inactiveDriver = await prisma.driver.create({
    data: {
      organizationId,
      firstName: "Inactive",
      lastName: "Driver",
      licenseNumber: uniqueCode("INA"),
      status: "INACTIVE",
      preferredVehicleId: vehicle.id,
    },
  });
  const wrongVehicleDriver = await prisma.driver.create({
    data: {
      organizationId,
      firstName: "Wrong",
      lastName: "Vehicle",
      licenseNumber: uniqueCode("WRV"),
      status: "ACTIVE",
      preferredVehicleId: otherVehicle.id,
    },
  });
  return {
    vehicle,
    otherVehicle,
    staleDriver,
    currentDriver,
    inactiveDriver,
    wrongVehicleDriver,
  };
}

test("occurrence creation is idempotent, concurrency-safe, stable across date/odometer changes, and rejects conflicts", async () => {
  const org = await createTestOrg("I87 Occurrence Idempotency");
  const { vehicle, staleDriver, currentDriver } = await createVehicleAndDrivers(
    org.id,
  );

  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "5000 KM Service",
      intervalKm: new Prisma.Decimal("5000.00"),
      nextServiceOdometer: new Prisma.Decimal("10000.00"),
      status: "SCHEDULED",
      driverId: staleDriver.id,
    },
  });

  // First creation ignores staleDriver.id
  const occ1 = await createScheduleOccurrenceFoundation({
    organizationId: org.id,
    scheduleId: schedule.id,
    cycleSequence: 1,
    dueDate: new Date("2026-12-01T00:00:00.000Z"),
    dueOdometer: 10000,
  });
  assert.equal(occ1.cycleKey, `schedule:${schedule.id}:cycle:1`);
  assert.equal(occ1.resolvedDriverId, null);

  // Repeated call with CHANGED dueDate and dueOdometer returns the SAME occurrence
  const occ1Repeat = await createScheduleOccurrenceFoundation({
    organizationId: org.id,
    scheduleId: schedule.id,
    cycleSequence: 1,
    dueDate: new Date("2026-12-15T00:00:00.000Z"),
    dueOdometer: 10250,
  });
  assert.equal(occ1Repeat.id, occ1.id);
  assert.equal(occ1Repeat.cycleKey, occ1.cycleKey);

  // Concurrent creation for cycle 2 returns a single occurrence cleanly
  const resolvedAt = new Date();
  const concurrentResults = await Promise.all(
    Array.from({ length: 5 }, () =>
      createScheduleOccurrenceFoundation({
        organizationId: org.id,
        scheduleId: schedule.id,
        cycleSequence: 2,
        dueOdometer: 15000,
        resolvedDriverId: currentDriver.id,
        driverResolvedAt: resolvedAt,
      }),
    ),
  );
  const uniqueIds = new Set(concurrentResults.map((r) => r.id));
  assert.equal(uniqueIds.size, 1);
  assert.notEqual(concurrentResults[0].id, occ1.id);
  assert.equal(concurrentResults[0].resolvedDriverId, currentDriver.id);

  // Conflicting immutable cycle data (different cycleSequence for existing cycleKey) fails explicitly
  await assert.rejects(
    async () =>
      createScheduleOccurrenceFoundation({
        organizationId: org.id,
        scheduleId: schedule.id,
        cycleKey: occ1.cycleKey,
        cycleSequence: 99,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "OCCURRENCE_CYCLE_CONFLICT",
  );

  // Confirm DB holds exactly 2 occurrences for this schedule
  const count = await prisma.maintenanceScheduleOccurrence.count({
    where: { organizationId: org.id, scheduleId: schedule.id },
  });
  assert.equal(count, 2);
});

test("occurrence creation rejects non-preventive schedules and ineligible drivers", async () => {
  const org = await createTestOrg("I87 Occurrence Validation");
  const otherOrg = await createTestOrg("I87 Other Org");
  const { vehicle, inactiveDriver, wrongVehicleDriver } =
    await createVehicleAndDrivers(org.id);
  const { currentDriver: crossOrgDriver } = await createVehicleAndDrivers(
    otherOrg.id,
  );

  const correctiveSchedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Corrective Repair",
      status: "SCHEDULED",
    },
  });
  await assert.rejects(
    async () =>
      createScheduleOccurrenceFoundation({
        organizationId: org.id,
        scheduleId: correctiveSchedule.id,
        cycleSequence: 1,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "INVALID_SCHEDULE_TYPE",
  );

  const prevSchedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "Preventive Service",
      status: "SCHEDULED",
    },
  });

  // Inactive driver
  await assert.rejects(
    async () =>
      createScheduleOccurrenceFoundation({
        organizationId: org.id,
        scheduleId: prevSchedule.id,
        cycleSequence: 1,
        resolvedDriverId: inactiveDriver.id,
        driverResolvedAt: new Date(),
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "DRIVER_NOT_ELIGIBLE",
  );

  // Cross-org driver
  await assert.rejects(
    async () =>
      createScheduleOccurrenceFoundation({
        organizationId: org.id,
        scheduleId: prevSchedule.id,
        cycleSequence: 1,
        resolvedDriverId: crossOrgDriver.id,
        driverResolvedAt: new Date(),
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "DRIVER_NOT_ELIGIBLE",
  );

  // Wrong-vehicle driver
  await assert.rejects(
    async () =>
      createScheduleOccurrenceFoundation({
        organizationId: org.id,
        scheduleId: prevSchedule.id,
        cycleSequence: 1,
        resolvedDriverId: wrongVehicleDriver.id,
        driverResolvedAt: new Date(),
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "DRIVER_VEHICLE_MISMATCH",
  );
});

test("responsibility checks enforce org isolation, inactive org blocking, independent permissions, and non-self-verification", async () => {
  const org = await createTestOrg("I87 Resp Org");
  const orgB = await createTestOrg("I87 Resp Org B");

  const verifierNoPermRole = await createCustomRole(org.id, null, {
    name: `VerifierNoPerm-${uniqueCode("R")}`,
    description: "Role without verify permission",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [],
  });

  const verifierWithPermRole = await createCustomRole(org.id, null, {
    name: `VerifierWithPerm-${uniqueCode("R")}`,
    description: "Role with fuel verify permission",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY],
  });

  const userNoPerm = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("noperm"),
      passwordHash: "test-hash",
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
      roleId: verifierNoPermRole.id,
      status: "ACTIVE",
    },
  });

  const userWithPerm = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("withperm"),
      passwordHash: "test-hash",
      firstName: "With",
      lastName: "Perm",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: {
      organizationId: org.id,
      userId: userWithPerm.id,
      roleId: verifierWithPermRole.id,
      status: "ACTIVE",
    },
  });

  // Cross-org role config rejected
  await assert.rejects(
    async () =>
      upsertOperationalResponsibilityConfig({
        organizationId: orgB.id,
        responsibilityType: "PREVENTIVE_AUTHORIZATION",
        roleId: verifierWithPermRole.id,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "INVALID_RESPONSIBILITY_ROLE",
  );

  // Role configured without independent verify permission -> DENIED
  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "EVIDENCE_VERIFICATION",
    roleId: verifierNoPermRole.id,
  });
  const deniedNoPerm = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: userNoPerm.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: "other-submitter-id",
  });
  assert.equal(deniedNoPerm.allowed, false);

  // Switch to role with independent verify permission
  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "EVIDENCE_VERIFICATION",
    roleId: verifierWithPermRole.id,
  });

  // Missing workflowInstanceId must NOT fall back to org config
  const missingInst = await resolveEvidenceVerificationRole({
    organizationId: org.id,
    workflowInstanceId: "00000000-0000-4000-8000-000000000000",
  });
  assert.equal(missingInst.allowed, false);

  // Self-verification blocked
  const selfBlocked = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: userWithPerm.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: userWithPerm.id,
  });
  assert.equal(selfBlocked.allowed, false);

  // Valid distinct verifier succeeds
  const allowed = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: userWithPerm.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: userNoPerm.id,
  });
  assert.equal(allowed.allowed, true);

  // Inactive organization blocks both single-user and list resolution
  await prisma.organization.update({
    where: { id: org.id },
    data: { status: "INACTIVE" },
  });
  const deniedInactiveOrg = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: userWithPerm.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: userNoPerm.id,
  });
  assert.equal(deniedInactiveOrg.allowed, false);
  const eligibleUsersInactiveOrg = await getEligibleUsersForRoleAndPermission({
    organizationId: org.id,
    roleId: verifierWithPermRole.id,
    requiredPermission: PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
  });
  assert.deepEqual(eligibleUsersInactiveOrg, []);

  // Preventive authorization fails closed when unconfigured
  const pmDenied = await evaluatePreventiveAuthorizerEligibility({
    organizationId: orgB.id,
    userId: userWithPerm.id,
  });
  assert.equal(pmDenied.allowed, false);
});

test("composite foreign keys restrict parent deletion with SQLSTATE 23503 and preserve organization_id", async () => {
  const org = await createTestOrg("I87 FK Restrict Org");
  const { vehicle, currentDriver } = await createVehicleAndDrivers(org.id);
  const role = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: org.id, slug: "transport-manager" },
  });
  const user = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("fkuser"),
      passwordHash: "test-hash",
      firstName: "FK",
      lastName: "User",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });

  const config = await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "PREVENTIVE_AUTHORIZATION",
    roleId: role.id,
    updatedById: user.id,
  });

  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "FK Restrict Schedule",
      status: "SCHEDULED",
    },
  });

  const request = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "FK Restrict Request",
      requestedDate: new Date(),
      status: "PENDING",
      executionStatus: "APPROVED",
      requestedById: user.id,
    },
  });

  const occ = await prisma.maintenanceScheduleOccurrence.create({
    data: {
      organizationId: org.id,
      scheduleId: schedule.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      cycleKey: `schedule:${schedule.id}:cycle:1`,
      cycleSequence: 1,
      status: "DUE",
      resolvedDriverId: currentDriver.id,
      driverResolvedAt: new Date(),
      maintenanceRequestId: request.id,
    },
  });

  // 1. Deleting driver referenced by occurrence.resolved_driver_id MUST fail with 23503 (not 23502)
  await assert.rejects(
    async () => prisma.driver.delete({ where: { id: currentDriver.id } }),
    (err: unknown) =>
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2003",
  );

  // 2. Deleting maintenanceRequest referenced by occurrence.maintenance_request_id MUST fail with P2003
  await assert.rejects(
    async () => prisma.maintenanceRequest.delete({ where: { id: request.id } }),
    (err: unknown) =>
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2003",
  );

  // 3. Deleting user referenced by config.updated_by_id MUST fail with P2003
  await assert.rejects(
    async () => prisma.user.delete({ where: { id: user.id } }),
    (err: unknown) =>
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2003",
  );

  // Verify organization_id and historical references remained completely intact
  const persistedConfig = await prisma.operationalResponsibilityConfig.findUniqueOrThrow({
    where: { id: config.id },
  });
  assert.equal(persistedConfig.organizationId, org.id);
  assert.equal(persistedConfig.updatedById, user.id);

  const persistedOcc = await prisma.maintenanceScheduleOccurrence.findUniqueOrThrow({
    where: { id: occ.id },
  });
  assert.equal(persistedOcc.organizationId, org.id);
  assert.equal(persistedOcc.resolvedDriverId, currentDriver.id);
  assert.equal(persistedOcc.maintenanceRequestId, request.id);
});
