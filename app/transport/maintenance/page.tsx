import Link from "next/link";
import MaintenanceContextPanel from "@/components/maintenance/maintenance-context-panel";
import { getMaintenancePageState } from "@/lib/maintenance/access";
import {
  getMaintenanceDashboard,
  getVerifiedMaintenanceHistory,
  MAINTENANCE_PAGE_SIZE,
} from "@/lib/maintenance/queries";

export const dynamic = "force-dynamic";

// ΓöÇΓöÇΓöÇ Helpers ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ

function formatDate(date: Date | null | undefined): string {
  if (!date) return "ΓÇö";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function formatCurrency(amount: number | string | { toString(): string } | null | undefined): string {
  if (amount === null || amount === undefined) return "ΓÇö";
  const n = Number(amount.toString());
  if (!Number.isFinite(n)) return "ΓÇö";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function sp(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return typeof v === "string" ? v : "";
}

// ΓöÇΓöÇΓöÇ Summary card icon ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ

function CardIcon({ type }: { type: "records" | "scheduled" | "upcoming" | "overdue" | "expenditure" }) {
  const d: Record<typeof type, string> = {
    records:
      "M9 12h6m-6 4h6m2 5H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l5 5v11a2 2 0 0 1-2 2Z",
    scheduled:
      "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z",
    upcoming:
      "M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
    overdue:
      "M12 9v4m0 4h.01M10.3 3.2 3.1 16a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 3.2a2 2 0 0 0-3.4 0Z",
    expenditure:
      "M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H7",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-6 w-6"
      aria-hidden="true"
    >
      <path d={d[type]} />
    </svg>
  );
}

// ΓöÇΓöÇΓöÇ Status badge ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ

function VerifiedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      Verified
    </span>
  );
}

