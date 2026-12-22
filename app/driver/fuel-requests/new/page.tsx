import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import FuelRequestForm from "@/app/transport/fuel/requests/new/fuel-request-form";
import { createDriverFuelRequestAction } from "../actions";

export const dynamic = "force-dynamic";

export async function NewDriverFuelRequestContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let authContext;
  try {
    authContext = await resolveAuthContext();
  } catch {
    redirect("/login");
  }

  if (!authContext.driver) redirect("/driver/fuel-requests");
  const driver = authContext.driver;

  // Fetch trips first so we can include their vehicles in the vehicle list.
  const trips = await prisma.trip.findMany({
    where: {
      organizationId: authContext.organizationId,
      driverId: authContext.driver.id,
      deletedAt: null,
      status: { notIn: ["COMPLETED", "CANCELLED"] },
    },
    include: {
      vehicle: { select: { registrationNumber: true } },
      driver: { select: { id: true, firstName: true, lastName: true } },
      transportationRequest: { select: { origin: true, destination: true, specialRequirements: true } },
      routeSnapshots: { where: { isSuperseded: false }, orderBy: { calculatedAt: "desc" }, take: 1 },
    },
  });

  const tripVehicleIds = [...new Set(trips.map((trip) => trip.vehicleId))];

  const [vehicles, prices, organization] = await Promise.all([
    prisma.vehicle.findMany({
      where: {
        organizationId: authContext.organizationId,
        deletedAt: null,
        OR: [
          // Vehicles assigned to the driver as preferred driver.
          {
            preferredDrivers: {
              some: {
                id: authContext.driver.id,
                deletedAt: null,
                status: "ACTIVE",
              },
            },
          },
          // Vehicles used by the driver's assigned trips.
          { id: { in: tripVehicleIds } },
        ],
      },
      select: {
        id: true, registrationNumber: true, make: true, model: true, vehicleType: true,
        powertrainType: true, fuelType: true, seatingCapacity: true, currentOdometer: true,
        expectedFuelConsumptionKmPerLiter: true, expectedElectricityKwhPer100Km: true,
        preferredDrivers: {
          where: { id: authContext.driver.id, deletedAt: null, status: "ACTIVE" },
          select: { id: true, firstName: true, lastName: true },
          take: 1,
        },
      },
      orderBy: { registrationNumber: "asc" },
    }),
    prisma.fuelPrice.findMany({
      where: {
        organizationId: authContext.organizationId,
        isCurrent: true,
        effectiveFrom: { lte: new Date() },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
      },
      select: { fuelType: true, pricePerLiter: true, currency: true },
    }),
    prisma.organization.findUnique({
      where: { id: authContext.organizationId },
      select: {
        smallVehicleConsumptionLPer100Km: true,
        largeVehicleConsumptionLPer100Km: true,
        fuelReservePercent: true,
      },
    }),
  ]);

  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : "";

  return (
    <main className="space-y-5">
      <Link href="/dashboard/fuel-requests" className="text-sm font-semibold text-blue-700">← Back to Driver Fuel Requests</Link>
      <h1 className="text-xl font-black text-[#142B45]">Make Fuel Request</h1>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {trips.length === 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">No eligible assigned trips available.</p>}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-semibold">Driver Information</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <ReadOnly label="Driver" value={[driver.firstName, driver.lastName].filter(Boolean).join(" ")} />
          <ReadOnly label="Driver ID" value={driver.id} />
          <ReadOnly label="Organization" value={authContext.organizationName} />
        </div>
      </section>
      <FuelRequestForm
        vehicles={vehicles.map((vehicle) => ({
          id: vehicle.id,
          registrationNumber: vehicle.registrationNumber,
          make: vehicle.make,
          model: vehicle.model,
          vehicleType: vehicle.vehicleType,
          powertrainType: vehicle.powertrainType,
          fuelType: vehicle.fuelType,
          seatingCapacity: vehicle.seatingCapacity,
          currentOdometer: vehicle.currentOdometer?.toString() ?? null,
          fuelConsumptionLitersPer100Km: vehicle.expectedFuelConsumptionKmPerLiter && Number(vehicle.expectedFuelConsumptionKmPerLiter.toString()) > 0 ? (100 / Number(vehicle.expectedFuelConsumptionKmPerLiter.toString())).toString() : null,
          electricityKwhPer100Km: vehicle.expectedElectricityKwhPer100Km?.toString() ?? null,
          assignedDriver: vehicle.preferredDrivers[0]
            ? {
                id: vehicle.preferredDrivers[0].id,
                name: [vehicle.preferredDrivers[0].firstName, vehicle.preferredDrivers[0].lastName].filter(Boolean).join(" "),
              }
            : null,
        }))}
        trips={trips.map((trip) => ({
          id: trip.id,
          vehicleId: trip.vehicleId,
          driverId: trip.driverId,
          driverName: [trip.driver.firstName, trip.driver.lastName].filter(Boolean).join(" "),
          scheduledStart: trip.scheduledStart.toISOString(),
          distanceKm: trip.distanceKm?.toString() ?? trip.routeSnapshots[0]?.totalDistanceKm?.toString() ?? null,
          status: trip.status,
          origin: trip.transportationRequest.origin,
          destination: trip.transportationRequest.destination,
          category: "",
          tripType: trip.routeSnapshots[0]?.journeyType ?? null,
          requestTripType: trip.transportationRequest.specialRequirements?.includes("TRIP_TYPE=ONE_WAY") ? "ONE_WAY" : "ROUND_TRIP",
          vehicleRegistration: trip.vehicle.registrationNumber,
        }))}
        prices={prices.map((price) => ({ fuelType: price.fuelType, pricePerLiter: price.pricePerLiter.toString(), currency: price.currency }))}
        drivers={[{ id: driver.id, name: [driver.firstName, driver.lastName].filter(Boolean).join(" ") }]}
        calculationSettings={{
          smallVehicleLPer100Km: organization?.smallVehicleConsumptionLPer100Km?.toString() ?? "10",
          largeVehicleLPer100Km: organization?.largeVehicleConsumptionLPer100Km?.toString() ?? "15",
          reservePercent: organization?.fuelReservePercent?.toString() ?? "0",
        }}
        initialVehicleId=""
        formAction={createDriverFuelRequestAction}
      />
    </main>
  );
}

export default async function LegacyNewDriverFuelRequestPage() {
  redirect("/dashboard/fuel-requests/new");
  return null;
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium">{label}</p>
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">{value}</div>
    </div>
  );
}
