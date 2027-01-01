"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  GPSSourceType,
  VehicleMovementStatus,
  VehicleTrackingStatus,
} from "@prisma/client";
import type { GeofenceDTO } from "@/lib/geofences/types";
import type { LiveTrackingFilters, LiveVehicleDTO } from "@/lib/gps/types";
import {
  buildGeofencingVehicleUrl,
  buildReplayMomentUrl,
  type AlertFocusDTO,
} from "@/lib/gps/deep-link";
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
import LiveFleetMap from "./live-fleet-map";
import DeviceManagementPanel, {
  type TrackingAuditItem,
} from "./device-management-panel";
import { TrackingKPICards } from "./tracking-kpi-cards";
import { TrackingInfoCards } from "./tracking-info-cards";
import { TrackingVehicleCards } from "./tracking-vehicle-cards";
import { TrackingWorkspaceSection } from "./tracking-workspace-section";
import "./tracking-kpi-cards.css";
import "./tracking-info-cards.css";
import "./tracking-vehicle-cards.css";
import "./tracking-workspace-section.css";

interface LiveTrackingWorkspaceProps {
  organizationName: string;
  initialVehicles: LiveVehicleDTO[];
  initialSelectedVehicleId?: string | null;
  initialDeepLinkedVehicleId?: string | null;
  initialFocusGeofence?: GeofenceDTO | null;
  initialAlertFocus?: AlertFocusDTO | null;
  initialAudits: TrackingAuditItem[];
  canManage: boolean;
  canOverride: boolean;
  canViewReports?: boolean;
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
  initialDeepLinkedVehicleId,
  initialFocusGeofence = null,
  initialAlertFocus = null,
  initialAudits,
  canManage,
  canOverride,
  canViewReports = false,
}: LiveTrackingWorkspaceProps) {
  const [vehicles, setVehicles] = useState<LiveVehicleDTO[]>(initialVehicles);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(
    () =>
      resolveInitialSelectedVehicleId(initialVehicles, initialSelectedVehicleId),
  );
  const [focusSequence, setFocusSequence] = useState(() =>
    initialSelectedVehicleId ? 1 : 0,
  );
  const [focusGeofence, setFocusGeofence] = useState<GeofenceDTO | null>(
    initialFocusGeofence,
  );
  const [alertFocus, setAlertFocus] = useState<AlertFocusDTO | null>(
    initialAlertFocus,
  );
  const [followVehicle, setFollowVehicle] = useState<boolean>(() =>
    Boolean(initialDeepLinkedVehicleId && initialAlertFocus),
  );
  const [zonesVisible, setZonesVisible] = useState(false);
  const [lazyZones, setLazyZones] = useState<GeofenceDTO[]>([]);
  const [zonesLoading, setZonesLoading] = useState(false);
  const [zonesError, setZonesError] = useState<string | null>(null);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenPanelTab, setFullscreenPanelTab] = useState<
    "details" | "list"
  >("details");
  const [mobilePanelExpanded, setMobilePanelExpanded] = useState(true);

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
  }, []);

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
  }, [refreshSnapshot]);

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

  const handleToggleZones = useCallback(async () => {
    if (zonesVisible) {
      setZonesVisible(false);
      return;
    }

    setZonesVisible(true);
    setZonesLoading(true);
    setZonesError(null);
    try {
      const res = await fetch("/api/v1/transport/geofences?status=ACTIVE", {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data?.geofences)) {
        setLazyZones(json.data.geofences as GeofenceDTO[]);
      } else {
        setZonesError(
          json?.error?.message ?? "Unable to load organization geofence zones.",
        );
      }
    } catch {
      setZonesError("Network error while loading organization geofence zones.");
    } finally {
      if (mountedRef.current) {
        setZonesLoading(false);
      }
    }
  }, [zonesVisible]);

  const handleClearAlertFocus = useCallback(() => {
    setAlertFocus(null);
    setFocusGeofence(null);
    setFollowVehicle(false);
  }, []);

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
    <main className="tracking-page-container">
      <div className="tracking-page-spacing">
        <header className="tracking-page-header">
          <div className="tracking-header-content">
            <p className="tracking-page-eyebrow">
              Real-Time Fleet Monitoring
            </p>
            <h1 className="tracking-page-title">
              Live Fleet Tracking
            </h1>
            <p className="tracking-page-subtitle">
              Real-time vehicle positions, active trip context, and GPS source failover for{" "}
              <span className="tracking-org-name">{organizationName}</span>
            </p>
          </div>

          <div className="tracking-header-actions">
            <div className="tracking-stream-badge tracking-stream-badge-{streamStatus}">
              <span className={`tracking-stream-indicator tracking-stream-indicator-${streamStatus}`} />
              {streamStatus === "live"
                ? "Live Stream"
                : streamStatus === "polling"
                  ? "Polling Mode"
                  : "Connecting"}
            </div>
            <span className="tracking-update-time">
              Updated {formatRelativeAge(lastSyncAt)}
            </span>
            <button
              type="button"
              onClick={() => void refreshSnapshot()}
              className="tracking-refresh-btn"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
              Refresh
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="tracking-fullscreen-btn"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
              {isFullscreen ? "Exit Full Screen" : "Full Screen"}
            </button>
          </div>
        </header>

      {/* Summary metrics */}
      <TrackingKPICards
        liveTracking={summary.active}
        movingNow={summary.moving}
        activeTrips={summary.onTrip}
        staleOrOffline={summary.staleOrOffline}
      />

      {/* Deep-linked vehicle warnings */}
      {initialDeepLinkedVehicleId ? (
        (() => {
          const target = vehicles.find(
            (v) => v.vehicleId === initialDeepLinkedVehicleId,
          );
          if (!target) return null;
          if (!hasValidCoordinates(target)) {
            return (
              <div
                role="status"
                className="tracking-alert-warning"
              >
                <strong>Vehicle {target.registrationNumber}</strong> is currently{" "}
                <strong>{target.trackingStatus}</strong> and has no recorded GPS coordinates yet.
              </div>
            );
          }
          if (
            target.trackingStatus === "DISCONNECTED" ||
            target.trackingStatus === "STALE"
          ) {
            return (
              <div
                role="status"
                className="tracking-alert-warning"
              >
                <strong>Vehicle {target.registrationNumber}</strong> is currently{" "}
                <strong>{target.trackingStatus.toLowerCase()}</strong> (last fix {formatRelativeAge(target.lastRecordedAt)}).
                Showing last known position.
              </div>
            );
          }
          return null;
        })()
      ) : null}

      {zonesError ? (
        <div
          role="alert"
          className="tracking-alert-error"
        >
          {zonesError}
        </div>
      ) : null}

      {/* UNIFIED TRACKING WORKSPACE - Only show in normal (non-fullscreen) mode */}
      {!isFullscreen && (
        <TrackingWorkspaceSection
          vehicles={filteredVehicles}
          selectedVehicleId={selectedVehicle?.vehicleId ?? null}
          onSelectVehicle={handleSelectFromList}
          searchQuery={filters.search ?? ""}
          onSearchChange={(value) => setFilters((prev) => ({ ...prev, search: value }))}
          trackingStatusFilter={filters.trackingStatus ?? "ALL"}
          onTrackingStatusChange={(value) => setFilters((prev) => ({ ...prev, trackingStatus: value }))}
          movementFilter={filters.movement ?? "ALL"}
          onMovementChange={(value) => setFilters((prev) => ({ ...prev, movement: value }))}
          tripFilter={filters.activeTrip ?? "ALL"}
          onTripFilterChange={(value) => setFilters((prev) => ({ ...prev, activeTrip: value }))}
          sourceTypeFilter={filters.sourceType ?? "ALL"}
          onSourceTypeChange={(value) => setFilters((prev) => ({ ...prev, sourceType: value }))}
          listCollapsed={listCollapsed}
          onToggleList={() => setListCollapsed((v) => !v)}
          mapComponent={
            <LiveFleetMap
              vehicles={filteredVehicles}
              selectedVehicleId={selectedVehicle?.vehicleId ?? null}
              onSelectVehicle={handleSelectFromMap}
              focusSequence={focusSequence}
              isFullscreen={false}
              onToggleFullscreen={toggleFullscreen}
              geofences={zonesVisible ? lazyZones : []}
              showGeofences={zonesVisible}
              focusGeofence={focusGeofence}
              deepLinkVehicleId={initialDeepLinkedVehicleId ?? null}
              followVehicle={followVehicle}
              onFollowVehicleChange={setFollowVehicle}
              enableZonesToggle={true}
              zonesLoading={zonesLoading}
              onToggleZones={() => void handleToggleZones()}
            />
          }
        />
      )}

      {/* Stable workspace wrapper supporting fullscreen mode */}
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
            <div className="tracking-fullscreen-topbar">
              <div className="tracking-fullscreen-topbar-left">
                <span className="tracking-fullscreen-title">
                  Live Fleet Tracking
                </span>
                <span className="tracking-fullscreen-org">
                  {organizationName}
                </span>
                <div className={`tracking-stream-badge tracking-stream-badge-${streamStatus}`}>
                  <span className={`tracking-stream-indicator tracking-stream-indicator-${streamStatus}`} />
                  {streamStatus === "live" ? "Live" : streamStatus === "polling" ? "Polling" : "Connecting"}
                </div>
                <span className="tracking-fullscreen-timestamp">
                  Updated {formatRelativeAge(lastSyncAt)}
                </span>
              </div>

              <div className="tracking-fullscreen-topbar-right">
                <button
                  type="button"
                  onClick={() => void refreshSnapshot()}
                  className="tracking-topbar-refresh-btn"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={exitFullscreen}
                  className="tracking-topbar-exit-btn"
                >
                  <span>← Exit Full Screen</span>
                  <span className="tracking-topbar-esc-hint">
                    Esc
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Slot 1: Map (always child index 0) + List / Full-Screen Info Side Panel (child index 1) - ONLY IN FULLSCREEN */}
        {isFullscreen && (
          <section className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
            {/* Child 0: Persistent LiveFleetMap container (never unmounted) */}
            <div className="relative min-h-[260px] flex-1 lg:order-1">
              <div className="h-full w-full">
                <LiveFleetMap
                vehicles={filteredVehicles}
                selectedVehicleId={selectedVehicle?.vehicleId ?? null}
                onSelectVehicle={handleSelectFromMap}
                focusSequence={focusSequence}
                isFullscreen={isFullscreen}
                onToggleFullscreen={toggleFullscreen}
                geofences={zonesVisible ? lazyZones : []}
                showGeofences={zonesVisible}
                focusGeofence={focusGeofence}
                deepLinkVehicleId={initialDeepLinkedVehicleId ?? null}
                followVehicle={followVehicle}
                onFollowVehicleChange={setFollowVehicle}
                enableZonesToggle={true}
                zonesLoading={zonesLoading}
                onToggleZones={() => void handleToggleZones()}
                />
              </div>
            </div>

            {/* Child 1: Full-screen Vehicle Info / Fleet Drawer */}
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

                        {alertFocus || focusGeofence ? (
                          <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-950">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[11px] font-bold uppercase tracking-wide text-rose-700">
                                  {alertFocus ? "Alert Focus" : "Focus Fence"}
                                </p>
                                <p className="mt-0.5 font-semibold text-slate-950">
                                  {alertFocus?.title ?? focusGeofence?.name}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-700">
                                  {focusGeofence
                                    ? `${focusGeofence.purpose}${focusGeofence.restrictionRule ? ` • ${focusGeofence.restrictionRule}` : ""}`
                                    : alertFocus?.restrictionRule ?? "Geofence Alert"}
                                  {alertFocus?.occurredAt
                                    ? ` • ${formatAbsoluteTime(alertFocus.occurredAt)}`
                                    : ""}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={handleClearAlertFocus}
                                className="shrink-0 rounded border border-rose-300 bg-white px-2 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
                              >
                                Clear Focus
                              </button>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {alertFocus?.geofenceId || focusGeofence?.id ? (
                                <Link
                                  href={`/transport/geofencing?geofenceId=${encodeURIComponent(
                                    alertFocus?.geofenceId ??
                                      focusGeofence?.id ??
                                      "",
                                  )}`}
                                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                                >
                                  Open Geofence
                                </Link>
                              ) : null}
                              {canViewReports &&
                              (alertFocus?.vehicleId ||
                                selectedVehicle?.vehicleId) ? (
                                <Link
                                  href={buildReplayMomentUrl({
                                    vehicleId:
                                      alertFocus?.vehicleId ??
                                      selectedVehicle.vehicleId,
                                    atIso: alertFocus?.occurredAt ?? null,
                                  })}
                                  className="rounded border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                                >
                                  Replay Moment
                                </Link>
                              ) : null}
                            </div>
                          </div>
                        ) : null}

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
                          <button
                            type="button"
                            onClick={() => setFollowVehicle((v) => !v)}
                            aria-pressed={followVehicle}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                              followVehicle
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {followVehicle ? "Following Vehicle" : "Follow Vehicle"}
                          </button>
                          <Link
                            href={buildGeofencingVehicleUrl(
                              selectedVehicle.vehicleId,
                            )}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            View Geofence Events
                          </Link>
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
                    <TrackingVehicleCards
                      vehicles={filteredVehicles}
                      selectedVehicleId={selectedVehicle?.vehicleId ?? null}
                      onSelectVehicle={handleSelectFromList}
                    />
                  </div>
                )}
              </div>
            </aside>
          </section>
        )}
      </div>

      {/* Selected Vehicle Telemetry & Source Failover Panel (embedded normal view) */}
      {selectedVehicle && !isFullscreen ? (
        <section className="tracking-vehicle-details-card">
          <div className="tracking-vehicle-header">
            <div className="tracking-vehicle-info">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="tracking-vehicle-name" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {/* Car Icon */}
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                    <path d="M5 13h14M7 17h.01M17 17h.01" />
                  </svg>
                  {selectedVehicle.registrationNumber}
                </h2>
                {/* Tracking Status Badge with Glow Dot */}
                <span
                  className={`tracking-status-badge tracking-status-${selectedVehicle.trackingStatus.toLowerCase()}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <span style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: selectedVehicle.trackingStatus === 'LIVE' ? '#10B981' : 
                               selectedVehicle.trackingStatus === 'STALE' ? '#F59E0B' : 
                               selectedVehicle.trackingStatus === 'DISCONNECTED' ? '#EF4444' : '#94A3B8',
                    boxShadow: selectedVehicle.trackingStatus === 'LIVE' ? '0 0 10px #10B981, 0 0 20px rgba(16, 185, 129, 0.5)' : 
                              selectedVehicle.trackingStatus === 'STALE' ? '0 0 10px #F59E0B, 0 0 20px rgba(245, 158, 11, 0.5)' : 
                              selectedVehicle.trackingStatus === 'DISCONNECTED' ? '0 0 10px #EF4444, 0 0 20px rgba(239, 68, 68, 0.5)' : 
                              'none',
                    flexShrink: 0
                  }}></span>
                  {selectedVehicle.trackingStatus}
                </span>
                {/* Movement Status Badge with Glow Dot */}
                <span
                  className={`tracking-movement-badge tracking-movement-${selectedVehicle.movementStatus.toLowerCase()}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <span style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: selectedVehicle.movementStatus === 'MOVING' ? '#10B981' : 
                               selectedVehicle.movementStatus === 'STATIONARY' ? '#3B82F6' : '#94A3B8',
                    boxShadow: selectedVehicle.movementStatus === 'MOVING' ? '0 0 10px #10B981, 0 0 20px rgba(16, 185, 129, 0.5)' : 
                              selectedVehicle.movementStatus === 'STATIONARY' ? '0 0 10px #3B82F6, 0 0 20px rgba(59, 130, 246, 0.5)' : 
                              'none',
                    flexShrink: 0
                  }}></span>
                  {selectedVehicle.movementStatus}
                </span>
              </div>
              <p className="tracking-vehicle-subtitle" style={{ opacity: 0.95 }}>
                <span style={{ opacity: 0.85 }}>Coordinates:</span>{" "}
                <span className="font-mono font-medium" style={{ opacity: 1 }}>
                  {formatCoordinatePair(
                    selectedVehicle.latitude,
                    selectedVehicle.longitude,
                  )}
                </span>{" "}
                <span style={{ opacity: 0.6 }}>•</span>{" "}
                <span style={{ opacity: 0.85 }}>Speed:</span>{" "}
                <span className="font-medium" style={{ opacity: 1 }}>
                  {formatSpeedDisplay(selectedVehicle.speedKmh)}
                </span>{" "}
                <span style={{ opacity: 0.6 }}>•</span>{" "}
                <span style={{ opacity: 0.85 }}>Heading:</span>{" "}
                <span className="font-medium" style={{ opacity: 1 }}>
                  {formatHeadingDisplay(selectedVehicle.headingDeg)}
                </span>{" "}
                <span style={{ opacity: 0.6 }}>•</span>{" "}
                <span style={{ opacity: 0.85 }}>Last Fix:</span>{" "}
                <span className="font-medium" style={{ opacity: 1 }}>
                  {formatRelativeAge(selectedVehicle.lastRecordedAt)}
                </span>
              </p>
            </div>

            <div className="tracking-action-buttons">
              {hasValidCoordinates(selectedVehicle) ? (
                <button
                  type="button"
                  onClick={() => setFocusSequence((n) => n + 1)}
                  className="tracking-action-btn"
                >
                  Center on Map
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setFollowVehicle((v) => !v)}
                aria-pressed={followVehicle}
                className={`tracking-action-btn ${followVehicle ? 'tracking-action-btn-active' : ''}`}
              >
                <svg className="tracking-action-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                </svg>
                {followVehicle ? "Following Vehicle" : "Follow Vehicle"}
              </button>
              <Link
                href={buildGeofencingVehicleUrl(selectedVehicle.vehicleId)}
                className="tracking-action-btn"
              >
                <svg className="tracking-action-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498 4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 0 0-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0Z" />
                </svg>
                View Geofence Events
              </Link>
              <Link
                href={`/transport/vehicles/${selectedVehicle.vehicleId}`}
                className="tracking-action-btn"
              >
                <svg className="tracking-action-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
                Open Vehicle Page
              </Link>
            </div>
          </div>

          {alertFocus || focusGeofence ? (
            <div className="tracking-alert-focus-card">
              <div className="tracking-alert-focus-header">
                <div className="tracking-alert-focus-content">
                  <p className="tracking-alert-focus-eyebrow">
                    {alertFocus ? "Alert Focus" : "Focus Fence"}
                  </p>
                  <p className="tracking-alert-focus-title">
                    {alertFocus?.title ?? focusGeofence?.name}
                  </p>
                  {(focusGeofence || alertFocus?.restrictionRule) && (
                    <p className="tracking-alert-focus-description">
                      {focusGeofence
                        ? `${focusGeofence.purpose}${focusGeofence.restrictionRule ? ` • ${focusGeofence.restrictionRule}` : ""}`
                        : alertFocus?.restrictionRule}
                      {alertFocus?.occurredAt
                        ? ` • Triggered ${formatAbsoluteTime(alertFocus.occurredAt)}`
                        : ""}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleClearAlertFocus}
                  className="tracking-alert-focus-clear-btn"
                >
                  Clear
                </button>
              </div>
              {(alertFocus?.geofenceId || focusGeofence?.id || alertFocus?.vehicleId) && (
                <div className="tracking-alert-focus-actions">
                  {(alertFocus?.geofenceId || focusGeofence?.id) && (
                    <Link
                      href={`/transport/geofencing?geofenceId=${encodeURIComponent(
                        alertFocus?.geofenceId ?? focusGeofence?.id ?? "",
                      )}`}
                      className="tracking-action-btn"
                    >
                      Open Geofence
                    </Link>
                  )}
                  {canViewReports && (alertFocus?.vehicleId || selectedVehicle?.vehicleId) && (
                    <Link
                      href={buildReplayMomentUrl({
                        vehicleId: alertFocus?.vehicleId ?? selectedVehicle.vehicleId,
                        atIso: alertFocus?.occurredAt ?? null,
                      })}
                      className="tracking-action-btn"
                    >
                      Replay Moment
                    </Link>
                  )}
                </div>
              )}
            </div>
          ) : null}

          {selectedVehicle.activeTrip ? (
            <div className="tracking-trip-info-card">
              <p className="font-semibold">
                Active Trip: {selectedVehicle.activeTrip.purpose}
              </p>
              <p style={{ marginTop: '8px' }}>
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
            <p className="tracking-no-trip-text">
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
      </div>
    </main>
  );
}
