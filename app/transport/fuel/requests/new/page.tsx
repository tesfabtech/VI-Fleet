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
    <main className="mx-auto max-w-4xl space-y-6 bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6 min-h-screen">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />
      <header>
        <Link
          href="/transport/fuel/requests"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-600 dark:bg-slate-700 px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-slate-700 dark:hover:bg-slate-600 hover:text-white/80 hover:shadow-lg cursor-pointer"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Fuel Requests
        </Link>
        
        <div className="mt-6 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="flex items-start gap-6">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
              <svg className="h-9 w-9 text-slate-700 dark:text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
                <rect x="4" y="4" width="7" height="13" rx="1" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M11 8h6l2.5 2.5v4c0 .28-.22.5-.5.5h-1" strokeLinecap="round" strokeLinejoin="round"/>
                <line x1="6.5" y1="7" x2="8.5" y2="7" strokeLinecap="round"/>
                <line x1="6.5" y1="9.5" x2="8.5" y2="9.5" strokeLinecap="round"/>
                <circle cx="7.5" cy="19" r="1.5" fill="currentColor"/>
                <path d="M11 19h-0.5" strokeLinecap="round"/>
                <line x1="15" y1="14" x2="15" y2="16" strokeLinecap="round" strokeWidth="2"/>
              </svg>
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold text-slate-950 dark:text-slate-50">New Fuel Request</h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Select a request type and vehicle to retrieve compatible fuel or energy details
              </p>
            </div>
          </div>
        </div>
      </header>
      {shouldShowRequestError(value(params.error)) && (
        <div className="rounded-lg border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 px-4 py-4 shadow-sm">
          <div className="flex items-start gap-3">
            <svg className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-red-900 dark:text-red-200">Error</p>
              <p className="text-sm text-red-800 dark:text-red-300 mt-0.5">{value(params.error)}</p>
            </div>
          </div>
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
