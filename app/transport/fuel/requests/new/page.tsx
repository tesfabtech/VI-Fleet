import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { prisma } from "@/lib/prisma";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import FuelRequestForm from "./fuel-request-form";
import { decodeSpecialRequirements } from "@/lib/department-auth";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function shouldShowRequestError(error: string): boolean {
  return Boolean(
    error &&
    !/authentication required|please sign in|unauthorized/i.test(error),
  );
}

export default async function NewFuelRequestPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) notFound();

  const { organizationId, isSystemAdministrator } = context;
  const canCreate =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_CREATE, { organizationId });
  if (!canCreate) notFound();

  const [vehicles, trips, prices, drivers, organization] = await Promise.all([
    prisma.vehicle.findMany({
      where: { organizationId, deletedAt: null },
      select: {
        id: true,
        registrationNumber: true,
        make: true,
        model: true,
        vehicleType: true,
        powertrainType: true,
        fuelType: true,
        currentOdometer: true,
        seatingCapacity: true,
        expectedFuelConsumptionKmPerLiter: true,
        expectedElectricityKwhPer100Km: true,
        preferredDrivers: {
          where: { deletedAt: null, status: "ACTIVE" },
          select: { id: true, firstName: true, lastName: true },
          take: 1,
        },
      },
      orderBy: { registrationNumber: "asc" },
    }),
    prisma.trip.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: { in: ["SCHEDULED", "IN_PROGRESS"] },
      },
      select: {
        id: true,
        vehicleId: true,
        driverId: true,
        scheduledStart: true,
        distanceKm: true,
        status: true,
        routeSnapshots: {
          where: { isSuperseded: false },
          orderBy: { calculatedAt: "desc" },
          take: 1,
          select: {
            journeyType: true,
            origin: true,
            destination: true,
            totalDistanceKm: true,
          },
        },
        driver: { select: { id: true, firstName: true, lastName: true } },
        vehicle: { select: { registrationNumber: true } },
        transportationRequest: {
          select: {
            origin: true,
            destination: true,
            category: true,
            specialRequirements: true,
          },
        },
      },
      orderBy: { scheduledStart: "asc" },
    }),
    prisma.fuelPrice.findMany({
      where: {
        organizationId,
        isCurrent: true,
        effectiveFrom: { lte: new Date() },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
      },
      select: { fuelType: true, pricePerLiter: true, currency: true },
    }),
    prisma.driver.findMany({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true },
      orderBy: { firstName: "asc" },
    }),
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        smallVehicleConsumptionLPer100Km: true,
        largeVehicleConsumptionLPer100Km: true,
        fuelReservePercent: true,
      },
    }),
  ]);

  const serializedVehicles = vehicles.map((vehicle) => ({
    id: vehicle.id,
    registrationNumber: vehicle.registrationNumber,
    make: vehicle.make,
    model: vehicle.model,
    vehicleType: vehicle.vehicleType,
    powertrainType: vehicle.powertrainType,
    fuelType: vehicle.fuelType,
    seatingCapacity: vehicle.seatingCapacity,
    currentOdometer: vehicle.currentOdometer?.toString() ?? null,
    fuelConsumptionLitersPer100Km:
      vehicle.expectedFuelConsumptionKmPerLiter &&
      Number(vehicle.expectedFuelConsumptionKmPerLiter.toString()) > 0
        ? (100 / Number(vehicle.expectedFuelConsumptionKmPerLiter.toString())).toString()
        : null,
    electricityKwhPer100Km:
      vehicle.expectedElectricityKwhPer100Km?.toString() ?? null,
    assignedDriver: vehicle.preferredDrivers[0]
      ? {
          id: vehicle.preferredDrivers[0].id,
          name: [vehicle.preferredDrivers[0].firstName, vehicle.preferredDrivers[0].lastName]
            .filter(Boolean)
            .join(" "),
        }
      : null,
  }));

  const serializedTrips = trips.map((trip) => ({
    id: trip.id,
    vehicleId: trip.vehicleId,
    driverId: trip.driverId,
    driverName: [trip.driver.firstName, trip.driver.lastName].filter(Boolean).join(" "),
    scheduledStart: trip.scheduledStart.toISOString(),
    distanceKm:
      trip.distanceKm?.toString() ??
      trip.routeSnapshots[0]?.totalDistanceKm?.toString() ??
      null,
    status: trip.status,
    vehicleRegistration: trip.vehicle.registrationNumber,
    tripType: trip.routeSnapshots[0]?.journeyType ?? null,
    requestTripType: decodeSpecialRequirements(trip.transportationRequest.specialRequirements).tripType,
    origin:
      trip.transportationRequest.origin ||
      trip.routeSnapshots[0]?.origin ||
      "",
    destination:
      trip.transportationRequest.destination ||
      trip.routeSnapshots[0]?.destination ||
      "",
    category: trip.transportationRequest.category,
  }));

  const serializedPrices = prices.map((price) => ({
    fuelType: price.fuelType,
    pricePerLiter: price.pricePerLiter.toString(),
    currency: price.currency,
  }));

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />
      <header>
        <Link href="/transport/fuel/requests" className="text-sm font-semibold text-blue-700 hover:underline">
          ← Back to Fuel Requests
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">New Fuel Request</h1>
        <p className="mt-1 text-sm text-slate-600">
          Select a request type and vehicle to retrieve compatible fuel or energy details.
        </p>
      </header>
      {shouldShowRequestError(value(params.error)) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{value(params.error)}</p>
        </div>
      )}
      <FuelRequestForm
        vehicles={serializedVehicles}
        trips={serializedTrips}
        prices={serializedPrices}
        drivers={drivers.map((driver) => ({
          id: driver.id,
          name: [driver.firstName, driver.lastName].filter(Boolean).join(" "),
        }))}
        calculationSettings={{
          smallVehicleLPer100Km: organization?.smallVehicleConsumptionLPer100Km?.toString() ?? "10",
          largeVehicleLPer100Km: organization?.largeVehicleConsumptionLPer100Km?.toString() ?? "15",
          reservePercent: organization?.fuelReservePercent?.toString() ?? "0",
        }}
        initialVehicleId={value(params.vehicleId)}
      />
    </main>
  );
}
