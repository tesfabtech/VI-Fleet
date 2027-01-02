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
    <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <EnergyContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={organizationId}
          organizationName={undefined}
          organizations={[]}
        />

        {/* ── Page header ──────────────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <Link
            href="/transport/maintenance/requests"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Back to Maintenance Requests
          </Link>

          <div className="mt-6">
            <div className="flex items-center gap-3 mb-2">
              <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
                <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
                  New Maintenance Request
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Select a vehicle and maintenance type to retrieve relevant vehicle data
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ── Error message ─────────────────────────────────────────────────────── */}
        {value(params.error) && (
          <div className="rounded-2xl border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <svg className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm text-red-800 dark:text-red-300">{value(params.error)}</p>
            </div>
          </div>
        )}

        {/* ── Form ──────────────────────────────────────────────────────────────── */}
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
      </div>
    </main>
  );
}
