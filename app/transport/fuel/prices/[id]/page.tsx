import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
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
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Edit Fuel Price</h1>
        <p className="mt-1 text-sm text-slate-600">
          Update the configured fuel price for {price.fuelType}.
        </p>
      </header>

      {!price.isCurrent && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            This is a historical price record. Changes will update this record
            directly. To preserve history, consider adding a new price instead.
          </p>
        </div>
      )}

      <form
        action={async (formData: FormData): Promise<void> => {
          const pricePerLiter = formData.get("pricePerLiter") as string;
          const effectiveFrom = formData.get("effectiveFrom") as string;
          const source = (formData.get("source") as string) || undefined;
          const sourceRegion = (formData.get("sourceRegion") as string) || undefined;
          const sourceCountry = (formData.get("sourceCountry") as string) || undefined;
          const effectiveTo = (formData.get("effectiveTo") as string) || undefined;
          const isCurrent = formData.get("isCurrent") === "on";

          // Server-side validation
          const price = Number(pricePerLiter);
          if (!Number.isFinite(price) || price <= 0) {
            return;
          }
          if (!effectiveFrom) {
            return;
          }
          const effectiveDate = new Date(effectiveFrom);
          if (isNaN(effectiveDate.getTime())) {
            return;
          }

          const effectiveToDate = effectiveTo
            ? new Date(effectiveTo)
            : null;
          if (effectiveToDate && isNaN(effectiveToDate.getTime())) {
            return;
          }

          const res = await fetch(
            `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/fuel/prices?priceId=${id}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                pricePerLiter: price,
                source: source || "Manual Entry",
                sourceRegion: sourceRegion || null,
                sourceCountry: sourceCountry || null,
                notes: null,
                effectiveFrom: effectiveDate.toISOString(),
                effectiveTo: effectiveToDate ? effectiveToDate.toISOString() : null,
                isCurrent,
              }),
            },
          );

          if (res.ok) {
            redirect("/transport/fuel/prices?success=updated");
          }
        }}
        className="space-y-4"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Price Details</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Fuel Type <span className="text-red-500">*</span>
              </label>
              <select
                name="fuelType"
                defaultValue={price.fuelType}
                required
                disabled
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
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
                  {price.currency || organizationCurrency}
                </span>
                <input
                  name="pricePerLiter"
                  type="number"
                  step="0.0001"
                  min="0"
                  defaultValue={priceNumber.toFixed(4)}
                  required
                  className="rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Currency
              </label>
              <p className="text-sm text-slate-600 bg-slate-50 rounded-lg border border-slate-200 px-3 py-2">
                {price.currency || organizationCurrency} (organization default)
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Effective Date <span className="text-red-500">*</span>
              </label>
              <input
                name="effectiveFrom"
                type="date"
                defaultValue={formatDateInput(price.effectiveFrom)}
                required
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Effective To
              </label>
              <input
                name="effectiveTo"
                type="date"
                defaultValue={formatDateInput(price.effectiveTo)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Supplier or Fuel Station
              </label>
              <input
                name="source"
                defaultValue={price.source || ""}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="e.g. Total Station, Shell, etc."
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Source Region
              </label>
              <input
                name="sourceRegion"
                defaultValue={price.sourceRegion || ""}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="e.g. Addis Ababa"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Source Country
              </label>
              <input
                name="sourceCountry"
                defaultValue={price.sourceCountry || ""}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="e.g. Ethiopia"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex items-end">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Current Price
              </label>
              <input
                name="isCurrent"
                type="checkbox"
                defaultChecked={price.isCurrent}
                className="rounded border-slate-300 bg-white focus:ring-blue-500"
              />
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
            Save Changes
          </button>
        </div>
      </form>
    </main>
  );
}
