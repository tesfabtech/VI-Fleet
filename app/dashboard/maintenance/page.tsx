import Link from "next/link";
import { redirect } from "next/navigation";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import {
  getDriverMaintenanceSchedules,
  getDriverCorrectiveRequests,
  getDriverAssignedVehicles,
  type DriverScheduleStatus,
  type DriverCorrectiveStatus,
} from "@/lib/maintenance/queries";
import CorrectiveRequestPanel from "./corrective-request-panel";
import { DriverExecutionPanel } from "@/components/maintenance/driver-execution-panel";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function sp(
  params: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const v = params[key];
  return typeof v === "string" ? v : "";
}

function formatDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(d);
}

// ─── Status badges ────────────────────────────────────────────────────────────

function PreventiveBadge({ status }: { status: DriverScheduleStatus }) {
  const cfg: Record<DriverScheduleStatus, { label: string; cls: string }> = {
    SCHEDULED:  { label: "Scheduled",             cls: "border-blue-200 bg-blue-50 text-blue-700" },
    SUBMITTED:  { label: "Awaiting Verification", cls: "border-amber-200 bg-amber-50 text-amber-700" },
    RETURNED:   { label: "Returned",              cls: "border-orange-200 bg-orange-50 text-orange-700" },
    VERIFIED:   { label: "Verified",              cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    REJECTED:   { label: "Rejected",              cls: "border-red-200 bg-red-50 text-red-700" },
    COMPLETED:  { label: "Completed",             cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  };
  const { label, cls } = cfg[status] ?? { label: status, cls: "border-slate-200 bg-slate-50 text-slate-700" };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
      {label}
    </span>
  );
}

function CorrectiveBadge({ status }: { status: DriverCorrectiveStatus }) {
  const cfg: Record<DriverCorrectiveStatus, { label: string; cls: string }> = {
    PENDING:   { label: "Pending Approval",     cls: "border-amber-200 bg-amber-50 text-amber-700" },
    APPROVED:  { label: "Approved",             cls: "border-blue-200 bg-blue-50 text-blue-700" },
    COMPLETED: { label: "Awaiting Verification",cls: "border-purple-200 bg-purple-50 text-purple-700" },
    VERIFIED:  { label: "Verified",             cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    REJECTED:  { label: "Rejected",             cls: "border-red-200 bg-red-50 text-red-700" },
    CANCELLED: { label: "Cancelled",            cls: "border-slate-200 bg-slate-50 text-slate-500" },
  };
  const { label, cls } = cfg[status] ?? { label: status, cls: "border-slate-200 bg-slate-50 text-slate-700" };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
      {label}
    </span>
  );
}

function UrgencyBadge({ urgency }: { urgency: string }) {
  const cls: Record<string, string> = {
    LOW:    "border-slate-200 bg-slate-50 text-slate-600",
    MEDIUM: "border-blue-200 bg-blue-50 text-blue-700",
    HIGH:   "border-orange-200 bg-orange-50 text-orange-700",
    URGENT: "border-red-200 bg-red-50 text-red-700",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${cls[urgency] ?? "border-slate-200 bg-slate-50 text-slate-600"}`}>
      {urgency.toLowerCase()}
    </span>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState({ message, sub, colSpan = 7 }: { message: string; sub?: string; colSpan?: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-14 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
          <svg className="h-6 w-6 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.9 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
          </svg>
        </div>
        <p className="mt-3 text-sm font-medium text-slate-600">{message}</p>
        {sub && <p className="mt-1 text-xs text-slate-400">{sub}</p>}
      </td>
    </tr>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function DriverMaintenancePage({ searchParams }: { searchParams: SearchParams }) {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard");

  const params = await searchParams;
  const tab     = sp(params, "tab") === "corrective" ? "corrective" : "preventive";
  const search  = sp(params, "search").slice(0, 100);
  const pageRaw = Number(sp(params, "page") || "1");
  const page    = Number.isSafeInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const success = sp(params, "success");
  const error   = sp(params, "error");

  // Preventive filters
  const validPrevStatuses: DriverScheduleStatus[] = ["SCHEDULED","SUBMITTED","RETURNED","VERIFIED","REJECTED","COMPLETED"];
  const prevStatusParam  = sp(params, "status") as DriverScheduleStatus | "";
  const prevStatusFilter = validPrevStatuses.includes(prevStatusParam as DriverScheduleStatus)
    ? (prevStatusParam as DriverScheduleStatus)
    : undefined;

  // Corrective filters
  const validCorrStatuses: DriverCorrectiveStatus[] = ["PENDING","APPROVED","COMPLETED","VERIFIED","REJECTED","CANCELLED"];
  const corrStatusParam  = sp(params, "cstatus") as DriverCorrectiveStatus | "";
  const corrStatusFilter = validCorrStatuses.includes(corrStatusParam as DriverCorrectiveStatus)
    ? (corrStatusParam as DriverCorrectiveStatus)
    : undefined;

  // Fetch all data upfront so tab switching is instant
  const [prevResult, corrResult, assignedVehicles] = await Promise.all([
    getDriverMaintenanceSchedules(auth.organizationId, auth.driver.id, page, {
      search: tab === "preventive" && search ? search : undefined,
      status: tab === "preventive" ? prevStatusFilter : undefined,
    }),
    getDriverCorrectiveRequests(auth.organizationId, auth.userId, page, {
      search: tab === "corrective" && search ? search : undefined,
      status: tab === "corrective" ? corrStatusFilter : undefined,
    }),
    getDriverAssignedVehicles(auth.organizationId, auth.driver.id),
  ]);

  function tabHref(t: string) {
    return `/dashboard/maintenance?tab=${t}`;
  }

  function filterHref(overrides: Record<string, string>) {
    const qs = new URLSearchParams();
    qs.set("tab", tab);
    if (search) qs.set("search", search);
    if (tab === "preventive" && prevStatusFilter) qs.set("status", prevStatusFilter);
    if (tab === "corrective" && corrStatusFilter) qs.set("cstatus", corrStatusFilter);
    Object.entries(overrides).forEach(([k, v]) => v ? qs.set(k, v) : qs.delete(k));
    return `/dashboard/maintenance?${qs.toString()}`;
  }

  return (
    <main className="space-y-5">

      {/* ── Page header ──────────────────────────────────────────────────── */}
      <header>
        <h1 className="text-xl font-black text-[#142B45]">Maintenance</h1>
        <p className="mt-1 text-sm text-slate-500">
          View assigned maintenance schedules, report corrective issues, and track verification.
        </p>
      </header>

      <DriverExecutionPanel
        organizationId={auth.organizationId}
        userId={auth.userId}
        driverId={auth.driver?.id ?? null}
      />

      {/* ── Toast feedback ───────────────────────────────────────────────── */}
      {(success === "submitted" || success === "corrective_submitted") && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {success === "corrective_submitted"
            ? "Corrective maintenance request submitted — awaiting Transport Manager approval."
            : "Completion details submitted — awaiting Transport Manager verification."}
        </div>
      )}
      {(success === "updated" || success === "corrective_updated") && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {success === "corrective_updated" ? "Request updated." : "Completion details updated and resubmitted."}
        </div>
      )}
      {success === "corrective_completed" && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Maintenance completion submitted — awaiting Transport Manager verification.
        </div>
      )}
      {success === "start_reported" && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Maintenance started reported — awaiting Transport Manager confirmation.
        </div>
      )}
      {success === "start_confirmed" && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Maintenance started and officially confirmed.
        </div>
      )}
      {success === "finish_reported" && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Maintenance finished reported — awaiting Transport Manager confirmation.
        </div>
      )}
      {success === "finish_confirmed" && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Maintenance finished and officially confirmed.
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {decodeURIComponent(error)}
        </div>
      )}

      {/* ── Mode toggle ──────────────────────────────────────────────────── */}
      {/*
        Two distinct button-style tabs:
        • Active  — filled primary navy (#142B45) background, white text, underline accent
        • Inactive — white background, slate text, hover border
      */}
      <div role="tablist" aria-label="Maintenance mode" className="flex gap-2">
        <Link
          href={tabHref("preventive")}
          role="tab"
          aria-selected={tab === "preventive"}
          className={`relative flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B45] ${
            tab === "preventive"
              ? "border-[#142B45] bg-[#142B45] text-white shadow-sm"
              : "border-slate-300 bg-white text-slate-600 hover:border-[#142B45] hover:text-[#142B45]"
          }`}
        >
          {/* wrench icon */}
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.9 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
          </svg>
          <span>Scheduled Preventive</span>
          {prevResult.total > 0 && (
            <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === "preventive" ? "bg-white/20 text-white" : "bg-[#142B45] text-white"}`}>
              {prevResult.total}
            </span>
          )}
          {/* Active underline accent */}
          {tab === "preventive" && (
            <span className="absolute bottom-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-white/60" />
          )}
        </Link>

        <Link
          href={tabHref("corrective")}
          role="tab"
          aria-selected={tab === "corrective"}
          className={`relative flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B45] ${
            tab === "corrective"
              ? "border-[#142B45] bg-[#142B45] text-white shadow-sm"
              : "border-slate-300 bg-white text-slate-600 hover:border-[#142B45] hover:text-[#142B45]"
          }`}
        >
          {/* alert-triangle icon */}
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.3 4.2 3.1 17a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
            <path d="M12 9v4M12 17h.01" />
          </svg>
          <span>Corrective</span>
          {corrResult.total > 0 && (
            <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === "corrective" ? "bg-white/20 text-white" : "bg-orange-500 text-white"}`}>
              {corrResult.total}
            </span>
          )}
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
          {/* Filters */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <form method="get" action="/dashboard/maintenance" className="flex flex-wrap gap-3">
              <input type="hidden" name="tab" value="preventive" />
              <input
                name="search"
                defaultValue={search}
                placeholder="Search vehicle or description…"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
              />
              <select
                name="status"
                defaultValue={prevStatusFilter ?? ""}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
              >
                <option value="">All statuses</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="SUBMITTED">Awaiting Verification</option>
                <option value="RETURNED">Returned</option>
                <option value="VERIFIED">Verified</option>
                <option value="COMPLETED">Completed</option>
                <option value="REJECTED">Rejected</option>
              </select>
              <button type="submit" className="rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]">
                Search
              </button>
              {(search || prevStatusFilter) && (
                <Link href={tabHref("preventive")} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
                  Clear
                </Link>
              )}
            </form>
          </section>

          {/* Preventive table */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50">
                  <tr>
                    <th className="py-3 pl-5 pr-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">#</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vehicle</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Service Description</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Scheduled Date</th>
                    <th className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</th>
                    <th className="py-3 pl-3 pr-5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prevResult.items.length === 0 ? (
                    <EmptyState
                      colSpan={6}
                      message="No preventive maintenance schedules assigned"
                      sub="Your Transport Manager will assign preventive maintenance schedules when vehicles are due."
                    />
                  ) : (
                    prevResult.items.map((item, idx) => (
                      <tr key={item.scheduleId} className="transition-colors hover:bg-slate-50/60">
                        <td className="py-3.5 pl-5 pr-3 text-xs text-slate-400 tabular-nums">{(page - 1) * 10 + idx + 1}</td>
                        <td className="px-3 py-3.5">
                          <p className="font-medium leading-tight text-slate-900">{item.vehicleRegistration}</p>
                          {(item.vehicleMake || item.vehicleModel) && (
                            <p className="mt-0.5 text-[11px] text-slate-400">{[item.vehicleMake, item.vehicleModel].filter(Boolean).join(" ")}</p>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <p className="max-w-[200px] truncate text-sm text-slate-700" title={item.title}>{item.title}</p>
                          {item.costReportVerificationNotes && item.driverStatus === "RETURNED" && (
                            <p className="mt-0.5 max-w-[200px] truncate text-[11px] text-orange-600" title={item.costReportVerificationNotes}>
                              ↩ {item.costReportVerificationNotes}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-sm tabular-nums text-slate-600">{formatDate(item.nextServiceDate)}</td>
                        <td className="px-3 py-3.5 text-center"><PreventiveBadge status={item.driverStatus} /></td>
                        <td className="py-3.5 pl-3 pr-5 text-right"><PreventiveActionCell item={item} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {prevResult.pageCount > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
                <p className="text-xs text-slate-500">Page {prevResult.page} of {prevResult.pageCount} · {prevResult.total} schedule{prevResult.total !== 1 ? "s" : ""}</p>
                <div className="flex gap-1.5">
                  {prevResult.page > 1 && (
                    <Link href={filterHref({ page: String(prevResult.page - 1) })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">← Prev</Link>
                  )}
                  {prevResult.page < prevResult.pageCount && (
                    <Link href={filterHref({ page: String(prevResult.page + 1) })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">Next →</Link>
                  )}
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
          {/* Client-side interactive creation panel */}
          <CorrectiveRequestPanel assignedVehicles={assignedVehicles} />

          {/* Filters for the existing-requests table */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <form method="get" action="/dashboard/maintenance" className="flex flex-wrap gap-3">
              <input type="hidden" name="tab" value="corrective" />
              <input
                name="search"
                defaultValue={search}
                placeholder="Search vehicle or problem…"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
              />
              <select
                name="cstatus"
                defaultValue={corrStatusFilter ?? ""}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
              >
                <option value="">All statuses</option>
                <option value="PENDING">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="COMPLETED">Awaiting Verification</option>
                <option value="VERIFIED">Verified</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <button type="submit" className="rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]">
                Search
              </button>
              {(search || corrStatusFilter) && (
                <Link href={tabHref("corrective")} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
                  Clear
                </Link>
              )}
            </form>
          </section>

          {/* Corrective requests table */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-700">My Corrective Requests</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50">
                  <tr>
                    <th className="py-3 pl-5 pr-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">#</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vehicle</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Problem</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Priority</th>
                    <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Requested</th>
                    <th className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</th>
                    <th className="py-3 pl-3 pr-5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {corrResult.items.length === 0 ? (
                    <EmptyState
                      colSpan={7}
                      message="No corrective maintenance requests yet"
                      sub='Click "New Corrective Request" above to report a vehicle problem.'
                    />
                  ) : (
                    corrResult.items.map((item, idx) => (
                      <tr key={item.requestId} className="transition-colors hover:bg-slate-50/60">
                        <td className="py-3.5 pl-5 pr-3 text-xs text-slate-400 tabular-nums">{(page - 1) * 10 + idx + 1}</td>
                        <td className="px-3 py-3.5">
                          <p className="font-medium leading-tight text-slate-900">{item.vehicleRegistration}</p>
                          {(item.vehicleMake || item.vehicleModel) && (
                            <p className="mt-0.5 text-[11px] text-slate-400">{[item.vehicleMake, item.vehicleModel].filter(Boolean).join(" ")}</p>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <p className="max-w-[180px] truncate text-sm text-slate-700" title={item.title}>{item.title}</p>
                          {item.issueCategory && (
                            <p className="mt-0.5 text-[11px] text-slate-400">{item.issueCategory}</p>
                          )}
                          {item.rejectionReason && (
                            <p className="mt-0.5 max-w-[180px] truncate text-[11px] text-red-500" title={item.rejectionReason}>✕ {item.rejectionReason}</p>
                          )}
                        </td>
                        <td className="px-3 py-3.5"><UrgencyBadge urgency={item.urgency} /></td>
                        <td className="px-3 py-3.5 text-sm tabular-nums text-slate-600">{formatDate(item.requestedDate)}</td>
                        <td className="px-3 py-3.5 text-center"><CorrectiveBadge status={item.status} /></td>
                        <td className="py-3.5 pl-3 pr-5 text-right"><CorrectiveActionCell item={item} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {corrResult.pageCount > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
                <p className="text-xs text-slate-500">Page {corrResult.page} of {corrResult.pageCount} · {corrResult.total} request{corrResult.total !== 1 ? "s" : ""}</p>
                <div className="flex gap-1.5">
                  {corrResult.page > 1 && (
                    <Link href={filterHref({ page: String(corrResult.page - 1) })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">← Prev</Link>
                  )}
                  {corrResult.page < corrResult.pageCount && (
                    <Link href={filterHref({ page: String(corrResult.page + 1) })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">Next →</Link>
                  )}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

// ─── Preventive action cell ───────────────────────────────────────────────────

function PreventiveActionCell({ item }: { item: { scheduleId: string; costReportId: string | null; driverStatus: DriverScheduleStatus } }) {
  const { scheduleId, costReportId, driverStatus } = item;

  if (driverStatus === "SCHEDULED") {
    return (
      <Link href={`/dashboard/maintenance/complete?scheduleId=${encodeURIComponent(scheduleId)}`} className="inline-flex items-center rounded-lg bg-[#142B45] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a3658]">
        Complete
      </Link>
    );
  }
  if (driverStatus === "SUBMITTED" && costReportId) {
    return (
      <div className="flex items-center justify-end gap-2">
        <Link href={`/dashboard/maintenance/${costReportId}/edit`} className="text-xs font-semibold text-blue-700 hover:underline">Edit</Link>
        <Link href={`/dashboard/maintenance/${costReportId}`} className="text-xs font-semibold text-slate-500 hover:underline">View</Link>
      </div>
    );
  }
  if (driverStatus === "RETURNED" && costReportId) {
    return (
      <div className="flex items-center justify-end gap-2">
        <Link href={`/dashboard/maintenance/${costReportId}/edit`} className="inline-flex items-center rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700">Resubmit</Link>
        <Link href={`/dashboard/maintenance/${costReportId}`} className="text-xs font-semibold text-slate-500 hover:underline">View</Link>
      </div>
    );
  }
  if ((driverStatus === "VERIFIED" || driverStatus === "COMPLETED" || driverStatus === "REJECTED") && costReportId) {
    return (
      <Link href={`/dashboard/maintenance/${costReportId}`} className="text-xs font-semibold text-blue-700 hover:underline">View Details</Link>
    );
  }
  return null;
}

// ─── Corrective action cell ───────────────────────────────────────────────────

function CorrectiveActionCell({ item }: { item: { requestId: string; costReportId: string | null; status: DriverCorrectiveStatus } }) {
  const { requestId, costReportId, status } = item;

  if (status === "PENDING") {
    return (
      <div className="flex items-center justify-end gap-2">
        <Link href={`/dashboard/maintenance/corrective/${requestId}/edit`} className="text-xs font-semibold text-blue-700 hover:underline">Edit</Link>
        <Link href={`/transport/maintenance/requests/${requestId}`} className="text-xs font-semibold text-slate-500 hover:underline">Track</Link>
      </div>
    );
  }
  if (status === "APPROVED") {
    return (
      <div className="flex items-center justify-end gap-2">
        <Link href={`/dashboard/maintenance/corrective/${requestId}/complete`} className="inline-flex items-center rounded-lg bg-[#142B45] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a3658]">Complete</Link>
        <Link href={`/transport/maintenance/requests/${requestId}`} className="text-xs font-semibold text-slate-500 hover:underline">Track</Link>
      </div>
    );
  }
  if (status === "COMPLETED") {
    return (
      <div className="flex items-center justify-end gap-2">
        {costReportId && <Link href={`/dashboard/maintenance/${costReportId}`} className="text-xs font-semibold text-blue-700 hover:underline">View</Link>}
        <Link href={`/transport/maintenance/requests/${requestId}`} className="text-xs font-semibold text-slate-500 hover:underline">Track</Link>
      </div>
    );
  }
  if (status === "VERIFIED") {
    return costReportId ? (
      <Link href={`/dashboard/maintenance/${costReportId}`} className="text-xs font-semibold text-blue-700 hover:underline">View Details</Link>
    ) : (
      <Link href={`/transport/maintenance/requests/${requestId}`} className="text-xs font-semibold text-blue-700 hover:underline">View</Link>
    );
  }
  if (status === "REJECTED" || status === "CANCELLED") {
    return (
      <Link href={`/transport/maintenance/requests/${requestId}`} className="text-xs font-semibold text-slate-500 hover:underline">View</Link>
    );
  }
  return null;
}
