"use client";

import Link from "next/link";

interface Event {
  id: string;
  vehicleId: string;
  vehicleName: string;
  licensePlate: string | null;
  eventType: string;
  severity: string;
  detectedAt: Date;
  reason: string | null;
}

interface RecentActivityTimelineProps {
  events: Event[];
  totalEvents: number;
}

const eventTypeConfig: Record<string, { icon: JSX.Element; label: string; color: string; bgColor: string }> = {
  GPS_DISCONNECTED: {
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <line x1="1" y1="1" x2="23" y2="23" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.72 11.06A10.94 10.94 0 0119 12.55M5 12.55a10.94 10.94 0 015.17-2.39M10.71 5.05A16 16 0 0119.07 10.5M12 12l.01.01M8 16H9a4 4 0 004-4V6" />
      </svg>
    ),
    label: "GPS Offline",
    color: "text-rose-600",
    bgColor: "bg-rose-100",
  },
  GPS_RECONNECTED: {
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 12.55a11 11 0 0114.08 0M8.38 15.08a7 7 0 019.24 0M12 18h.01" />
      </svg>
    ),
    label: "GPS Online",
    color: "text-emerald-600",
    bgColor: "bg-emerald-100",
  },
  PROLONGED_IDLE: {
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
    label: "Prolonged Idling",
    color: "text-amber-600",
    bgColor: "bg-amber-100",
  },
  VEHICLE_INACTIVE: {
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      </svg>
    ),
    label: "Inactivity Detected",
    color: "text-slate-600",
    bgColor: "bg-slate-100",
  },
  SPEEDING: {
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
        <polyline points="17 6 23 6 23 12" />
      </svg>
    ),
    label: "Speed Alert",
    color: "text-orange-600",
    bgColor: "bg-orange-100",
  },
  DEFAULT: {
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
    label: "Event",
    color: "text-blue-600",
    bgColor: "bg-blue-100",
  },
};

const severityConfig: Record<string, { badge: string; dotColor: string }> = {
  CRITICAL: { badge: "bg-rose-100 text-rose-700 border-rose-200", dotColor: "bg-rose-500" },
  HIGH: { badge: "bg-orange-100 text-orange-700 border-orange-200", dotColor: "bg-orange-500" },
  MEDIUM: { badge: "bg-amber-100 text-amber-700 border-amber-200", dotColor: "bg-amber-500" },
  LOW: { badge: "bg-blue-100 text-blue-700 border-blue-200", dotColor: "bg-blue-500" },
  INFO: { badge: "bg-slate-100 text-slate-700 border-slate-200", dotColor: "bg-slate-500" },
};

export function RecentActivityTimeline({ events, totalEvents }: RecentActivityTimelineProps) {
  const formatTime = (date: Date) => {
    const now = new Date();
    const eventDate = new Date(date);
    const diff = Math.floor((now.getTime() - eventDate.getTime()) / 1000);

    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 p-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Recent Monitoring Activity</h2>
          <p className="mt-1 text-sm text-slate-600">
            Latest events and alerts from your fleet
          </p>
        </div>
        <Link
          href="/transport/monitoring/events"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-500 hover:text-blue-600"
        >
          View All Events
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>

      {/* Timeline */}
      <div className="p-6">
        {events.length === 0 ? (
          <div className="py-12 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
              <svg className="h-7 w-7 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-slate-700">No Recent Activity</p>
            <p className="mt-1 text-xs text-slate-500">
              Your fleet is running smoothly with no active alerts
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {events.slice(0, 10).map((event, idx) => {
              const config = eventTypeConfig[event.eventType] || eventTypeConfig.DEFAULT;
              const severity = severityConfig[event.severity] || severityConfig.INFO;

              return (
                <div
                  key={event.id}
                  className="group relative flex gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition hover:border-slate-300 hover:bg-white hover:shadow-sm"
                >
                  {/* Icon */}
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${config.bgColor} transition group-hover:scale-110`}>
                    <div className={`h-5 w-5 ${config.color}`}>
                      {config.icon}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-slate-900">{config.label}</h3>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${severity.badge}`}
                          >
                            <span className={`h-1 w-1 rounded-full ${severity.dotColor}`} />
                            {event.severity}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600">
                          <span className="font-semibold">{event.vehicleName}</span>
                          {event.licensePlate && (
                            <span className="text-slate-500"> • {event.licensePlate}</span>
                          )}
                        </p>
                        {event.reason && (
                          <p className="mt-1 text-xs text-slate-500">{event.reason}</p>
                        )}
                      </div>

                      <span className="shrink-0 text-xs text-slate-500">
                        {formatTime(event.detectedAt)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Show More Indicator */}
        {totalEvents > 10 && (
          <div className="mt-4 text-center">
            <Link
              href="/transport/monitoring/events"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 transition hover:text-blue-700"
            >
              View {totalEvents - 10} more events
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
