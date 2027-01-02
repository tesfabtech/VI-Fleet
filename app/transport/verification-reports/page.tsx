import Link from "next/link";
import { redirect } from "next/navigation";
import type { ExpenditureReportDomain } from "@prisma/client";
import {
  getVerificationReportList,
  isActiveOrganizationAdministrator,
} from "@/lib/evidence/verification-report-queries";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function strParam(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function readinessBadgeClass(status: string): string {
  switch (status) {
    case "DELIVERED":
      return "border-emerald-200 bg-emerald-100 text-emerald-800";
    case "FAILED_PERMANENT":
    case "MISSING_RECIPIENTS":
      return "border-red-200 bg-red-100 text-red-800";
    case "FAILED_RETRYABLE":
      return "border-amber-200 bg-amber-100 text-amber-800";
    case "PROCESSING":
      return "border-blue-200 bg-blue-100 text-blue-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function lifecycleBadgeClass(stage: string | null): string {
  switch (stage) {
    case "CLOSED":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "REPORTING_PENDING":
      return "border-amber-200 bg-amber-50 text-amber-800";
    default:
      return "border-slate-200 bg-slate-50 text-slate-700";
  }
}

function formatDomain(domain: ExpenditureReportDomain): string {
  return domain === "FUEL_PURCHASE_REPORT" ? "Fuel" : "Maintenance";
}

function buildPageHref(params: {
  page: number;
  domain: string;
  search: string;
}): string {
  const sp = new URLSearchParams();
  if (params.page > 1) sp.set("page", String(params.page));
  if (params.domain) sp.set("domain", params.domain);
  if (params.search) sp.set("search", params.search);
  const qs = sp.toString();
  return qs
    ? `/transport/verification-reports?${qs}`
    : "/transport/verification-reports";
}

export default async function VerificationReportsPage({ searchParams }: Props) {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    return (
      <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
        <div className="mx-auto max-w-6xl">
          <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30 text-center">
            <div className="flex h-16 w-16 mx-auto items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600 mb-4">
              <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Verification Reports</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              An active organization context is required to view verification reports.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const organizationId = context.organizationId;
  const query = await searchParams;

  const domainRaw = strParam(query.domain).toUpperCase();
  const domain: ExpenditureReportDomain | undefined =
    domainRaw === "FUEL_PURCHASE_REPORT" ||
    domainRaw === "MAINTENANCE_COST_REPORT"
      ? domainRaw
      : undefined;
  const search = strParam(query.search).trim().slice(0, 80);
  const pageRaw = Number(strParam(query.page) || "1");
  const page = Number.isSafeInteger(pageRaw) ? Math.max(1, pageRaw) : 1;

  const hasFuelViewPermission =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, {
      organizationId,
    });
  const hasMaintenanceViewPermission =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
      organizationId,
    });

  const isOrganizationAdministrator = isActiveOrganizationAdministrator(
    context.assignments,
  );

  const result = await getVerificationReportList({
    organizationId,
    userId: context.userId,
    isSystemAdministrator: context.isSystemAdministrator,
    isOrganizationAdministrator,
    hasFuelViewPermission,
    hasMaintenanceViewPermission,
    domain,
    search,
    page,
    pageSize: 20,
  });

  return (
    <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Page Header */}
        <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
                <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
                  Verification Reports
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Immutable expenditure verification reports, in-app distribution status, and current request closure state
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/30 px-4 py-2 text-sm font-semibold text-blue-800 dark:text-blue-300">
              <span className="h-2 w-2 rounded-full bg-current" />
              {result.total} report{result.total === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        {/* Filter Form */}
        <form
          method="get"
          action="/transport/verification-reports"
          className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="search"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Report Number
              </label>
              <input
                id="search"
                name="search"
                type="text"
                defaultValue={search}
                placeholder="e.g. VRF-20261229-..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
              />
            </div>

            <div>
              <label
                htmlFor="domain"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Domain
              </label>
              <select
                id="domain"
                name="domain"
                defaultValue={domain ?? ""}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
              >
                <option value="">All Domains</option>
                <option value="FUEL_PURCHASE_REPORT">Fuel</option>
                <option value="MAINTENANCE_COST_REPORT">Maintenance</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                </svg>
                Filter
              </button>
              {(search || domain) && (
                <Link
                  href="/transport/verification-reports"
                  className="inline-flex items-center justify-center rounded-lg bg-[#475569] px-4 py-2 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
                >
                  Reset
                </Link>
              )}
            </div>
          </div>
        </form>

        {/* Table or Empty State */}
        {result.items.length === 0 ? (
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-12 shadow-sm dark:shadow-lg dark:shadow-black/30 text-center">
            <div className="flex h-20 w-20 mx-auto items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600 mb-4">
              <svg className="h-10 w-10 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">No verification reports found</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              No verification reports match your access or current filters. Immutable reports are created automatically when submitted Fuel or Maintenance evidence is verified.
            </p>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm dark:shadow-lg dark:shadow-black/30 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="master-table">
                <thead className="master-table-header bg-gradient-to-r from-teal-50 via-cyan-50 to-teal-50 dark:from-slate-800 dark:via-slate-700 dark:to-slate-800">
                  <tr>
                    <th className="master-table-th">Report Number</th>
                    <th className="master-table-th">Domain</th>
                    <th className="master-table-th">Request Reference</th>
                    <th className="master-table-th">Verified At</th>
                    <th className="master-table-th">Distribution</th>
                    <th className="master-table-th">Current Closure</th>
                    <th className="master-table-th" style={{ textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody className="master-table-body">
                  {result.items.map((item) => (
                    <tr key={item.id} className="master-table-row">
                      <td className="master-table-td">
                        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{item.reportNumber}</span>
                      </td>
                      <td className="master-table-td">
                        <span className="text-slate-700 dark:text-slate-300">{formatDomain(item.domain)}</span>
                      </td>
                      <td className="master-table-td">
                        <div className="max-w-xs">
                          <p className="truncate font-medium text-slate-900 dark:text-slate-100">{item.referenceLabel}</p>
                          {item.vehicleLabel && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Vehicle: {item.vehicleLabel}</p>
                          )}
                        </div>
                      </td>
                      <td className="master-table-td">
                        <span className="text-xs text-slate-600 dark:text-slate-400">{formatDateTime(item.generatedAt)}</span>
                      </td>
                      <td className="master-table-td">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${readinessBadgeClass(item.readiness.status)} dark:opacity-90`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {item.readiness.status}
                        </span>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.readiness.missingRecipients
                            ? "No active recipients"
                            : `${item.readiness.requiredDelivered}/${item.readiness.requiredTotal} delivered`}
                        </p>
                      </td>
                      <td className="master-table-td">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${lifecycleBadgeClass(item.lifecycleStage)} dark:opacity-90`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {item.lifecycleStage ?? "LEGACY"}
                        </span>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.requestStatus ?? "—"}
                          {item.executionStatus ? ` · ${item.executionStatus}` : ""}
                        </p>
                      </td>
                      <td className="master-table-td" style={{ textAlign: 'center' }}>
                        <Link
                          href={`/transport/verification-reports/${item.id}`}
                          className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Pagination */}
        {result.totalPages > 1 && (
          <nav
            aria-label="Pagination"
            className="flex items-center justify-between rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm px-6 py-4 shadow-sm dark:shadow-lg dark:shadow-black/30"
          >
            <span className="text-sm text-slate-600 dark:text-slate-400 font-medium">
              Page {result.page} of {result.totalPages}
            </span>
            <div className="flex gap-2">
              {result.page > 1 && (
                <Link
                  href={buildPageHref({
                    page: result.page - 1,
                    domain: domain ?? "",
                    search,
                  })}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-4 py-2 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                  Previous
                </Link>
              )}
              {result.page < result.totalPages && (
                <Link
                  href={buildPageHref({
                    page: result.page + 1,
                    domain: domain ?? "",
                    search,
                  })}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-4 py-2 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
                >
                  Next
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              )}
            </div>
          </nav>
        )}
      </div>
    </main>
  );
}
