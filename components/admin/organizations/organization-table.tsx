import Link from "next/link";
import type { PlatformOrganizationListItem } from "@/lib/admin/organizations";
import {
  formatOrganizationDate,
  formatOrganizationType,
} from "@/lib/admin/organization-helpers";
import OrganizationStatusBadge from "./organization-status-badge";

type OrganizationTableProps = {
  organizations: PlatformOrganizationListItem[];
  hasActiveFilters: boolean;
};

export default function OrganizationTable({
  organizations,
  hasActiveFilters,
}: OrganizationTableProps) {
  if (organizations.length === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-lg font-semibold text-slate-500">
          {hasActiveFilters ? "⌕" : "▤"}
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-900">
          {hasActiveFilters
            ? "No organizations match your search or filters"
            : "No organizations registered yet"}
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          {hasActiveFilters
            ? "Try adjusting your search query, status, or organization type filters to see more results."
            : "Approved organizations will appear in this directory once onboarding creates them."}
        </p>
        {hasActiveFilters && (
          <Link
            href="/admin/organizations"
            className="mt-5 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Clear filters
          </Link>
        )}
      </section>
    );
  }

  return (
    <>
      {/* Mobile card layout */}
      <div className="grid gap-3 md:hidden">
        {organizations.map((org) => (
          <article
            key={org.id}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  href={`/admin/organizations/${org.id}`}
                  className="block truncate font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                >
                  {org.name}
                </Link>
                <p className="mt-0.5 font-mono text-xs text-slate-500">
                  {org.code ?? "No code assigned"}
                </p>
              </div>
              <OrganizationStatusBadge status={org.status} />
            </div>

            <dl className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-400 uppercase tracking-wide">
                  Type
                </dt>
                <dd className="mt-0.5 text-slate-700">
                  {formatOrganizationType(org.organizationType)}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400 uppercase tracking-wide">
                  Created
                </dt>
                <dd className="mt-0.5 text-slate-700">
                  {formatOrganizationDate(org.createdAt)}
                </dd>
              </div>
              {(org.contactEmail || org.phone) && (
                <div className="sm:col-span-2">
                  <dt className="font-medium text-slate-400 uppercase tracking-wide">
                    Contact
                  </dt>
                  <dd className="mt-0.5 space-y-0.5 text-slate-700">
                    {org.contactEmail && (
                      <p className="break-all">{org.contactEmail}</p>
                    )}
                    {org.phone && <p>{org.phone}</p>}
                  </dd>
                </div>
              )}
            </dl>

            <div className="border-t border-slate-100 pt-2.5 text-right">
              <Link
                href={`/admin/organizations/${org.id}`}
                className="text-sm font-semibold text-blue-700 hover:text-blue-800 hover:underline"
              >
                View details →
              </Link>
            </div>
          </article>
        ))}
      </div>

      {/* Desktop table layout */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs md:block">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3.5">
                  Organization
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Type
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Contact
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Created
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Status
                </th>
                <th scope="col" className="px-5 py-3.5 text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {organizations.map((org) => (
                <tr key={org.id} className="transition hover:bg-slate-50/80">
                  <td className="px-5 py-4">
                    <Link
                      href={`/admin/organizations/${org.id}`}
                      className="font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                    >
                      {org.name}
                    </Link>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                      {org.code ?? "No code"}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-700">
                    {formatOrganizationType(org.organizationType)}
                  </td>
                  <td className="px-5 py-4 text-slate-600">
                    {org.contactEmail || org.phone ? (
                      <div className="space-y-0.5">
                        {org.contactEmail && (
                          <p className="max-w-xs truncate text-slate-700">
                            {org.contactEmail}
                          </p>
                        )}
                        {org.phone && (
                          <p className="whitespace-nowrap text-xs text-slate-500">
                            {org.phone}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">Not provided</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                    {formatOrganizationDate(org.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4">
                    <OrganizationStatusBadge status={org.status} />
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-right">
                    <Link
                      href={`/admin/organizations/${org.id}`}
                      className="font-semibold text-blue-700 hover:text-blue-800 hover:underline"
                    >
                      View details →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
