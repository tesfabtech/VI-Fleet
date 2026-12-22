import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";

import { GET as dashboardRoute } from "@/app/api/v1/driver/dashboard/route";
import { GET as tripsListRoute } from "@/app/api/v1/driver/trips/route";
import { GET as tripDetailRoute } from "@/app/api/v1/driver/trips/[tripId]/route";
import {
  createMobileSessionForLogin,
  revokeMobileSession,
} from "@/lib/mobile-auth/service";
import { prisma } from "@/lib/prisma";

const RUN_ID = randomUUID().slice(0, 8);
const TEST_PASSWORD = `DashPass!${RUN_ID}`;

interface Fixtures {
  orgAId: string;
  orgBId: string;
  deptAId: string;
  deptBId: string;
  driverA1Email: string;
  driverA1Id: string;
  driverA2Email: string;
  driverA2Id: string;
  driverBEmail: string;
  driverBId: string;
  tripA1ActiveId: string;
  tripA1ScheduledId: string;
  tripA1CompletedId: string;
  tripA2Id: string;
  tripBId: string;
  accessTokenA1: string;
  refreshTokenA1: string;
}

let fx: Fixtures;

before(async () => {
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);

  const orgA = await prisma.organization.create({
    data: { name: `MobDash OrgA ${RUN_ID}`, status: "ACTIVE" },
  });
  const orgB = await prisma.organization.create({
    data: { name: `MobDash OrgB ${RUN_ID}`, status: "ACTIVE" },
  });

  const deptA = await prisma.department.create({
    data: { organizationId: orgA.id, name: `Ops A ${RUN_ID}`, status: "ACTIVE" },
  });
  const deptB = await prisma.department.create({
    data: { organizationId: orgB.id, name: `Ops B ${RUN_ID}`, status: "ACTIVE" },
  });

  const userA1 = await prisma.user.create({
    data: {
      organizationId: orgA.id,
      firstName: "Dawit",
      lastName: "One",
      email: `mobdash-a1-${RUN_ID}@example.test`,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });
  const driverA1 = await prisma.driver.create({
    data: {
      organizationId: orgA.id,
      userId: userA1.id,
      firstName: "Dawit",
      lastName: "One",
      licenseNumber: `LIC-A1-${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const userA2 = await prisma.user.create({
    data: {
      organizationId: orgA.id,
      firstName: "Selam",
      lastName: "Two",
      email: `mobdash-a2-${RUN_ID}@example.test`,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });
  const driverA2 = await prisma.driver.create({
    data: {
      organizationId: orgA.id,
      userId: userA2.id,
      firstName: "Selam",
      lastName: "Two",
      licenseNumber: `LIC-A2-${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const userB = await prisma.user.create({
    data: {
      organizationId: orgB.id,
      firstName: "Beka",
      lastName: "Other",
      email: `mobdash-b-${RUN_ID}@example.test`,
      passwordHash,
      role: "DRIVER",
      status: "ACTIVE",
    },
  });
  const driverB = await prisma.driver.create({
    data: {
      organizationId: orgB.id,
      userId: userB.id,
      firstName: "Beka",
      lastName: "Other",
      licenseNumber: `LIC-B-${RUN_ID}`,
      status: "ACTIVE",
    },
  });

  const vehicleA = await prisma.vehicle.create({
    data: {
      organizationId: orgA.id,
      registrationNumber: `AA-${RUN_ID.slice(0, 5).toUpperCase()}`,
      make: "Toyota",
      model: "Land Cruiser",
      vehicleType: "SUV",
      seatingCapacity: 7,
      currentOdometer: 12500.5,
      status: "ACTIVE",
      availability: "ASSIGNED",
    },
  });
  const vehicleB = await prisma.vehicle.create({
    data: {
      organizationId: orgB.id,
      registrationNumber: `BB-${RUN_ID.slice(0, 5).toUpperCase()}`,
      make: "Isuzu",
      model: "D-Max",
      vehicleType: "PICKUP",
      seatingCapacity: 5,
      currentOdometer: 4500,
      status: "ACTIVE",
      availability: "ASSIGNED",
    },
  });

  const now = Date.now();
  const makeRequestAndTrip = async (params: {
    orgId: string;
    deptId: string;
    userId: string;
    driverId: string;
    vehicleId: string;
    purpose: string;
    status: "IN_PROGRESS" | "SCHEDULED" | "COMPLETED";
    startOffsetHours: number;
    specialRequirements?: string | null;
  }) => {
    const start = new Date(now + params.startOffsetHours * 3600_000);
    const end = new Date(start.getTime() + 2 * 3600_000);
    const req = await prisma.transportationRequest.create({
      data: {
        organizationId: params.orgId,
        departmentId: params.deptId,
        requestedById: params.userId,
        purpose: params.purpose,
        description: `${params.purpose} details`,
        origin: "HQ Office",
        destination: "Airport Terminal",
        passengerCount: 3,
        requestedStart: start,
        requestedEnd: end,
        specialRequirements: params.specialRequirements ?? null,
        status: "APPROVED",
      },
    });
    const trip = await prisma.trip.create({
      data: {
        organizationId: params.orgId,
        transportationRequestId: req.id,
        vehicleId: params.vehicleId,
        driverId: params.driverId,
        scheduledStart: start,
        scheduledEnd: end,
        actualStart: params.status === "SCHEDULED" ? null : start,
        actualEnd: params.status === "COMPLETED" ? end : null,
        status: params.status,
        startOdometer: params.status === "SCHEDULED" ? null : 12500.5,
        endOdometer: params.status === "COMPLETED" ? 12545.5 : null,
        distanceKm: params.status === "COMPLETED" ? 45 : null,
      },
    });
    return trip;
  };

  const tripA1Active = await makeRequestAndTrip({
    orgId: orgA.id,
    deptId: deptA.id,
    userId: userA1.id,
    driverId: driverA1.id,
    vehicleId: vehicleA.id,
    purpose: "Urgent Airport Pickup",
    status: "IN_PROGRESS",
    startOffsetHours: 0,
    specialRequirements:
      "[VI-META]TRIP_TYPE=ONE_WAY|PRIORITY=URGENT|CONTACT_NAME=Hana|CONTACT_PHONE=+251911000000\nMeet at Gate 2",
  });
  const tripA1Scheduled = await makeRequestAndTrip({
    orgId: orgA.id,
    deptId: deptA.id,
    userId: userA1.id,
    driverId: driverA1.id,
    vehicleId: vehicleA.id,
    purpose: "Scheduled Ministry Visit",
    status: "SCHEDULED",
    startOffsetHours: 5,
  });
  const tripA1Completed = await makeRequestAndTrip({
    orgId: orgA.id,
    deptId: deptA.id,
    userId: userA1.id,
    driverId: driverA1.id,
    vehicleId: vehicleA.id,
    purpose: "Completed Site Inspection",
    status: "COMPLETED",
    startOffsetHours: -6,
  });
  const tripA2 = await makeRequestAndTrip({
    orgId: orgA.id,
    deptId: deptA.id,
    userId: userA2.id,
    driverId: driverA2.id,
    vehicleId: vehicleA.id,
    purpose: "Other Driver Trip",
    status: "SCHEDULED",
    startOffsetHours: 8,
  });
  const tripB = await makeRequestAndTrip({
    orgId: orgB.id,
    deptId: deptB.id,
    userId: userB.id,
    driverId: driverB.id,
    vehicleId: vehicleB.id,
    purpose: "Other Org Trip",
    status: "SCHEDULED",
    startOffsetHours: 4,
  });

  const loginA1 = await createMobileSessionForLogin({
    email: userA1.email!,
    password: TEST_PASSWORD,
    deviceName: "Dashboard Test Device",
    platform: "android",
  });

  fx = {
    orgAId: orgA.id,
    orgBId: orgB.id,
    deptAId: deptA.id,
    deptBId: deptB.id,
    driverA1Email: userA1.email!,
    driverA1Id: driverA1.id,
    driverA2Email: userA2.email!,
    driverA2Id: driverA2.id,
    driverBEmail: userB.email!,
    driverBId: driverB.id,
    tripA1ActiveId: tripA1Active.id,
    tripA1ScheduledId: tripA1Scheduled.id,
    tripA1CompletedId: tripA1Completed.id,
    tripA2Id: tripA2.id,
    tripBId: tripB.id,
    accessTokenA1: loginA1.accessToken,
    refreshTokenA1: loginA1.refreshToken,
  };
});

after(async () => {
  if (!fx) {
    await prisma.$disconnect();
    return;
  }

  const orgIds = [fx.orgAId, fx.orgBId];
  await prisma.trip.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.transportationRequest.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.vehicle.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.mobileRefreshToken.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.mobileAuthSession.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.driver.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.department.deleteMany({
    where: { organizationId: { in: orgIds } },
  });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.$disconnect();
});

test("GET /api/v1/driver/dashboard rejects missing, bare, and invalid Bearer auth", async () => {
  for (const headerValue of ["Bearer", "Bearer   ", "Bearer invalid-token"]) {
    const res = await dashboardRoute(
      new NextRequest("http://localhost:3000/api/v1/driver/dashboard", {
        headers: { authorization: headerValue },
      }),
    );
    assert.equal(res.status, 401);
  }
});

test("GET /api/v1/driver/dashboard returns driver-scoped counts and trips with numeric odometers", async () => {
  const res = await dashboardRoute(
    new NextRequest("http://localhost:3000/api/v1/driver/dashboard", {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/i);

  const body = (await res.json()) as {
    ok: boolean;
    data: {
      driver: { id: string };
      activeTrip: { id: string; startOdometer: number | null; vehicle: { currentOdometer: number | null } } | null;
      nextScheduledTrip: { id: string } | null;
      counts: { scheduled: number; inProgress: number; completed: number; total: number };
      scheduledTrips: Array<{ id: string }>;
      completedTrips: Array<{ id: string }>;
    };
  };

  assert.equal(body.ok, true);
  assert.equal(body.data.driver.id, fx.driverA1Id);
  assert.deepEqual(body.data.counts, {
    scheduled: 1,
    inProgress: 1,
    completed: 1,
    total: 3,
  });
  assert.equal(body.data.activeTrip?.id, fx.tripA1ActiveId);
  assert.equal(body.data.activeTrip?.startOdometer, 12500.5);
  assert.equal(body.data.activeTrip?.vehicle.currentOdometer, 12500.5);
  assert.equal(body.data.nextScheduledTrip?.id, fx.tripA1ScheduledId);
  assert.equal(body.data.scheduledTrips.length, 1);
  assert.equal(body.data.completedTrips.length, 1);
  assert.equal(body.data.completedTrips[0].id, fx.tripA1CompletedId);
});

test("GET /api/v1/driver/trips filters by status and respects pagination and scoping", async () => {
  const allRes = await tripsListRoute(
    new NextRequest("http://localhost:3000/api/v1/driver/trips?limit=2&offset=0", {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
  );
  assert.equal(allRes.status, 200);
  const allBody = (await allRes.json()) as {
    ok: boolean;
    data: { trips: Array<{ id: string; driverId: string }>; total: number; limit: number; offset: number };
  };
  assert.equal(allBody.ok, true);
  assert.equal(allBody.data.total, 3);
  assert.equal(allBody.data.trips.length, 2);
  for (const trip of allBody.data.trips) {
    assert.equal(trip.driverId, fx.driverA1Id);
  }

  const schedRes = await tripsListRoute(
    new NextRequest("http://localhost:3000/api/v1/driver/trips?status=SCHEDULED", {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
  );
  assert.equal(schedRes.status, 200);
  const schedBody = (await schedRes.json()) as {
    ok: boolean;
    data: { trips: Array<{ id: string }>; total: number };
  };
  assert.equal(schedBody.data.total, 1);
  assert.equal(schedBody.data.trips[0].id, fx.tripA1ScheduledId);
});

test("GET /api/v1/driver/trips/[tripId] enforces ownership, org boundary, and UUID validation", async () => {
  // Own trip -> 200
  const ownRes = await tripDetailRoute(
    new NextRequest(`http://localhost:3000/api/v1/driver/trips/${fx.tripA1ActiveId}`, {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
    { params: Promise.resolve({ tripId: fx.tripA1ActiveId }) },
  );
  assert.equal(ownRes.status, 200);
  const ownBody = (await ownRes.json()) as {
    ok: boolean;
    data: { id: string; transportationRequest: { specialRequirements: string | null } };
  };
  assert.equal(ownBody.ok, true);
  assert.equal(ownBody.data.id, fx.tripA1ActiveId);
  assert.match(ownBody.data.transportationRequest.specialRequirements ?? "", /\[VI-META\]/);

  // Another driver's trip in same org -> 403
  const otherDriverRes = await tripDetailRoute(
    new NextRequest(`http://localhost:3000/api/v1/driver/trips/${fx.tripA2Id}`, {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
    { params: Promise.resolve({ tripId: fx.tripA2Id }) },
  );
  assert.equal(otherDriverRes.status, 403);

  // Trip in another org -> 404 (not leaked)
  const otherOrgRes = await tripDetailRoute(
    new NextRequest(`http://localhost:3000/api/v1/driver/trips/${fx.tripBId}`, {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
    { params: Promise.resolve({ tripId: fx.tripBId }) },
  );
  assert.equal(otherOrgRes.status, 404);

  // Invalid UUID -> 422
  const invalidRes = await tripDetailRoute(
    new NextRequest("http://localhost:3000/api/v1/driver/trips/not-a-uuid", {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
    { params: Promise.resolve({ tripId: "not-a-uuid" }) },
  );
  assert.equal(invalidRes.status, 422);
});

test("mobile trip-format helpers parse metadata, contacts, references, and distances", async () => {
  // Use a local type shape so root tsc does not follow the dynamic import into apps/driver-mobile.
  const modPath: string = "../../apps/driver-mobile/src/utils/trip-format.ts";
  const fmt = (await import(modPath)) as {
    parseSpecialRequirements: (raw?: string | null) => {
      tripType: string;
      priority: string;
      contactName: string;
      contactPhone: string;
      cargoDetails: string;
      extraRequirements: string;
    };
    resolveTripContact: (
      specialRequirements: string | null | undefined,
      requestedBy: { firstName?: string | null; lastName?: string | null; phone?: string | null } | null | undefined,
    ) => { name: string; phone: string | null; isUrgent: boolean };
    formatTripStatusLabel: (status: string) => string;
    formatDistanceKm: (value: number | null | undefined) => string;
    formatTripReference: (tripId: string) => string;
    isValidUuid: (value: string) => boolean;
  };

  const parsed = fmt.parseSpecialRequirements(
    "[VI-META]TRIP_TYPE=ONE_WAY|PRIORITY=URGENT|CONTACT_NAME=Hana|CONTACT_PHONE=+251911000000|CARGO=Medical supplies\nMeet at Gate 2",
  );
  assert.equal(parsed.tripType, "ONE_WAY");
  assert.equal(parsed.priority, "URGENT");
  assert.equal(parsed.contactName, "Hana");
  assert.equal(parsed.contactPhone, "+251911000000");
  assert.equal(parsed.cargoDetails, "Medical supplies");
  assert.equal(parsed.extraRequirements, "Meet at Gate 2");

  const contactFallback = fmt.resolveTripContact(null, {
    firstName: "Abel",
    lastName: "Tester",
    phone: "+251922000000",
  });
  assert.equal(contactFallback.name, "Abel Tester");
  assert.equal(contactFallback.phone, "+251922000000");
  assert.equal(contactFallback.isUrgent, false);

  assert.equal(fmt.formatTripStatusLabel("IN_PROGRESS"), "In Progress");
  assert.equal(fmt.formatDistanceKm(45.5), "45.5 km");
  assert.equal(fmt.formatDistanceKm(null), "—");
  assert.equal(fmt.formatTripReference("abcdef12-0000-0000-0000-000000000000"), "#ABCDEF12");
  assert.equal(fmt.isValidUuid("abcdef12-3456-7890-abcd-ef1234567890"), true);
  assert.equal(fmt.isValidUuid("not-a-uuid"), false);
});

test("revoked mobile session is denied on dashboard endpoint", async () => {
  await revokeMobileSession({ refreshToken: fx.refreshTokenA1 });

  const res = await dashboardRoute(
    new NextRequest("http://localhost:3000/api/v1/driver/dashboard", {
      headers: { authorization: `Bearer ${fx.accessTokenA1}` },
    }),
  );
  assert.equal(res.status, 401);
});
