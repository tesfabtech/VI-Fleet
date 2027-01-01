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
      <main className="space-y-4 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">Verification Reports</h1>
        <p className="text-sm text-slate-600">
          An active organization context is required to view verification reports.
        </p>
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
    <main className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">
            Verification Reports
          </h1>
          <p className="text-sm text-slate-600">
            Immutable expenditure verification reports, in-app distribution status, and current request closure state.
          </p>
        </div>
        <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
          {result.total} report{result.total === 1 ? "" : "s"}
        </span>
      </div>

      <form
        method="get"
        action="/transport/verification-reports"
        className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4"
      >
        <div className="sm:col-span-2">
          <label
            htmlFor="search"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Report Number
          </label>
          <input
            id="search"
            name="search"
            type="text"
            defaultValue={search}
            placeholder="e.g. VRF-20261229-..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="domain"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Domain
          </label>
          <select
            id="domain"
            name="domain"
            defaultValue={domain ?? ""}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">All Domains</option>
            <option value="FUEL_PURCHASE_REPORT">Fuel</option>
            <option value="MAINTENANCE_COST_REPORT">Maintenance</option>
          </select>
        </div>

        <div className="flex items-end gap-2">
          <button
            type="submit"
            className="inline-flex flex-1 items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Filter
          </button>
          {(search || domain) && (
            <Link
              href="/transport/verification-reports"
              className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset
            </Link>
          )}
        </div>
      </form>

      {result.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No verification reports match your access or current filters.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Immutable reports are created automatically when submitted Fuel or Maintenance evidence is verified.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Report Number</th>
                <th className="px-4 py-3">Domain</th>
                <th className="px-4 py-3">Request Reference</th>
                <th className="px-4 py-3">Verified At</th>
                <th className="px-4 py-3">Distribution</th>
                <th className="px-4 py-3">Current Closure</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                    {item.reportNumber}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                    {formatDomain(item.domain)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="max-w-xs truncate font-medium text-slate-900">
                      {item.referenceLabel}
                    </div>
                    {item.vehicleLabel && (
                      <div className="text-xs text-slate-500">
                        Vehicle: {item.vehicleLabel}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                    {formatDateTime(item.generatedAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${readinessBadgeClass(item.readiness.status)}`}
                    >
                      {item.readiness.status}
                    </span>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {item.readiness.missingRecipients
                        ? "No active recipients"
                        : `${item.readiness.requiredDelivered}/${item.readiness.requiredTotal} delivered`}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${lifecycleBadgeClass(item.lifecycleStage)}`}
                    >
                      {item.lifecycleStage ?? "LEGACY"}
                    </span>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {item.requestStatus ?? "—"}
                      {item.executionStatus ? ` · ${item.executionStatus}` : ""}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link
                      href={`/transport/verification-reports/${item.id}`}
                      className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between text-sm text-slate-600"
        >
          <span>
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
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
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
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Next
              </Link>
            )}
          </div>
        </nav>
      )}
    </main>
  );
}
