import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  listOrganizationGpsDevices,
  registerGpsDevice,
} from "@/lib/gps/device-service";
import { processNormalizedGpsBatch } from "@/lib/gps/ingestion-service";
import {
  createVehicleWithGps,
  updateVehicleWithGps,
} from "@/lib/vehicles/vehicle-service";

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

async function cleanupOrg(organizationId: string) {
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
  await prisma.organization.update({
    where: { id: organizationId },
    data: { status: "INACTIVE", deletedAt: new Date() },
  });
}

test("Vehicle creation & editing with GPS device assignment, replacement, unassignment, RBAC, and tenant isolation", async () => {
  const suffix = uid("VGPS");
  const codeA = `A${Date.now().toString(36)}${Math.floor(Math.random() * 9999)}`.slice(0, 20);
  const codeB = `B${Date.now().toString(36)}${Math.floor(Math.random() * 9999)}`.slice(0, 20);
  let orgAId: string | null = null;
  let orgBId: string | null = null;

  try {
    const orgA = await prisma.organization.create({
      data: {
        name: `Vehicle GPS Org A ${suffix}`,
        code: codeA,
        status: "ACTIVE",
      },
    });
    orgAId = orgA.id;
    const orgB = await prisma.organization.create({
      data: {
        name: `Vehicle GPS Org B ${suffix}`,
        code: codeB,
        status: "ACTIVE",
      },
    });
    orgBId = orgB.id;
    const pw = await hash("VehTest#1234", 4);
    const managerA = await prisma.user.create({
      data: {
        organizationId: orgA.id,
        firstName: "Fleet",
        lastName: "Manager",
        email: `tm-${suffix}@example.com`,
        passwordHash: pw,
        role: "TRANSPORT_MANAGER",
        status: "ACTIVE",
      },
    });
    const managerB = await prisma.user.create({
      data: {
        organizationId: orgB.id,
        firstName: "Other",
        lastName: "Manager",
        email: `tm-b-${suffix}@example.com`,
        passwordHash: pw,
        role: "TRANSPORT_MANAGER",
        status: "ACTIVE",
      },
    });

    const actorA = {
      userId: managerA.id,
      actorLabel: "Fleet Manager",
      organizationId: orgA.id,
      canManageGps: true,
    };
    const unauthorizedActor = {
      ...actorA,
      canManageGps: false,
    };

    const baseVehicleInput = {
       vin: null,
       make: "Toyota",
       model: "Hilux",
       year: 2024,
       color: "White",
       vehicleType: "Pickup",
       status: "ACTIVE" as const,
       availability: "AVAILABLE" as const,
       fuelType: "Diesel",
       seatingCapacity: 5,
       currentOdometer: "1200",
       serviceMileage: null,
       notes: null,
    };

    // 1. Create vehicle without GPS device
    const v1Res = await createVehicleWithGps(
      { ...baseVehicleInput, registrationNumber: `V1-${suffix}` },
      { mode: "none" },
      actorA,
    );
    assert.equal(v1Res.kind, "success");
    if (v1Res.kind !== "success") return;
    assert.equal(v1Res.gpsChanged, false);
    assert.equal(v1Res.createdGpsDevice, undefined);

    // 2. Unauthorized GPS actor cannot assign or register GPS during vehicle creation
    const deniedCreate = await createVehicleWithGps(
      { ...baseVehicleInput, registrationNumber: `VDENY-${suffix}` },
      {
        mode: "register_new",
        deviceIdentifier: `DENY-DEV-${suffix}`,
        sourceType: "HARDWARE",
        deviceModel: "Test",
        status: "ACTIVE",
        isPrimary: true,
        priority: 100,
        staleThresholdSeconds: 180,
        recoveryPolicy: "MANUAL",
        notes: null,
        replaceDeviceId: null,
        confirmed: false,
      },
      unauthorizedActor,
    );
    assert.equal(deniedCreate.kind, "field-errors");
    const deniedVehCount = await prisma.vehicle.count({
      where: { organizationId: orgA.id, registrationNumber: `VDENY-${suffix}` },
    });
    assert.equal(deniedVehCount, 0);

    // 3. Create vehicle with newly registered GPS device -> returns one-time token & hashes in DB
    const v2Res = await createVehicleWithGps(
      { ...baseVehicleInput, registrationNumber: `V2-${suffix}` },
      {
        mode: "register_new",
        deviceIdentifier: `DEV-NEW-${suffix}`,
        sourceType: "HARDWARE",
        deviceModel: "Teltonika FMB920",
        status: "ACTIVE",
        isPrimary: true,
        priority: 10,
        staleThresholdSeconds: 180,
        recoveryPolicy: "MANUAL",
        notes: "Installed at depot",
        replaceDeviceId: null,
        confirmed: false,
      },
      actorA,
    );
    assert.equal(v2Res.kind, "success");
    if (v2Res.kind !== "success") return;
    assert.equal(v2Res.gpsChanged, true);
    assert.ok(v2Res.createdGpsDevice?.rawToken.startsWith("vf_gps_"));

    const devRow = await prisma.gPSDevice.findUnique({
      where: { id: v2Res.createdGpsDevice!.id },
    });
    assert.ok(devRow?.authTokenHash);
    assert.notEqual(devRow?.authTokenHash, v2Res.createdGpsDevice?.rawToken);

    // Safe DTO never exposes raw token or hash
    const safeList = await listOrganizationGpsDevices(orgA.id, {
      vehicleId: v2Res.vehicleId,
    });
    assert.equal(safeList.length, 1);
    assert.equal("rawToken" in safeList[0], false);
    assert.equal("authTokenHash" in safeList[0], false);

    // Record a real GPS ping on v2 to verify history survives device replacement/unassignment
    await processNormalizedGpsBatch(
      {
        organizationId: orgA.id,
        vehicleId: v2Res.vehicleId,
        sourceId: v2Res.createdGpsDevice!.id,
        sourceType: "HARDWARE",
        gpsDeviceId: v2Res.createdGpsDevice!.id,
        trackingSessionId: null,
        driverId: null,
        expectedTripId: null,
        receivedAt: new Date(),
      },
      [
        {
          latitude: 9.0192,
          longitude: 38.7525,
          timestamp: new Date().toISOString(),
          speedKmh: 25,
        },
      ],
    );

    // 4. Reject duplicate deviceIdentifier atomically (must roll back vehicle creation!)
    const dupDevRes = await createVehicleWithGps(
      { ...baseVehicleInput, registrationNumber: `VROLLBACK-${suffix}` },
      {
        mode: "register_new",
        deviceIdentifier: `DEV-NEW-${suffix}`,
        sourceType: "SIMULATOR",
        deviceModel: null,
        status: "ACTIVE",
        isPrimary: true,
        priority: 100,
        staleThresholdSeconds: 180,
        recoveryPolicy: "MANUAL",
        notes: null,
        replaceDeviceId: null,
        confirmed: false,
      },
      actorA,
    );
    assert.equal(dupDevRes.kind, "field-errors");
    const rolledBackVehicle = await prisma.vehicle.findFirst({
      where: { organizationId: orgA.id, registrationNumber: `VROLLBACK-${suffix}` },
    });
    assert.equal(rolledBackVehicle, null);

    // 5. Reject assigning already-assigned device to v1
    const alreadyAssignedRes = await updateVehicleWithGps(
      v1Res.vehicleId,
      { ...baseVehicleInput, registrationNumber: `V1-${suffix}` },
      {
        mode: "assign_existing",
        gpsDeviceId: v2Res.createdGpsDevice!.id,
        setPrimary: true,
        replaceDeviceId: null,
        confirmed: false,
      },
      actorA,
    );
    assert.equal(alreadyAssignedRes.kind, "field-errors");
    if (alreadyAssignedRes.kind === "field-errors") {
      assert.match(alreadyAssignedRes.errors.gpsDeviceId ?? "", /already bound/i);
    }

    // 6. Reject assigning inactive device & cross-org device
    const { device: inactiveDev } = await registerGpsDevice(
      {
        deviceIdentifier: `INACTIVE-${suffix}`,
        sourceType: "OEM",
        status: "INACTIVE",
      },
      { userId: managerA.id, actorLabel: "Fleet Manager", organizationId: orgA.id },
    );
    const inactiveBindRes = await updateVehicleWithGps(
      v1Res.vehicleId,
      { ...baseVehicleInput, registrationNumber: `V1-${suffix}` },
      {
        mode: "assign_existing",
        gpsDeviceId: inactiveDev.id,
        setPrimary: false,
        replaceDeviceId: null,
        confirmed: false,
      },
      actorA,
    );
    assert.equal(inactiveBindRes.kind, "field-errors");

    const { device: orgBDev } = await registerGpsDevice(
      {
        deviceIdentifier: `ORGB-${suffix}`,
        sourceType: "HARDWARE",
        status: "ACTIVE",
      },
      { userId: managerB.id, actorLabel: "Other Manager", organizationId: orgB.id },
    );
    const crossOrgRes = await updateVehicleWithGps(
      v1Res.vehicleId,
      { ...baseVehicleInput, registrationNumber: `V1-${suffix}` },
      {
        mode: "assign_existing",
        gpsDeviceId: orgBDev.id,
        setPrimary: true,
        replaceDeviceId: null,
        confirmed: false,
      },
      actorA,
    );
    assert.equal(crossOrgRes.kind, "field-errors");

    // 7. Assign available unbound active device in Org A to v1
    const { device: freeDev } = await registerGpsDevice(
      {
        deviceIdentifier: `FREE-${suffix}`,
        sourceType: "SIMULATOR",
        status: "ACTIVE",
      },
      { userId: managerA.id, actorLabel: "Fleet Manager", organizationId: orgA.id },
    );
    const assignFreeRes = await updateVehicleWithGps(
      v1Res.vehicleId,
      { ...baseVehicleInput, registrationNumber: `V1-${suffix}`, make: "Isuzu" },
      {
        mode: "assign_existing",
        gpsDeviceId: freeDev.id,
        setPrimary: true,
        replaceDeviceId: null,
        confirmed: false,
      },
      actorA,
    );
    assert.equal(assignFreeRes.kind, "success");

    const updatedV1 = await prisma.vehicle.findUnique({
      where: { id: v1Res.vehicleId },
      include: { gpsDevices: true },
    });
    assert.equal(updatedV1?.make, "Isuzu");
    assert.equal(updatedV1?.gpsDevices.length, 1);
    assert.equal(updatedV1?.gpsDevices[0].id, freeDev.id);
    assert.equal(updatedV1?.gpsDevices[0].isPrimary, true);

    // 8. Replace v2's assigned device with a newly registered device and verify GPSLocation history preserved
    const replaceRes = await updateVehicleWithGps(
      v2Res.vehicleId,
      { ...baseVehicleInput, registrationNumber: `V2-${suffix}` },
      {
        mode: "register_new",
        deviceIdentifier: `DEV-REPL-${suffix}`,
        sourceType: "OEM",
        deviceModel: "OEM Factory",
        status: "ACTIVE",
        isPrimary: true,
        priority: 20,
        staleThresholdSeconds: 180,
        recoveryPolicy: "MANUAL",
        notes: null,
        replaceDeviceId: v2Res.createdGpsDevice!.id,
        confirmed: true,
      },
      actorA,
    );
    assert.equal(replaceRes.kind, "success");
    if (replaceRes.kind !== "success") return;

    const oldDevAfterReplace = await prisma.gPSDevice.findUnique({
      where: { id: v2Res.createdGpsDevice!.id },
    });
    assert.equal(oldDevAfterReplace?.vehicleId, null);
    assert.equal(oldDevAfterReplace?.isPrimary, false);

    const v2Locations = await prisma.gPSLocation.count({
      where: { organizationId: orgA.id, vehicleId: v2Res.vehicleId },
    });
    assert.equal(v2Locations, 1);

    // 9. Unassign replacement device from v2 and verify history stays intact
    const unassignRes = await updateVehicleWithGps(
      v2Res.vehicleId,
      { ...baseVehicleInput, registrationNumber: `V2-${suffix}` },
      {
        mode: "unassign",
        targetDeviceId: replaceRes.createdGpsDevice!.id,
        reason: "End-of-test unassign",
        confirmed: true,
      },
      actorA,
    );
    assert.equal(unassignRes.kind, "success");

    const v2DevicesAfterUnassign = await prisma.gPSDevice.count({
      where: { organizationId: orgA.id, vehicleId: v2Res.vehicleId, deletedAt: null },
    });
    assert.equal(v2DevicesAfterUnassign, 0);
    const v2LocationsAfterUnassign = await prisma.gPSLocation.count({
      where: { organizationId: orgA.id, vehicleId: v2Res.vehicleId },
    });
    assert.equal(v2LocationsAfterUnassign, 1);
  } finally {
    if (orgAId) await cleanupOrg(orgAId);
    if (orgBId) await cleanupOrg(orgBId);
  }
});
