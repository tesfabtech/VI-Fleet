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

          <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
                  <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                  </svg>
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
                    Eligible Vehicles for Preventive Maintenance
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'} eligible for service scheduling (≤500 km remaining or overdue)
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Eligible vehicles table ──────────────────────────────────────────── */}
        {vehicles.length === 0 ? (
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-8 shadow-sm dark:shadow-lg dark:shadow-black/30 text-center">
            <div className="flex h-16 w-16 mx-auto items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600 mb-4">
              <svg className="h-8 w-8 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              No vehicles due for preventive maintenance
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              All vehicles have more than 500 km of their service interval remaining,
              or service mileage is not configured.
            </p>
            <Link
              href="/transport/maintenance/requests"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back to Maintenance Requests
            </Link>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700 text-left text-sm">
                <thead className="bg-gradient-to-r from-teal-50 via-cyan-50 to-teal-50 dark:from-slate-800 dark:via-slate-700 dark:to-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Vehicle
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Current Odometer
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Service Mileage
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Remaining
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Condition
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                  {vehicles.map((vehicle) => {
                    const condition = serviceCondition(vehicle.remainingMileage);
                    return (
                      <tr key={vehicle.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3">
                          <Link
                            href={`/transport/vehicles/${vehicle.id}`}
                            className="font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            {vehicle.registrationNumber}
                          </Link>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {[vehicle.make, vehicle.model]
                              .filter(Boolean)
                              .join(" ") || "—"}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {formatDecimal(vehicle.currentOdometer)} km
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {formatDecimal(vehicle.serviceMileage)} km
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300 font-medium">
                          {formatDecimal(vehicle.remainingMileage)} km
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                            condition.label === 'Overdue' 
                              ? 'border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-300'
                              : condition.label === 'Due'
                              ? 'border-amber-200 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300'
                              : 'border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300'
                          }`}>
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {condition.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/transport/maintenance/schedule/preventive/new?vehicleId=${vehicle.id}`}
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
                          >
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                            </svg>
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
      </div>
    </main>
  );
}