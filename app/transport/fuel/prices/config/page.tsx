import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS, requireAuthorizationContext } from "@/lib/rbac";
import { updateFuelConsumptionConfiguration } from "../actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

export default async function FuelConsumptionConfigPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) notFound();

  const canConfigure =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, {
      organizationId: context.organizationId,
    }) ||
    context.hasPermission(PERMISSIONS.ORG_UPDATE, {
      organizationId: context.organizationId,
    });

  if (!canConfigure) notFound();

  const configuration = await prisma.organization.findUnique({
    where: { id: context.organizationId },
    select: {
      smallVehicleConsumptionLPer100Km: true,
      largeVehicleConsumptionLPer100Km: true,
      fuelReservePercent: true,
      updatedAt: true,
      fuelSettingsUpdatedBy: {
        select: { firstName: true, lastName: true, email: true },
      },
    },
  });

  if (!configuration) notFound();

  const updatedBy = configuration.fuelSettingsUpdatedBy
    ? [
        configuration.fuelSettingsUpdatedBy.firstName,
        configuration.fuelSettingsUpdatedBy.lastName,
      ]
        .filter(Boolean)
        .join(" ") ||
      configuration.fuelSettingsUpdatedBy.email ||
      "Authorized administrator"
    : null;

  return (
    <main className="mx-auto max-w-5xl space-y-6 bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6 min-h-screen">
      <EnergyContextPanel
        isSystemAdministrator={context.isSystemAdministrator}
        organizationId={context.organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <header>
        <Link
          href="/transport/fuel/prices"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-600 dark:bg-slate-700 px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-slate-700 dark:hover:bg-slate-600 hover:text-white/80 hover:shadow-lg cursor-pointer"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Fuel Prices
        </Link>
        
        <div className="mt-6 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="flex items-start gap-6">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
              <svg className="h-10 w-10 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <div className="flex-1">
              <h1 className="text-3xl font-bold text-slate-950 dark:text-slate-50">Fuel Consumption Settings</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Configure vehicle consumption rates and reserve allowances for fuel calculations
              </p>
              {updatedBy && (
                <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>Last updated {new Date(configuration.updatedAt).toLocaleDateString()} by {updatedBy}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {value(params.error) && (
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

      <form action={updateFuelConsumptionConfiguration} className="space-y-6">
        {/* Consumption Rates Section */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Vehicle Consumption Rates</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Average fuel consumption by vehicle size category</p>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* Small Vehicle */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
              <div className="flex items-start gap-3 mb-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-600">
                  <svg className="h-6 w-6 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
                    <circle cx="7" cy="17" r="2" />
                    <path d="M9 17h6" />
                    <circle cx="17" cy="17" r="2" />
                  </svg>
                </div>
                <div className="flex-1">
                  <label htmlFor="smallVehicleConsumption" className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                    Small Vehicles
                  </label>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Vehicles with fewer than 20 seats
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="smallVehicleConsumption"
                  name="smallVehicleConsumption"
                  type="number"
                  min="0.001"
                  step="0.001"
                  required
                  defaultValue={configuration.smallVehicleConsumptionLPer100Km.toString()}
                  className="flex-1 h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 [color-scheme:light] dark:[color-scheme:dark]"
                />
                <span className="text-sm font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">L/100 km</span>
              </div>
            </div>

            {/* Large Vehicle */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
              <div className="flex items-start gap-3 mb-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-600">
                  <svg className="h-6 w-6 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path d="M8 6v6" />
                    <path d="M15 6v6" />
                    <path d="M2 12h19.6" />
                    <path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" />
                    <circle cx="7" cy="18" r="2" />
                    <circle cx="16" cy="18" r="2" />
                  </svg>
                </div>
                <div className="flex-1">
                  <label htmlFor="largeVehicleConsumption" className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                    Large Vehicles
                  </label>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Vehicles with 20 or more seats
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="largeVehicleConsumption"
                  name="largeVehicleConsumption"
                  type="number"
                  min="0.001"
                  step="0.001"
                  required
                  defaultValue={configuration.largeVehicleConsumptionLPer100Km.toString()}
                  className="flex-1 h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 [color-scheme:light] dark:[color-scheme:dark]"
                />
                <span className="text-sm font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">L/100 km</span>
              </div>
            </div>
          </div>
        </section>

        {/* Reserve Allowance Section */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Reserve Fuel Allowance</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Safety buffer for operational variations and unexpected delays</p>
          </div>

          <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
            <div className="flex items-start gap-3 mb-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-600">
                <svg className="h-6 w-6 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <label htmlFor="fuelReservePercent" className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                  Reserve Percentage
                </label>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Additional percentage added to base fuel quantity
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="fuelReservePercent"
                name="fuelReservePercent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                required
                defaultValue={configuration.fuelReservePercent.toString()}
                className="flex-1 h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 [color-scheme:light] dark:[color-scheme:dark]"
              />
              <span className="text-sm font-bold text-slate-600 dark:text-slate-400">%</span>
            </div>
          </div>

          {/* Info Box */}
          <div className="mt-5 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/60 px-4 py-4">
            <div className="flex items-start gap-3">
              <svg className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <p className="text-xs font-bold text-blue-900 dark:text-blue-200">How Reserve is Calculated</p>
                <p className="mt-1 text-xs text-blue-800 dark:text-blue-300">
                  Reserve Fuel = Base Fuel Quantity × Reserve Allowance ÷ 100. This is automatically calculated for each fuel request and cannot be manually configured.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row justify-between items-stretch sm:items-center gap-3 pt-2">
          <Link
            href="/transport/fuel/prices"
            className="inline-flex items-center justify-center gap-2 rounded-lg border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-6 py-3 text-sm font-semibold text-slate-700 dark:text-slate-300 shadow-sm transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:shadow-md"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancel
          </Link>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-8 py-3 text-base font-bold text-white shadow-lg transition-all hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Save Configuration
          </button>
        </div>
      </form>
    </main>
  );
}
