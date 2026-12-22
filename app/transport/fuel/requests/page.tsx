import Link from "next/link";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import FuelRequestsAutoRefresh from "./auto-refresh";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  getFuelRequests,
  getFuelRequestSummary,
} from "@/lib/fuel/request-service";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// ─── Status values accepted by the filter ────────────────────────────────────
const statusValues = [
  "PENDING",
  "APPROVED",
  "PURCHASED",
  "REJECTED",
  "FULFILLED",
  "CANCELLED",
] as const;

const fuelTypeValues = ["PETROL", "DIESEL", "ELECTRICITY"] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(v: string | undefined): v is string {
  return Boolean(
    v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
  );
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date as string);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function formatAmount(amount: number | string | { toString(): string } | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  const n = Number(amount.toString());
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fuelUnit(fuelType: string): string {
  return fuelType?.toUpperCase() === "ELECTRICITY" ? "kWh" : "L";
}

// ─── Status badge ─────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PENDING:   "bg-amber-50 text-amber-700 border-amber-200 ring-amber-100",
    APPROVED:  "bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-100",
    PURCHASED: "bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-100",
    FULFILLED: "bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-100",
    REJECTED:  "bg-red-50 text-red-700 border-red-200 ring-red-100",
    CANCELLED: "bg-slate-100 text-slate-500 border-slate-200 ring-slate-100",
  };
  const label: Record<string, string> = {
    PENDING:   "Pending",
    APPROVED:  "Approved",
    PURCHASED: "Purchased",
    FULFILLED: "Purchased",
    REJECTED:  "Rejected",
    CANCELLED: "Cancelled",
  };
  const cls = styles[status] ?? "bg-slate-100 text-slate-500 border-slate-200";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}
    >
      {status === "PENDING" && (
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
      )}
      {(status === "APPROVED" || status === "PURCHASED" || status === "FULFILLED") && (
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
      )}
      {status === "REJECTED" && (
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-400" />
      )}
      {label[status] ?? status}
    </span>
  );
}

// ─── Row stripe by status ─────────────────────────────────────────────────────
function rowStripe(status: string): string {
  if (status === "PENDING")  return "border-l-2 border-l-amber-400";
  if (status === "APPROVED" || status === "PURCHASED" || status === "FULFILLED")
    return "border-l-2 border-l-emerald-500";
  if (status === "REJECTED") return "border-l-2 border-l-red-400";
  return "";
}