function TypeBadge({ type }: { type: string }) {
  const isPreventive = type === "PREVENTIVE";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        isPreventive
          ? "border-blue-200 bg-blue-50 text-blue-700"
          : "border-orange-200 bg-orange-50 text-orange-700"
      }`}
    >
      {isPreventive ? "Preventive" : "Corrective"}
    </span>
  );
}

// ΓöÇΓöÇΓöÇ Empty state ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ

function EmptyState({ label }: { label: string }) {
  return (
    <tr>
      <td colSpan={9} className="py-14 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
          <svg
            className="h-6 w-6 text-slate-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 12h6m-6 4h6M7 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8l-5-5H7Z" />
          </svg>
        </div>
        <p className="mt-3 text-sm font-medium text-slate-600">{label}</p>
        <p className="mt-1 text-xs text-slate-400">
          Only verified and completed maintenance appears here.
        </p>
      </td>
    </tr>
  );
}

// ΓöÇΓöÇΓöÇ Page ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MaintenanceDashboardPage({ searchParams }: Props) {
  const [params, { access, organizations }] = await Promise.all([
    searchParams,
    getMaintenancePageState(),
  ]);

  const isSystemAdministrator =
    access.status === "select-organization" ||
    access.context.isSystemAdministrator;

  if (access.status === "select-organization") {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <header>
          <p className="text-sm font-medium text-blue-700">Transport workspace</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">Vehicle Maintenance</h1>
          <p className="mt-2 text-sm text-slate-600">
            Choose an organization to review its maintenance information.
          </p>
        </header>
        <MaintenanceContextPanel isSystemAdministrator organizations={organizations} />
      </main>
    );
  }

  const organizationId = access.context.organizationId;

  // Parse search params
  const tab = sp(params, "tab") || "all";         // "all" | "preventive" | "corrective"
  const search = sp(params, "search").slice(0, 100);
  const pageRaw = Number(sp(params, "page") || "1");
  const page = Number.isSafeInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const maintenanceTypeFilter =
    tab === "preventive"
      ? ("PREVENTIVE" as const)
      : tab === "corrective"
        ? ("CORRECTIVE" as const)
        : undefined;

  // Fetch dashboard stats + history in parallel
  const [dashboard, history] = await Promise.all([
    getMaintenanceDashboard(organizationId),
    getVerifiedMaintenanceHistory(organizationId, page, {
      search: search || undefined,
      maintenanceType: maintenanceTypeFilter,
    }),
  ]);

  const { currency } = dashboard;

  // Summary card definitions
  const cards = [
    {
      title: "Total Maintenance Records",
      value: dashboard.totalRecords,
      sub: "Verified & completed",
      href: "/transport/maintenance/cost-reports?verificationStatus=VERIFIED",
      iconBg: "bg-slate-100",
      iconColor: "text-slate-600",
      icon: "records" as const,
    },
    {
      title: "Scheduled Maintenance",
      value: dashboard.scheduled,
      sub: "Active service schedules",
      href: "/transport/maintenance/schedules",
      iconBg: "bg-blue-50",
      iconColor: "text-blue-600",
      icon: "scheduled" as const,
    },
    {
      title: "Upcoming Maintenance",
      value: dashboard.upcoming,
      sub: "Approaching service date",
      href: "/transport/maintenance/schedules?view=upcoming",
      iconBg: "bg-amber-50",
      iconColor: "text-amber-600",
      icon: "upcoming" as const,
    },
    {
      title: "Overdue Maintenance",
      value: dashboard.overdue,
      sub: "Past due for service",
      href: "/transport/maintenance/schedules?view=overdue",
      iconBg: "bg-red-50",
      iconColor: "text-red-600",
      icon: "overdue" as const,
    },
    {
      title: "Total Verified Expenditure",
      value: `${currency} ${formatCurrency(dashboard.verifiedExpenditure)}`,
      sub: "Verified cost reports only",
      href: "/transport/maintenance/cost-reports?verificationStatus=VERIFIED",
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-600",
      icon: "expenditure" as const,
    },
  ];

  // Tab link helper ΓÇö preserves search, resets page
  function tabHref(t: string) {
    const qs = new URLSearchParams();
    if (t !== "all") qs.set("tab", t);
    if (search) qs.set("search", search);
    const str = qs.toString();
    return `/transport/maintenance${str ? `?${str}` : ""}`;
  }

  // Pagination link helper ΓÇö preserves tab + search
  function pageHref(p: number) {
    const qs = new URLSearchParams();
    if (tab !== "all") qs.set("tab", tab);
    if (search) qs.set("search", search);
    if (p > 1) qs.set("page", String(p));
    const str = qs.toString();
    return `/transport/maintenance${str ? `?${str}` : ""}`;
  }

  const isPreventiveOnly = tab === "preventive";
  const isCorrectiveOnly = tab === "corrective";

  return (
    <div className="space-y-6 p-4 sm:space-y-8 sm:p-6">
      {/* Context panel (org selector for sys admins) */}
      <MaintenanceContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={access.context.organizationName}
        organizations={organizations}
      />

      {/* Page header ΓÇö no action buttons */}
      <header>
        <p className="text-sm font-medium text-blue-700">Fleet operations</p>
        <h1 className="mt-0.5 text-2xl font-bold text-slate-950">Vehicle Maintenance</h1>
        <p className="mt-1 text-sm text-slate-500">
          Monitor maintenance history, schedules, and verified expenditure.
        </p>
      </header>

      {/* ΓöÇΓöÇ Summary Cards ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => (
          <Link
            key={card.title}
            href={card.href}
            className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#245B85]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {card.title}
                </p>
                <p className="mt-2 truncate text-2xl font-bold text-slate-950">
                  {card.value}
                </p>
                <p className="mt-1 truncate text-[11px] text-slate-400">{card.sub}</p>
              </div>
              <div
                className={`flex-shrink-0 rounded-xl p-3 ${card.iconBg} ${card.iconColor}`}
                aria-hidden="true"
              >
                <CardIcon type={card.icon} />
              </div>
            </div>
            {/* Subtle bottom accent line */}
            <div
              className={`absolute inset-x-0 bottom-0 h-0.5 ${card.iconBg} opacity-0 transition-opacity group-hover:opacity-100`}
            />
          </Link>
        ))}
      </div>

      {/* ΓöÇΓöÇ Maintenance History ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* Section header */}
        <div className="border-b border-slate-100 px-6 py-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Maintenance History</h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Verified and completed maintenance records only.
              </p>
            </div>

            {/* Tab filter */}
            <div
              role="tablist"
              aria-label="Maintenance category filter"
              className="flex rounded-xl border border-slate-200 bg-slate-50 p-1"
            >
              {(
                [
                  { key: "all", label: "All" },
                  { key: "preventive", label: "Preventive" },
                  { key: "corrective", label: "Corrective" },
                ] as const
              ).map(({ key, label }) => (
                <Link
                  key={key}
                  href={tabHref(key)}
                  role="tab"
                  aria-selected={tab === key}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    tab === key
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          {/* Search */}
          <form method="get" action="/transport/maintenance" className="mt-4 flex gap-2">
            {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
            <input
              name="search"
              defaultValue={search}
              placeholder="Search by vehicle, description, or issueΓÇª"
              className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#142B45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]"
            >
              Search
            </button>
            {search && (
              <Link
                href={tabHref(tab)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Clear
              </Link>
            )}
          </form>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50">
              <tr>
                <th scope="col" className="py-3 pl-6 pr-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  #
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Vehicle
                </th>
                {!isPreventiveOnly && !isCorrectiveOnly && (
                  <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Type
                  </th>
                )}
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {isCorrectiveOnly ? "Issue / Problem" : "Service Description"}
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Service Date
                </th>
                <th scope="col" className="px-3 py-3 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Actual Cost
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Verified
                </th>
                <th scope="col" className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Status
                </th>
                <th scope="col" className="py-3 pl-3 pr-6 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.items.length === 0 ? (
                <EmptyState
                  label={
                    tab === "preventive"
                      ? "No verified preventive maintenance records."
                      : tab === "corrective"
                        ? "No verified corrective maintenance records."
                        : "No verified maintenance records yet."
                  }
                />
              ) : (
                history.items.map((item, idx) => {
                  const rowNum = (page - 1) * MAINTENANCE_PAGE_SIZE + idx + 1;
                  const description =
                    isCorrectiveOnly
                      ? item.issueCategory || item.description || item.title
                      : item.title || item.description;
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-slate-50/60"
                    >
                      <td className="py-3.5 pl-6 pr-3 text-xs text-slate-400 tabular-nums">
                        {rowNum}
                      </td>
                      <td className="px-3 py-3.5">
                        <p className="font-medium text-slate-900 leading-tight">
                          {item.vehicleRegistration}
                        </p>
                        {(item.vehicleMake || item.vehicleModel) && (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {[item.vehicleMake, item.vehicleModel]
                              .filter(Boolean)
                              .join(" ")}
                          </p>
                        )}
                      </td>
                      {!isPreventiveOnly && !isCorrectiveOnly && (
                        <td className="px-3 py-3.5">
                          <TypeBadge type={item.maintenanceType} />
                        </td>
                      )}
                      <td className="px-3 py-3.5">
                        <p className="max-w-[200px] truncate text-sm text-slate-700" title={description ?? undefined}>
                          {description || "ΓÇö"}
                        </p>
                        {isCorrectiveOnly && item.title && item.issueCategory && (
                          <p className="mt-0.5 max-w-[200px] truncate text-[11px] text-slate-400" title={item.title}>
                            {item.title}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-sm tabular-nums text-slate-600">
                        {formatDate(item.serviceDate)}
                      </td>
                      <td className="px-3 py-3.5 text-right font-medium text-slate-900 tabular-nums">
                        {currency} {formatCurrency(item.actualCost)}
                      </td>
                      <td className="px-3 py-3.5">
                        <div>
                          <p className="text-xs text-slate-500">
                            {formatDate(item.verifiedAt)}
                          </p>
                          {item.verifiedByName && (
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {item.verifiedByName}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-center">
                        <VerifiedBadge />
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right">
                        <Link
                          href={`/transport/maintenance/cost-reports/${item.id}`}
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

        {/* Pagination */}
        {history.pageCount > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4">
            <p className="text-xs text-slate-500">
              Page {history.page} of {history.pageCount} ┬╖ {history.total} record
              {history.total !== 1 ? "s" : ""}
            </p>
            <div className="flex gap-1.5">
              {history.page > 1 && (
                <Link
                  href={pageHref(history.page - 1)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  ΓåÉ Prev
                </Link>
              )}
              {history.page < history.pageCount && (
                <Link
                  href={pageHref(history.page + 1)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Next ΓåÆ
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
