import Link from "next/link";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getFuelRequests } from "@/lib/fuel/request-service";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function formatCurrencyAmount(amount: unknown): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(parsed);
}

function fuelUnit(fuelType: string): string {
  return fuelType.toUpperCase() === "ELECTRICITY" ? "kWh" : "L";
}

/**
 * Returns the purchase date for display.
 * PURCHASED/FULFILLED records carry purchaseActionAt; FULFILLED legacy records
 * may not have it, in which case we fall back to updatedAt as an approximation.
 */
function getPurchaseDate(request: {
  purchaseActionAt: Date | null;
  updatedAt: Date;
  status: string;
}): Date | null {
  if (request.purchaseActionAt) return request.purchaseActionAt;
  // Legacy FULFILLED records – use updatedAt as a conservative fallback
  if (request.status === "FULFILLED") return request.updatedAt;
  return null;
}

export default async function FuelPurchaseReportsPage({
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
        <h1 className="text-2xl font-bold text-slate-950">Fuel Purchase Reports</h1>
        <p className="text-sm text-slate-600">Organization context is required.</p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;
  const hasViewPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW, { organizationId });

  const pageInput = Number(value(params.page) || "1");
  const page = Number.isSafeInteger(pageInput)
    ? Math.max(1, Math.min(pageInput, 100000))
    : 1;

  const search = value(params.search).trim().slice(0, 100);
  const vehicle = value(params.vehicle).trim().slice(0, 100);
  const fromInput = value(params.from).trim();
  const toInput = value(params.to).trim();

  let fromDate: Date | undefined;
  if (fromInput) {
    const parsed = new Date(`${fromInput}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) fromDate = parsed;
  }
  let toDate: Date | undefined;
  if (toInput) {
    const parsed = new Date(`${toInput}T23:59:59`);
    if (!Number.isNaN(parsed.getTime())) toDate = parsed;
  }

  // Show all PURCHASED requests plus any legacy FULFILLED records.
  let result: Awaited<ReturnType<typeof getFuelRequests>> = {
    fuelRequests: [],
    total: 0,
    page: 1,
    pageSize: 20,
    totalPages: 0,
  };
  let fetchError: string | null = null;

  if (hasViewPermission) {
    try {
      result = await getFuelRequests(organizationId, page, 20, {
        search: search || undefined,
        vehicleRegistration: vehicle || undefined,
        purchasedCompletedOnly: true,
        from: fromDate,
        to: toDate,
      });
    } catch (error) {
      fetchError =
        error instanceof Error ? error.message : "Failed to load fuel purchase records.";
    }
  } else {
    fetchError = "You do not have permission to view fuel requests.";
  }

  const filterValues = {
    search,
    vehicle,
    from: fromInput,
    to: toInput,
  };

  return (
    <main className="space-y-5 p-4 sm:space-y-6 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <header>
        <Link
          href="/transport"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Transport Overview
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Fuel Purchase Reports
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Confirmed fuel purchases. Requests where the driver confirmed the purchase.
        </p>
      </header>

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {fetchError}
        </div>
      )}

      {/* Filters – search, vehicle, date range only */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <form
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
          method="get"
        >
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Search
            </label>
            <input
              name="search"
              defaultValue={search}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Purpose, driver, or vehicle…"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vehicle
            </label>
            <input
              name="vehicle"
              defaultValue={vehicle}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Registration number…"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              From Date
            </label>
            <input
              name="from"
              type="date"
              defaultValue={fromInput}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              To Date
            </label>
            <input
              name="to"
              type="date"
              defaultValue={toInput}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
            >
              Apply Filters
            </button>
            <Link
              href="/transport/fuel/purchase-reports"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Clear Filters
            </Link>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-4">#</th>
                <th className="px-3 py-3">Request Reference</th>
                <th className="px-3 py-3">Driver / Requester</th>
                <th className="px-3 py-3">Vehicle</th>
                <th className="px-3 py-3">Fuel Type</th>
                <th className="px-3 py-3 text-right">Quantity</th>
                <th className="px-3 py-3 text-right">Estimated Cost</th>
                <th className="px-3 py-3">Purchase Date</th>
                <th className="py-3 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.fuelRequests.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-sm text-slate-500"
                  >
                    No confirmed fuel purchases found.
                  </td>
                </tr>
              ) : (
                result.fuelRequests.map((request, idx) => {
                  const rowNum = (result.page - 1) * result.pageSize + idx + 1;
                  const purchaseDate = getPurchaseDate({
                    purchaseActionAt: request.purchaseActionAt,
                    updatedAt: request.updatedAt,
                    status: request.status,
                  });
                  return (
                    <tr key={request.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 text-slate-500">{rowNum}</td>
                      <td className="px-3 py-3 font-semibold text-slate-900">
                        {request.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {request.driverName || request.requestedByName || "—"}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {request.vehicleRegistration || "—"}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {request.fuelType}
                      </td>
                      <td className="px-3 py-3 text-right font-medium text-slate-900">
                        {Number(request.estimatedLiters).toLocaleString("en-US", {
                          maximumFractionDigits: 3,
                        })}{" "}
                        {fuelUnit(request.fuelType)}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-700">
                        {formatCurrencyAmount(request.estimatedTotalCost)}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {formatDate(purchaseDate)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Link
                          href={`/transport/fuel/requests/${request.id}`}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          View Details
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {result.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Showing page {result.page} of {result.totalPages} ({result.total} total)
            </p>
            <div className="flex gap-1">
              {result.page > 1 && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(result.page - 1) }).toString()}`}
                  className="rounded-lg border px-3 py-2 text-sm"
                >
                  Prev
                </Link>
              )}
              {result.page < result.totalPages && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(result.page + 1) }).toString()}`}
                  className="rounded-lg border px-3 py-2 text-sm"
                >
                  Next
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
