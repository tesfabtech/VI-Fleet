import Link from "next/link";
import type { VehicleEventType, VehicleEventStatus } from "@prisma/client";

interface EventItem {
  id: string;
  vehicleId: string;
  vehicleName: string;
  licensePlate: string | null;
  departmentName: string | null;
  eventType: VehicleEventType;
  status: VehicleEventStatus;
  severity: string;
  detectedAt: Date;
  metadata: any;
}

interface ActiveEventsCardProps {
  events: EventItem[];
  totalEvents: number;
}

const eventTypeLabels: Record<VehicleEventType, string> = {
  PROLONGED_IDLE: "Prolonged Idle",
  EXTENDED_INACTIVITY: "Extended Inactivity",
  UNUSUAL_STOP: "Unusual Stop",
  SPEED_THRESHOLD_VIOLATION: "Speed Violation",
  GPS_OFFLINE_ALERT: "GPS Offline",
};

const severityColors = {
  INFO: "border-blue-200 bg-blue-50 text-blue-800",
  LOW: "border-slate-300 bg-slate-100 text-slate-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-800",
  HIGH: "border-orange-200 bg-orange-50 text-orange-800",
  CRITICAL: "border-rose-200 bg-rose-50 text-rose-800",
};

function formatTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - new Date(date).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(date).toLocaleDateString();
}

export function ActiveEventsCard({ events, totalEvents }: ActiveEventsCardProps) {
  const displayEvents = events.slice(0, 5); // Show top 5
  const hasMore = totalEvents > displayEvents.length;

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
      <div className="flex items-center justify-between border-b border-amber-200 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Active Events & Alerts</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Recent monitoring events requiring attention
          </p>
        </div>
        <Link
          href="/admin/monitoring/events"
          className="text-xs font-semibold text-blue-600 hover:underline"
        >
          View all ({totalEvents}) →
        </Link>
      </div>

      <div className="mt-4 space-y-2">
        {displayEvents.map(event => (
          <Link
            key={event.id}
            href={`/admin/monitoring/events/${event.id}`}
            className="block rounded-xl border border-slate-200 bg-white p-3 transition hover:border-blue-300"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    severityColors[event.severity as keyof typeof severityColors] || severityColors.LOW
                  }`}>
                    {event.severity}
                  </span>
                  <span className="text-xs font-semibold text-slate-900">
                    {eventTypeLabels[event.eventType]}
                  </span>
                  <span className="text-xs text-slate-500">•</span>
                  <span className="text-xs text-slate-600">{formatTimeAgo(event.detectedAt)}</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-700">
                  <span className="font-semibold">{event.vehicleName}</span>
                  {event.licensePlate && (
                    <>
                      <span className="text-slate-400">•</span>
                      <span>{event.licensePlate}</span>
                    </>
                  )}
                  {event.departmentName && (
                    <>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-500">{event.departmentName}</span>
                    </>
                  )}
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-blue-600">View →</span>
            </div>
          </Link>
        ))}
      </div>

      {hasMore && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-100/50 px-3 py-2 text-center">
          <Link
            href="/admin/monitoring/events"
            className="text-xs font-semibold text-amber-900 hover:underline"
          >
            + {totalEvents - displayEvents.length} more active events
          </Link>
        </div>
      )}

      {displayEvents.length === 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="text-sm font-semibold text-slate-800">No active events</p>
          <p className="mt-1 text-xs text-slate-500">All vehicles operating normally</p>
        </div>
      )}
    </section>
  );
}
