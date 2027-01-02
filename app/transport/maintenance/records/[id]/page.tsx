import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteMaintenanceRecord } from "@/app/transport/maintenance/actions";
import MaintenanceContextPanel from "@/components/maintenance/maintenance-context-panel";
import MaintenanceDeleteButton from "@/components/maintenance/maintenance-delete-button";
import MaintenanceStatusBadge from "@/components/maintenance/maintenance-status";
import { getMaintenancePageState } from "@/lib/maintenance/access";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function isUuid(input: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input);
}

function formatDate(date: Date | null) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function formatTimestamp(date: Date) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Addis_Ababa",
  }).format(date);
}

export default async function MaintenanceRecordDetailsPage({
  params,
  searchParams,
}: Props) {
  const [{ id }, query, { access, organizations }] = await Promise.all([
    params,
    searchParams,
    getMaintenancePageState(),
  ]);
  const isSystemAdministrator =
    access.status === "select-organization" ||
    access.context.isSystemAdministrator;

  if (access.status === "select-organization") {
    return (
      <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950 dark:text-slate-50">Maintenance record</h1>
        <MaintenanceContextPanel
          isSystemAdministrator
          organizations={organizations}
        />
      </main>
    );
  }
  if (!isUuid(id)) notFound();

  const record = await prisma.maintenanceRecord.findFirst({
    where: {
      id,
      organizationId: access.context.organizationId,
      deletedAt: null,
    },
    include: {
      vehicle: {
        select: {
          registrationNumber: true,
          make: true,
          model: true,
          year: true,
        },
      },
    },
  });
  if (!record) notFound();

  const authContext = isSystemAdministrator ? null : await getAuthorizationContext();
  const canUpdate =
    isSystemAdministrator ||
    Boolean(authContext?.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE));
  const canDelete =
    isSystemAdministrator ||
    Boolean(authContext?.hasPermission(PERMISSIONS.MAINTENANCE_DELETE));

  const success = typeof query.success === "string" ? query.success : "";

  return (
    <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <MaintenanceContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={access.context.organizationId}
          organizationName={access.context.organizationName}
          organizations={organizations}
        />

        {/* Header Card */}
        <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <Link
            href="/transport/maintenance/records"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Back to Records
          </Link>

          <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
                  <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                  </svg>
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{record.title}</h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Service Date: {formatDate(record.maintenanceDate)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                <MaintenanceStatusBadge status={record.status} />
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/30 px-3 py-1 text-xs font-semibold text-blue-800 dark:text-blue-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {record.maintenanceType}
                </span>
              </div>
            </div>

            {(canUpdate || canDelete) && (
              <div className="flex gap-3">
                {canUpdate && (
                  <Link
                    href={`/transport/maintenance/records/${record.id}/edit`}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                    Edit Record
                  </Link>
                )}
                {canDelete && (
                  <form action={deleteMaintenanceRecord}>
                    <input type="hidden" name="id" value={record.id} />
                    <MaintenanceDeleteButton label="Delete" />
                  </form>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Success Message */}
        {success === "updated" && (
          <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
            <svg className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" viewBox="0 0 16 16" fill="none">
              <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Maintenance record updated successfully.
          </div>
        )}

        {/* Service Information Section */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Service Information</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Details about the maintenance service performed
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Vehicle */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Vehicle
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {[record.vehicle.registrationNumber, record.vehicle.year, record.vehicle.make, record.vehicle.model].filter(Boolean).join(" ")}
              </dd>
            </div>

            {/* Maintenance Type */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Maintenance Type
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50 capitalize">
                {record.maintenanceType.toLowerCase()}
              </dd>
            </div>

            {/* Service Date */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Service Date
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {formatDate(record.maintenanceDate)}
              </dd>
            </div>

            {/* Odometer */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Odometer Reading
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {record.odometer ? `${record.odometer} km` : "—"}
              </dd>
            </div>

            {/* Cost */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Cost
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {record.cost ? `${record.cost} ETB` : "—"}
              </dd>
            </div>

            {/* Service Provider */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Service Provider
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {record.serviceProvider ?? "—"}
              </dd>
            </div>

            {/* Created */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Created
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {formatTimestamp(record.createdAt)}
              </dd>
            </div>

            {/* Last Updated */}
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Last Updated
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {formatTimestamp(record.updatedAt)}
              </dd>
            </div>

            {/* Description */}
            {record.description && (
              <div className="sm:col-span-2 rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Description
                </dt>
                <dd className="text-sm font-medium text-slate-900 dark:text-slate-50 whitespace-pre-wrap">
                  {record.description}
                </dd>
              </div>
            )}

            {/* Notes */}
            {record.notes && (
              <div className="sm:col-span-2 rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-3 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Notes
                </dt>
                <dd className="text-sm font-medium text-slate-900 dark:text-slate-50 whitespace-pre-wrap">
                  {record.notes}
                </dd>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}