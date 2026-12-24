import Link from "next/link";
import type { VehicleEventType, VehicleEventStatus } from "@prisma/client";

interface EventFiltersProps {
  currentFilters: {
    eventType?: VehicleEventType;
    status?: VehicleEventStatus;
    severity?: string;
    vehicleId?: string;
    dateFrom?: string;
    dateTo?: string;
  };
  eventTypes: VehicleEventType[];
  statuses: VehicleEventStatus[];
  severities: string[];
}

const eventTypeLabels: Record<VehicleEventType, string> = {
  PROLONGED_IDLE: "Prolonged Idle",
  EXTENDED_INACTIVITY: "Extended Inactivity",
  UNUSUAL_STOP: "Unusual Stop",
  SPEED_THRESHOLD_VIOLATION: "Speed Violation",
  GPS_OFFLINE_ALERT: "GPS Offline",
};

export function EventFilters({
  currentFilters,
  eventTypes,
  statuses,
  severities,
}: EventFiltersProps) {
  const hasActiveFilters = Object.values(currentFilters).some(v => v !== undefined);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      {/* Status Pills */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 mb-3">
        <span className="text-xs font-semibold text-slate-600 uppercase">Status:</span>
        <Link
          href="/admin/monitoring/events"
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            !currentFilters.status
              ? "bg-blue-600 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          All
        </Link>
        {statuses.map(status => (
          <Link
            key={status}
            href={`/admin/monitoring/events?status=${status}`}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              currentFilters.status === status
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {status}
          </Link>
        ))}
      </div>

      {/* Filter Form */}
      <form action="/admin/monitoring/events" method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Preserve status filter if set */}
        {currentFilters.status && (
          <input type="hidden" name="status" value={currentFilters.status} />
        )}

        {/* Event Type */}
        <div>
          <label htmlFor="eventType" className="mb-1 block text-xs font-medium text-slate-600">
            Event type
          </label>
          <select
            id="eventType"
            name="eventType"
            defaultValue={currentFilters.eventType || ""}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All types</option>
            {eventTypes.map(type => (
              <option key={type} value={type}>
                {eventTypeLabels[type]}
              </option>
            ))}
          </select>
        </div>

        {/* Severity */}
        <div>
          <label htmlFor="severity" className="mb-1 block text-xs font-medium text-slate-600">
            Severity
          </label>
          <select
            id="severity"
            name="severity"
            defaultValue={currentFilters.severity || ""}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All severities</option>
            {severities.map(severity => (
              <option key={severity} value={severity}>
                {severity}
              </option>
            ))}
          </select>
        </div>

        {/* Date From */}
        <div>
          <label htmlFor="dateFrom" className="mb-1 block text-xs font-medium text-slate-600">
            From date
          </label>
          <input
            id="dateFrom"
            name="dateFrom"
            type="date"
            defaultValue={currentFilters.dateFrom || ""}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </div>

        {/* Date To */}
        <div>
          <label htmlFor="dateTo" className="mb-1 block text-xs font-medium text-slate-600">
            To date
          </label>
          <input
            id="dateTo"
            name="dateTo"
            type="date"
            defaultValue={currentFilters.dateTo || ""}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Apply filters
          </button>
          {hasActiveFilters && (
            <Link
              href="/admin/monitoring/events"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear all
            </Link>
          )}
        </div>
      </form>
    </div>
  );
}
