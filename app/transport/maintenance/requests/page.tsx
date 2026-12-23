import Link from "next/link";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getEligiblePreventiveVehicleCount } from "@/lib/maintenance/schedule-service";
import { getActivePreventiveSchedulesPage } from "@/lib/maintenance/queries";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// ─── Constants ────────────────────────────────────────────────────────────────

const REQUEST_STATUS_VALUES  = ["PENDING", "APPROVED", "REJECTED", "COMPLETED", "CANCELLED"] as const;
const SCHEDULE_STATUS_VALUES = ["UPCOMING", "DUE", "OVERDUE", "COMPLETED", "VERIFIED"] as const;
const TAB_VALUES             = ["preventive", "corrective"] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sp(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(v: string | undefined): v is string {
  return Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date as string);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function formatDecimal(v: { toString(): string } | null | undefined): string {
  return v ? v.toString() : "—";
}

function cls(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

// ─── Status styling ───────────────────────────────────────────────────────────

function requestStatusCls(status: string): string {
  switch (status) {
    case "PENDING":   return "border-amber-200 bg-amber-100 text-amber-800";
    case "APPROVED":  return "border-blue-200 bg-blue-100 text-blue-800";
    case "REJECTED":  return "border-red-200 bg-red-100 text-red-800";
    case "COMPLETED": return "border-emerald-200 bg-emerald-100 text-emerald-800";
    case "CANCELLED": return "border-slate-200 bg-slate-100 text-slate-700";
    default:          return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function scheduleStatusCls(status: string): string {
  switch (status) {
    case "UPCOMING":  return "border-amber-200 bg-amber-50 text-amber-800";
    case "DUE":       return "border-orange-200 bg-orange-50 text-orange-800";
    case "OVERDUE":   return "border-red-200 bg-red-50 text-red-700";
    case "COMPLETED": return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "VERIFIED":  return "border-slate-200 bg-slate-100 text-slate-600";
    default:          return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function cap(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function MaintenanceRequestsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-950">Authentication Required</h1>
          <p className="mt-2 text-sm text-slate-600">Please sign in to access maintenance requests.</p>
          <Link href="/login" className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
            Go to Login
          </Link>
        </div>
      </main>
    );
  }

  const [params] = await Promise.all([searchParams]);

  if (!context.organizationId) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">Maintenance Requests</h1>
        <p className="text-sm text-slate-600">Organization context is required.</p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  // ── Permissions ─────────────────────────────────────────────────────────────
  const canCreate  = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE,  { organizationId });
  const canApprove = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, { organizationId });
  const canReject  = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_REJECT,  { organizationId });
  const canView    = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_VIEW,             { organizationId });
  const canVerify  = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, { organizationId });
  // "Complete" on a scheduled preventive = ability to report completion = MAINTENANCE_REQUEST_APPROVE
  const canComplete = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, { organizationId });

  // ── Active tab ───────────────────────────────────────────────────────────────
  const tabRaw = sp(params.tab).toLowerCase();
  const tab    = TAB_VALUES.includes(tabRaw as (typeof TAB_VALUES)[number])
    ? (tabRaw as "preventive" | "corrective")
    : "preventive";

  // ── Pagination ───────────────────────────────────────────────────────────────
  const pageRaw = Number(sp(params.page) || "1");
  const page    = Number.isSafeInteger(pageRaw) ? Math.max(1, Math.min(pageRaw, 100_000)) : 1;

  // ── Shared search params ─────────────────────────────────────────────────────
  const search = sp(params.search).trim().slice(0, 100);
  const fromIn = sp(params.from).trim();
  const toIn   = sp(params.to).trim();
  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (fromIn) { const d = new Date(fromIn); if (!isNaN(d.getTime())) fromDate = d; }
  if (toIn)   { const d = new Date(toIn);   if (!isNaN(d.getTime())) toDate   = d; }

  // ── Preventive-specific params ───────────────────────────────────────────────
  const vehicleIdIn      = sp(params.vehicleId).trim();
  const schedSvcStatusIn = sp(params.scheduleStatus).toUpperCase();

  // ── Corrective-specific params ───────────────────────────────────────────────
  const corrVehicleIn = sp(params.corrVehicle).trim();
  const corrStatusIn  = sp(params.corrStatus).toUpperCase();

  // ── Build request API query filters (corrective tab only) ────────────────────
  const reqFilters: Record<string, string> = {
    maintenanceType: "CORRECTIVE",
  };

  let requests: any = { requests: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  let reqError: string | null = null;

  if (tab === "corrective") {
    // Build corrective request filters
    if (search)                                                           reqFilters.search    = search;
    if (isValidUuid(corrVehicleIn))                                       reqFilters.vehicleId = corrVehicleIn;
    // Corrective: when a specific filter is active, pass it; otherwise
    // exclude VERIFIED records so they don't pollute the active table.
    if (REQUEST_STATUS_VALUES.includes(corrStatusIn as any)) {
      reqFilters.status = corrStatusIn;
    }
    if (fromDate) reqFilters.from = fromDate.toISOString();
    if (toDate)   reqFilters.to   = toDate.toISOString();

    const reqQS = new URLSearchParams({ page: String(page), ...reqFilters }).toString();

    // Fetch corrective requests
    if (canView) {
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests?${reqQS}`,
          { cache: "no-store" },
        );
        if (res.ok) {
          requests = await res.json();
        } else {
          const err = await res.json().catch(() => ({}));
          const errorMsg = err.error || `Failed to load requests (${res.status}).`;
          // Don't show authentication errors since page-level auth already handles this
          if (!/authentication|unauthorized|sign in/i.test(errorMsg)) {
            reqError = errorMsg;
          }
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Failed to load requests.";
        // Don't show authentication errors since page-level auth already handles this
        if (!/authentication|unauthorized|sign in/i.test(errorMsg)) {
          reqError = errorMsg;
        }
      }
    } else {
      reqError = "You do not have permission to view maintenance requests.";
    }

    // Client-side filtering: exclude REJECTED and CANCELLED unless explicitly filtered
    if (!corrStatusIn) {
      requests.requests = (requests.requests as any[]).filter(
        (r) => r.status !== "REJECTED" && r.status !== "CANCELLED",
      );
    }
  }

  // ── Fetch scheduled preventive maintenance (preventive tab only) ─────────────
  let schedResult: any = { schedules: [], total: 0, page: 1, pageCount: 0 };
  let schedError: string | null = null;
  let eligibleCount = 0;

  if (tab === "preventive") {
    const [schedRes, eligRes] = await Promise.all([
      canView
        ? getActivePreventiveSchedulesPage(organizationId, page, {
            search:        search || undefined,
            vehicleId:     isValidUuid(vehicleIdIn) ? vehicleIdIn : undefined,
            serviceStatus: SCHEDULE_STATUS_VALUES.includes(schedSvcStatusIn as any) ? schedSvcStatusIn : undefined,
            from:          fromDate,
            to:            toDate,
          }).catch((e) => {
            schedError = e instanceof Error ? e.message : "Failed to load schedules.";
            return { schedules: [], total: 0, page: 1, pageCount: 0, vehicles: [] };
          })
        : Promise.resolve({ schedules: [], total: 0, page: 1, pageCount: 0, vehicles: [] }),
      getEligiblePreventiveVehicleCount(organizationId).catch(() => 0),
    ]);
    schedResult   = schedRes;
    eligibleCount = eligRes;
  }

  // ── URL helpers ──────────────────────────────────────────────────────────────
  function tabLink(t: string) {
    return `/transport/maintenance/requests?tab=${t}`;
  }

  function pageLink(p: number) {
    const qs = new URLSearchParams({ tab, page: String(p) });
    if (search) qs.set("search", search);
    if (fromIn) qs.set("from", fromIn);
    if (toIn)   qs.set("to",   toIn);
    if (tab === "preventive") {
      if (isValidUuid(vehicleIdIn))   qs.set("vehicleId",       vehicleIdIn);
      if (schedSvcStatusIn)           qs.set("scheduleStatus",  schedSvcStatusIn);
    } else {
      if (isValidUuid(corrVehicleIn)) qs.set("corrVehicle", corrVehicleIn);
      if (corrStatusIn)               qs.set("corrStatus",  corrStatusIn);
    }
    return `/transport/maintenance/requests?${qs.toString()}`;
  }

  return (
    <main className="space-y-5 p-4 sm:space-y-6 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      {/* ── Page header ────────────────────────────────────────────────────── */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link href="/transport" className="text-sm font-semibold text-blue-700 hover:underline">
            ← Back to Transport Overview
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-950">Maintenance Requests</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && tab === "corrective" && (
            <Link
              href="/transport/maintenance/requests/new?maintenanceType=CORRECTIVE"
              className="rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]"
            >
              New Corrective Request
            </Link>
          )}
          {tab === "preventive" && eligibleCount > 0 && (
            <Link
              href="/transport/maintenance/schedule/eligible"
              className="group relative inline-flex items-center gap-3 rounded-xl border-2 border-blue-600 bg-gradient-to-br from-blue-600 to-blue-700 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/30 transition-all duration-200 hover:scale-105 hover:shadow-xl hover:shadow-blue-600/40 focus:outline-none focus:ring-4 focus:ring-blue-500/50"
            >
              <span className="relative flex items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-20"></span>
                <span className="relative inline-flex items-center justify-center rounded-full bg-white px-3 py-1.5 text-base font-black text-blue-700 shadow-inner min-w-[32px]">
                  {eligibleCount}
                </span>
              </span>
              <span className="flex flex-col items-start">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-100">Ready to Schedule</span>
                <span className="text-sm font-bold leading-tight">
                  {eligibleCount === 1 ? '1 Vehicle' : `${eligibleCount} Vehicles`} Due for Service
                </span>
              </span>
              <svg className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </Link>
          )}
        </div>
      </header>

      {/* ── Maintenance category toggle ────────────────────────────────────── */}
      <div role="tablist" aria-label="Maintenance category" className="flex gap-2">

        {/* Preventive tab */}
        <Link
          href={tabLink("preventive")}
          role="tab"
          aria-selected={tab === "preventive"}
          className={cls(
            "relative flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3",
            "text-sm font-semibold transition-colors",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B45]",
            tab === "preventive"
              ? "border-[#142B45] bg-[#142B45] text-white shadow-sm"
              : "border-slate-300 bg-white text-slate-600 hover:border-[#142B45] hover:text-[#142B45]",
          )}
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.9 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
          </svg>
          Preventive Maintenance
          {tab === "preventive" && (
            <span className="absolute bottom-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-white/60" />
          )}
        </Link>

        {/* Corrective tab */}
        <Link
          href={tabLink("corrective")}
          role="tab"
          aria-selected={tab === "corrective"}
          className={cls(
            "relative flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3",
            "text-sm font-semibold transition-colors",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B45]",
            tab === "corrective"
              ? "border-[#142B45] bg-[#142B45] text-white shadow-sm"
              : "border-slate-300 bg-white text-slate-600 hover:border-[#142B45] hover:text-[#142B45]",
          )}
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.3 4.2 3.1 17a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
            <path d="M12 9v4M12 17h.01" />
          </svg>
          Corrective Maintenance
          {tab === "corrective" && (
            <span className="absolute bottom-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-white/60" />
          )}
        </Link>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          PREVENTIVE TAB
      ══════════════════════════════════════════════════════════════════════ */}
      {tab === "preventive" && (
        <>
          {/* Preventive maintenance filters */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold text-slate-700">Filter Schedules</h2>
            <form className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" method="get" action="/transport/maintenance/requests">
              <input type="hidden" name="tab" value="preventive" />
              <div className="lg:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Search</label>
                <input name="search" defaultValue={search} placeholder="Vehicle, description…" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Service Condition</label>
                <select name="scheduleStatus" defaultValue={schedSvcStatusIn} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]">
                  <option value="">All</option>
                  {SCHEDULE_STATUS_VALUES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">From</label>
                <input name="from" type="date" defaultValue={fromIn} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">To</label>
                <input name="to" type="date" defaultValue={toIn} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
              </div>
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
                <button type="submit" className="rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]">Apply</button>
                <Link href={tabLink("preventive")} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Clear</Link>
              </div>
            </form>
          </section>

          {/* Scheduled Preventive Maintenance table */}
          {schedError && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{schedError}</div>}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-700">Scheduled Preventive Maintenance</h2>
              <Link href="/transport/maintenance/scheduled" className="text-xs font-semibold text-blue-700 hover:underline">View full page →</Link>
            </div>

            {schedError && <div className="px-5 py-4 text-sm text-red-700">{schedError}</div>}

            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50">
                  <tr>
                    <th className="py-3 pl-5 pr-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Schedule #</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vehicle</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Description</th>
                    <th className="px-3 py-3 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">Service Date</th>
                    <th className="px-3 py-3 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">Remaining KM</th>
                    <th className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</th>
                    <th className="py-3 pl-3 pr-5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schedResult.schedules.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-sm text-slate-500">
                        No active preventive maintenance schedules.
                        {canCreate && (
                          <p className="mt-2">
                            <Link href="/transport/maintenance/schedule/eligible" className="font-medium text-blue-700 hover:underline">
                              Schedule eligible vehicles
                            </Link>
                          </p>
                        )}
                      </td>
                    </tr>
                  ) : (
                    (schedResult.schedules as any[]).map((s) => (
                      <tr key={s.id} className="transition-colors hover:bg-slate-50/60">
                        <td className="py-3.5 pl-5 pr-3 font-mono text-xs font-semibold text-slate-700">{s.id.slice(0, 8).toUpperCase()}</td>
                        <td className="px-3 py-3.5">
                          <p className="font-medium text-slate-900">{s.vehicle?.registrationNumber || "—"}</p>
                          {(s.vehicle?.make || s.vehicle?.model) && (
                            <p className="mt-0.5 text-[11px] text-slate-400">{[s.vehicle.make, s.vehicle.model].filter(Boolean).join(" ")}</p>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <p className="max-w-[180px] truncate text-sm text-slate-700" title={s.title}>{s.title || "—"}</p>
                        </td>
                        <td className="px-3 py-3.5 text-right text-sm tabular-nums text-slate-600">{formatDate(s.nextServiceDate)}</td>
                        <td className="px-3 py-3.5 text-right text-sm tabular-nums text-slate-600">
                          {s.vehicle?.remainingMileage != null ? `${formatDecimal(s.vehicle.remainingMileage)} km` : "—"}
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${scheduleStatusCls(s.serviceStatus || "SCHEDULED")}`}>
                            {s.serviceStatus ? cap(s.serviceStatus) : "Scheduled"}
                          </span>
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right">
                          <ScheduleActions schedule={s} canComplete={canComplete} canVerify={canVerify} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {schedResult.pageCount > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
                <p className="text-xs text-slate-500">Page {schedResult.page} of {schedResult.pageCount} · {schedResult.total} total</p>
                <div className="flex gap-1.5">
                  {schedResult.page > 1 && <Link href={pageLink(schedResult.page - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">← Prev</Link>}
                  {schedResult.page < schedResult.pageCount && <Link href={pageLink(schedResult.page + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">Next →</Link>}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          CORRECTIVE TAB
      ══════════════════════════════════════════════════════════════════════ */}
      {tab === "corrective" && (
        <>
          {/* Quick-filter buttons
              ─────────────────────────────────────────────────────────────────
              • All Corrective Maintenance  → no corrStatus filter (shows all active)
              • Need Approval               → corrStatus=PENDING
              • Uncompleted                 → corrStatus=APPROVED
          */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Corrective maintenance filter">
            {(
              [
                { label: "All Corrective Maintenance", value: "",         title: "All active corrective requests (excludes verified)" },
                { label: "Need Approval",              value: "PENDING",  title: "Requests waiting for Transport Manager approval" },
                { label: "Uncompleted",                value: "APPROVED", title: "Approved requests where actual maintenance has not been submitted" },
              ] as const
            ).map(({ label, value, title }) => {
              const isActive = corrStatusIn === value;
              const href = (() => {
                const qs = new URLSearchParams({ tab: "corrective" });
                if (value) qs.set("corrStatus", value);
                if (search) qs.set("search", search);
                if (fromIn) qs.set("from", fromIn);
                if (toIn)   qs.set("to",   toIn);
                return `/transport/maintenance/requests?${qs.toString()}`;
              })();
              return (
                <Link
                  key={label}
                  href={href}
                  title={title}
                  aria-pressed={isActive}
                  className={cls(
                    "inline-flex items-center rounded-lg border px-4 py-2 text-sm font-semibold transition-colors",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B45]",
                    isActive
                      ? "border-[#142B45] bg-[#142B45] text-white shadow-sm"
                      : "border-slate-300 bg-white text-slate-600 hover:border-[#142B45] hover:text-[#142B45]",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </div>

          {/* Search & date filter */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <form className="flex flex-wrap gap-3" method="get" action="/transport/maintenance/requests">
              <input type="hidden" name="tab" value="corrective" />
              {corrStatusIn && <input type="hidden" name="corrStatus" value={corrStatusIn} />}
              <input
                name="search"
                defaultValue={search}
                placeholder="Vehicle, problem description…"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
              />
              <input name="from" type="date" defaultValue={fromIn} title="From date" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
              <input name="to"   type="date" defaultValue={toIn}   title="To date"   className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
              <button type="submit" className="rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]">Search</button>
              {(search || fromIn || toIn) && (
                <Link
                  href={(() => {
                    const qs = new URLSearchParams({ tab: "corrective" });
                    if (corrStatusIn) qs.set("corrStatus", corrStatusIn);
                    return `/transport/maintenance/requests?${qs.toString()}`;
                  })()}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </Link>
              )}
            </form>
          </section>

          {/* Corrective requests table */}
          {reqError && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{reqError}</div>}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-700">Corrective Maintenance Requests</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50">
                  <tr>
                    <th className="py-3 pl-5 pr-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Request ID</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vehicle</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Problem</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Priority</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Requested</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Requested By</th>
                    <th className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</th>
                    <th className="py-3 pl-3 pr-5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.requests.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-sm text-slate-500">
                        No corrective maintenance requests found.
                        {canCreate && (
                          <p className="mt-2">
                            <Link href="/transport/maintenance/requests/new?maintenanceType=CORRECTIVE" className="font-medium text-blue-700 hover:underline">
                              Create the first corrective request
                            </Link>
                          </p>
                        )}
                      </td>
                    </tr>
                  ) : (
                    (requests.requests as any[]).map((r) => (
                      <tr key={r.id} className="transition-colors hover:bg-slate-50/60">
                        <td className="py-3.5 pl-5 pr-3 font-mono text-xs font-semibold text-slate-700">{r.id.slice(0, 8).toUpperCase()}</td>
                        <td className="px-3 py-3.5">
                          <p className="font-medium text-slate-900">{r.vehicleRegistration || "—"}</p>
                          {(r.vehicleMake || r.vehicleModel) && (
                            <p className="mt-0.5 text-[11px] text-slate-400">{[r.vehicleMake, r.vehicleModel].filter(Boolean).join(" ")}</p>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <p className="max-w-[200px] truncate text-sm text-slate-700" title={r.title}>{r.title || "—"}</p>
                          {r.issueCategory && (
                            <p className="mt-0.5 text-[11px] text-slate-400">{r.issueCategory}</p>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <UrgencyBadge urgency={r.urgency || "MEDIUM"} />
                        </td>
                        <td className="px-3 py-3.5 text-sm tabular-nums text-slate-600">{formatDate(r.requestedDate)}</td>
                        <td className="px-3 py-3.5 text-sm text-slate-600">{r.requestedByName || "—"}</td>
                        <td className="px-3 py-3.5 text-center">
                          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${requestStatusCls(r.status)}`}>
                            {cap(r.status)}
                          </span>
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right">
                          <CorrectiveRequestActions
                            request={r}
                            canApprove={canApprove}
                            canReject={canReject}
                            canCancel={canCreate}
                            canVerify={canVerify}
                            canComplete={canComplete}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {requests.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
                <p className="text-xs text-slate-500">Page {requests.page} of {requests.totalPages} · {requests.total} total</p>
                <div className="flex gap-1.5">
                  {requests.page > 1 && <Link href={pageLink(requests.page - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">← Prev</Link>}
                  {requests.page < requests.totalPages && <Link href={pageLink(requests.page + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">Next →</Link>}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

// ─── Urgency badge ─────────────────────────────────────────────────────────────

function UrgencyBadge({ urgency }: { urgency: string }) {
  const map: Record<string, string> = {
    LOW:    "border-slate-200 bg-slate-50 text-slate-600",
    MEDIUM: "border-blue-200 bg-blue-50 text-blue-700",
    HIGH:   "border-orange-200 bg-orange-50 text-orange-700",
    URGENT: "border-red-200 bg-red-50 text-red-700",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${map[urgency] ?? "border-slate-200 bg-slate-50 text-slate-600"}`}>
      {urgency.toLowerCase()}
    </span>
  );
}

// ─── Scheduled preventive action cell ─────────────────────────────────────────

function ScheduleActions({
  schedule,
  canComplete,
  canVerify,
}: {
  schedule: any;
  canComplete: boolean;
  canVerify: boolean;
}) {
  const ss = schedule.serviceStatus ?? "";
  const isCompleted = ss === "COMPLETED";
  const isVerified  = ss === "VERIFIED";
  return (
    <div className="flex flex-col items-end gap-1">
      <Link href={`/transport/maintenance/schedules/${schedule.id}`} className="text-xs font-semibold text-blue-700 hover:underline">View</Link>
      {!isCompleted && !isVerified && canComplete && (
        <Link
          href={`/transport/maintenance/scheduled/complete?scheduleId=${schedule.id}&vehicleId=${schedule.vehicleId}`}
          className="text-xs font-semibold text-emerald-700 hover:underline"
        >
          Complete
        </Link>
      )}
      {isCompleted && !isVerified && canVerify && (
        <Link
          href={`/transport/maintenance/scheduled/verify?scheduleId=${schedule.id}`}
          className="text-xs font-semibold text-blue-700 hover:underline"
        >
          Verify
        </Link>
      )}
    </div>
  );
}

// ─── Corrective request action cell ───────────────────────────────────────────
//
// Lifecycle:
//   PENDING   → Verify (opens approve/reject on detail page), Track
//   APPROVED  → Complete (opens completion form on detail page), Track
//   COMPLETED → Verify (opens cost-report verify on detail page), Track
//   Other     → View only
//
// "Verify" is the same label for both the initial approval step and the final
// cost-report verification step, because both open the detail page which shows
// the appropriate actions based on status.

function CorrectiveRequestActions({
  request,
  canApprove,
  canReject,
  canCancel,
  canVerify,
  canComplete,
}: {
  request: any;
  canApprove: boolean;
  canReject: boolean;
  canCancel: boolean;
  canVerify: boolean;
  canComplete: boolean;
}) {
  const href       = `/transport/maintenance/requests/${request.id}`;
  const isPending  = request.status === "PENDING";
  const isApproved = request.status === "APPROVED";
  const isCompleted = request.status === "COMPLETED";

  if (isPending) {
    return (
      <div className="flex flex-col items-end gap-1">
        {/* "Verify" = open the detail page to review and approve/reject */}
        {canApprove && (
          <Link
            href={href}
            className="inline-flex items-center rounded-lg bg-[#142B45] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1a3658]"
          >
            Verify
          </Link>
        )}
        <Link href={href} className="text-[11px] font-semibold text-slate-500 hover:underline">Track</Link>
      </div>
    );
  }

  if (isApproved) {
    return (
      <div className="flex flex-col items-end gap-1">
        {canComplete && (
          <Link
            href={href}
            className="inline-flex items-center rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
          >
            Complete
          </Link>
        )}
        <Link href={href} className="text-[11px] font-semibold text-slate-500 hover:underline">Track</Link>
      </div>
    );
  }

  if (isCompleted) {
    return (
      <div className="flex flex-col items-end gap-1">
        {/* "Verify" = open the detail page to verify/return the cost report */}
        {canVerify && (
          <Link
            href={href}
            className="inline-flex items-center rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800"
          >
            Verify
          </Link>
        )}
        <Link href={href} className="text-[11px] font-semibold text-slate-500 hover:underline">Track</Link>
      </div>
    );
  }

  // REJECTED, CANCELLED, or other terminal states
  return (
    <div className="flex flex-col items-end gap-1">
      <Link href={href} className="text-[11px] font-semibold text-blue-700 hover:underline">View</Link>
    </div>
  );
}
