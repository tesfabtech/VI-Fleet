import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { updateFuelPriceAction } from "../actions";
import "../../../transport-detail-pages.css";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type Params = Promise<{ id: string }>;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

function formatDateInput(date: Date | null | undefined): string {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().split("T")[0];
}

export default async function EditFuelPricePage({
  searchParams,
  params,
}: {
  searchParams: SearchParams;
  params: Params;
}) {
  const [paramsResolved, context] = await Promise.all([
    params,
    requireAuthorizationContext(),
  ]);

  const { id } = paramsResolved;

  if (!isValidUuid(id)) {
    notFound();
  }

  if (!context.organizationId) {
    notFound();
  }

  const { organizationId, isSystemAdministrator } = context;

  const canManage = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, { organizationId });
  if (!canManage) {
    notFound();
  }

  // Fetch the price with org isolation
  const price = await prisma.fuelPrice.findFirst({
    where: { id, organizationId },
    select: {
      id: true,
      fuelType: true,
      pricePerLiter: true,
      currency: true,
      source: true,
      sourceRegion: true,
      sourceCountry: true,
      effectiveFrom: true,
      effectiveTo: true,
      isCurrent: true,
      createdAt: true,
    },
  });

  if (!price) {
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

  const priceNumber = price.pricePerLiter.toNumber();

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
              <svg className="h-10 w-10 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-bold text-slate-950 dark:text-slate-50">Update Fuel Price</h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-700/60">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {price.fuelType}
                </span>
                {price.isCurrent && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-700/60">
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    Current Price
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Modify the fuel price configuration and validity dates
              </p>
              <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Current: {priceNumber.toFixed(2)} {price.currency || organizationCurrency}/L
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  Effective: {formatDateInput(price.effectiveFrom)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {!price.isCurrent && (
        <div className="rounded-2xl border border-amber-200/60 dark:border-amber-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="flex items-start gap-3">
            <svg className="h-6 w-6 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div className="flex-1">
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200">Historical Price Record</p>
              <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                This is a historical price record. Changes will update this record directly. To preserve history, consider adding a new price instead.
              </p>
            </div>
          </div>
        </div>
      )}

      <form action={updateFuelPriceAction} className="space-y-6">
        <input type="hidden" name="priceId" value={id} />
        
        {/* Main Price Configuration */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Price Configuration</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Set the fuel price and when it should be active</p>
          </div>

          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Price per Litre - PRIMARY FIELD */}
              <div className="md:col-span-2">
                <label htmlFor="pricePerLiter" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                  Price per Litre <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-bold text-blue-600 dark:text-blue-400">
                    {price.currency || organizationCurrency}
                  </span>
                  <input
                    id="pricePerLiter"
                    name="pricePerLiter"
                    type="number"
                    step="0.0001"
                    min="0"
                    defaultValue={priceNumber.toFixed(4)}
                    required
                    className="block w-full h-[52px] rounded-lg border-2 border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 pl-20 pr-4 py-2 text-lg font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400"
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  This price will be used to calculate fuel request costs
                </p>
              </div>

              {/* Effective From */}
              <div>
                <label htmlFor="effectiveFrom" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                  Effective From <span className="text-red-500">*</span>
                </label>
                <input
                  id="effectiveFrom"
                  name="effectiveFrom"
                  type="date"
                  defaultValue={formatDateInput(price.effectiveFrom)}
                  required
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 [color-scheme:light] dark:[color-scheme:dark]"
                />
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">When this price becomes active</p>
              </div>

              {/* Effective To */}
              <div>
                <label htmlFor="effectiveTo" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                  Effective To
                </label>
                <input
                  id="effectiveTo"
                  name="effectiveTo"
                  type="date"
                  defaultValue={formatDateInput(price.effectiveTo)}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 [color-scheme:light] dark:[color-scheme:dark]"
                />
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Leave empty for ongoing</p>
              </div>
            </div>

            <div className="h-px bg-slate-200 dark:bg-slate-700"></div>

            {/* Current Price Toggle - PROMINENT */}
            <div className="rounded-xl bg-gradient-to-br from-blue-50 to-teal-50 dark:from-blue-900/20 dark:to-teal-900/20 border-2 border-blue-200 dark:border-blue-700/60 px-6 py-5 shadow-sm">
              <label className="flex items-start gap-4 cursor-pointer">
                <input
                  name="isCurrent"
                  type="checkbox"
                  defaultChecked={price.isCurrent}
                  className="mt-0.5 h-6 w-6 rounded border-2 border-blue-400 dark:border-blue-500 bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-500 focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:ring-offset-2 cursor-pointer"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-slate-900 dark:text-slate-100">Use as Current Price</span>
                    <svg className="h-5 w-5 text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                    When checked, this price will be used for all new fuel requests for {price.fuelType}
                  </p>
                </div>
              </label>
            </div>
          </div>
        </section>

        {/* Optional Source Information */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Source Information</h2>
              <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-700 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                Optional
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Track where this price came from for reference</p>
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
                defaultValue={price.source || ""}
                className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                placeholder="e.g., Total Station, Shell, National Oil"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sourceRegion" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                  Region
                </label>
                <input
                  id="sourceRegion"
                  name="sourceRegion"
                  type="text"
                  defaultValue={price.sourceRegion || ""}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                  placeholder="e.g., Addis Ababa"
                />
              </div>

              <div>
                <label htmlFor="sourceCountry" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
                  Country
                </label>
                <input
                  id="sourceCountry"
                  name="sourceCountry"
                  type="text"
                  defaultValue={price.sourceCountry || ""}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                  placeholder="e.g., Ethiopia"
                />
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
            Cancel Changes
          </Link>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-8 py-3 text-base font-bold text-white shadow-lg transition-all hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Save Price Update
          </button>
        </div>
      </form>
    </main>
  );
}