// ─── Action buttons per status ───────────────────────────────────────────────
function ActionButtons({
  id,
  status,
  canApprove,
  canReject,
}: {
  id: string;
  status: string;
  canApprove: boolean;
  canReject: boolean;
}) {
  const verifyHref = `/transport/fuel/requests/${id}`;
  const trackHref  = `/transport/fuel/requests/${id}`;   // same detail page shows history

  if (status === "PENDING") {
    return (
      <div className="flex items-center gap-2">
        {(canApprove || canReject) ? (
          <Link
            href={verifyHref}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#142B45] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1a3658] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B45]"
          >
            {/* clipboard-check icon */}
            <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M5.5 1.5h5a1 1 0 0 1 1 1v1h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1v-1a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
              <path d="M6 8.5l1.5 1.5L10 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Verify
          </Link>
        ) : (
          <Link
            href={verifyHref}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
          >
            View
          </Link>
        )}
        <Link
          href={trackHref}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
          title="Track request"
        >
          {/* location dot / track icon */}
          <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="6.5" r="2" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M8 2a4.5 4.5 0 0 1 4.5 4.5c0 3-4.5 7.5-4.5 7.5S3.5 9.5 3.5 6.5A4.5 4.5 0 0 1 8 2Z" stroke="currentColor" strokeWidth="1.3"/>
          </svg>
          Track
        </Link>
      </div>
    );
  }

  // APPROVED, PURCHASED, FULFILLED, REJECTED, CANCELLED
  return (
    <div className="flex items-center gap-2">
      <Link
        href={verifyHref}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
      >
        View
      </Link>
      <Link
        href={trackHref}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
        title="Track request"
      >
        <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="6.5" r="2" stroke="currentColor" strokeWidth="1.3"/>
          <path d="M8 2a4.5 4.5 0 0 1 4.5 4.5c0 3-4.5 7.5-4.5 7.5S3.5 9.5 3.5 6.5A4.5 4.5 0 0 1 8 2Z" stroke="currentColor" strokeWidth="1.3"/>
        </svg>
        Track
      </Link>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default async function FuelRequestsPage({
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
        <h1 className="text-2xl font-bold text-slate-950">Fuel Requests</h1>
        <p className="text-sm text-slate-600">Organization context is required.</p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  // ── Parse search params ────────────────────────────────────────────────────
  const pageInput = Number(value(params.page) || "1");
  const page = Number.isSafeInteger(pageInput)
    ? Math.max(1, Math.min(pageInput, 100_000))
    : 1;

  const search        = value(params.search).trim().slice(0, 100);
  const statusInput   = value(params.status).toUpperCase();
  const fuelTypeInput = value(params.fuelType).toUpperCase();
  const fromInput     = value(params.from).trim();
  const toInput       = value(params.to).trim();

  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (fromInput) {
    const d = new Date(fromInput);
    if (!isNaN(d.getTime())) fromDate = d;
  }
  if (toInput) {
    const d = new Date(toInput);
    if (!isNaN(d.getTime())) toDate = d;
  }

  const filterValues = {
    search,
    status:   statusValues.includes(statusInput as (typeof statusValues)[number]) ? statusInput : "",
    fuelType: fuelTypeValues.includes(fuelTypeInput as (typeof fuelTypeValues)[number]) ? fuelTypeInput : "",
    from: fromInput,
    to:   toInput,
  };

  // ── Fetch ──────────────────────────────────────────────────────────────────
  type FuelRequestsResult = Awaited<ReturnType<typeof getFuelRequests>>;
  let fuelRequests: FuelRequestsResult = {
    fuelRequests: [],
    total: 0,
    page: 1,
    pageSize: 20,
    totalPages: 0,
  };
  let summaryCounts = {
    total: 0,
    pendingApproval: 0,
    approved: 0,
    purchased: 0,
    rejected: 0,
    awaitingCompletion: 0,
    completed: 0,
  };
  let fetchError: string | null = null;

  const hasViewPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW, { organizationId });

  if (hasViewPermission) {
    try {
      [fuelRequests, summaryCounts] = await Promise.all([
        getFuelRequests(organizationId, page, 20, {
          search:    search || undefined,
          status:    statusValues.includes(statusInput as (typeof statusValues)[number])
            ? (statusInput as (typeof statusValues)[number])
            : undefined,
          fuelType:  fuelTypeValues.includes(fuelTypeInput as (typeof fuelTypeValues)[number])
            ? fuelTypeInput
            : undefined,
          from: fromDate,
          to:   toDate,
        }),
        getFuelRequestSummary(organizationId),
      ]);
    } catch (err) {
      fetchError = err instanceof Error ? err.message : "Failed to load fuel requests.";
    }
  } else {
    fetchError = "You do not have permission to view fuel requests.";
  }

  const requests = fuelRequests.fuelRequests;

  const canCreate  = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_CREATE,  { organizationId });
  const canApprove = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_APPROVE, { organizationId });
  const canReject  = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_REJECT,  { organizationId });

  return (
    <main className="space-y-5 p-4 sm:space-y-6 sm:p-6">
      <FuelRequestsAutoRefresh />

      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/transport"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Transport Overview
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-950">Fuel Requests</h1>
          <p className="mt-1 text-sm text-slate-500">
            Review, approve, and track fuel requests for your fleet.
          </p>
        </div>
        {canCreate && (
          <Link
            href="/transport/fuel/requests/new"
            className="inline-flex items-center gap-2 rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1a3658]"
          >
            <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
            </svg>
            New Request
          </Link>
        )}
      </header>

      {/* ── Toast feedback ───────────────────────────────────────────────────── */}
      {value(params.success) === "approved" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <svg className="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Fuel request approved.
        </div>
      )}
      {value(params.success) === "rejected" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <svg className="h-4 w-4 shrink-0 text-amber-500" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M8 5v3.5M8 10.5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          Fuel request rejected.
        </div>
      )}
      {value(params.success) === "created" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <svg className="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Fuel request created.
        </div>
      )}

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{fetchError}</p>
        </div>
      )}

      {/* ── Summary cards ────────────────────────────────────────────────────── */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Link
          href="/transport/fuel/requests"
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-slate-300 hover:shadow-sm transition-shadow"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">{summaryCounts.total}</p>
        </Link>
        <Link
          href="/transport/fuel/requests?status=PENDING"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 hover:border-amber-300 hover:shadow-sm transition-shadow"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">Pending</p>
          <p className="mt-1 text-2xl font-bold text-amber-950">{summaryCounts.pendingApproval}</p>
        </Link>
        <Link
          href="/transport/fuel/requests?status=APPROVED"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 hover:border-emerald-300 hover:shadow-sm transition-shadow"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Approved</p>
          <p className="mt-1 text-2xl font-bold text-emerald-950">{summaryCounts.approved}</p>
        </Link>
        <Link
          href="/transport/fuel/requests?status=PURCHASED"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 hover:border-emerald-300 hover:shadow-sm transition-shadow"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Purchased</p>
          <p className="mt-1 text-2xl font-bold text-emerald-950">{summaryCounts.purchased}</p>
        </Link>
        <Link
          href="/transport/fuel/requests?status=REJECTED"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 hover:border-red-300 hover:shadow-sm transition-shadow"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-red-700">Rejected</p>
          <p className="mt-1 text-2xl font-bold text-red-950">{summaryCounts.rejected}</p>
        </Link>
      </section>

      {/* ── Filters ──────────────────────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
        <form
          className="flex flex-wrap items-end gap-3"
          method="get"
          action=""
        >
          {/* Search */}
          <div className="min-w-0 flex-1 basis-48">
            <label className="mb-1 block text-xs font-medium text-slate-600">Search</label>
            <input
              name="search"
              defaultValue={filterValues.search}
              placeholder="Driver, vehicle, or purpose…"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          {/* Status */}
          <div className="basis-36">
            <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
            <select
              name="status"
              defaultValue={filterValues.status}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="PURCHASED">Purchased</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
          {/* Fuel type */}
          <div className="basis-32">
            <label className="mb-1 block text-xs font-medium text-slate-600">Fuel Type</label>
            <select
              name="fuelType"
              defaultValue={filterValues.fuelType}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All types</option>
              <option value="PETROL">Petrol</option>
              <option value="DIESEL">Diesel</option>
              <option value="ELECTRICITY">Electricity</option>
            </select>
          </div>
          {/* Date range */}
          <div className="basis-36">
            <label className="mb-1 block text-xs font-medium text-slate-600">From</label>
            <input
              name="from"
              type="date"
              defaultValue={filterValues.from}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="basis-36">
            <label className="mb-1 block text-xs font-medium text-slate-600">To</label>
            <input
              name="to"
              type="date"
              defaultValue={filterValues.to}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          {/* Buttons */}
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]"
            >
              Apply
            </button>
            <Link
              href="/transport/fuel/requests"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Clear
            </Link>
          </div>
        </form>
      </section>

      {/* ── Table ────────────────────────────────────────────────────────────── */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">

            {/* Head */}
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th scope="col" className="py-3 pl-5 pr-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500 w-28">
                  Request
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Driver / Vehicle
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Fuel Details
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500 w-28">
                  Requested Date
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500 w-28">
                  Status
                </th>
                <th scope="col" className="py-3 pl-3 pr-5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 text-right w-40">
                  Actions
                </th>
              </tr>
            </thead>

            {/* Body */}
            <tbody className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <p className="text-sm text-slate-500">No fuel requests found.</p>
                    {canCreate && (
                      <Link
                        href="/transport/fuel/requests/new"
                        className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline"
                      >
                        Create the first fuel request →
                      </Link>
                    )}
                  </td>
                </tr>
              ) : (
                requests.map((r) => {
                  const unit = fuelUnit(r.fuelType);
                  const qty  = r.estimatedLiters !== null
                    ? Number(r.estimatedLiters).toLocaleString("en-US", { maximumFractionDigits: 3 })
                    : "—";

                  return (
                    <tr
                      key={r.id}
                      className={`group transition-colors hover:bg-slate-50/60 ${rowStripe(r.status)}`}
                    >
                      {/* Request */}
                      <td className="py-3.5 pl-5 pr-3">
                        <Link
                          href={`/transport/fuel/requests/${r.id}`}
                          className="font-mono text-xs font-bold text-slate-900 hover:text-blue-700"
                        >
                          {r.id.slice(0, 8).toUpperCase()}
                        </Link>
                        <p className="mt-0.5 text-[10px] uppercase tracking-wide text-slate-400">
                          {r.requestType === "TRIP_BASED" ? "Trip-based" : "Daily ops"}
                        </p>
                      </td>

                      {/* Driver / Vehicle */}
                      <td className="px-3 py-3.5">
                        <p className="font-medium text-slate-900 leading-tight">
                          {r.driverName || r.requestedByName || "—"}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {r.vehicleRegistration || "—"}
                          {(r.vehicleMake || r.vehicleModel) && (
                            <span className="text-slate-400">
                              {" · "}
                              {[r.vehicleMake, r.vehicleModel].filter(Boolean).join(" ")}
                            </span>
                          )}
                        </p>
                        {r.tripRoute && (
                          <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-slate-400" title={r.tripRoute}>
                            {r.tripRoute}
                          </p>
                        )}
                      </td>

                      {/* Fuel Details */}
                      <td className="px-3 py-3.5">
                        <p className="font-medium text-slate-900 leading-tight">
                          {r.fuelType} · {qty} {unit}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Est. {formatAmount(r.estimatedTotalCost)} ETB
                        </p>
                      </td>

                      {/* Requested Date */}
                      <td className="px-3 py-3.5 text-sm text-slate-600 tabular-nums">
                        {formatDate(r.requestedDate)}
                      </td>

                      {/* Status */}
                      <td className="px-3 py-3.5">
                        <StatusBadge status={r.status} />
                        {r.status === "REJECTED" && r.rejectionReason && (
                          <p
                            className="mt-1 max-w-[140px] truncate text-[10px] text-red-500"
                            title={r.rejectionReason}
                          >
                            {r.rejectionReason}
                          </p>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <ActionButtons
                          id={r.id}
                          status={r.status}
                          canApprove={canApprove}
                          canReject={canReject}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {fuelRequests.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
            <p className="text-xs text-slate-500">
              Page {fuelRequests.page} of {fuelRequests.totalPages} · {fuelRequests.total} requests
            </p>
            <div className="flex gap-1.5">
              {fuelRequests.page > 1 && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(fuelRequests.page - 1) }).toString()}`}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  ← Prev
                </Link>
              )}
              {fuelRequests.page < fuelRequests.totalPages && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(fuelRequests.page + 1) }).toString()}`}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Next →
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
