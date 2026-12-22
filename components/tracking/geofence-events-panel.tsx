"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  buildReplayMomentUrl,
  buildTrackLiveUrl,
} from "@/lib/gps/deep-link";
import type {
  GeofenceDTO,
  GeofenceEventDTO,
  GeofenceEventTypeValue,
  GeofenceRestrictionRuleValue,
  GeofenceVehicleSelectorItem,
  PaginatedGeofenceEventsResult,
} from "@/lib/geofences/types";

interface GeofenceEventsPanelProps {
  initialData: PaginatedGeofenceEventsResult;
  geofences: GeofenceDTO[];
  vehicles: GeofenceVehicleSelectorItem[];
  initialGeofenceId?: string;
  initialVehicleId?: string;
  refreshTrigger?: number;
  onFocusVehicle?: (vehicleId: string) => void;
  onFocusGeofence: (geofenceId: string) => void;
  canViewReports?: boolean;
}

function formatEventTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Africa/Addis_Ababa",
  }).format(date);
}

export default function GeofenceEventsPanel({
  initialData,
  geofences,
  vehicles,
  initialGeofenceId = "ALL",
  initialVehicleId = "ALL",
  refreshTrigger = 0,
  onFocusGeofence,
  canViewReports = false,
}: GeofenceEventsPanelProps) {
  const [geofenceId, setGeofenceId] = useState(initialGeofenceId);
  const [vehicleId, setVehicleId] = useState(initialVehicleId);
  const [eventType, setEventType] = useState<GeofenceEventTypeValue | "ALL">("ALL");
  const [violationFilter, setViolationFilter] = useState<
    GeofenceRestrictionRuleValue | "VIOLATIONS_ONLY" | "ALL"
  >("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(initialData.page);

  const [data, setData] = useState<PaginatedGeofenceEventsResult>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchEventsData = useCallback(
    async (targetPage: number): Promise<PaginatedGeofenceEventsResult | null> => {
      const sp = new URLSearchParams();
      sp.set("page", String(targetPage));
      sp.set("pageSize", "20");
      if (geofenceId && geofenceId !== "ALL") sp.set("geofenceId", geofenceId);
      if (vehicleId && vehicleId !== "ALL") sp.set("vehicleId", vehicleId);
      if (eventType !== "ALL") sp.set("eventType", eventType);
      if (violationFilter !== "ALL") sp.set("violationType", violationFilter);
      if (fromDate) sp.set("from", new Date(fromDate).toISOString());
      if (toDate) sp.set("to", new Date(toDate).toISOString());

      const res = await fetch(
        `/api/v1/transport/geofences/events?${sp.toString()}`,
        { cache: "no-store" },
      );
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: PaginatedGeofenceEventsResult;
      };
      if (!res.ok || !body.ok || !body.data) {
        throw new Error(body.error ?? "Failed to load geofence events.");
      }
      return body.data;
    },
    [geofenceId, vehicleId, eventType, violationFilter, fromDate, toDate],
  );

  const loadEvents = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const nextData = await fetchEventsData(targetPage);
        if (nextData) {
          setData(nextData);
          setPage(nextData.page);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Network error while loading geofence events.",
        );
      } finally {
        setLoading(false);
      }
    },
    [fetchEventsData],
  );

  useEffect(() => {
    if (refreshTrigger <= 0) return;
    let cancelled = false;
    void fetchEventsData(page)
      .then((nextData) => {
        if (!cancelled && nextData) {
          setData(nextData);
          setPage(nextData.page);
        }
      })
      .catch(() => {
        // Ignore transient background refresh errors
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTrigger, fetchEventsData, page]);

  function handleApplyFilters(e: React.FormEvent) {
    e.preventDefault();
    void loadEvents(1);
  }

  function handleResetFilters() {
    setGeofenceId("ALL");
    setVehicleId("ALL");
    setEventType("ALL");
    setViolationFilter("ALL");
    setFromDate("");
    setToDate("");
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-950">
            Geofence Event History & Violations
          </h2>
          <p className="text-xs text-slate-500">
            Immutable chronological log of zone entries, exits, and restricted-zone rule violations ({data.totalCount} total).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadEvents(page)}
          disabled={loading}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh Events"}
        </button>
      </div>

      <form
        onSubmit={handleApplyFilters}
        className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2 lg:grid-cols-6"
      >
        <select
          aria-label="Filter by geofence"
          value={geofenceId}
          onChange={(e) => setGeofenceId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All Geofences</option>
          {geofences.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.purpose})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by vehicle"
          value={vehicleId}
          onChange={(e) => setVehicleId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All Vehicles</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.registrationNumber}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by event type"
          value={eventType}
          onChange={(e) =>
            setEventType(e.target.value as GeofenceEventTypeValue | "ALL")
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All Events</option>
          <option value="ENTRY">ENTRY</option>
          <option value="EXIT">EXIT</option>
        </select>

        <select
          aria-label="Filter by violation rule"
          value={violationFilter}
          onChange={(e) =>
            setViolationFilter(
              e.target.value as
                | GeofenceRestrictionRuleValue
                | "VIOLATIONS_ONLY"
                | "ALL",
            )
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All & Violations</option>
          <option value="VIOLATIONS_ONLY">Violations Only</option>
          <option value="NO_ENTRY">NO_ENTRY Violations</option>
          <option value="NO_EXIT">NO_EXIT Violations</option>
        </select>

        <input
          type="datetime-local"
          aria-label="From date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900"
        />

        <div className="flex items-center gap-1.5">
          <input
            type="datetime-local"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={handleResetFilters}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
        </div>
      </form>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 font-semibold text-slate-700">
            <tr>
              <th className="px-3 py-2.5">Occurred (EAT)</th>
              <th className="px-3 py-2.5">Vehicle</th>
              <th className="px-3 py-2.5">Geofence</th>
              <th className="px-3 py-2.5">Event</th>
              <th className="px-3 py-2.5">Rule / Status</th>
              <th className="px-3 py-2.5">GPS Fix Context</th>
              <th className="px-3 py-2.5 text-right">Map</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {data.events.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                  No geofence events match the selected filters.
                </td>
              </tr>
            ) : (
              data.events.map((evt: GeofenceEventDTO) => (
                <tr key={evt.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                    {formatEventTime(evt.occurredAt)}
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-semibold text-slate-900">
                      {evt.vehicleRegistrationNumber}
                    </p>
                    {evt.vehicleMake || evt.vehicleModel ? (
                      <p className="text-[11px] text-slate-500">
                        {[evt.vehicleMake, evt.vehicleModel]
                          .filter(Boolean)
                          .join(" ")}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-medium text-slate-900">
                      {evt.geofenceName}
                    </span>
                    {evt.geofenceDeleted ? (
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                        Archived
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        evt.eventType === "ENTRY"
                          ? "bg-sky-50 text-sky-800"
                          : "bg-indigo-50 text-indigo-800"
                      }`}
                    >
                      {evt.eventType}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {evt.violationType ? (
                        <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                          {evt.violationType} VIOLATION
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          Operational
                        </span>
                      )}
                      {evt.isInferredPassThrough ? (
                        <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          Inferred Pass-Through
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                    {evt.latitude !== null && evt.longitude !== null ? (
                      <>
                        {evt.latitude.toFixed(5)}, {evt.longitude.toFixed(5)}
                        {evt.speedKmh !== null ? ` • ${Math.round(evt.speedKmh)} km/h` : ""}
                      </>
                    ) : (
                      <span className="font-sans text-slate-400">
                        Raw GPS aged out
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={buildTrackLiveUrl({
                          vehicleId: evt.vehicleId,
                          focusGeofenceId: evt.geofenceDeleted
                            ? null
                            : evt.geofenceId,
                        })}
                        className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                      >
                        Track Live
                      </Link>
                      {canViewReports ? (
                        <Link
                          href={buildReplayMomentUrl({
                            vehicleId: evt.vehicleId,
                            atIso: evt.occurredAt,
                          })}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Replay
                        </Link>
                      ) : null}
                      {!evt.geofenceDeleted ? (
                        <button
                          type="button"
                          onClick={() => onFocusGeofence(evt.geofenceId)}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Zone
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          Page {data.page} of {data.totalPages} ({data.totalCount} events)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || data.page <= 1}
            onClick={() => void loadEvents(data.page - 1)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={loading || data.page >= data.totalPages}
            onClick={() => void loadEvents(data.page + 1)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
