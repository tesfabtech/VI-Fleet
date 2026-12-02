import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  listArchivedRecords,
  parseArchiveCategory,
  type ArchiveCategory,
  type ArchiveSortField,
  type ArchiveSortOrder,
} from "@/lib/archive";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { ArchiveBannerManager } from "./archive-components";

type ArchivePageProps = {
  searchParams: Promise<{
    category?: string;
    q?: string;
    deletedBy?: string;
    from?: string;
    to?: string;
    sort?: string;
    order?: string;
    page?: string;
  }>;
};

function parseDateParam(raw: string | undefined, endOfDay: boolean): Date | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return null;
  }
  const iso = endOfDay
    ? `${raw.trim()}T23:59:59.999Z`
    : `${raw.trim()}T00:00:00.000Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function buildArchiveUrl(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && value.trim().length > 0 && value !== "ALL") {
      sp.set(key, value.trim());
    }
  }
  const qs = sp.toString();
  return qs ? `/organization/archive?${qs}` : "/organization/archive";
}

function formatDateTime(date: Date): string {
  return (
    new Intl.DateTimeFormat("en", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(new Date(date)) + " UTC"
  );
}

const AUDIT_ACTION_BADGES: Record<string, { label: string; className: string }> = {
  SOFT_DELETE: {
    label: "Archived",
    className: "bg-amber-100 text-amber-800",
  },
  RESTORE: {
    label: "Restored",
    className: "bg-emerald-100 text-emerald-800",
  },
  HARD_DELETE: {
    label: "Permanently Deleted",
    className: "bg-red-100 text-red-800",
  },
};

export default async function OrganizationArchivePage({
  searchParams,
}: ArchivePageProps) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const authContext = await getAuthorizationContext();
  if (
    !authContext ||
    !authContext.organizationId ||
    authContext.isSystemAdministrator
  ) {
    notFound();
  }

  const orgScope = { organizationId: authContext.organizationId };
  if (!authContext.hasPermission(PERMISSIONS.ORG_ARCHIVE_VIEW, orgScope)) {
    notFound();
  }

  const canRestore = authContext.hasPermission(
    PERMISSIONS.ORG_ARCHIVE_RESTORE,
    orgScope,
  );
  const canDelete = authContext.hasPermission(
    PERMISSIONS.ORG_ARCHIVE_DELETE,
    orgScope,
  );

  const rawParams = await searchParams;
  const parsedCategory: ArchiveCategory | "ALL" =
    rawParams.category && rawParams.category !== "ALL"
      ? (parseArchiveCategory(rawParams.category) ?? "ALL")
      : "ALL";
  const query = rawParams.q?.trim() ?? "";
  const deletedBy = rawParams.deletedBy?.trim() ?? "";
  const fromDateStr = rawParams.from?.trim() ?? "";
  const toDateStr = rawParams.to?.trim() ?? "";
  const sortBy: ArchiveSortField =
    rawParams.sort === "name" ? "name" : "deletedAt";
  const sortOrder: ArchiveSortOrder =
    rawParams.order === "asc" ? "asc" : "desc";
  const page = Math.max(1, Number.parseInt(rawParams.page ?? "1", 10) || 1);

  const directory = await listArchivedRecords(
    {
      category: parsedCategory,
      query,
      deletedById: deletedBy || undefined,
      deletedFrom: parseDateParam(fromDateStr, false),
      deletedTo: parseDateParam(toDateStr, true),
      sortBy,
      sortOrder,
      page,
      pageSize: 15,
    },
    { actorContext: authContext },
  );

  const totalAllArchived = Object.values(directory.categoryCounts).reduce(
    (sum, n) => sum + n,
    0,
  );
  const hasActiveFilters = Boolean(
    parsedCategory !== "ALL" ||
      query ||
      deletedBy ||
      fromDateStr ||
      toDateStr,
  );

  const baseFilterParams = {
    category: parsedCategory,
    q: query,
    deletedBy,
    from: fromDateStr,
    to: toDateStr,
    sort: sortBy,
    order: sortOrder,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Centralized Archive
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review soft-deleted users, departments, and custom roles in one place. Restore eligible records or permanently delete obsolete ones without harming historical fleet audit integrity.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-xs">
          <span className="text-slate-500">Total Archived:</span>
          <span className="font-bold text-slate-900">{totalAllArchived}</span>
        </div>
      </section>

      {/* Dynamic Category Tabs */}
      <section className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <Link
          href={buildArchiveUrl({ ...baseFilterParams, category: "ALL", page: "1" })}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
            parsedCategory === "ALL"
              ? "bg-slate-900 text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <span>All Categories</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] ${
              parsedCategory === "ALL"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {totalAllArchived}
          </span>
        </Link>

        {directory.supportedCategories.map((cat) => {
          const isSelected = parsedCategory === cat.category;
          const count = directory.categoryCounts[cat.category] ?? 0;
          return (
            <Link
              key={cat.category}
              href={buildArchiveUrl({
                ...baseFilterParams,
                category: cat.category,
                page: "1",
              })}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                isSelected
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{cat.pluralLabel}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  isSelected
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {count}
              </span>
            </Link>
          );
        })}
      </section>

      {/* Search, Filters & Sort Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <form method="GET" action="/organization/archive" className="grid gap-3 md:grid-cols-6">
          <div className="md:col-span-2">
            <label
              htmlFor="archive-search"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Search Archived Records
            </label>
            <input
              id="archive-search"
              type="text"
              name="q"
              defaultValue={query}
              placeholder="Name, email, slug, or department..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label
              htmlFor="archive-category"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Category
            </label>
            <select
              id="archive-category"
              name="category"
              defaultValue={parsedCategory}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All Supported Categories</option>
              {directory.supportedCategories.map((cat) => (
                <option key={cat.category} value={cat.category}>
                  {cat.pluralLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="archive-deleted-by"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Deleted By
            </label>
            <select
              id="archive-deleted-by"
              name="deletedBy"
              defaultValue={deletedBy}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              <option value="">Any Administrator</option>
              {directory.deletedByOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="archive-from"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Deleted From
            </label>
            <input
              id="archive-from"
              type="date"
              name="from"
              defaultValue={fromDateStr}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="archive-to"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Deleted To
            </label>
            <input
              id="archive-to"
              type="date"
              name="to"
              defaultValue={toDateStr}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 md:col-span-6">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label
                  htmlFor="archive-sort"
                  className="mr-2 text-xs font-medium text-slate-600"
                >
                  Sort by:
                </label>
                <select
                  id="archive-sort"
                  name="sort"
                  defaultValue={sortBy}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="deletedAt">Deletion Date</option>
                  <option value="name">Record Name</option>
                </select>
              </div>
              <select
                aria-label="Sort order"
                name="order"
                defaultValue={sortOrder}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="desc">Newest / Z-A</option>
                <option value="asc">Oldest / A-Z</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <Link
                  href="/organization/archive"
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear Filters
                </Link>
              )}
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Permission Hint if Read-Only */}
      {!canRestore && !canDelete && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          You have view-only Archive access. Restoring records requires <code>ORG_ARCHIVE_RESTORE</code>, and permanent deletion requires <code>ORG_ARCHIVE_DELETE</code>.
        </div>
      )}

      {/* Results Table or Empty State */}
      {directory.items.length === 0 ? (
        <section className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            {totalAllArchived === 0
              ? "Archive is empty"
              : "No archived records match your current filters"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            {totalAllArchived === 0
              ? "Soft-deleted users, departments, and custom roles will appear here for safe restoration or permanent cleanup."
              : "Try broadening your search query, clearing the deletion date range, or switching categories."}
          </p>
          {hasActiveFilters && (
            <Link
              href="/organization/archive"
              className="mt-4 inline-flex rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset all filters
            </Link>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          <ArchiveBannerManager
            items={directory.items}
            canRestorePermission={canRestore}
            canDeletePermission={canDelete}
          />

          {/* Pagination */}
          {directory.totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
              <span>
                Showing page <strong>{directory.page}</strong> of{" "}
                <strong>{directory.totalPages}</strong> ({directory.totalCount}{" "}
                matching record{directory.totalCount === 1 ? "" : "s"})
              </span>
              <div className="flex items-center gap-2">
                {directory.page > 1 ? (
                  <Link
                    href={buildArchiveUrl({
                      ...baseFilterParams,
                      page: String(directory.page - 1),
                    })}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Previous
                  </Link>
                ) : (
                  <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-400">
                    Previous
                  </span>
                )}
                {directory.page < directory.totalPages ? (
                  <Link
                    href={buildArchiveUrl({
                      ...baseFilterParams,
                      page: String(directory.page + 1),
                    })}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Next
                  </Link>
                ) : (
                  <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-400">
                    Next
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recent Lifecycle Audit Log */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Archive Lifecycle Activity
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Audit trail for archive, restoration, and permanent deletion events. Permanently deleted user records use redacted non-PII summaries.
          </p>
        </div>

        {directory.recentAuditEvents.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">
            No archive lifecycle events have been recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Record</th>
                  <th className="px-5 py-3">Performed By</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {directory.recentAuditEvents.map((evt) => {
                  const badge = AUDIT_ACTION_BADGES[evt.action] ?? {
                    label: evt.action,
                    className: "bg-slate-100 text-slate-700",
                  };
                  return (
                    <tr key={evt.id}>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {evt.entityType}
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {evt.entityLabel}
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {evt.actorLabel}
                      </td>
                      <td className="px-5 py-3 text-slate-500">
                        {evt.reason || "—"}
                      </td>
                      <td className="px-5 py-3 text-slate-500">
                        {formatDateTime(evt.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
