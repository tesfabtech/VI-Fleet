import Link from "next/link";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const statusValues = ["SUBMITTED", "VERIFIED", "RETURNED", "REJECTED"] as const;
const verificationValues = ["PENDING", "VERIFIED", "RETURNED"] as const;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

function formatCurrencyAmount(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function reportStatusStyles(status: string): string {
  switch (status) {
    case "SUBMITTED": return "bg-amber-100 text-amber-800 border-amber-200";
    case "VERIFIED": return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "RETURNED": return "bg-orange-100 text-orange-800 border-orange-200";
    case "REJECTED": return "bg-red-100 text-red-800 border-red-200";
    default: return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export default async function MaintenanceCostReportsPage({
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
        <h1 className="text-2xl font-bold text-slate-950">Maintenance Cost Reports</h1>
        <p className="text-sm text-slate-600">
          Organization context is required to view cost reports.
        </p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  const pageInput = Number(value(params.page) || "1");
  const page = Number.isSafeInteger(pageInput) ? Math.max(1, Math.min(pageInput, 100000)) : 1;

  const search = value(params.search).trim().slice(0, 100);
  const vehicleIdInput = value(params.vehicleId).trim();
  const statusInput = value(params.status).toUpperCase();
  const verificationInput = value(params.verificationStatus).toUpperCase();
  const submittedByIdInput = value(params.submittedById).trim();
  const fromInput = value(params.from).trim();
  const toInput = value(params.to).trim();

  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (fromInput) {
    fromDate = new Date(fromInput);
    if (isNaN(fromDate.getTime())) fromDate = undefined;
  }
  if (toInput) {
    toDate = new Date(toInput);
    if (isNaN(toDate.getTime())) toDate = undefined;
  }

  const filters: Record<string, string> = {};
  if (search) filters.search = search;
  if (isValidUuid(vehicleIdInput)) filters.vehicleId = vehicleIdInput;
  if (statusValues.includes(statusInput as any)) filters.status = statusInput;
  if (verificationValues.includes(verificationInput as any)) filters.verificationStatus = verificationInput;
  if (isValidUuid(submittedByIdInput)) filters.submittedById = submittedByIdInput;
  if (fromDate) filters.from = fromDate.toISOString();
  if (toDate) filters.to = toDate.toISOString();

  const queryString = new URLSearchParams(filters).toString();

  let reports: any = { reports: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  let fetchError: string | null = null;

  try {
    const hasViewPermission = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, { organizationId });
    if (hasViewPermission) {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports?${queryString}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        reports = await res.json();
      } else {
        const err = await res.json().catch(() => ({}));
        fetchError = err.error || `Failed to load cost reports (${res.status}).`;
      }
    } else {
      fetchError = "You do not have permission to view cost reports.";
    }
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Failed to load cost reports.";
  }

  const filterValues = {
    search,
    vehicleId: filters.vehicleId ?? "",
    status: filters.status ?? "",
    verificationStatus: filters.verificationStatus ?? "",
    submittedById: filters.submittedById ?? "",
    from: fromInput,
    to: toInput,
  };

  const canCreate = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_CREATE, { organizationId });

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
          <h1 className="mt-2 text-2xl font-bold text-slate-950">Maintenance Cost Reports</h1>
          <p className="mt-1 text-sm text-slate-600">
            Record and verify actual maintenance costs. Compares actual vs estimated values.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canCreate && (
            <Link
              href="/transport/maintenance/cost-reports/new"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Submit Report
            </Link>
          )}
        </div>
      </header>

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{fetchError}</p>
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Pending Verification
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-950">
            {reports.reports.filter((r: any) => r.status === "SUBMITTED").length}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
            Verified
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-950">
            {reports.reports.filter((r: any) => r.status === "VERIFIED").length}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
            Rejected / Returned
          </p>
          <p className="mt-1 text-2xl font-bold text-red-950">
            {reports.reports.filter((r: any) => r.status === "REJECTED" || r.status === "RETURNED").length}
          </p>
        </div>
      </section>

      {/* Filters */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <form className="grid grid-cols-1 gap-4 sm:grid-cols-4 lg:grid-cols-6" action={""} method="get">
          <div className="col-span-1 sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Search</label>
            <input
              name="search"
              defaultValue={filterValues.search}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Vehicle</label>
            <input
              name="vehicleId"
              defaultValue={filterValues.vehicleId}
              placeholder="Vehicle UUID"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
            <select
              name="status"
              defaultValue={filterValues.status}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All</option>
              {statusValues.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Verification</label>
            <select
              name="verificationStatus"
              defaultValue={filterValues.verificationStatus}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All</option>
              {verificationValues.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">From</label>
            <input
              name="from"
              type="date"
              defaultValue={filterValues.from}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">To</label>
            <input
              name="to"
              type="date"
              defaultValue={filterValues.to}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="col-span-1 sm:col-span-2 flex items-end">
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Apply Filters
            </button>
          </div>
        </form>
      </section>

      {/* Cost Reports Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-4">Vehicle</th>
                <th className="px-3 py-3">Service Provider</th>
                <th className="px-3 py-3 text-right">Actual Cost</th>
                <th className="px-3 py-3 text-right">Estimated Cost</th>
                <th className="px-3 py-3 text-right">Cost Variance</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-3 py-3 text-center">Service Date</th>
                <th className="py-3 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.reports.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No maintenance cost reports found.
                    {canCreate && (
                      <p className="mt-2 text-sm">
                        <Link
                          href="/transport/maintenance/cost-reports/new"
                          className="text-blue-700 hover:underline font-medium"
                        >
                          Submit your first cost report
                        </Link>
                      </p>
                    )}
                  </td>
                </tr>
              ) : (
                reports.reports.map((r: any) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <Link
                        href={`/transport/vehicles/${r.vehicleId}`}
                        className="font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {r.vehicleRegistration || "—"}
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {r.serviceProvider || "—"}
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-slate-900">
                      {formatCurrencyAmount(r.actualCost)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">
                      {formatCurrencyAmount(r.estimatedCost)}
                    </td>
                    <td className="px-3 py-3 text-right text-sm">
                      {r.costVariance !== null
                        ? (Number(r.costVariance) >= 0 ? "+" : "") + formatCurrencyAmount(r.costVariance)
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${reportStatusStyles(r.status)}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {formatDate(r.serviceDate)}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <Link
                        href={`/transport/maintenance/cost-reports/${r.id}`}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {reports.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Showing {reports.page} of {reports.totalPages} pages ({reports.total} total)
            </p>
            <div className="flex gap-1">
              {reports.page > 1 && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(reports.page - 1) }).toString()}`}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Prev
                </Link>
              )}
              {reports.page < reports.totalPages && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(reports.page + 1) }).toString()}`}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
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
