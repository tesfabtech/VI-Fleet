import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import MaintenanceRequestForm from "./maintenance-request-form";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

export default async function NewMaintenanceRequestPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  const [params] = await Promise.all([searchParams]);
  if (!context.organizationId) notFound();

  const { organizationId, isSystemAdministrator } = context;
  const canCreate =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
      organizationId,
    });
  if (!canCreate) notFound();

  const defaultMaintenanceType = value(params.maintenanceType);

  const [vehicles, drivers, beneficiaries, loggedInDriver] = await Promise.all([
    prisma.vehicle.findMany({
      where: { organizationId, deletedAt: null },
      select: {
        id: true,
        registrationNumber: true,
        make: true,
        model: true,
        vehicleType: true,
        status: true,
        powertrainType: true,
        fuelType: true,
        currentOdometer: true,
        serviceMileage: true,
        lastServiceOdometer: true,
        nextServiceOdometer: true,
        remainingMileage: true,
        remainingMileagePercentage: true,
        preferredDrivers: {
          where: { deletedAt: null, status: "ACTIVE" },
          select: { id: true, firstName: true, lastName: true },
          take: 1,
        },
        maintenanceRecords: {
          where: { deletedAt: null },
          orderBy: { maintenanceDate: "desc" },
          take: 5,
          select: {
            id: true,
            title: true,
            maintenanceType: true,
            maintenanceDate: true,
            odometer: true,
            description: true,
          },
        },
        maintenanceSchedules: {
          where: { deletedAt: null },
          orderBy: { nextServiceDate: "asc" },
          take: 5,
          select: {
            id: true,
            title: true,
            maintenanceType: true,
            nextServiceDate: true,
            nextServiceOdometer: true,
            status: true,
          },
        },
      },
      orderBy: { registrationNumber: "asc" },
    }),
    prisma.driver.findMany({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, preferredVehicleId: true },
      orderBy: { firstName: "asc" },
    }),
    prisma.user.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
    prisma.driver.findFirst({
      where: { organizationId, userId: context.userId, deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        preferredVehicleId: true,
        trips: {
          where: { organizationId, deletedAt: null },
          select: { vehicleId: true },
        },
      },
    }),
  ]);

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />
      <header>
        <Link
          href="/transport/maintenance/requests"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Maintenance Requests
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          New Maintenance Request
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Select a vehicle and maintenance type to retrieve relevant vehicle data.
        </p>
      </header>
      {value(params.error) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{value(params.error)}</p>
        </div>
      )}
      <MaintenanceRequestForm
        vehicles={vehicles.map((vehicle) => ({
          id: vehicle.id,
          registrationNumber: vehicle.registrationNumber,
          make: vehicle.make,
          model: vehicle.model,
          vehicleType: vehicle.vehicleType,
          status: vehicle.status,
          powertrainType: vehicle.powertrainType,
          fuelType: vehicle.fuelType,
          currentOdometer: vehicle.currentOdometer?.toString() ?? null,
          serviceMileage: vehicle.serviceMileage?.toString() ?? null,
          lastServiceOdometer: vehicle.lastServiceOdometer?.toString() ?? null,
          nextServiceOdometer: vehicle.nextServiceOdometer?.toString() ?? null,
          remainingMileage: vehicle.remainingMileage?.toString() ?? null,
          remainingMileagePercentage: vehicle.remainingMileagePercentage?.toString() ?? null,
          assignedDriver: vehicle.preferredDrivers[0]
            ? {
                id: vehicle.preferredDrivers[0].id,
                name: [
                  vehicle.preferredDrivers[0].firstName,
                  vehicle.preferredDrivers[0].lastName,
                ]
                  .filter(Boolean)
                  .join(" "),
              }
            : null,
          maintenanceRecords: vehicle.maintenanceRecords.map((record) => ({
            id: record.id,
            title: record.title,
            maintenanceType: record.maintenanceType,
            maintenanceDate: record.maintenanceDate.toISOString(),
            odometer: record.odometer?.toString() ?? null,
            description: record.description,
          })),
          maintenanceSchedules: vehicle.maintenanceSchedules.map((schedule) => ({
            id: schedule.id,
            title: schedule.title,
            maintenanceType: schedule.maintenanceType,
            nextServiceDate: schedule.nextServiceDate?.toISOString() ?? null,
            nextServiceOdometer: schedule.nextServiceOdometer?.toString() ?? null,
            status: schedule.status,
          })),
        }))}
        drivers={drivers.map((driver) => ({
          id: driver.id,
          name: [driver.firstName, driver.lastName].filter(Boolean).join(" "),
          preferredVehicleId: driver.preferredVehicleId,
        }))}
        beneficiaries={beneficiaries.map((user) => ({
          id: user.id,
          name:
            [user.firstName, user.lastName].filter(Boolean).join(" ") ||
            user.email ||
            "Unknown",
        }))}
        loggedInDriver={loggedInDriver
          ? {
              id: loggedInDriver.id,
              name: [loggedInDriver.firstName, loggedInDriver.lastName]
                .filter(Boolean)
                .join(" "),
              preferredVehicleId: loggedInDriver.preferredVehicleId,
              eligibleVehicleIds: Array.from(
                new Set([
                  ...(loggedInDriver.preferredVehicleId
                    ? [loggedInDriver.preferredVehicleId]
                    : []),
                  ...loggedInDriver.trips.map((trip) => trip.vehicleId),
                ]),
              ),
            }
          : null}
        requesterName={context.userName || context.userEmail || "Requester"}
        defaultMaintenanceType={defaultMaintenanceType}
      />
    </main>
  );
}
