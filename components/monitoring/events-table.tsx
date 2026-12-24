"use client";

import Link from "next/link";
import { useState } from "react";
import type { VehicleEventType, VehicleEventStatus } from "@prisma/client";
import { acknowledgeEventAction, dismissEventAction } from "@/app/admin/monitoring/actions";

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
  resolvedAt: Date | null;
  acknowledgedAt: Date | null;
  acknowledgedBy: string | null;
  dismissedAt: Date | null;
  dismissedBy: string | null;
  metadata: any;
}

interface EventsTableProps {
  events: EventItem[];
  canManage: boolean;
}

const eventTypeLabels: Record<VehicleEventType, string> = {
  PROLONGED_IDLE: "Prolonged Idle",
  EXTENDED_INACTIVITY: "Extended Inactivity",
  UNUSUAL_STOP: "Unusual Stop",
  SPEED_THRESHOLD_VIOLATION: "Speed Violation",
  GPS_OFFLINE_ALERT: "GPS Offline",
};

const statusColors: Record<VehicleEventStatus, string> = {
  ACTIVE: "bg-amber-50 text-amber-800 border-amber-200",
  RESOLVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  DISMISSED: "bg-slate-100 text-slate-600 border-slate-200",
  ESCALATED: "bg-rose-50 text-rose-800 border-rose-200",
};

const severityColors = {
  INFO: "border-blue-200 bg-blue-50 text-blue-800",
  LOW: "border-slate-300 bg-slate-100 text-slate-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-800",
  HIGH: "border-orange-200 bg-orange-50 text-orange-800",
  CRITICAL: "border-rose-200 bg-rose-50 text-rose-800",
};

