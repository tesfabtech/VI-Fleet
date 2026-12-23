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
      <main className="space-y-6 p-4 sm:p-6">
        <EnergyContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={organizationId}
          organizationName={undefined}
          organizations={[]}
        />
        <header>
          <Link
            href="/transport/maintenance/schedule/eligible"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Eligible Vehicles
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-950">
            Schedule Preventive Service
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Select a vehicle to create a preventive maintenance schedule.
          </p>
        </header>
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            Vehicle {vehicle.registrationNumber} is not currently eligible for
            preventive maintenance scheduling. Remaining mileage is{" "}
            {formatDecimal(vehicle.remainingMileage)} km (eligible
            when 500 km or less remains).
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />
      <header>
        <Link
          href="/transport/maintenance/schedule/eligible"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Eligible Vehicles
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Schedule Preventive Service
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Schedule preventive maintenance for vehicle{" "}
          <span className="font-semibold">{vehicle.registrationNumber}</span>.
        </p>
      </header>

      {/* Vehicle mileage information (read-only, auto-populated) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Vehicle Information
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Registration
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {vehicle.registrationNumber}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Make / Model
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "—"}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Current Odometer
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(vehicle.currentOdometer)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Service Mileage Interval
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(vehicle.serviceMileage)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Last Service Odometer
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(vehicle.lastServiceOdometer)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Next Service Odometer
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(vehicle.nextServiceOdometer)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Remaining Mileage
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(vehicle.remainingMileage)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Remaining Percentage
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatPercentage(vehicle.remainingMileagePercentage)}
            </p>
          </div>
        </div>
      </section>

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
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
    >
      <input type="hidden" name="vehicleId" value={vehicleId} />

      <h2 className="mb-4 text-lg font-semibold text-slate-900">
        Service Details
      </h2>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Scheduled Service Date *
          </label>
          <input
            name="scheduledServiceDate"
            type="date"
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Assign Driver (optional)
          </label>
          <select
            name="driverId"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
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
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Planned Service Description *
          </label>
          <input
            name="plannedServiceDescription"
            required
            maxLength={200}
            placeholder="e.g. Oil change, filter replacement, brake inspection"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Service Provider / Workshop
          </label>
          <input
            name="serviceProvider"
            placeholder="e.g. City Auto Workshop"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Technician
          </label>
          <input
            name="technician"
            placeholder="Technician name"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Additional Notes
          </label>
          <textarea
            name="additionalNotes"
            rows={3}
            placeholder="Any additional notes about this service"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
        <Link
          href="/transport/maintenance/schedule/eligible"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>
        <button
          type="submit"
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Create Schedule
        </button>
      </div>
    </form>
  );
}
