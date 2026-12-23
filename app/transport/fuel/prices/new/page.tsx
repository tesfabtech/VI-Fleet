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
    <main className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <header>
        <Link
          href="/transport/fuel/prices"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Fuel Prices
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Add Fuel Price</h1>
        <p className="mt-1 text-sm text-slate-600">
          Set a configured fuel price for {organizationCurrency}-denominated
          cost estimation on fuel requests.
        </p>
      </header>

      {value(params.error) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{value(params.error)}</p>
        </div>
      )}

      <form action={createFuelPriceAction} className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Price Details</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Fuel Type <span className="text-red-500">*</span>
              </label>
              <select
                name="fuelType"
                defaultValue="PETROL"
                required
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="PETROL">Petrol</option>
                <option value="DIESEL">Diesel</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Price per Litre <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">
                  {organizationCurrency}
                </span>
                <input
                  name="pricePerLiter"
                  type="number"
                  step="0.0001"
                  min="0"
                  required
                  className="rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="0.0000"
                />
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Currency
              </label>
              <p className="text-sm text-slate-600 bg-slate-50 rounded-lg border border-slate-200 px-3 py-2">
                {organizationCurrency} (organization default)
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Effective Date <span className="text-red-500">*</span>
              </label>
              <input
                name="effectiveFrom"
                type="date"
                required
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Supplier or Fuel Station
              </label>
              <input
                name="source"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="e.g. Total Station, Shell, etc."
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Notes
              </label>
              <textarea
                name="notes"
                rows={3}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Optional additional information..."
              ></textarea>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Link
            href="/transport/fuel/prices"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Save Price
          </button>
        </div>
      </form>
    </main>
  );
}
