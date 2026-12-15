"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  GPSSourceType,
  VehicleMovementStatus,
  VehicleTrackingStatus,
} from "@prisma/client";
import type { LiveTrackingFilters, LiveVehicleDTO } from "@/lib/gps/types";
import {
  filterLiveVehicles,
  formatCoordinatePair,
  formatHeadingDisplay,
  formatRelativeAge,
  formatSpeedDisplay,
  getVehiclePrimaryDeviceLabel,
  hasValidCoordinates,
  resolveInitialSelectedVehicleId,
} from "@/lib/gps/live-map-helpers";
import type {
  GeoJsonPolygonGeometry,
  GeoJsonPosition,
} from "@/lib/geofences/geometry";
import type {
  GeofenceDTO,
  GeofencePurposeValue,
  GeofenceVehicleSelectorItem,
  PaginatedGeofenceEventsResult,
} from "@/lib/geofences/types";
import LiveFleetMap, { type GeofenceDrawingState } from "./live-fleet-map";
import DeviceManagementPanel, {
  type TrackingAuditItem,
} from "./device-management-panel";
import GeofenceEditorPanel from "./geofence-editor-panel";
import GeofenceEventsPanel from "./geofence-events-panel";
import GeofenceListPanel from "./geofence-list-panel";

interface LiveTrackingWorkspaceProps {
  organizationName: string;
  initialVehicles: LiveVehicleDTO[];
  initialSelectedVehicleId?: string | null;
  initialAudits: TrackingAuditItem[];
  initialGeofences: GeofenceDTO[];
  initialGeofenceVehicles: GeofenceVehicleSelectorItem[];
  initialGeofenceEvents: PaginatedGeofenceEventsResult;
  initialTab?: "fleet" | "geofences" | "events";
  initialSelectedGeofenceId?: string | null;
  canManage: boolean;
  canOverride: boolean;
}

const MOVEMENT_BADGE: Record<VehicleMovementStatus, string> = {
  MOVING: "bg-emerald-100 text-emerald-800",
  STATIONARY: "bg-blue-100 text-blue-800",
  UNKNOWN: "bg-slate-100 text-slate-700",
};

const TRACKING_BADGE: Record<VehicleTrackingStatus, string> = {
  LIVE: "bg-emerald-50 text-emerald-800 border-emerald-200",
  STALE: "bg-orange-50 text-orange-800 border-orange-200",
  DISCONNECTED: "bg-red-50 text-red-800 border-red-200",
  UNTRACKED: "bg-slate-50 text-slate-600 border-slate-200",
};

function mergeVehicleDelta(
  current: LiveVehicleDTO[],
  incoming: LiveVehicleDTO[],
): LiveVehicleDTO[] {
  if (incoming.length === 0) return current;
  const byId = new Map<string, LiveVehicleDTO>();
  for (const v of current) byId.set(v.vehicleId, v);
  for (const v of incoming) byId.set(v.vehicleId, v);
  return Array.from(byId.values()).sort((a, b) =>
    a.registrationNumber.localeCompare(b.registrationNumber),
  );
}

function formatAbsoluteTime(iso: string | null): string {
  if (!iso) return "No GPS data received";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Africa/Addis_Ababa",
  }).format(date);
}

