import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import OrganizationFilters from "@/components/admin/organizations/organization-filters";
import OrganizationTable from "@/components/admin/organizations/organization-table";
import {
  buildOrganizationDirectoryHref,
  type RawOrganizationSearchParams,
} from "@/lib/admin/organization-helpers";
import { listPlatformOrganizations } from "@/lib/admin/organizations";
import { ForbiddenError, UnauthorizedError } from "@/lib/rbac/types";

export const dynamic = "force-dynamic";

export default async function AdminOrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<RawOrganizationSearchParams>;
}) {
  const params = await searchParams;

  let result;
  try {
    result = await listPlatformOrganizations(params);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      notFound();
    }
    throw err;
  }

  const { organizations, totalCount, page, pageSize, pageCount, query } =
    result;
  const startItem = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, totalCount);

  return (
    <main className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span>
            Admin dashboard
          </Link>

          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-950">
            Organizations
          </h1>

          <p className="mt-1 text-sm text-slate-600">
            Browse registered organizations on VI-Fleet and inspect read-only
            profile details and operational counts.
          </p>
        </div>

        <p className="text-sm font-medium text-slate-600">
          {totalCount.toLocaleString()}{" "}
          {totalCount === 1 ? "organization" : "organizations"}
        </p>
      </header>

      <OrganizationFilters
        search={query.search}
        status={query.status}
        organizationType={query.organizationType}
        hasActiveFilters={query.hasActiveFilters}
      />

      {query.invalidFilterNotice && (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
        >
          {query.invalidFilterNotice}
        </p>
      )}

      <OrganizationTable
        organizations={organizations}
        hasActiveFilters={query.hasActiveFilters}
      />

      {pageCount > 1 && (
        <nav
          aria-label="Organizations pagination"
          className="flex flex-col items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs sm:flex-row"
        >
          <p className="text-sm text-slate-600">
            Showing{" "}
            <span className="font-semibold text-slate-900">
              {startItem.toLocaleString()}–{endItem.toLocaleString()}
            </span>{" "}
            of{" "}
            <span className="font-semibold text-slate-900">
              {totalCount.toLocaleString()}
            </span>{" "}
            (Page {page} of {pageCount})
          </p>

          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link
                href={buildOrganizationDirectoryHref({
                  page: page - 1,
                  search: query.search,
                  status: query.status,
                  organizationType: query.organizationType,
                })}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                ← Previous
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-400"
              >
                ← Previous
              </span>
            )}

            {page < pageCount ? (
              <Link
                href={buildOrganizationDirectoryHref({
                  page: page + 1,
                  search: query.search,
                  status: query.status,
                  organizationType: query.organizationType,
                })}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Next →
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-400"
              >
                Next →
              </span>
            )}
          </div>
        </nav>
      )}
    </main>
  );
}
