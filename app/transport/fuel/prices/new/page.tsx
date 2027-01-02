import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { createFuelPriceAction } from "./actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

export default async function NewFuelPricePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) {
    notFound();
  }

  const { organizationId, isSystemAdministrator } = context;

  const canManage = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, { organizationId });
  if (!canManage) {
    notFound();
  }

  // Fetch the organization to get its configured currency
  let organizationCurrency = "ETB";
  try {
    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { currency: true, name: true },
    });
    if (organization) {
      organizationCurrency = organization.currency;
    }
  } catch {
    // Fall back to default
  }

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
              <svg className="h-11 w-11 text-slate-700 dark:text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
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
              <h1 className="text-3xl font-bold text-slate-950 dark:text-slate-50">Add New Fuel Price</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Configure a new fuel price for cost estimation on fuel requests
              </p>
              <div className="mt-3 flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 dark:bg-blue-900/40 px-2.5 py-1 text-blue-700 dark:text-blue-300 font-semibold">
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Currency: {organizationCurrency}
                </span>
              </div>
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

      <form action={createFuelPriceAction} className="space-y-6">
        {/* Primary Price Information */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Price Configuration</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Set the fuel type, price, and when it becomes active</p>
          </div>

          <div className="space-y-6">
            {/* Fuel Type Selection */}
            <div>
              <label htmlFor="fuelType" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                Fuel Type <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <select
                  id="fuelType"
                  name="fuelType"
                  defaultValue="PETROL"
                  required
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 pr-10 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:border-blue-600 dark:focus:border-blue-400 transition-all cursor-pointer appearance-none"
                >
                  <option value="PETROL">Petrol</option>
                  <option value="DIESEL">Diesel</option>
                  <option value="ELECTRICITY">Electricity</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg className="h-5 w-5 text-slate-900 dark:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Select the fuel type this price applies to</p>
            </div>

            {/* Price per Litre - EMPHASIZED */}
            <div>
              <label htmlFor="pricePerLiter" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                Price per Litre <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-bold text-blue-600 dark:text-blue-400">
                  {organizationCurrency}
                </span>
                <input
                  id="pricePerLiter"
                  name="pricePerLiter"
                  type="number"
                  step="0.0001"
                  min="0"
                  required
                  className="block w-full h-[52px] rounded-lg border-2 border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 pl-20 pr-4 py-2 text-lg font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400"
                  placeholder="0.0000"
                />
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                This will be the default price for calculating fuel request costs
              </p>
            </div>

            {/* Effective Date */}
            <div>
              <label htmlFor="effectiveFrom" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                Effective Date <span className="text-red-500">*</span>
              </label>
              <input
                id="effectiveFrom"
                name="effectiveFrom"
                type="date"
                required
                className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 [color-scheme:light] dark:[color-scheme:dark]"
              />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Date when this price becomes active</p>
            </div>

            <div className="h-px bg-slate-200 dark:bg-slate-700"></div>

            {/* Set as Current Price - PROMINENT */}
            <div className="rounded-xl bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-900/20 dark:to-teal-900/20 border-2 border-emerald-200 dark:border-emerald-700/60 px-6 py-5 shadow-sm">
              <label className="flex items-start gap-4 cursor-pointer">
                <input
                  name="isCurrent"
                  type="checkbox"
                  defaultChecked={true}
                  className="mt-0.5 h-6 w-6 rounded border-2 border-emerald-400 dark:border-emerald-500 bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-500 focus:ring-2 focus:ring-emerald-500 dark:focus:ring-emerald-400 focus:ring-offset-2 cursor-pointer"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-slate-900 dark:text-slate-100">Set as Current Price</span>
                    <svg className="h-5 w-5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                    Mark this as the active price for new fuel requests (recommended for new prices)
                  </p>
                </div>
              </label>
            </div>
          </div>
        </section>

        {/* Optional Source & Notes */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Additional Information</h2>
              <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-700 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                Optional
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Track the source and add notes for reference</p>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="source" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                Supplier / Fuel Station
              </label>
              <input
                id="source"
                name="source"
                type="text"
                className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                placeholder="e.g., Total Station, Shell, National Oil"
              />
            </div>

            <div>
              <label htmlFor="notes" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                Notes
              </label>
              <textarea
                id="notes"
                name="notes"
                rows={3}
                className="block w-full rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 resize-none"
                placeholder="Any additional information about this price..."
              ></textarea>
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
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-emerald-600/75 to-teal-600/75 dark:from-emerald-500/75 dark:to-teal-500/75 px-8 py-3 text-base font-bold text-white shadow-lg transition-all hover:from-emerald-600/50 hover:to-teal-600/50 dark:hover:from-emerald-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Create Fuel Price
          </button>
        </div>
      </form>
    </main>
  );
}