export default function LiveTrackingWorkspace({
  organizationName,
  initialVehicles,
  initialSelectedVehicleId,
  initialAudits,
  initialGeofences,
  initialGeofenceVehicles,
  initialGeofenceEvents,
  initialTab = "fleet",
  initialSelectedGeofenceId = null,
  canManage,
  canOverride,
}: LiveTrackingWorkspaceProps) {
  const [vehicles, setVehicles] = useState<LiveVehicleDTO[]>(initialVehicles);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(
    () =>
      resolveInitialSelectedVehicleId(initialVehicles, initialSelectedVehicleId),
  );
  const [focusSequence, setFocusSequence] = useState(() =>
    initialSelectedVehicleId ? 1 : 0,
  );
  const [listCollapsed, setListCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenPanelTab, setFullscreenPanelTab] = useState<
    "details" | "list"
  >("details");
  const [mobilePanelExpanded, setMobilePanelExpanded] = useState(true);

  // Geofence workspace state
  const [workspaceTab, setWorkspaceTab] = useState<"fleet" | "geofences" | "events">(
    initialTab,
  );
  const [geofences, setGeofences] = useState<GeofenceDTO[]>(initialGeofences);
  const [geofenceVehicles, setGeofenceVehicles] = useState<
    GeofenceVehicleSelectorItem[]
  >(initialGeofenceVehicles);
  const [showGeofences, setShowGeofences] = useState(true);
  const [selectedGeofenceId, setSelectedGeofenceId] = useState<string | null>(
    initialSelectedGeofenceId,
  );
  const [focusGeofenceSequence, setFocusGeofenceSequence] = useState(() =>
    initialSelectedGeofenceId ? 1 : 0,
  );
  const [eventsRefreshTrigger, setEventsRefreshTrigger] = useState(0);

  const [drawSession, setDrawSession] = useState<{
    mode: "create" | "edit";
    targetGeofence: GeofenceDTO | null;
    vertices: GeoJsonPosition[];
    previewGeometry: GeoJsonPolygonGeometry | null;
    purpose: GeofencePurposeValue;
  } | null>(null);

  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);
  const hadBrowserFullscreenRef = useRef(false);
  const mountedRef = useRef(true);

  const [streamStatus, setStreamStatus] = useState<
    "connecting" | "live" | "polling"
  >("connecting");
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(
    new Date().toISOString(),
  );
  const [filters, setFilters] = useState<LiveTrackingFilters>({
    search: "",
    trackingStatus: "ALL",
    movement: "ALL",
    activeTrip: "ALL",
    sourceType: "ALL",
  });

  const refreshGeofences = useCallback(async () => {
    try {
      const res = await fetch(
        "/api/v1/transport/geofences?includeVehicles=1",
        { cache: "no-store" },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data?.geofences)) {
        setGeofences(json.data.geofences);
        if (Array.isArray(json.data.vehicles)) {
          setGeofenceVehicles(json.data.vehicles);
        }
        setEventsRefreshTrigger((n) => n + 1);
      }
    } catch {
      // Transient fetch errors tolerated
    }
  }, []);

  const refreshSnapshot = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/transport/tracking/vehicles", {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data?.vehicles)) {
        setVehicles(json.data.vehicles);
        setLastSyncAt(json.data.generatedAt ?? new Date().toISOString());
      }
    } catch {
      // Transient fetch errors are tolerated; next interval retries
    }
    void refreshGeofences();
  }, [refreshGeofences]);

  // SSE live subscription with automatic polling fallback (continues seamlessly in full screen)
  useEffect(() => {
    let es: EventSource | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let disposed = false;

    const startFallbackPolling = () => {
      if (pollInterval || disposed) return;
      setStreamStatus("polling");
      pollInterval = setInterval(() => {
        void refreshSnapshot();
      }, 10_000);
    };

    if (typeof EventSource !== "undefined") {
      es = new EventSource("/api/v1/transport/tracking/stream");

      es.addEventListener("snapshot", (evt) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as {
            generatedAt?: string;
            vehicles?: LiveVehicleDTO[];
          };
          if (Array.isArray(parsed.vehicles)) {
            setVehicles(parsed.vehicles);
          }
          setLastSyncAt(parsed.generatedAt ?? new Date().toISOString());
          setStreamStatus("live");
        } catch {
          // Ignore malformed event
        }
      });

      es.addEventListener("vehicles_delta", (evt) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as {
            generatedAt?: string;
            vehicles?: LiveVehicleDTO[];
          };
          if (Array.isArray(parsed.vehicles)) {
            setVehicles((prev) => mergeVehicleDelta(prev, parsed.vehicles!));
            if (parsed.vehicles.length > 0) {
              void refreshGeofences();
            }
          }
          setLastSyncAt(parsed.generatedAt ?? new Date().toISOString());
          setStreamStatus("live");
        } catch {
          // Ignore malformed event
        }
      });

      es.addEventListener("unauthorized", () => {
        if (disposed) return;
        es?.close();
        setStreamStatus("polling");
      });

      es.onerror = () => {
        if (disposed) return;
        startFallbackPolling();
      };
    } else {
      startFallbackPolling();
    }

    return () => {
      disposed = true;
      es?.close();
      if (pollInterval) clearInterval(pollInterval);
    };
  }, [refreshSnapshot, refreshGeofences]);

  // Ensure browser fullscreen is exited cleanly if the user navigates away while full screen is active
  useEffect(() => {
    mountedRef.current = true;
    const container = fullscreenContainerRef.current;
    return () => {
      mountedRef.current = false;
      if (
        typeof document !== "undefined" &&
        document.fullscreenElement &&
        (!container || document.fullscreenElement === container) &&
        typeof document.exitFullscreen === "function"
      ) {
        void document.exitFullscreen().catch(() => {
          // Ignore exitFullscreen rejections during teardown
        });
      }
    };
  }, []);

  const enterFullscreen = useCallback(() => {
    if (!mountedRef.current) return;
    setIsFullscreen(true);
    setMobilePanelExpanded(true);
    const el = fullscreenContainerRef.current;
    if (el && typeof el.requestFullscreen === "function") {
      try {
        const result = el.requestFullscreen();
        if (result && typeof result.then === "function") {
          result
            .then(() => {
              if (mountedRef.current) {
                hadBrowserFullscreenRef.current = true;
              }
            })
            .catch(() => {
              if (mountedRef.current) {
                hadBrowserFullscreenRef.current = false;
              }
            });
        }
      } catch {
        hadBrowserFullscreenRef.current = false;
      }
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    if (mountedRef.current) {
      setIsFullscreen(false);
      hadBrowserFullscreenRef.current = false;
    }
    if (
      typeof document !== "undefined" &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === "function"
    ) {
      void document.exitFullscreen().catch(() => {
        // Ignore exitFullscreen errors when element already exited
      });
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  // Synchronize Browser Fullscreen API events and Escape key with React full-screen state
  useEffect(() => {
    if (typeof document === "undefined") return;

    const handleFullscreenChange = () => {
      if (!mountedRef.current) return;
      const container = fullscreenContainerRef.current;
      if (document.fullscreenElement === container) {
        hadBrowserFullscreenRef.current = true;
        setIsFullscreen(true);
      } else if (
        hadBrowserFullscreenRef.current &&
        !document.fullscreenElement
      ) {
        hadBrowserFullscreenRef.current = false;
        setIsFullscreen(false);
      }
    };

    const handleKeyDown = (evt: KeyboardEvent) => {
      if (!mountedRef.current) return;
      if (evt.key === "Escape" && isFullscreen) {
        evt.preventDefault();
        exitFullscreen();
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFullscreen, exitFullscreen]);

  const filteredVehicles = useMemo(
    () => filterLiveVehicles(vehicles, filters),
    [vehicles, filters],
  );

  const selectedVehicle = useMemo(
    () =>
      vehicles.find((v) => v.vehicleId === selectedVehicleId) ??
      filteredVehicles[0] ??
      null,
    [vehicles, filteredVehicles, selectedVehicleId],
  );

  const selectedVehicleAudits = useMemo(() => {
    if (!selectedVehicle) return [];
    return initialAudits.filter(
      (a) =>
        a.vehicleRegistrationNumber === selectedVehicle.registrationNumber ||
        !a.vehicleRegistrationNumber,
    );
  }, [initialAudits, selectedVehicle]);

  const summary = useMemo(() => {
    let active = 0;
    let moving = 0;
    let staleOrOffline = 0;
    let onTrip = 0;
    let untracked = 0;
    for (const v of vehicles) {
      if (v.trackingStatus === "LIVE") active += 1;
      if (v.movementStatus === "MOVING") moving += 1;
      if (v.trackingStatus === "STALE" || v.trackingStatus === "DISCONNECTED") {
        staleOrOffline += 1;
      }
      if (v.trackingStatus === "UNTRACKED") untracked += 1;
      if (v.activeTrip) onTrip += 1;
    }
    return {
      total: vehicles.length,
      active,
      moving,
      staleOrOffline,
      onTrip,
      untracked,
    };
  }, [vehicles]);

  function handleSelectFromList(vehicleId: string) {
    setSelectedVehicleId(vehicleId);
    setFocusSequence((n) => n + 1);
    if (isFullscreen) {
      setFullscreenPanelTab("details");
      setMobilePanelExpanded(true);
    }
  }

  function handleSelectFromMap(vehicleId: string) {
    setSelectedVehicleId(vehicleId);
    if (isFullscreen) {
      setFullscreenPanelTab("details");
      setMobilePanelExpanded(true);
    }
  }

  const streamPill = (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
        streamStatus === "live"
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : streamStatus === "polling"
            ? "border-amber-200 bg-amber-50 text-amber-800"
            : "border-slate-200 bg-slate-50 text-slate-700"
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          streamStatus === "live"
            ? "bg-emerald-500"
            : streamStatus === "polling"
              ? "bg-amber-500"
              : "bg-slate-400"
        }`}
      />
      {streamStatus === "live"
        ? "SSE Live"
        : streamStatus === "polling"
          ? "Polling Fallback"
          : "Connecting"}
    </span>
  );

  return (
    <main className="space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            Organization-wide fleet pool
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-slate-950">
            Live Fleet Tracking
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time vehicle positions, active trip context, and GPS source failover for{" "}
            <span className="font-medium text-slate-800">{organizationName}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {streamPill}
          <span className="text-xs text-slate-500">
            Updated {formatRelativeAge(lastSyncAt)}
          </span>
          <button
            type="button"
            onClick={() => void refreshSnapshot()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {isFullscreen ? "Exit Full Screen" : "Full Screen"}
          </button>
        </div>
      </header>

      {/* Summary metrics */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Fleet Pool</p>
          <p className="mt-1 text-xl font-bold text-slate-950">{summary.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Live Tracking</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{summary.active}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Moving Now</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{summary.moving}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Active Trips</p>
          <p className="mt-1 text-xl font-bold text-blue-700">{summary.onTrip}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Stale / Offline</p>
          <p className="mt-1 text-xl font-bold text-orange-700">
            {summary.staleOrOffline}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Untracked</p>
          <p className="mt-1 text-xl font-bold text-slate-700">{summary.untracked}</p>
        </div>
      </section>

      {/* Filters bar (intentionally excludes department filter) */}
      <section className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
        <input
          type="search"
          value={filters.search ?? ""}
          onChange={(e) =>
            setFilters((prev) => ({ ...prev, search: e.target.value }))
          }
          placeholder="Search plate, make, model, driver..."
          className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
        />
        <select
          aria-label="Filter by tracking status"
          value={filters.trackingStatus ?? "ALL"}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              trackingStatus: e.target.value as VehicleTrackingStatus | "ALL",
            }))
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All tracking states</option>
          <option value="LIVE">Live GPS</option>
          <option value="STALE">Stale</option>
          <option value="DISCONNECTED">Disconnected</option>
          <option value="UNTRACKED">Untracked</option>
        </select>
        <select
          aria-label="Filter by movement status"
          value={filters.movement ?? "ALL"}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              movement: e.target.value as VehicleMovementStatus | "ALL",
            }))
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All movement</option>
          <option value="MOVING">Moving</option>
          <option value="STATIONARY">Stationary</option>
          <option value="UNKNOWN">Unknown</option>
        </select>
        <select
          aria-label="Filter by active trip"
          value={filters.activeTrip ?? "ALL"}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              activeTrip: e.target.value as "ALL" | "ACTIVE" | "NONE",
            }))
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All trip states</option>
          <option value="ACTIVE">On Active Trip</option>
          <option value="NONE">No Active Trip</option>
        </select>
        <select
          aria-label="Filter by GPS source type"
          value={filters.sourceType ?? "ALL"}
          onChange={(e) =>
            setFilters((prev) => ({
              ...prev,
              sourceType: e.target.value as GPSSourceType | "ALL",
            }))
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All source types</option>
          <option value="HARDWARE">HARDWARE</option>
          <option value="OEM">OEM</option>
          <option value="SMARTPHONE">SMARTPHONE</option>
          <option value="SIMULATOR">SIMULATOR</option>
        </select>
        <button
          type="button"
          onClick={() => setShowGeofences((v) => !v)}
          className={`rounded-lg border px-3 py-1.5 font-semibold ${
            showGeofences
              ? "border-sky-300 bg-sky-50 text-sky-800"
              : "border-slate-300 bg-white text-slate-600"
          }`}
        >
          {showGeofences
            ? `Geofences On (${geofences.filter((g) => g.status === "ACTIVE").length})`
            : "Geofences Hidden"}
        </button>
        {canManage ? (
          <button
            type="button"
            onClick={() => {
              setShowGeofences(true);
              setWorkspaceTab("geofences");
              setDrawSession({
                mode: "create",
                targetGeofence: null,
                vertices: [],
                previewGeometry: null,
                purpose: "OPERATIONAL",
              });
            }}
            className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            + Draw Geofence
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setListCollapsed((v) => !v)}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
        >
          {listCollapsed ? "Show Fleet List" : "Hide Fleet List"}
        </button>
      </section>

      {/* Stable workspace wrapper supporting both embedded split mode and application-level full screen without unmounting MapLibre */}
      <div
        ref={fullscreenContainerRef}
        data-fullscreen={isFullscreen ? "true" : "false"}
        className={
          isFullscreen
            ? "fixed inset-0 z-50 flex flex-col bg-slate-50"
            : "space-y-4"
        }
      >
        {/* Slot 0: Full-screen top bar */}
        <div className={isFullscreen ? "shrink-0" : "hidden"}>
          {isFullscreen ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 shadow-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-bold text-slate-950">
                  Live Fleet Tracking
                </span>
                <span className="hidden text-xs text-slate-500 sm:inline">
                  {organizationName}
                </span>
                {streamPill}
                <span className="hidden text-xs text-slate-500 md:inline">
                  Updated {formatRelativeAge(lastSyncAt)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshSnapshot()}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={exitFullscreen}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <span>← Exit Full Screen</span>
                  <span className="hidden rounded bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200 sm:inline">
                    Esc
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Slot 1: Map (always child index 0) + List / Full-Screen Info Side Panel (child index 1) */}
        <section
          className={
            isFullscreen
              ? "relative flex min-h-0 flex-1 flex-col lg:flex-row"
              : `grid gap-4 ${
                  drawSession
                    ? "lg:grid-cols-12"
                    : listCollapsed
                      ? "grid-cols-1"
                      : "lg:grid-cols-12"
                }`
          }
        >
          {/* Child 0: Persistent LiveFleetMap container (never unmounted) */}
          <div
            className={
              isFullscreen
                ? "relative min-h-[260px] flex-1 lg:order-1"
                : drawSession
                  ? "lg:order-1 lg:col-span-7"
                  : listCollapsed
                    ? "col-span-1"
                    : "lg:order-2 lg:col-span-8"
            }
          >
            <div className={isFullscreen ? "h-full w-full" : "h-[580px] w-full"}>
              <LiveFleetMap
                vehicles={filteredVehicles}
                selectedVehicleId={selectedVehicle?.vehicleId ?? null}
                onSelectVehicle={handleSelectFromMap}
                focusSequence={focusSequence}
                isFullscreen={isFullscreen}
                onToggleFullscreen={toggleFullscreen}
                geofences={geofences}
                showGeofences={showGeofences}
                selectedGeofenceId={selectedGeofenceId}
                onSelectGeofence={(gId) => {
                  setSelectedGeofenceId(gId);
                  setWorkspaceTab("geofences");
                }}
                focusGeofenceSequence={focusGeofenceSequence}
                drawingState={
                  drawSession && !isFullscreen
                    ? ({
                        active: true,
                        vertices: drawSession.vertices,
                        previewGeometry: drawSession.previewGeometry,
                        purpose: drawSession.purpose,
                        onChangeVertices: (nextVertices) =>
                          setDrawSession((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  vertices: nextVertices,
                                  previewGeometry: null,
                                }
                              : null,
                          ),
                      } satisfies GeofenceDrawingState)
                    : null
                }
              />
            </div>
          </div>

          {/* Child 1: Full-screen Vehicle Info / Fleet Drawer OR Geofence Draw Editor OR normal Fleet List */}
          {isFullscreen ? (
            <aside
              aria-label="Full-screen vehicle information panel"
              className="flex shrink-0 flex-col border-t border-slate-200 bg-white lg:order-2 lg:w-96 lg:border-t-0 lg:border-l"
            >
              {/* Mobile/tablet quick bar to expand/collapse drawer */}
              <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 lg:hidden">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-950">
                    {selectedVehicle
                      ? `${selectedVehicle.registrationNumber} • ${selectedVehicle.trackingStatus}`
                      : "No vehicle selected"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobilePanelExpanded((v) => !v)}
                  className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                >
                  {mobilePanelExpanded ? "Minimize Panel" : "Show Vehicle Info"}
                </button>
              </div>

              <div
                className={`${
                  mobilePanelExpanded ? "flex" : "hidden lg:flex"
                } max-h-[42vh] flex-1 flex-col overflow-hidden lg:max-h-none`}
              >
                {/* Panel tabs */}
                <div className="flex shrink-0 border-b border-slate-200 bg-slate-50 p-1.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setFullscreenPanelTab("details")}
                    className={`flex-1 rounded-lg px-2.5 py-1.5 transition ${
                      fullscreenPanelTab === "details"
                        ? "bg-white text-slate-950 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Vehicle Info
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullscreenPanelTab("list")}
                    className={`flex-1 rounded-lg px-2.5 py-1.5 transition ${
                      fullscreenPanelTab === "list"
                        ? "bg-white text-slate-950 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Fleet List ({filteredVehicles.length})
                  </button>
                </div>

                {fullscreenPanelTab === "details" ? (
                  <div className="flex-1 space-y-4 overflow-y-auto p-4">
                    {!selectedVehicle ? (
                      <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                        Select a vehicle marker on the map or choose one from the
                        Fleet List tab.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                          <div>
                            <h2 className="text-lg font-bold text-slate-950">
                              {selectedVehicle.registrationNumber}
                            </h2>
                            <p className="text-xs text-slate-600">
                              {[
                                selectedVehicle.year,
                                selectedVehicle.make,
                                selectedVehicle.model,
                                selectedVehicle.vehicleType,
                              ]
                                .filter(Boolean)
                                .join(" ") || "Vehicle"}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TRACKING_BADGE[selectedVehicle.trackingStatus]}`}
                            >
                              {selectedVehicle.trackingStatus}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${MOVEMENT_BADGE[selectedVehicle.movementStatus]}`}
                            >
                              {selectedVehicle.movementStatus}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {hasValidCoordinates(selectedVehicle) ? (
                            <button
                              type="button"
                              onClick={() => setFocusSequence((n) => n + 1)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Center on Map
                            </button>
                          ) : null}
                          <Link
                            href={`/transport/vehicles/${selectedVehicle.vehicleId}`}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-slate-50"
                          >
                            View Vehicle Details →
                          </Link>
                        </div>

                        <dl className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <dt className="text-slate-500">Operational status</dt>
                            <dd className="mt-0.5 font-medium text-slate-900">
                              {selectedVehicle.vehicleStatus} •{" "}
                              {selectedVehicle.vehicleAvailability}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">GPS device</dt>
                            <dd className="mt-0.5 font-medium text-slate-900">
                              {getVehiclePrimaryDeviceLabel(selectedVehicle)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Speed</dt>
                            <dd className="mt-0.5 font-medium text-slate-900">
                              {formatSpeedDisplay(selectedVehicle.speedKmh)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Heading</dt>
                            <dd className="mt-0.5 font-medium text-slate-900">
                              {formatHeadingDisplay(selectedVehicle.headingDeg)}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-slate-500">
                              Last known location
                            </dt>
                            <dd className="mt-0.5 font-mono font-medium text-slate-900">
                              {formatCoordinatePair(
                                selectedVehicle.latitude,
                                selectedVehicle.longitude,
                              )}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-slate-500">Last GPS update</dt>
                            <dd className="mt-0.5 font-medium text-slate-900">
                              {formatRelativeAge(selectedVehicle.lastRecordedAt)}
                              {selectedVehicle.lastRecordedAt
                                ? ` (${formatAbsoluteTime(selectedVehicle.lastRecordedAt)})`
                                : ""}
                            </dd>
                          </div>
                        </dl>

                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                          <p className="font-semibold text-slate-900">
                            Driver &amp; Active Trip
                          </p>
                          {selectedVehicle.activeTrip ? (
                            <div className="mt-1.5 space-y-1 text-slate-700">
                              <p>
                                Driver:{" "}
                                <span className="font-semibold text-slate-950">
                                  {selectedVehicle.activeTrip.driver.firstName}{" "}
                                  {selectedVehicle.activeTrip.driver.lastName}
                                </span>
                                {selectedVehicle.activeTrip.driver.phone
                                  ? ` (${selectedVehicle.activeTrip.driver.phone})`
                                  : ""}
                              </p>
                              <p className="font-medium text-blue-800">
                                {selectedVehicle.activeTrip.purpose}
                              </p>
                              <p>
                                {selectedVehicle.activeTrip.origin} →{" "}
                                {selectedVehicle.activeTrip.destination}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Status:{" "}
                                {selectedVehicle.activeTrip.status.replaceAll(
                                  "_",
                                  " ",
                                )}
                              </p>
                            </div>
                          ) : (
                            <p className="mt-1.5 text-slate-600">
                              No active trip or assigned driver currently on
                              duty.
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col overflow-hidden">
                    <div className="border-b border-slate-200 p-2.5">
                      <input
                        type="search"
                        value={filters.search ?? ""}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            search: e.target.value,
                          }))
                        }
                        placeholder="Search plate, make, driver..."
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                    <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
                      {filteredVehicles.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500">
                          No vehicles match the active filters.
                        </p>
                      ) : (
                        filteredVehicles.map((v) => {
                          const selected =
                            selectedVehicle?.vehicleId === v.vehicleId;
                          return (
                            <button
                              key={v.vehicleId}
                              type="button"
                              onClick={() => handleSelectFromList(v.vehicleId)}
                              className={`w-full px-3 py-2.5 text-left transition ${
                                selected ? "bg-blue-50/70" : "hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-950">
                                  {v.registrationNumber}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TRACKING_BADGE[v.trackingStatus]}`}
                                >
                                  {v.trackingStatus}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-600">
                                {formatCoordinatePair(v.latitude, v.longitude)} •{" "}
                                {formatSpeedDisplay(v.speedKmh)}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          ) : drawSession ? (
            <div className="h-[580px] lg:order-2 lg:col-span-5">
              <GeofenceEditorPanel
                key={drawSession.targetGeofence?.id ?? "new-geofence"}
                mode={drawSession.mode}
                initialGeofence={drawSession.targetGeofence}
                vehicles={geofenceVehicles}
                drawVertices={drawSession.vertices}
                previewGeometry={drawSession.previewGeometry}
                drawPurpose={drawSession.purpose}
                onChangeDrawPurpose={(purpose) =>
                  setDrawSession((prev) =>
                    prev ? { ...prev, purpose } : null,
                  )
                }
                onChangeDrawGeometry={(vertices, previewGeometry) =>
                  setDrawSession((prev) =>
                    prev ? { ...prev, vertices, previewGeometry } : null,
                  )
                }
                onCancel={() => setDrawSession(null)}
                onSaved={(saved) => {
                  setDrawSession(null);
                  setShowGeofences(true);
                  setSelectedGeofenceId(saved.id);
                  setFocusGeofenceSequence((n) => n + 1);
                  setWorkspaceTab("geofences");
                  void refreshGeofences();
                }}
              />
            </div>
          ) : !listCollapsed ? (
            <div className="flex max-h-[580px] flex-col rounded-xl border border-slate-200 bg-white lg:order-1 lg:col-span-4">
              <div className="border-b border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-700">
                Showing {filteredVehicles.length} of {vehicles.length} vehicles
              </div>
              <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
                {filteredVehicles.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">
                    No vehicles match the selected filters.
                  </p>
                ) : (
                  filteredVehicles.map((v) => {
                    const selected = selectedVehicle?.vehicleId === v.vehicleId;
                    return (
                      <button
                        key={v.vehicleId}
                        type="button"
                        onClick={() => handleSelectFromList(v.vehicleId)}
                        className={`w-full px-3 py-2.5 text-left transition ${
                          selected ? "bg-blue-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-950">
                            {v.registrationNumber}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${MOVEMENT_BADGE[v.movementStatus]}`}
                            >
                              {v.movementStatus}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TRACKING_BADGE[v.trackingStatus]}`}
                            >
                              {v.trackingStatus}
                            </span>
                          </div>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {v.make || v.model
                            ? `${v.make ?? ""} ${v.model ?? ""}`.trim()
                            : "Vehicle"}{" "}
                          • Source: {v.activeSourceType ?? "None"}
                          {v.isFallbackActive ? " (Fallback)" : ""}
                        </p>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                          <span>Speed: {formatSpeedDisplay(v.speedKmh)}</span>
                          <span>{formatRelativeAge(v.lastRecordedAt)}</span>
                        </div>
                        {v.activeTrip ? (
                          <p className="mt-1 truncate text-[11px] font-medium text-blue-700">
                            Trip: {v.activeTrip.driver.firstName}{" "}
                            {v.activeTrip.driver.lastName} →{" "}
                            {v.activeTrip.destination}
                          </p>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {/* Workspace Bottom Section Switcher */}
      <nav
        aria-label="Tracking management sections"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 text-xs font-semibold"
      >
        <button
          type="button"
          onClick={() => setWorkspaceTab("fleet")}
          className={`rounded-lg px-3 py-1.5 transition ${
            workspaceTab === "fleet"
              ? "bg-slate-900 text-white"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Vehicle Telemetry & Devices
        </button>
        <button
          type="button"
          onClick={() => setWorkspaceTab("geofences")}
          className={`rounded-lg px-3 py-1.5 transition ${
            workspaceTab === "geofences"
              ? "bg-slate-900 text-white"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Geofences ({geofences.length})
        </button>
        <button
          type="button"
          onClick={() => setWorkspaceTab("events")}
          className={`rounded-lg px-3 py-1.5 transition ${
            workspaceTab === "events"
              ? "bg-slate-900 text-white"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Geofence Events & Violations
        </button>
      </nav>

      {/* Selected Vehicle Telemetry & Source Failover Panel (embedded normal view) */}
      {workspaceTab === "fleet" && selectedVehicle ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-950">
                  {selectedVehicle.registrationNumber}
                </h2>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TRACKING_BADGE[selectedVehicle.trackingStatus]}`}
                >
                  {selectedVehicle.trackingStatus}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${MOVEMENT_BADGE[selectedVehicle.movementStatus]}`}
                >
                  {selectedVehicle.movementStatus}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Coordinates:{" "}
                <span className="font-mono font-medium text-slate-800">
                  {formatCoordinatePair(
                    selectedVehicle.latitude,
                    selectedVehicle.longitude,
                  )}
                </span>{" "}
                • Speed:{" "}
                <span className="font-medium text-slate-800">
                  {formatSpeedDisplay(selectedVehicle.speedKmh)}
                </span>{" "}
                • Heading:{" "}
                <span className="font-medium text-slate-800">
                  {formatHeadingDisplay(selectedVehicle.headingDeg)}
                </span>{" "}
                • Last Fix:{" "}
                <span className="font-medium text-slate-800">
                  {formatRelativeAge(selectedVehicle.lastRecordedAt)}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasValidCoordinates(selectedVehicle) ? (
                <button
                  type="button"
                  onClick={() => setFocusSequence((n) => n + 1)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Center on Map
                </button>
              ) : null}
              <Link
                href={`/transport/vehicles/${selectedVehicle.vehicleId}`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Open Vehicle Page
              </Link>
            </div>
          </div>

          {selectedVehicle.activeTrip ? (
            <div className="my-4 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-950">
              <p className="font-semibold">
                Active Trip: {selectedVehicle.activeTrip.purpose}
              </p>
              <p className="mt-1">
                Route: {selectedVehicle.activeTrip.origin} →{" "}
                {selectedVehicle.activeTrip.destination} • Driver:{" "}
                {selectedVehicle.activeTrip.driver.firstName}{" "}
                {selectedVehicle.activeTrip.driver.lastName}
                {selectedVehicle.activeTrip.driver.phone
                  ? ` (${selectedVehicle.activeTrip.driver.phone})`
                  : ""}
              </p>
            </div>
          ) : (
            <p className="my-3 text-xs text-slate-500">
              No active trip currently running on this vehicle. Vehicle-level GPS sources continue tracking independently.
            </p>
          )}

          <DeviceManagementPanel
            key={selectedVehicle.vehicleId}
            vehicleId={selectedVehicle.vehicleId}
            vehicleRegistrationNumber={selectedVehicle.registrationNumber}
            devices={selectedVehicle.devices}
            activeGpsDeviceId={selectedVehicle.activeGpsDeviceId}
            activeSourceType={selectedVehicle.activeSourceType}
            isFallbackActive={selectedVehicle.isFallbackActive}
            primaryRecoveredPending={selectedVehicle.primaryRecoveredPending}
            manualOverrideDeviceId={selectedVehicle.manualOverrideDeviceId}
            manualOverrideReason={selectedVehicle.manualOverrideReason}
            audits={selectedVehicleAudits}
            canManage={canManage}
            canOverride={canOverride}
            onRefresh={refreshSnapshot}
          />
        </section>
      ) : null}

      {workspaceTab === "geofences" ? (
        <GeofenceListPanel
          geofences={geofences}
          selectedGeofenceId={selectedGeofenceId}
          canManage={canManage}
          onSelectGeofence={(gId) => setSelectedGeofenceId(gId)}
          onFocusGeofence={(gId) => {
            setShowGeofences(true);
            setSelectedGeofenceId(gId);
            setFocusGeofenceSequence((n) => n + 1);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onStartCreate={() => {
            setShowGeofences(true);
            setDrawSession({
              mode: "create",
              targetGeofence: null,
              vertices: [],
              previewGeometry: null,
              purpose: "OPERATIONAL",
            });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onStartEdit={(gf) => {
            setShowGeofences(true);
            setSelectedGeofenceId(gf.id);
            setFocusGeofenceSequence((n) => n + 1);
            const outer = gf.geometry.coordinates[0] ?? [];
            const vertices =
              outer.length >= 2 ? outer.slice(0, -1) : outer;
            setDrawSession({
              mode: "edit",
              targetGeofence: gf,
              vertices,
              previewGeometry:
                gf.geometry.coordinates.length > 1 ? gf.geometry : null,
              purpose: gf.purpose,
            });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onRefreshGeofences={refreshGeofences}
        />
      ) : null}

      {workspaceTab === "events" ? (
        <GeofenceEventsPanel
          initialData={initialGeofenceEvents}
          geofences={geofences}
          vehicles={geofenceVehicles}
          initialGeofenceId={initialSelectedGeofenceId ?? "ALL"}
          initialVehicleId={initialSelectedVehicleId ?? "ALL"}
          refreshTrigger={eventsRefreshTrigger}
          onFocusVehicle={(vId) => {
            setSelectedVehicleId(vId);
            setFocusSequence((n) => n + 1);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onFocusGeofence={(gId) => {
            setShowGeofences(true);
            setSelectedGeofenceId(gId);
            setFocusGeofenceSequence((n) => n + 1);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      ) : null}
    </main>
  );
}
