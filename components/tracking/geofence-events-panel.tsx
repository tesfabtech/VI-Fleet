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
    <section className="geofencing-side-panel">
      <div className="geofencing-panel-header">
        <div>
          <h2 className="geofencing-panel-title">
            Geofence Event History & Violations
          </h2>
          <p className="geofencing-panel-description">
            Immutable chronological log of zone entries, exits, and restricted-zone rule violations ({data.totalCount} total).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadEvents(page)}
          disabled={loading}
          className="geofencing-secondary-btn"
        >
          {loading ? "Refreshing..." : "Refresh Events"}
        </button>
      </div>

      <form
        onSubmit={handleApplyFilters}
        className="geofencing-filter-row"
      >
        <select
          aria-label="Filter by geofence"
          value={geofenceId}
          onChange={(e) => setGeofenceId(e.target.value)}
          className="geofencing-select"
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
          className="geofencing-select"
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
          className="geofencing-select"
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
          className="geofencing-select"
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
          className="geofencing-input"
        />

        <div className="flex items-center gap-1.5">
          <input
            type="datetime-local"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="geofencing-input min-w-0 flex-1"
          />
          <button
            type="submit"
            className="geofencing-primary-btn"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={handleResetFilters}
            className="geofencing-secondary-btn"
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

      <div className="geofencing-table-wrapper">
        <table className="geofencing-table">
          <thead>
            <tr>
              <th>Occurred (EAT)</th>
              <th>Vehicle</th>
              <th>Geofence</th>
              <th>Event</th>
              <th>Rule / Status</th>
              <th>GPS Fix Context</th>
              <th className="text-right">Map</th>
            </tr>
          </thead>
          <tbody>
            {data.events.length === 0 ? (
              <tr>
                <td colSpan={7} className="geofencing-empty-state">
                  No geofence events match the selected filters.
                </td>
              </tr>
            ) : (
              data.events.map((evt: GeofenceEventDTO) => (
                <tr key={evt.id}>
                  <td className="whitespace-nowrap">
                    {formatEventTime(evt.occurredAt)}
                  </td>
                  <td>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {evt.vehicleRegistrationNumber}
                    </p>
                    {evt.vehicleMake || evt.vehicleModel ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {[evt.vehicleMake, evt.vehicleModel]
                          .filter(Boolean)
                          .join(" ")}
                      </p>
                    ) : null}
                  </td>
                  <td>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {evt.geofenceName}
                    </span>
                    {evt.geofenceDeleted ? (
                      <span className="ml-1.5 rounded bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        Archived
                      </span>
                    ) : null}
                  </td>
                  <td>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        evt.eventType === "ENTRY"
                          ? "bg-sky-50 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300"
                          : "bg-indigo-50 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300"
                      }`}
                    >
                      {evt.eventType}
                    </span>
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1">
                      {evt.violationType ? (
                        <span className="geofencing-status-badge geofencing-status-restricted">
                          {evt.violationType} VIOLATION
                        </span>
                      ) : (
                        <span className="geofencing-status-badge geofencing-status-inactive">
                          Operational
                        </span>
                      )}
                      {evt.isInferredPassThrough ? (
                        <span className="rounded border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                          Inferred Pass-Through
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {evt.latitude !== null && evt.longitude !== null ? (
                      <>
                        {evt.latitude.toFixed(5)}, {evt.longitude.toFixed(5)}
                        {evt.speedKmh !== null ? ` • ${Math.round(evt.speedKmh)} km/h` : ""}
                      </>
                    ) : (
                      <span className="font-sans text-slate-400 dark:text-slate-500">
                        Raw GPS aged out
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={buildTrackLiveUrl({
                          vehicleId: evt.vehicleId,
                          focusGeofenceId: evt.geofenceDeleted
                            ? null
                            : evt.geofenceId,
                        })}
                        className="rounded border border-blue-200 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                      >
                        Track Live
                      </Link>
                      {canViewReports ? (
                        <Link
                          href={buildReplayMomentUrl({
                            vehicleId: evt.vehicleId,
                            atIso: evt.occurredAt,
                          })}
                          className="geofencing-secondary-btn !text-[11px] !px-2 !py-1"
                        >
                          Replay
                        </Link>
                      ) : null}
                      {!evt.geofenceDeleted ? (
                        <button
                          type="button"
                          onClick={() => onFocusGeofence(evt.geofenceId)}
                          className="geofencing-secondary-btn !text-[11px] !px-2 !py-1"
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

      <div className="geofencing-pagination">
        <span>
          Page {data.page} of {data.totalPages} ({data.totalCount} events)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || data.page <= 1}
            onClick={() => void loadEvents(data.page - 1)}
            className="geofencing-secondary-btn disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={loading || data.page >= data.totalPages}
            onClick={() => void loadEvents(data.page + 1)}
            className="geofencing-secondary-btn disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
