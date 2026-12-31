import Link from "next/link";
import { getMaintenancePageState } from "@/lib/maintenance/access";
import {
  getActivePreventiveSchedulesPage,
} from "@/lib/maintenance/queries";
import { getMaintenanceScheduleAlert } from "@/lib/maintenance/business-logic";
import { PERMISSIONS, requireAuthorizationContext } from "@/lib/rbac";
import MaintenanceStatusBadge from "@/components/maintenance/maintenance-status";
import { TmOccurrencesPanel } from "@/components/maintenance/tm-occurrences-panel";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const statusValues = [
  "UPCOMING",
  "DUE",
  "OVERDUE",
  "COMPLETED",
  "VERIFIED",
] as const;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(value: string | undefined): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}

function formatDate(date: Date | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function formatDecimal(value: import("@prisma/client").Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toString();
}

function serviceStatusStyles(status: string): string {
  switch (status) {
    case "UPCOMING": return "bg-amber-50 text-amber-800 border-amber-200";
    case "DUE": return "bg-orange-50 text-orange-800 border-orange-200";
    case "OVERDUE": return "bg-red-50 text-red-700 border-red-200";
    case "COMPLETED": return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "VERIFIED": return "bg-slate-100 text-slate-600 border-slate-200";
    default: return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export default async function ActiveScheduledMaintenancePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">
          Active Scheduled Maintenance
        </h1>
        <p className="text-sm text-slate-600">
          Organization context is required to view scheduled maintenance.
        </p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  const pageInput = Number(value(params.page) || "1");
  const page = Number.isSafeInteger(pageInput)
    ? Math.max(1, Math.min(pageInput, 100000))
    : 1;

  const search = value(params.search).trim().slice(0, 100);
  const vehicleIdInput = value(params.vehicleId).trim();
  const serviceStatusInput = value(params.serviceStatus).toUpperCase();
  const fromInput = value(params.from).trim();
  const toInput = value(params.to).trim();

  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (fromInput) {
    fromDate = new Date(fromInput);
    if (isNaN(fromDate.getTime())) fromDate = undefined;
  }
  if (toInput) {
    toDate = new Date(toInput);
    if (isNaN(toDate.getTime())) toDate = undefined;
  }

  const filters: Record<string, string> = {};
  if (search) filters.search = search;
  if (isValidUuid(vehicleIdInput)) filters.vehicleId = vehicleIdInput;
  if (statusValues.includes(serviceStatusInput as any))
    filters.serviceStatus = serviceStatusInput;
  if (fromDate) filters.from = fromDate.toISOString();
  if (toDate) filters.to = toDate.toISOString();

  const queryString = new URLSearchParams(filters).toString();

  let result: any = {
    schedules: [],
    total: 0,
    page: 1,
    pageCount: 0,
    vehicles: [],
  };
  let fetchError: string | null = null;

  try {
    const hasViewPermission =
      isSystemAdministrator ||
      context.hasPermission(PERMISSIONS.MAINTENANCE_VIEW, { organizationId });
    if (hasViewPermission) {
      result = await getActivePreventiveSchedulesPage(organizationId, page, {
        search: filters.search ?? undefined,
        vehicleId: filters.vehicleId ?? undefined,
        serviceStatus: filters.serviceStatus ?? undefined,
        from: fromDate,
        to: toDate,
      });
    } else {
      fetchError = "You do not have permission to view scheduled maintenance.";
    }
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Failed to load scheduled maintenance.";
  }

  const filterValues = {
    search,
    vehicleId: filters.vehicleId ?? "",
    serviceStatus: filters.serviceStatus ?? "",
    from: fromInput,
    to: toInput,
  };

  const canComplete =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
      organizationId,
    });
  const canVerify =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, {
      organizationId,
    });

  return (
    <main className="space-y-5 p-4 sm:space-y-6 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/transport/maintenance"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Maintenance Dashboard
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-950">
            Active Scheduled Maintenance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track active preventive maintenance schedules. Complete and verify
            service work as it progresses.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canComplete && (
            <Link
              href="/transport/maintenance/schedules/new"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Create Service Schedule
            </Link>
          )}
        </div>
      </header>

      <TmOccurrencesPanel organizationId={organizationId} />

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{fetchError}</p>
        </div>
      )}

      {/* Filters */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <form className="grid grid-cols-1 gap-4 sm:grid-cols-4 lg:grid-cols-6" action={""} method="get">
          <div className="col-span-1 sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Search
            </label>
            <input
              name="search"
              defaultValue={filterValues.search}
              placeholder="Schedule number, vehicle registration…"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vehicle
            </label>
            <input
              name="vehicleId"
              defaultValue={filterValues.vehicleId}
              placeholder="Vehicle UUID"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Service Status
            </label>
            <select
              name="serviceStatus"
              defaultValue={filterValues.serviceStatus}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All statuses</option>
              {statusValues.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0) + s.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              From
            </label>
            <input
              name="from"
              type="date"
              defaultValue={filterValues.from}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              To
            </label>
            <input
              name="to"
              type="date"
              defaultValue={filterValues.to}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div className="col-span-1 sm:col-span-2 flex items-end gap-2">
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Apply Filters
            </button>
            <Link
              href="/transport/maintenance/scheduled"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear Filters
            </Link>
          </div>
        </form>
      </section>

      {/* Active Scheduled Maintenance Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-4">Schedule Number</th>
                <th className="px-3 pr-4">Vehicle</th>
                <th className="px-3 py-3 text-right">Scheduled Service Date</th>
                <th className="px-3 py-3 text-right">Remaining Mileage</th>
                <th className="px-3 py-3 text-center">Service Status</th>
                <th className="py-3 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.schedules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No active preventive maintenance schedules found.
                    {canComplete && (
                      <p className="mt-2 text-sm">
                        <Link
                          href="/transport/maintenance/schedules/new"
                          className="text-blue-700 hover:underline font-medium"
                        >
                          Create your first service schedule
                        </Link>
                      </p>
                    )}
                  </td>
                </tr>
              ) : (
                result.schedules.map((s: any) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 text-slate-700">
                      {s.id.slice(0, 8)}
                    </td>
                    <td className="py-3 pr-4">
                      <Link
                        href={`/transport/vehicles/${s.vehicleId}`}
                        className="font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {s.vehicle.registrationNumber || "—"}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {[s.vehicle.make, s.vehicle.model]
                          .filter(Boolean)
                          .join(" ") || "—"}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">
                      {formatDate(s.nextServiceDate)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">
                      {s.vehicle.remainingMileage !== null
                        ? `${formatDecimal(s.vehicle.remainingMileage)} km`
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${serviceStatusStyles(
                          s.serviceStatus || "SCHEDULED",
                        )}`}
                      >
                        {s.serviceStatus
                          ? s.serviceStatus.charAt(0) +
                            s.serviceStatus.slice(1).toLowerCase()
                          : "Scheduled"}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <ActionCell
                        schedule={s}
                        canComplete={canComplete}
                        canVerify={canVerify}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {result.pageCount > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Showing {result.page} of {result.pageCount} pages ({result.total} total)
            </p>
            <div className="flex gap-1">
              {result.page > 1 && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(result.page - 1) }).toString()}`}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Prev
                </Link>
              )}
              {result.page < result.pageCount && (
                <Link
                  href={`?${new URLSearchParams({ ...filterValues, page: String(result.page + 1) }).toString()}`}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Next
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function ActionCell({
  schedule,
  canComplete,
  canVerify,
}: {
  schedule: any;
  canComplete: boolean;
  canVerify: boolean;
}) {
  const serviceStatus = schedule.serviceStatus;
  const isCompleted = serviceStatus === "COMPLETED";
  const isVerified = serviceStatus === "VERIFIED";

  return (
    <div className="flex flex-col gap-1">
      <Link
        href={`/transport/maintenance/schedules/${schedule.id}`}
        className="text-xs font-semibold text-blue-700 hover:underline"
      >
        View
      </Link>
      {!isCompleted && !isVerified && canComplete && (
        <Link
          href={`/transport/maintenance/scheduled/complete?scheduleId=${schedule.id}&vehicleId=${schedule.vehicleId}`}
          className="text-xs font-semibold text-blue-700 hover:underline"
        >
          Complete
        </Link>
      )}
      {isCompleted && canVerify && (
        <Link
          href={`/transport/maintenance/scheduled/verify?scheduleId=${schedule.id}`}
          className="text-xs font-semibold text-blue-700 hover:underline"
        >
          Verify
        </Link>
      )}
    </div>
  );
}
