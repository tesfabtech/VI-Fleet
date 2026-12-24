import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { VehicleEventType, VehicleEventStatus } from "@prisma/client";
import { auth } from "@/auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { listEvents } from "../actions";
import { EventsTable } from "@/components/monitoring/events-table";
import { EventFilters } from "@/components/monitoring/event-filters";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const EVENT_TYPES: VehicleEventType[] = [
  "PROLONGED_IDLE",
  "EXTENDED_INACTIVITY",
  "UNUSUAL_STOP",
  "SPEED_THRESHOLD_VIOLATION",
  "GPS_OFFLINE_ALERT",
];

const STATUSES: VehicleEventStatus[] = ["ACTIVE", "RESOLVED", "DISMISSED"];
const SEVERITIES = ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"];
const PAGE_SIZE = 20;

type PageProps = {
  searchParams: Promise<{
    eventType?: string;
    status?: string;
    severity?: string;
    vehicleId?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: string;
  }>;
};

export default async function MonitoringEventsPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const authContext = await getAuthorizationContext();
  if (!authContext || !authContext.organizationId) notFound();

  if (!authContext.hasPermission("gps:view")) {
    notFound();
  }

  const params = await searchParams;

  // Parse and validate filters
  const eventTypeFilter = params.eventType && EVENT_TYPES.includes(params.eventType as VehicleEventType)
    ? (params.eventType as VehicleEventType)
    : undefined;
  const statusFilter = params.status && STATUSES.includes(params.status as VehicleEventStatus)
    ? (params.status as VehicleEventStatus)
    : undefined;
  const severityFilter = params.severity && SEVERITIES.includes(params.severity)
    ? params.severity
    : undefined;
  const vehicleIdFilter = params.vehicleId?.trim() || undefined;
  const dateFrom = params.dateFrom || undefined;
  const dateTo = params.dateTo || undefined;
  const currentPage = Math.max(1, Number(params.page) || 1);

  // Build filter object for API
  const filters: Parameters<typeof listEvents>[0] = {
    limit: PAGE_SIZE,
    offset: (currentPage - 1) * PAGE_SIZE,
  };

  if (eventTypeFilter) filters.eventTypes = [eventTypeFilter];
  if (statusFilter) filters.statuses = [statusFilter];
  if (severityFilter) filters.severities = [severityFilter];
  if (vehicleIdFilter) filters.vehicleIds = [vehicleIdFilter];
  if (dateFrom) filters.dateFrom = dateFrom;
  if (dateTo) filters.dateTo = dateTo;

  // Fetch events
  const result = await listEvents(filters);

  if (!result.success) {
    return (
      <main className="space-y-6">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5">
          <h2 className="font-semibold text-rose-900">Failed to load events</h2>
          <p className="mt-1 text-sm text-rose-700">{result.error}</p>
        </div>
      </main>
    );
  }

  const { events, pagination } = result.data;
  const totalPages = Math.ceil(pagination.total / PAGE_SIZE);

  // Count by status for quick stats
  const activeCount = events.filter(e => e.status === "ACTIVE").length;
  const acknowledgedCount = events.filter(e => e.acknowledgedAt !== null).length;

  return (
    <main className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/transport/monitoring"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              ← Monitoring Dashboard
            </Link>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Vehicle Events & Alerts
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Monitor and manage detected vehicle events requiring attention
          </p>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total Events</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{pagination.total}</p>
          <p className="mt-0.5 text-xs text-slate-500">Matching current filters</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">Active</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{activeCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">On current page</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">Acknowledged</p>
          <p className="mt-1 text-2xl font-bold text-blue-600">{acknowledgedCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">On current page</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">Page</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {currentPage} / {totalPages || 1}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">{PAGE_SIZE} per page</p>
        </div>
      </div>

      {/* Filters */}
      <EventFilters
        currentFilters={{
          eventType: eventTypeFilter,
          status: statusFilter,
          severity: severityFilter,
          vehicleId: vehicleIdFilter,
          dateFrom,
          dateTo,
        }}
        eventTypes={EVENT_TYPES}
        statuses={STATUSES}
        severities={SEVERITIES}
      />

      {/* Events Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Events Log</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {pagination.total} total events
            </p>
          </div>
        </div>

        <EventsTable events={events} canManage={authContext.hasPermission("gps:manage")} />

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-500">
              Showing {pagination.offset + 1} - {Math.min(pagination.offset + PAGE_SIZE, pagination.total)} of {pagination.total}
            </p>
            <div className="flex gap-2">
              {currentPage > 1 && (
                <Link
                  href={`/transport/monitoring/events?${new URLSearchParams({
                    ...params,
                    page: String(currentPage - 1),
                  }).toString()}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ← Previous
                </Link>
              )}
              {pagination.hasMore && (
                <Link
                  href={`/transport/monitoring/events?${new URLSearchParams({
                    ...params,
                    page: String(currentPage + 1),
                  }).toString()}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Next →
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