export function EventsTable({ events, canManage }: EventsTableProps) {
  const [processingEventId, setProcessingEventId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ id: string; message: string; type: "success" | "error" } | null>(null);

  async function handleAcknowledge(eventId: string) {
    setProcessingEventId(eventId);
    setActionMessage(null);

    const result = await acknowledgeEventAction({ eventId });

    if (result.success) {
      setActionMessage({ id: eventId, message: "Event acknowledged", type: "success" });
      // Refresh page to show updated data
      window.location.reload();
    } else {
      setActionMessage({ id: eventId, message: result.error, type: "error" });
    }

    setProcessingEventId(null);
  }

  async function handleDismiss(eventId: string) {
    if (!confirm("Are you sure you want to dismiss this event? This action cannot be undone.")) {
      return;
    }

    setProcessingEventId(eventId);
    setActionMessage(null);

    const result = await dismissEventAction({ eventId });

    if (result.success) {
      setActionMessage({ id: eventId, message: "Event dismissed", type: "success" });
      // Refresh page to show updated data
      window.location.reload();
    } else {
      setActionMessage({ id: eventId, message: result.error, type: "error" });
    }

    setProcessingEventId(null);
  }

  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
        <p className="text-sm font-semibold text-slate-800">No events match the current filters</p>
        <p className="mt-1 text-xs text-slate-500">Try adjusting your filter criteria</p>
      </div>
    );
  }

  return (
    <>
      {/* Mobile Cards */}
      <div className="grid gap-3 md:hidden">
        {events.map(event => (
          <div key={event.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    severityColors[event.severity as keyof typeof severityColors] || severityColors.LOW
                  }`}>
                    {event.severity}
                  </span>
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusColors[event.status]}`}>
                    {event.status}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-semibold text-slate-900">
                  {eventTypeLabels[event.eventType]}
                </h3>
                <p className="mt-0.5 text-xs text-slate-700">
                  {event.vehicleName} {event.licensePlate && `(${event.licensePlate})`}
                </p>
                {event.departmentName && (
                  <p className="text-[11px] text-slate-500">{event.departmentName}</p>
                )}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div>
                <p className="text-slate-500">Detected</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {new Date(event.detectedAt).toLocaleDateString()}
                </p>
                <p className="text-[10px] text-slate-500">
                  {new Date(event.detectedAt).toLocaleTimeString()}
                </p>
              </div>
              {event.resolvedAt && (
                <div>
                  <p className="text-slate-500">Resolved</p>
                  <p className="mt-0.5 font-medium text-slate-900">
                    {new Date(event.resolvedAt).toLocaleDateString()}
                  </p>
                </div>
              )}
            </div>

            {event.acknowledgedAt && (
              <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] text-blue-800">
                ✓ Acknowledged {new Date(event.acknowledgedAt).toLocaleString()}
              </div>
            )}

            {actionMessage?.id === event.id && (
              <div className={`mt-2 rounded-lg px-2 py-1 text-[10px] font-semibold ${
                actionMessage.type === "success"
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border border-rose-200 bg-rose-50 text-rose-800"
              }`}>
                {actionMessage.message}
              </div>
            )}

            {canManage && event.status === "ACTIVE" && (
              <div className="mt-3 flex gap-2">
                {!event.acknowledgedAt && (
                  <button
                    onClick={() => handleAcknowledge(event.id)}
                    disabled={processingEventId === event.id}
                    className="flex-1 rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                  >
                    {processingEventId === event.id ? "..." : "Acknowledge"}
                  </button>
                )}
                <button
                  onClick={() => handleDismiss(event.id)}
                  disabled={processingEventId === event.id}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {processingEventId === event.id ? "..." : "Dismiss"}
                </button>
              </div>
            )}

            <Link
              href={`/admin/monitoring/vehicles/${event.vehicleId}`}
              className="mt-2 block text-center text-xs font-semibold text-blue-600 hover:underline"
            >
              View Vehicle Details →
            </Link>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead>
            <tr className="text-xs font-semibold text-slate-500 uppercase">
              <th className="py-3 pr-4">Event Type</th>
              <th className="px-4 py-3">Vehicle</th>
              <th className="px-4 py-3">Severity</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Detected</th>
              <th className="px-4 py-3">Resolved</th>
              {canManage && <th className="py-3 pl-4 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {events.map(event => (
              <tr key={event.id} className="hover:bg-slate-50">
                <td className="py-3 pr-4">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {eventTypeLabels[event.eventType]}
                    </p>
                    {event.acknowledgedAt && (
                      <p className="mt-0.5 text-[10px] text-blue-600">
                        ✓ Acknowledged
                      </p>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/monitoring/vehicles/${event.vehicleId}`}
                    className="block hover:underline"
                  >
                    <p className="font-medium text-slate-900">{event.vehicleName}</p>
                    <p className="text-xs text-slate-500">
                      {event.licensePlate || "No plate"}
                      {event.departmentName && ` • ${event.departmentName}`}
                    </p>
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${
                    severityColors[event.severity as keyof typeof severityColors] || severityColors.LOW
                  }`}>
                    {event.severity}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${statusColors[event.status]}`}>
                    {event.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-700">
                  <div>{new Date(event.detectedAt).toLocaleDateString()}</div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(event.detectedAt).toLocaleTimeString()}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-700">
                  {event.resolvedAt ? (
                    <>
                      <div>{new Date(event.resolvedAt).toLocaleDateString()}</div>
                      <div className="text-[11px] text-slate-500">
                        {new Date(event.resolvedAt).toLocaleTimeString()}
                      </div>
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                {canManage && (
                  <td className="py-3 pl-4">
                    {actionMessage?.id === event.id && (
                      <div className={`mb-1 text-[10px] font-semibold ${
                        actionMessage.type === "success" ? "text-emerald-700" : "text-rose-700"
                      }`}>
                        {actionMessage.message}
                      </div>
                    )}
                    {event.status === "ACTIVE" && (
                      <div className="flex justify-end gap-2">
                        {!event.acknowledgedAt && (
                          <button
                            onClick={() => handleAcknowledge(event.id)}
                            disabled={processingEventId === event.id}
                            className="rounded-lg border border-blue-300 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          onClick={() => handleDismiss(event.id)}
                          disabled={processingEventId === event.id}
                          className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
