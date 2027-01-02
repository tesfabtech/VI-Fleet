import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { createPreventiveMaintenanceSchedule } from "@/lib/maintenance/schedule-service";
import { prisma } from "@/lib/prisma";
import { createPreventiveScheduleAction } from "./actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(input: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    input,
  );
}

function formatDecimal(value: import("@prisma/client").Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toString();
}

function formatPercentage(value: import("@prisma/client").Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${value.toString()}%`;
}

export default async function PreventiveSchedulePage({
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

  if (!context.organizationId) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">Schedule Preventive Service</h1>
        <p className="text-sm text-slate-600">
          Organization context is required to schedule preventive maintenance.
        </p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  const hasPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_CREATE, { organizationId });

  if (!hasPermission) {
    notFound();
  }

  const [params] = await Promise.all([searchParams]);
  const vehicleId = value(params.vehicleId);

  if (!vehicleId || !isValidUuid(vehicleId)) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">Schedule Preventive Service</h1>
        <p className="text-sm text-slate-600">
          A valid vehicle is required to schedule preventive maintenance.
        </p>
        <Link
          href="/transport/maintenance/schedule/eligible"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Eligible Vehicles
        </Link>
      </main>
    );
  }

  const vehicle = await prisma.vehicle.findFirst({
    where: {
      id: vehicleId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      registrationNumber: true,
      make: true,
      model: true,
      currentOdometer: true,
      serviceMileage: true,
      lastServiceOdometer: true,
      nextServiceOdometer: true,
      remainingMileage: true,
      remainingMileagePercentage: true,
    },
  });

  // Fetch active drivers for assignment
  const drivers = await prisma.driver.findMany({
    where: { organizationId, deletedAt: null, status: "ACTIVE" },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    select: { id: true, firstName: true, lastName: true },
  });

  if (!vehicle) {
    notFound();
  }

  // Use the same eligibility logic as the backend: remaining mileage <= 500 km
  const isEligible =
    vehicle.currentOdometer !== null &&
    vehicle.nextServiceOdometer !== null &&
    vehicle.serviceMileage !== null &&
    vehicle.nextServiceOdometer.sub(vehicle.currentOdometer).toNumber() <= 500;

  if (!isEligible) {
    return (
      <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <EnergyContextPanel
            isSystemAdministrator={isSystemAdministrator}
            organizationId={organizationId}
            organizationName={undefined}
            organizations={[]}
          />

          {/* ── Page header ──────────────────────────────────────────────────────── */}
          <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <Link
              href="/transport/maintenance/schedule/eligible"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back to Eligible Vehicles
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
                    Schedule Preventive Service
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Select a vehicle to create a preventive maintenance schedule
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ── Warning message ───────────────────────────────────────────────────── */}
          <section className="rounded-2xl border border-amber-200 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20 p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <svg className="h-6 w-6 shrink-0 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <div>
                <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                  Vehicle Not Eligible
                </h3>
                <p className="mt-1 text-sm text-amber-700 dark:text-amber-300/90">
                  Vehicle <span className="font-semibold">{vehicle.registrationNumber}</span> is not currently eligible for
                  preventive maintenance scheduling. Remaining mileage is{" "}
                  <span className="font-semibold">{formatDecimal(vehicle.remainingMileage)} km</span>{" "}
                  (eligible when 500 km or less remains).
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <EnergyContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={organizationId}
          organizationName={undefined}
          organizations={[]}
        />

        {/* ── Page header ──────────────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <Link
            href="/transport/maintenance/schedule/eligible"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Back to Eligible Vehicles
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
                  Schedule Preventive Service
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Create maintenance schedule for vehicle <span className="font-semibold">{vehicle.registrationNumber}</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ── Vehicle information ───────────────────────────────────────────────── */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <h2 className="mb-4 text-base font-semibold text-slate-800 dark:text-slate-100">
            Vehicle Information
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Registration
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {vehicle.registrationNumber}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Make / Model
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "—"}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Current Odometer
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {formatDecimal(vehicle.currentOdometer)} km
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Service Interval
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {formatDecimal(vehicle.serviceMileage)} km
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Last Service
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {formatDecimal(vehicle.lastServiceOdometer)} km
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Next Service Due
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {formatDecimal(vehicle.nextServiceOdometer)} km
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Remaining
              </p>
              <p className="mt-1 text-sm font-medium text-amber-700 dark:text-amber-400">
                {formatDecimal(vehicle.remainingMileage)} km
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Remaining %
              </p>
              <p className="mt-1 text-sm font-medium text-amber-700 dark:text-amber-400">
                {formatPercentage(vehicle.remainingMileagePercentage)}
              </p>
            </div>
          </div>
        </section>

        {/* ── Service form ──────────────────────────────────────────────────────── */}
        <PreventiveScheduleForm
          vehicleId={vehicle.id}
          vehicleRegistration={vehicle.registrationNumber}
          currentOdometer={vehicle.currentOdometer?.toString() ?? null}
          serviceMileage={vehicle.serviceMileage?.toString() ?? null}
          lastServiceOdometer={vehicle.lastServiceOdometer?.toString() ?? null}
          nextServiceOdometer={vehicle.nextServiceOdometer?.toString() ?? null}
          remainingMileage={vehicle.remainingMileage?.toString() ?? null}
          remainingMileagePercentage={
            vehicle.remainingMileagePercentage?.toString() ?? null
          }
          drivers={drivers}
        />
      </div>
    </main>
  );
}

function PreventiveScheduleForm({
  vehicleId,
  vehicleRegistration,
  currentOdometer,
  serviceMileage,
  lastServiceOdometer,
  nextServiceOdometer,
  remainingMileage,
  remainingMileagePercentage,
  drivers,
}: {
  vehicleId: string;
  vehicleRegistration: string;
  currentOdometer: string | null;
  serviceMileage: string | null;
  lastServiceOdometer: string | null;
  nextServiceOdometer: string | null;
  remainingMileage: string | null;
  remainingMileagePercentage: string | null;
  drivers: Array<{ id: string; firstName: string; lastName: string }>;
}) {
  return (
    <form
      action={createPreventiveScheduleAction}
      className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30"
    >
      <input type="hidden" name="vehicleId" value={vehicleId} />

      <h2 className="mb-6 text-base font-semibold text-slate-800 dark:text-slate-100">
        Service Details
      </h2>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Scheduled Service Date <span className="text-red-500">*</span>
          </label>
          <input
            name="scheduledServiceDate"
            type="date"
            required
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Assign Driver (optional)
          </label>
          <select
            name="driverId"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
          >
            <option value="">— No driver assigned —</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.firstName} {d.lastName}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Planned Service Description <span className="text-red-500">*</span>
          </label>
          <input
            name="plannedServiceDescription"
            required
            maxLength={200}
            placeholder="e.g. Oil change, filter replacement, brake inspection"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Service Provider / Workshop
          </label>
          <input
            name="serviceProvider"
            placeholder="e.g. City Auto Workshop"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Technician
          </label>
          <input
            name="technician"
            placeholder="Technician name"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Additional Notes
          </label>
          <textarea
            name="additionalNotes"
            rows={3}
            placeholder="Any additional notes about this service"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
          />
        </div>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-slate-200 dark:border-slate-700/50 pt-5 mt-6 sm:flex-row sm:justify-end">
        <Link
          href="/transport/maintenance/schedule/eligible"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
        >
          Cancel
        </Link>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          Create Schedule
        </button>
      </div>
    </form>
  );
}
