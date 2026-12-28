import Link from "next/link";
import type { PlatformOrganizationDetails } from "@/lib/admin/organizations";
import {
  formatOrganizationAddress,
  formatOrganizationType,
  getSafeWebsiteUrl,
} from "@/lib/admin/organization-helpers";
import { formatAddisDateTime } from "@/lib/date-format";
import type { OrganizationStatusHistoryItem } from "@/lib/platform-organizations/organization-status-types";
import OrganizationStatusBadge from "./organization-status-badge";
import OrganizationStatusDialog from "./organization-status-dialog";
import OrganizationStatusHistory from "./organization-status-history";

type OrganizationDetailsProps = {
  organization: PlatformOrganizationDetails;
  statusHistory: OrganizationStatusHistoryItem[];
};

export default function OrganizationDetails({
  organization,
  statusHistory,
}: OrganizationDetailsProps) {
  const formattedAddress = formatOrganizationAddress(organization);
  const safeWebsiteUrl = getSafeWebsiteUrl(organization.website);

  const statItems = [
    {
      label: "Users",
      value: organization.statistics.users,
      detail: "Non-deleted user accounts",
    },
    {
      label: "Departments",
      value: organization.statistics.departments,
      detail: "Non-deleted departments",
    },
    {
      label: "Vehicles",
      value: organization.statistics.vehicles,
      detail: "Non-deleted fleet vehicles",
    },
    {
      label: "Drivers",
      value: organization.statistics.drivers,
      detail: "Non-deleted driver records",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <Link
          href="/admin/organizations"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 transition hover:text-blue-800"
        >
          <span aria-hidden="true">←</span>
          Back to organizations
        </Link>

        <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Platform organization profile
            </p>
            <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              {organization.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span className="rounded-md border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                {organization.code ?? "No code assigned"}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                •
              </span>
              <span>{formatOrganizationType(organization.organizationType)}</span>
            </div>
          </div>

          <div className="flex flex-col items-start gap-3 sm:items-end">
            <OrganizationStatusBadge status={organization.status} size="md" />
            <OrganizationStatusDialog
              organizationId={organization.id}
              organizationName={organization.name}
              currentStatus={organization.status}
            />
          </div>
        </div>
      </div>

      {/* Operational statistics */}
      <section aria-label="Operational statistics">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Operational overview
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statItems.map((item) => (
            <article
              key={item.label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <p className="text-sm font-medium text-slate-500">{item.label}</p>
              <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
                {item.value.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-slate-400">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Primary profile and contact information */}
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-6 py-4">
              <h2 className="font-semibold text-slate-950">
                Organization Profile
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Registered identity and classification stored on the platform.
              </p>
            </div>

            <dl className="grid gap-x-8 gap-y-5 px-6 py-5 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Organization Name
                </dt>
                <dd className="mt-1 break-words text-sm font-medium text-slate-900">
                  {organization.name}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Organization Code
                </dt>
                <dd className="mt-1 font-mono text-sm font-medium text-slate-900">
                  {organization.code ?? "Not assigned"}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Organization Type
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {formatOrganizationType(organization.organizationType)}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Estimated Fleet Size
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {organization.estimatedFleetSize
                    ? `${organization.estimatedFleetSize} vehicles`
                    : "Not specified"}
                </dd>
              </div>

              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Website
                </dt>
                <dd className="mt-1 break-all text-sm font-medium text-slate-900">
                  {safeWebsiteUrl ? (
                    <a
                      href={safeWebsiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 underline hover:text-blue-800"
                    >
                      {organization.website}
                      <span aria-hidden="true">↗</span>
                    </a>
                  ) : organization.website ? (
                    <span>{organization.website}</span>
                  ) : (
                    <span className="font-normal text-slate-400">
                      Not provided
                    </span>
                  )}
                </dd>
              </div>

              <div className="sm:col-span-2 border-t border-slate-100 pt-5">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Description
                </dt>
                <dd className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                  {organization.description || "No description provided."}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-6 py-4">
              <h2 className="font-semibold text-slate-950">
                Contact &amp; Address
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Official institutional contact details and registered location.
              </p>
            </div>

            <dl className="grid gap-x-8 gap-y-5 px-6 py-5 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Contact Email
                </dt>
                <dd className="mt-1 break-all text-sm font-medium text-slate-900">
                  {organization.contactEmail || (
                    <span className="font-normal text-slate-400">
                      Not provided
                    </span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Phone Number
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {organization.phone || (
                    <span className="font-normal text-slate-400">
                      Not provided
                    </span>
                  )}
                </dd>
              </div>

              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Address
                </dt>
                <dd className="mt-1 break-words text-sm font-medium text-slate-900">
                  {formattedAddress || (
                    <span className="font-normal text-slate-400">
                      Not provided
                    </span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Country
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {organization.country || (
                    <span className="font-normal text-slate-400">
                      Not specified
                    </span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Region / State
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {organization.region || (
                    <span className="font-normal text-slate-400">
                      Not specified
                    </span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  City
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {organization.city || (
                    <span className="font-normal text-slate-400">
                      Not specified
                    </span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Street Address
                </dt>
                <dd className="mt-1 break-words text-sm font-medium text-slate-900">
                  {organization.streetAddress || (
                    <span className="font-normal text-slate-400">
                      Not provided
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <OrganizationStatusHistory history={statusHistory} />
        </div>

        {/* Status and metadata sidebar */}
        <aside className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-6 py-4">
              <h2 className="font-semibold text-slate-950">
                Status &amp; Metadata
              </h2>
            </div>

            <dl className="divide-y divide-slate-100 px-6 py-2 text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-slate-500">Current status</dt>
                <dd>
                  <OrganizationStatusBadge status={organization.status} />
                </dd>
              </div>

              <div className="py-3">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Organization ID
                </dt>
                <dd className="mt-1 break-all font-mono text-xs text-slate-700">
                  {organization.id}
                </dd>
              </div>

              <div className="py-3">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Created
                </dt>
                <dd className="mt-1 text-slate-900">
                  {formatAddisDateTime(organization.createdAt)}
                </dd>
              </div>

              <div className="py-3">
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Last updated
                </dt>
                <dd className="mt-1 text-slate-900">
                  {formatAddisDateTime(organization.updatedAt)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-blue-100 bg-blue-50/70 p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Data isolation
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              Individual user accounts and operational records remain isolated
              within this organization&apos;s workspace. Changing status
              restricts or restores access without deleting any data. Counts
              exclude soft-deleted records.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
