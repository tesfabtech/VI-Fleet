import Link from "next/link";
import type { OrganizationStatus, OrganizationType } from "@prisma/client";
import {
  formatOrganizationStatus,
  formatOrganizationType,
  ORGANIZATION_SEARCH_MAX_LENGTH,
  ORGANIZATION_STATUS_VALUES,
  ORGANIZATION_TYPE_VALUES,
} from "@/lib/admin/organization-helpers";

type OrganizationFiltersProps = {
  search: string;
  status: OrganizationStatus | undefined;
  organizationType: OrganizationType | undefined;
  hasActiveFilters: boolean;
};

export default function OrganizationFilters({
  search,
  status,
  organizationType,
  hasActiveFilters,
}: OrganizationFiltersProps) {
  return (
    <form
      method="GET"
      action="/admin/organizations"
      aria-label="Filter organizations"
      className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-[minmax(14rem,1fr)_11rem_13rem_auto_auto]"
    >
      <div>
        <label htmlFor="org-search" className="sr-only">
          Search by organization name or code
        </label>
        <input
          id="org-search"
          name="q"
          type="search"
          maxLength={ORGANIZATION_SEARCH_MAX_LENGTH}
          defaultValue={search}
          placeholder="Search by name or code..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
        />
      </div>

      <div>
        <label htmlFor="org-status" className="sr-only">
          Filter by status
        </label>
        <select
          id="org-status"
          name="status"
          defaultValue={status ?? ""}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
        >
          <option value="">All statuses</option>
          {ORGANIZATION_STATUS_VALUES.map((value) => (
            <option key={value} value={value}>
              {formatOrganizationStatus(value)}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="org-type" className="sr-only">
          Filter by organization type
        </label>
        <select
          id="org-type"
          name="type"
          defaultValue={organizationType ?? ""}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
        >
          <option value="">All types</option>
          {ORGANIZATION_TYPE_VALUES.map((value) => (
            <option key={value} value={value}>
              {formatOrganizationType(value)}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
      >
        Apply filters
      </button>

      {hasActiveFilters ? (
        <Link
          href="/admin/organizations"
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Clear filters
        </Link>
      ) : (
        <span
          aria-hidden="true"
          className="hidden lg:inline-flex items-center justify-center rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-300 select-none"
        >
          Clear filters
        </span>
      )}
    </form>
  );
}
