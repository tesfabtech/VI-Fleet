import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { completeMaintenanceScheduleAction } from "./actions";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(value: string | undefined): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}

function formatDecimal(value: import("@prisma/client").Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toString();
}

export default async function CompleteMaintenancePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">
          Complete Maintenance
        </h1>
        <p className="text-sm text-slate-600">
          Organization context is required to complete maintenance.
        </p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  const hasPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
      organizationId,
    });

  if (!hasPermission) {
    notFound();
  }

  const scheduleId = value(params.scheduleId);
  const vehicleId = value(params.vehicleId);

  if (!scheduleId || !isValidUuid(scheduleId)) {
    notFound();
  }

  // Fetch the schedule with vehicle data
  const schedule = await prisma.maintenanceSchedule.findFirst({
    where: {
      id: scheduleId,
      organizationId,
      deletedAt: null,
      status: "SCHEDULED",
      maintenanceType: "PREVENTIVE",
    },
    include: {
      vehicle: {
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
      },
    },
  });

  if (!schedule) {
    notFound();
  }

  // Check that no completion has already been submitted
  const existingRequest = await prisma.maintenanceRequest.findFirst({
    where: {
      linkedScheduleId: scheduleId,
      organizationId,
      deletedAt: null,
    },
    include: {
      costReport: true,
    },
  });

  if (existingRequest) {
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
        <Link
          href="/transport/maintenance/scheduled"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Active Scheduled Maintenance
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Complete Maintenance
        </h1>
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            Maintenance for vehicle{" "}
            <span className="font-semibold">{schedule.vehicle.registrationNumber}</span>
            has already been completed and submitted for verification.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <Link
        href="/transport/maintenance/scheduled"
        className="text-sm font-semibold text-blue-700 hover:underline"
      >
        ← Back to Active Scheduled Maintenance
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-950">
        Complete Maintenance
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Record the completed service work for vehicle{" "}
        <span className="font-semibold">{schedule.vehicle.registrationNumber}</span>.
      </p>

      {/* Vehicle mileage information (read-only) */}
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
              {schedule.vehicle.registrationNumber}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Current Odometer
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(schedule.vehicle.currentOdometer)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Remaining Mileage
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(schedule.vehicle.remainingMileage)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Remaining Percentage
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatDecimal(schedule.vehicle.remainingMileagePercentage)}%
            </p>
          </div>
        </div>
      </section>

      <form
        action={completeMaintenanceScheduleAction}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <input type="hidden" name="scheduleId" value={schedule.id} />
        <input type="hidden" name="vehicleId" value={schedule.vehicleId} />

        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Completion Details
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Actual Service Completion Date *
            </label>
            <input
              name="completionDate"
              type="date"
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Actual Odometer Reading (km) *
            </label>
            <input
              name="actualOdometer"
              type="text"
              required
              placeholder="e.g. 25000"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Work Performed *
            </label>
            <input
              name="workPerformed"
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
              Parts Cost
            </label>
            <input
              name="partsCost"
              type="text"
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Labour Cost
            </label>
            <input
              name="labourCost"
              type="text"
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Other Charges
            </label>
            <input
              name="otherCharges"
              type="text"
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Completion Notes
            </label>
            <textarea
              name="completionNotes"
              rows={3}
              placeholder="Any additional notes about this service"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
          <Link
            href="/transport/maintenance/scheduled"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Submit Completion
          </button>
        </div>
      </form>
    </main>
  );
}
