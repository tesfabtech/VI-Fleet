import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getEligiblePreventiveVehicles } from "@/lib/maintenance/schedule-service";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function formatDecimal(value: import("@prisma/client").Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toString();
}

function formatPercentage(value: import("@prisma/client").Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${value.toString()}%`;
}

function serviceCondition(remainingMileage: import("@prisma/client").Prisma.Decimal | null | undefined): { label: string; className: string } {
  const km = remainingMileage ? Number(remainingMileage.toString()) : null;
  if (km === null) return { label: "Not configured", className: "text-slate-500" };
  if (km <= 0) return { label: "Overdue", className: "text-red-700 font-semibold" };
  if (km <= 500) return { label: "Due", className: "text-amber-700 font-semibold" };
  return { label: "Upcoming", className: "text-emerald-700" };
}

export default async function EligibleVehiclesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">Eligible Vehicles</h1>
        <p className="text-sm text-slate-600">
          Organization context is required to view eligible vehicles.
        </p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  const hasPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_VIEW, { organizationId });

  if (!hasPermission) {
    notFound();
  }

  const vehicles = await getEligiblePreventiveVehicles(organizationId);

  return (
    <main className="space-y-5 p-4 sm:space-y-6 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/transport/maintenance/requests"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Maintenance Requests
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-950">
            Vehicles Due for Preventive Maintenance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Vehicles with {vehicles.length} eligible for service scheduling
            (remaining mileage 500 km or less, including overdue).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/transport/maintenance/requests"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to Requests
          </Link>
        </div>
      </header>

      {vehicles.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs text-center">
          <h2 className="text-lg font-semibold text-slate-900">
            No vehicles due for preventive maintenance
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            All vehicles have more than 500 km of their service interval remaining,
            or service mileage is not configured.
          </p>
          <Link
            href="/transport/maintenance/requests"
            className="mt-4 inline-flex rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Back to Maintenance Requests
          </Link>
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Vehicle
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Current Odometer
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Service Mileage
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Remaining Mileage
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Remaining %
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Condition
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vehicles.map((vehicle) => {
                  const condition = serviceCondition(vehicle.remainingMileage);
                  return (
                    <tr key={vehicle.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <Link
                          href={`/transport/vehicles/${vehicle.id}`}
                          className="font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {vehicle.registrationNumber}
                        </Link>
                        <p className="mt-1 text-xs text-slate-500">
                          {[vehicle.make, vehicle.model]
                            .filter(Boolean)
                            .join(" ") || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatDecimal(vehicle.currentOdometer)} km
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatDecimal(vehicle.serviceMileage)} km
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatDecimal(vehicle.remainingMileage)} km
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatPercentage(vehicle.remainingMileagePercentage)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-medium ${condition.className}`}>
                          {condition.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/transport/maintenance/schedule/preventive/new?vehicleId=${vehicle.id}`}
                          className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
                        >
                          Schedule Service
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}