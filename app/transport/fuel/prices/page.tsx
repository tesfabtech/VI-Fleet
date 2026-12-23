import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getFuelPrices } from "@/lib/fuel/price-service";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const fuelTypeValues = ["PETROL", "DIESEL"] as const;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function formatCurrencyAmount(amount: unknown): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

export default async function FuelPricesPage({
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

  const fuelTypeInput = value(params.fuelType).toUpperCase();
  const isCurrentInput = value(params.isCurrent);

  const filters: Record<string, string> = {};
  if (
    fuelTypeValues.includes(
      fuelTypeInput as (typeof fuelTypeValues)[number],
    )
  ) {
    filters.fuelType = fuelTypeInput;
  }
  if (isCurrentInput === "true" || isCurrentInput === "false") filters.isCurrent = isCurrentInput;

  let prices: Awaited<ReturnType<typeof getFuelPrices>> = {
    prices: [],
    total: 0,
  };
  let fetchError: string | null = null;

  try {
    const hasViewPermission = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PRICE_VIEW, { organizationId });
    if (hasViewPermission) {
      prices = await getFuelPrices(organizationId, {
        fuelType: filters.fuelType ?? null,
        isCurrent:
          filters.isCurrent === "true"
            ? true
            : filters.isCurrent === "false"
              ? false
              : null,
      });
    } else {
      fetchError = "You do not have permission to view fuel prices.";
    }
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Failed to load fuel prices.";
  }

  const filterValues = {
    fuelType: filters.fuelType ?? "",
    isCurrent: filters.isCurrent ?? "",
  };

  const canManage = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, { organizationId });

  const canConfigure =
    canManage ||
    context.hasPermission(PERMISSIONS.ORG_UPDATE, { organizationId });

  const fuelConfiguration = await prisma.organization.findUnique({
    where: { id: organizationId },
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

  const fuelConfigUpdatedBy = fuelConfiguration?.fuelSettingsUpdatedBy
    ? [
        fuelConfiguration.fuelSettingsUpdatedBy.firstName,
        fuelConfiguration.fuelSettingsUpdatedBy.lastName,
      ]
        .filter(Boolean)
        .join(" ") ||
      fuelConfiguration.fuelSettingsUpdatedBy.email ||
      "Authorized administrator"
    : null;

  // Get current prices for display
  const currentPrices = prices.prices.filter((p) => p.isCurrent);

  // Resolve organization currency for display fallback
  const organizationCurrency = "ETB";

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
            href="/transport"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Transport Overview
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-950">Fuel Prices</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage current fuel prices used for cost estimation on fuel requests.
          </p>
        </div>

        {canManage && (
          <Link
            href="/transport/fuel/prices/new"
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Add Price
          </Link>
        )}
      </header>

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{fetchError}</p>
        </div>
      )}

      {value(params.success) === "fuel-config-updated" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-800">
            Fuel consumption configuration saved successfully.
          </p>
        </div>
      )}
      {value(params.error) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{value(params.error)}</p>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-slate-900">
            Fuel Consumption Configuration
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Organization-specific rates used to estimate trip fuel quantities.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 p-4">
            <label className="block text-sm font-semibold text-slate-800">
              Small Vehicle Consumption Rate
            </label>
            <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">
              Estimated average fuel consumption for vehicles with fewer than 20 seats.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900">
                {fuelConfiguration?.smallVehicleConsumptionLPer100Km?.toString() ?? "—"}
              </div>
              <span className="text-xs font-medium text-slate-500">L/100 km</span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-4">
            <label className="block text-sm font-semibold text-slate-800">
              Large Vehicle Consumption Rate
            </label>
            <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">
              Estimated average fuel consumption for vehicles with 20 or more seats.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900">
                {fuelConfiguration?.largeVehicleConsumptionLPer100Km?.toString() ?? "—"}
              </div>
              <span className="text-xs font-medium text-slate-500">L/100 km</span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-4">
            <label className="block text-sm font-semibold text-slate-800">
              Reserve Allowance
            </label>
            <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">
              Additional percentage of the base fuel quantity for operational variations such as traffic, detours, and route conditions.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900">
                {fuelConfiguration?.fuelReservePercent?.toString() ?? "—"}
              </div>
              <span className="text-xs font-medium text-slate-500">%</span>
            </div>
          </div>

          <div className="md:col-span-3 rounded-lg bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-700">
              Reserve Fuel Quantity
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Automatically calculated for each fuel request:
              Base Fuel Quantity × Reserve Allowance Percentage ÷ 100.
              This is not manually configured.
            </p>
            {canConfigure && (
              <div className="mt-3 flex justify-end">
                <Link
                  href="/transport/fuel/prices/configuration/edit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Edit Configuration
                </Link>
              </div>
            )}
            {!canConfigure && (
              <p className="mt-3 text-xs font-medium text-slate-500">
                View-only: you do not have permission to update these settings.
              </p>
            )}
          </div>
        </div>

        {fuelConfigUpdatedBy && fuelConfiguration && (
          <p className="mt-3 text-xs text-slate-500">
            Last updated {formatDate(fuelConfiguration.updatedAt)} by {fuelConfigUpdatedBy}.
          </p>
        )}
      </section>

      {/* Current Prices — Petrol & Diesel Cards */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900 mb-6">
          Current Fuel Prices
        </h2>
        {currentPrices.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-12 text-center">
            <p className="text-sm text-slate-500">
              No current fuel prices set.
              {canManage && (
                <>
                  <br />
                  <Link
                    href="/transport/fuel/prices/new"
                    className="text-blue-700 hover:underline font-medium"
                  >
                    Add your first fuel price
                  </Link>
                </>
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {["PETROL", "DIESEL"].map((fuelType) => {
              const price = currentPrices.find((p) => p.fuelType === fuelType);
              const label = fuelType === "PETROL" ? "Petrol" : "Diesel";
              return (
                <div
                  key={fuelType}
                  className={`rounded-xl border p-6 shadow-sm ${
                    price ? "border-slate-200 bg-white" : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {label}
                      </p>
                      <h3 className="text-2xl font-bold text-slate-900">
                        {price
                          ? `${formatCurrencyAmount(price.pricePerLiter)} / L`
                          : "—"}
                      </h3>
                    </div>
                    {price && canManage && (
                      <Link
                        href={`/transport/fuel/prices/${price.id}`}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-blue-700"
                      >
                        Edit
                      </Link>
                    )}
                  </div>

                  {price ? (
                    <div className="space-y-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Currency</span>
                        <span className="font-medium text-slate-900">
                          {organizationCurrency}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Effective Date</span>
                        <span className="font-medium text-slate-900">
                          {formatDate(price.effectiveFrom)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Last Updated</span>
                        <span className="font-medium text-slate-900">
                          {formatDate(price.createdAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Source</span>
                        <span className="text-slate-500">
                          {price.source || "—"}
                        </span>
                      </div>
                      {price.effectiveTo && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">Effective To</span>
                          <span className="font-medium text-slate-900">
                            {formatDate(price.effectiveTo)}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pt-4 text-center">
                      <p className="text-xs text-slate-400">
                        No {label.toLowerCase()} price configured.
                      </p>
                      {canManage && (
                        <Link
                          href="/transport/fuel/prices/new"
                          className="mt-2 text-xs font-semibold text-blue-700 hover:underline block"
                        >
                          Add {label} Price
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Price History */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">
          Price History
        </h2>
        <div className="flex flex-wrap items-center gap-4 mb-4">
          <form className="flex flex-wrap gap-2" action={""} method="get">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Fuel Type
              </label>
              <select
                name="fuelType"
                defaultValue={filterValues.fuelType}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">All</option>
                {fuelTypeValues.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Current
              </label>
              <select
                name="isCurrent"
                defaultValue={filterValues.isCurrent}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">All</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Filter
            </button>
          </form>
        </div>

        {prices.prices.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8">
            No fuel price records found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead>
                <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-3 pr-4">Fuel Type</th>
                  <th className="px-3 py-3 text-right">Price per Liter</th>
                  <th className="px-3 py-3">Currency</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-3 py-3 text-center">Current</th>
                  <th className="px-3 py-3 text-center">Effective From</th>
                  <th className="px-3 py-3 text-center">Created</th>
                  {canManage && (
                    <th className="px-3 py-3 text-center">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prices.prices.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">
                      {p.fuelType}
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-slate-900">
                      {formatCurrencyAmount(p.pricePerLiter)}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {organizationCurrency}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {p.source || "—"}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          p.isCurrent
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-50 text-slate-600"
                        }`}
                      >
                        {p.isCurrent ? "Current" : "—"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center text-slate-700">
                      {formatDate(p.effectiveFrom)}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-700">
                      {formatDate(p.createdAt)}
                    </td>
                    {canManage && p.isCurrent && (
                      <td className="px-3 py-3 text-center">
                        <Link
                          href={`/transport/fuel/prices/${p.id}`}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Edit
                        </Link>
                      </td>
                    )}
                    {canManage && !p.isCurrent && (
                      <td className="px-3 py-3 text-center">
                        <span className="text-xs text-slate-400">—</span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
