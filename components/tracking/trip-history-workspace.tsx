"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createLatestRequestGuard,
  formatAddisTimestamp,
  HISTORICAL_ROUTE_MAX_RANGE_DAYS,
  toAddisDateTimeLocalValue,
  type HistoricalRouteResponseDTO,
  type HistoricalTripOptionDTO,
  type HistoricalVehicleMetaDTO,
} from "@/lib/gps/history-helpers";
import {
  computePlaybackFrame,
  formatDurationCompact,
  PLAYBACK_SPEED_OPTIONS,
  prepareHistoricalRouteTrack,
  stepPlaybackState,
  type PlaybackSpeedMultiplier,
  type PlaybackStatus,
} from "@/lib/gps/playback-engine";
import { resolveInitialPlaybackMs } from "@/lib/gps/deep-link";
import HistoricalRouteMap from "./historical-route-map";

interface TripHistoryWorkspaceProps {
  organizationName: string;
  initialVehicles: HistoricalVehicleMetaDTO[];
  initialTrips: HistoricalTripOptionDTO[];
  initialSelectedVehicleId: string;
  initialSelectedTripId: string;
  initialFocusAt?: string | null;
  initialRoute: HistoricalRouteResponseDTO | null;
}

export default function TripHistoryWorkspace({
  organizationName,
  initialVehicles,
  initialTrips,
  initialSelectedVehicleId,
  initialSelectedTripId,
  initialFocusAt = null,
  initialRoute,
}: TripHistoryWorkspaceProps) {
  const [selectedVehicleId, setSelectedVehicleId] = useState(
    initialSelectedVehicleId,
  );
  const [selectedTripId, setSelectedTripId] = useState(initialSelectedTripId);
  const [startInput, setStartInput] = useState(() => {
    if (initialRoute?.appliedWindow.start) {
      return toAddisDateTimeLocalValue(initialRoute.appliedWindow.start);
    }
    return toAddisDateTimeLocalValue(
      new Date(Date.now() - 24 * 60 * 60 * 1000),
    );
  });
  const [endInput, setEndInput] = useState(() => {
    if (initialRoute?.appliedWindow.end) {
      return toAddisDateTimeLocalValue(initialRoute.appliedWindow.end);
    }
    return toAddisDateTimeLocalValue(new Date());
  });

  const [tripOptions, setTripOptions] =
    useState<HistoricalTripOptionDTO[]>(initialTrips);
  const [routeData, setRouteData] = useState<HistoricalRouteResponseDTO | null>(
    initialRoute,
  );
  const [routeVersionKey, setRouteVersionKey] = useState("initial");

  const [loadingRoute, setLoadingRoute] = useState(false);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Stale response protection guards
  const [routeGuard] = useState(() => createLatestRequestGuard());
  const [tripsGuard] = useState(() => createLatestRequestGuard());

  // Playback state
  const track = useMemo(
    () => prepareHistoricalRouteTrack(routeData?.points ?? []),
    [routeData],
  );

  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>("STOPPED");
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeedMultiplier>(1);
  const [playbackMs, setPlaybackMs] = useState<number>(() =>
    resolveInitialPlaybackMs(track.startMs, track.endMs, initialFocusAt),
  );

  const playbackStatusRef = useRef(playbackStatus);
  const playbackSpeedRef = useRef(playbackSpeed);
  const playbackMsRef = useRef(playbackMs);
  useEffect(() => {
    playbackStatusRef.current = playbackStatus;
  }, [playbackStatus]);
  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);
  useEffect(() => {
    playbackMsRef.current = playbackMs;
  }, [playbackMs]);

  // Real timestamp-driven animation loop
  useEffect(() => {
    if (playbackStatus !== "PLAYING" || track.startMs === null || track.endMs === null) {
      return;
    }

    let rafId = 0;
    let lastWallMs = performance.now();
    const startMs = track.startMs;
    const endMs = track.endMs;

    const tick = (nowWallMs: number) => {
      const deltaWallMs = nowWallMs - lastWallMs;
      lastWallMs = nowWallMs;

      const stepped = stepPlaybackState({
        status: playbackStatusRef.current,
        currentMs: playbackMsRef.current,
        startMs,
        endMs,
        elapsedWallMs: deltaWallMs,
        speedMultiplier: playbackSpeedRef.current,
      });

      playbackMsRef.current = stepped.nextMs;
      setPlaybackMs(stepped.nextMs);

      if (stepped.reachedEnd) {
        playbackStatusRef.current = "PAUSED";
        setPlaybackStatus("PAUSED");
        return;
      }

      if (playbackStatusRef.current === "PLAYING") {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [playbackStatus, track.startMs, track.endMs]);

  // Abort inflight requests on unmount
  useEffect(() => {
    return () => {
      routeGuard.abortAll();
      tripsGuard.abortAll();
    };
  }, [routeGuard, tripsGuard]);

  const fetchVehicleTrips = useCallback(async (vehicleId: string) => {
    if (!vehicleId) {
      tripsGuard.abortAll();
      setTripOptions([]);
      return;
    }
    const { seq, signal } = tripsGuard.begin();

    setLoadingTrips(true);
    try {
      const res = await fetch(
        `/api/v1/organization/reports/tracking/history/trips?vehicleId=${encodeURIComponent(vehicleId)}`,
        { cache: "no-store", signal },
      );
      const body = (await res.json()) as {
        ok?: boolean;
        data?: { trips: HistoricalTripOptionDTO[] };
      };
      if (!tripsGuard.isCurrent(seq, signal)) return;
      if (res.ok && body.ok && Array.isArray(body.data?.trips)) {
        setTripOptions(body.data.trips);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
    } finally {
      if (tripsGuard.isCurrent(seq)) {
        setLoadingTrips(false);
      }
    }
  }, [tripsGuard]);

  const fetchHistoricalRoute = useCallback(
    async (params: {
      vehicleId: string;
      tripId: string;
      start: string;
      end: string;
    }) => {
      if (!params.vehicleId) {
        routeGuard.abortAll();
        setErrorMessage("Please select a vehicle.");
        return;
      }

      const { seq, signal } = routeGuard.begin();

      setLoadingRoute(true);
      setErrorMessage(null);
      setPlaybackStatus("STOPPED");

      try {
        const sp = new URLSearchParams();
        sp.set("vehicleId", params.vehicleId);
        if (params.tripId && params.tripId !== "ALL") {
          sp.set("tripId", params.tripId);
        }
        if (params.start.trim()) {
          sp.set("start", params.start.trim());
        }
        if (params.end.trim()) {
          sp.set("end", params.end.trim());
        }

        const res = await fetch(
          `/api/v1/organization/reports/tracking/history?${sp.toString()}`,
          { cache: "no-store", signal },
        );
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
          data?: HistoricalRouteResponseDTO;
        };

        if (!routeGuard.isCurrent(seq, signal)) {
          return;
        }

        if (!res.ok || !body.ok || !body.data) {
          setErrorMessage(body.error ?? "Failed to load historical route.");
          return;
        }

        setRouteData(body.data);
        setRouteVersionKey(`${seq}-${Date.now()}`);

        const prepared = prepareHistoricalRouteTrack(body.data.points);
        setPlaybackMs(prepared.startMs ?? 0);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (routeGuard.isCurrent(seq)) {
          setErrorMessage("Network error while loading historical route.");
        }
      } finally {
        if (routeGuard.isCurrent(seq)) {
          setLoadingRoute(false);
        }
      }
    },
    [routeGuard],
  );

  function handleVehicleChange(nextVehicleId: string) {
    setSelectedVehicleId(nextVehicleId);
    setSelectedTripId("");
    void fetchVehicleTrips(nextVehicleId);
    if (nextVehicleId) {
      void fetchHistoricalRoute({
        vehicleId: nextVehicleId,
        tripId: "",
        start: startInput,
        end: endInput,
      });
    } else {
      setRouteData(null);
      setPlaybackStatus("STOPPED");
      setPlaybackMs(0);
    }
  }

  function handleTripChange(nextTripId: string) {
    setSelectedTripId(nextTripId);
    const nextStart = nextTripId ? "" : startInput;
    const nextEnd = nextTripId ? "" : endInput;
    if (nextTripId) {
      setStartInput("");
      setEndInput("");
    }
    void fetchHistoricalRoute({
      vehicleId: selectedVehicleId,
      tripId: nextTripId,
      start: nextStart,
      end: nextEnd,
    });
  }

  function handleApplySubmit(e: React.FormEvent) {
    e.preventDefault();
    void fetchHistoricalRoute({
      vehicleId: selectedVehicleId,
      tripId: selectedTripId,
      start: startInput,
      end: endInput,
    });
  }

  function handleResetFilters() {
    const defaultVehicleId = initialVehicles[0]?.id ?? "";
    const defaultStart = toAddisDateTimeLocalValue(
      new Date(Date.now() - 24 * 60 * 60 * 1000),
    );
    const defaultEnd = toAddisDateTimeLocalValue(new Date());

    setSelectedVehicleId(defaultVehicleId);
    setSelectedTripId("");
    setStartInput(defaultStart);
    setEndInput(defaultEnd);
    setErrorMessage(null);

    if (defaultVehicleId) {
      void fetchVehicleTrips(defaultVehicleId);
      void fetchHistoricalRoute({
        vehicleId: defaultVehicleId,
        tripId: "",
        start: defaultStart,
        end: defaultEnd,
      });
    }
  }

  const playbackFrame = useMemo(
    () => computePlaybackFrame(track, playbackMs),
    [track, playbackMs],
  );

  function handlePlayOrResume() {
    if (track.points.length <= 1 || track.startMs === null || track.endMs === null) {
      return;
    }
    if (playbackMs >= track.endMs) {
      setPlaybackMs(track.startMs);
    }
    setPlaybackStatus("PLAYING");
  }

  function handlePause() {
    setPlaybackStatus("PAUSED");
  }

  function handleStopReset() {
    setPlaybackStatus("STOPPED");
    setPlaybackMs(track.startMs ?? 0);
  }

  function handleScrubChange(offsetMs: number) {
    if (track.startMs === null || track.endMs === null) return;
    const targetMs = Math.min(
      track.endMs,
      Math.max(track.startMs, track.startMs + offsetMs),
    );
    setPlaybackMs(targetMs);
  }

  const sliderOffsetMs =
    track.startMs !== null
      ? Math.max(0, Math.min(track.durationMs, playbackFrame.currentMs - track.startMs))
      : 0;

  return (
    <main className="trip-history-container">
      <div className="geofencing-page-spacing">
        <header className="geofencing-page-header">
          <div>
            <p className="geofencing-page-eyebrow">
              GPS Route & Timeline Playback
            </p>
            <h1 className="geofencing-page-title">
              Trip History & Route Replay
            </h1>
            <p className="geofencing-page-subtitle">
              Review recorded historical trajectories, trip summaries, and timestamp-driven telemetry playback for{" "}
              <span className="font-medium">{organizationName}</span>.
            </p>
          </div>

          <Link
            href="/organization/reports"
            className="geofencing-secondary-btn"
          >
            View Tracking Reports
          </Link>
        </header>

      {/* Route Visualization Section - Filter + Map in Same Section */}
      <section className="geofencing-side-panel">
        <div className="geofencing-panel-header">
          <div>
            <h2 className="geofencing-panel-title">Historical Route Visualization</h2>
            <p className="geofencing-panel-description">
              Configure time window and vehicle selection to load GPS trajectory and playback controls.
            </p>
          </div>
        </div>

        {/* Filter Bar - Two Rows */}
        <div className="space-y-4 mb-5">
          {/* First Row: Vehicle, Trip, Start, End */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="geofencing-label">Vehicle</label>
              <select
                aria-label="Vehicle"
                value={selectedVehicleId}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="geofencing-select w-full"
              >
                <option value="">Select vehicle...</option>
                {initialVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registrationNumber}
                    {v.make || v.model ? ` (${[v.make, v.model].filter(Boolean).join(" ")})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="geofencing-label">
                Trip {loadingTrips ? "(Loading...)" : ""}
              </label>
              <select
                aria-label="Trip"
                value={selectedTripId}
                onChange={(e) => handleTripChange(e.target.value)}
                disabled={!selectedVehicleId || loadingTrips}
                className="geofencing-select w-full disabled:opacity-50"
              >
                <option value="">All GPS samples in time range</option>
                {tripOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.origin} → {t.destination} • {t.status} (
                    {formatAddisTimestamp(t.actualStart ?? t.scheduledStart)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="geofencing-label">Start (EAT)</label>
              <input
                type="datetime-local"
                aria-label="Start date-time (EAT)"
                value={startInput}
                onChange={(e) => setStartInput(e.target.value)}
                className="geofencing-input w-full"
              />
            </div>

            <div>
              <label className="geofencing-label">End (EAT)</label>
              <input
                type="datetime-local"
                aria-label="End date-time (EAT)"
                value={endInput}
                onChange={(e) => setEndInput(e.target.value)}
                className="geofencing-input w-full"
              />
            </div>
          </div>

          {/* Second Row: Action Buttons */}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={handleApplySubmit}
              disabled={loadingRoute || !selectedVehicleId}
              className="geofencing-primary-btn disabled:opacity-50"
            >
              {loadingRoute ? "Loading..." : "Apply"}
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="geofencing-secondary-btn"
            >
              Reset
            </button>
          </div>
        </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-4">
        Maximum date window is {HISTORICAL_ROUTE_MAX_RANGE_DAYS} days (raw GPS retention: 35 days; trip summary retention: 70 days). All timestamps displayed in Africa/Addis_Ababa (EAT).
      </p>

      {errorMessage ? (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-xs font-medium text-red-800 dark:text-red-300 mb-4">
          {errorMessage}
        </div>
      ) : null}

      {routeData?.pagination.hasMore ? (
        <div className="rounded-xl border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-300 mb-4">
          Showing {routeData.pagination.returnedCount.toLocaleString()} of{" "}
          {routeData.pagination.totalCount.toLocaleString()} GPS samples in this query (capped at{" "}
          {routeData.pagination.limit.toLocaleString()} per view). Narrow the time window or select a specific trip for full resolution.
        </div>
      ) : null}

      {routeData?.rawGpsStatus === "EXPIRED_SUMMARY_ONLY" ? (
        <div className="rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/50 px-4 py-3 text-xs text-slate-800 dark:text-slate-300 mb-4">
          <strong>Raw GPS samples expired:</strong> Detailed per-point telemetry was pruned after the 35-day raw GPS retention window, so granular timeline playback is unavailable. Retained 70-day trip summary metrics are shown below.
        </div>
      ) : null}

        {/* Map Container */}
        <div className="mt-5">
          <HistoricalRouteMap
            track={track}
            activePoint={playbackFrame.activePoint}
            fallbackSummaryGeometry={
              routeData?.trip?.trackingSummary?.routeGeometry ?? null
            }
            rawGpsStatus={routeData?.rawGpsStatus ?? "EMPTY"}
            routeKey={routeVersionKey}
          />
        </div>
      </section>

      {/* Main Split Grid: Playback Controls + Trip Details */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {/* Timestamp-Driven Playback Controller */}
          <section className="geofencing-side-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {playbackStatus === "PLAYING" ? (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="rounded-lg bg-amber-600 dark:bg-amber-500 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 dark:hover:bg-amber-600"
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={track.points.length <= 1}
                    onClick={handlePlayOrResume}
                    className="geofencing-primary-btn disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {playbackStatus === "PAUSED" ? "Resume" : "Play"}
                  </button>
                )}

                <button
                  type="button"
                  disabled={track.points.length === 0}
                  onClick={handleStopReset}
                  className="geofencing-secondary-btn disabled:opacity-40"
                >
                  Stop / Reset
                </button>

                <label className="ml-1 inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <span>Speed</span>
                  <select
                    aria-label="Playback speed"
                    value={playbackSpeed}
                    onChange={(e) =>
                      setPlaybackSpeed(
                        Number(e.target.value) as PlaybackSpeedMultiplier,
                      )
                    }
                    className="geofencing-select !py-1"
                  >
                    {PLAYBACK_SPEED_OPTIONS.map((spd) => (
                      <option key={spd} value={spd}>
                        {spd}x
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="text-right">
                <p className="font-mono font-semibold text-slate-950 dark:text-slate-100">
                  {playbackFrame.displayTimestampEat}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {track.points.length > 0
                    ? `Sample ${playbackFrame.pointIndex + 1} / ${track.points.length} • Span ${formatDurationCompact(track.durationMs)}`
                    : "0 samples"}
                </p>
              </div>
            </div>

            <div>
              <input
                type="range"
                aria-label="Playback timeline"
                min={0}
                max={Math.max(1, track.durationMs)}
                step={Math.max(1, Math.floor(track.durationMs / 1000))}
                value={sliderOffsetMs}
                disabled={track.points.length <= 1 || track.durationMs === 0}
                onChange={(e) => handleScrubChange(Number(e.target.value))}
                className="w-full accent-blue-700 disabled:opacity-40"
              />
              {track.startMs !== null && track.endMs !== null ? (
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{formatAddisTimestamp(track.startMs)}</span>
                  <span>{formatAddisTimestamp(track.endMs)}</span>
                </div>
              ) : null}
            </div>

            {playbackFrame.activeGap ? (
              <div className="rounded-lg border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-300">
                <strong>Telemetry Gap ({formatDurationCompact(playbackFrame.activeGap.durationMs)}):</strong>{" "}
                No GPS samples recorded between{" "}
                {formatAddisTimestamp(playbackFrame.activeGap.fromMs)} and{" "}
                {formatAddisTimestamp(playbackFrame.activeGap.toMs)}. Marker holds at last recorded fix.
              </div>
            ) : track.gaps.length > 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Detected {track.gaps.length} irregular telemetry gap(s) (&gt; 5m) in this trajectory.
              </p>
            ) : null}

            {playbackFrame.activePoint ? (
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-2.5 sm:grid-cols-4">
                <div>
                  <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Recorded Fix</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {playbackFrame.sampleTimestampEat}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Coordinates</p>
                  <p className="font-mono text-slate-900 dark:text-slate-100">
                    {playbackFrame.activePoint.latitude.toFixed(5)},{" "}
                    {playbackFrame.activePoint.longitude.toFixed(5)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Speed / Heading</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {playbackFrame.activePoint.speedKmh !== null
                      ? `${Math.round(playbackFrame.activePoint.speedKmh)} km/h`
                      : "N/A"}{" "}
                    •{" "}
                    {playbackFrame.activePoint.headingDeg !== null
                      ? `${Math.round(playbackFrame.activePoint.headingDeg)}°`
                      : "N/A"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Source / Accuracy</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {playbackFrame.activePoint.sourceType}
                    {playbackFrame.activePoint.accuracyM !== null
                      ? ` (±${Math.round(playbackFrame.activePoint.accuracyM)}m)`
                      : ""}
                  </p>
                </div>
              </div>
            ) : null}
          </section>
        </div>

        {/* Right Column: Vehicle, Trip, Driver & Summary Details */}
        <aside className="space-y-4 lg:col-span-4">
          {routeData ? (
            <>
              <section className="geofencing-side-panel">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-950 dark:text-slate-100">
                    {routeData.vehicle.registrationNumber}
                  </h2>
                  <span className="geofencing-status-badge geofencing-status-active">
                    {routeData.vehicle.status}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  {[
                    routeData.vehicle.make,
                    routeData.vehicle.model,
                    routeData.vehicle.year,
                  ]
                    .filter(Boolean)
                    .join(" ") || "Fleet Vehicle"}
                </p>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-700 pt-2.5">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Raw Samples</p>
                    <p className="text-base font-bold text-slate-950 dark:text-slate-100">
                      {routeData.pagination.totalCount.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">GPS Availability</p>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {routeData.rawGpsStatus.replaceAll("_", " ")}
                    </p>
                  </div>
                </div>
              </section>

              {routeData.trip ? (
                <section className="geofencing-side-panel">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-950 dark:text-slate-100">
                      Trip Context
                    </h3>
                    <span className="geofencing-status-badge geofencing-status-active">
                      {routeData.trip.status}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {routeData.trip.purpose}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    {routeData.trip.origin} → {routeData.trip.destination}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Department: {routeData.trip.departmentName}
                  </p>

                  <div className="space-y-1 border-t border-slate-100 dark:border-slate-700 pt-2 text-[11px]">
                    <p>
                      <span className="text-slate-500 dark:text-slate-400">Actual Start:</span>{" "}
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {formatAddisTimestamp(routeData.trip.actualStart)}
                      </span>
                    </p>
                    <p>
                      <span className="text-slate-500 dark:text-slate-400">Actual End:</span>{" "}
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {formatAddisTimestamp(routeData.trip.actualEnd)}
                      </span>
                    </p>
                    {routeData.trip.driver ? (
                      <p>
                        <span className="text-slate-500 dark:text-slate-400">Driver:</span>{" "}
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {routeData.trip.driver.firstName}{" "}
                          {routeData.trip.driver.lastName}
                          {routeData.trip.driver.phone
                            ? ` (${routeData.trip.driver.phone})`
                            : ""}
                        </span>
                      </p>
                    ) : null}
                  </div>

                  {routeData.trip.trackingSummary ? (
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-700 pt-2.5 text-[11px]">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Summary Distance</p>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {routeData.trip.trackingSummary.gpsDistanceKm !== null
                            ? `${routeData.trip.trackingSummary.gpsDistanceKm.toFixed(2)} km`
                            : "Not recorded"}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Max / Avg Speed</p>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {routeData.trip.trackingSummary.maxSpeedKmh !== null
                            ? `${Math.round(routeData.trip.trackingSummary.maxSpeedKmh)} km/h`
                            : "N/A"}{" "}
                          /{" "}
                          {routeData.trip.trackingSummary.avgSpeedKmh !== null
                            ? `${Math.round(routeData.trip.trackingSummary.avgSpeedKmh)} km/h`
                            : "N/A"}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Moving Time</p>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatDurationCompact(
                            routeData.trip.trackingSummary.movingDurationSeconds *
                              1000,
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Summary Points</p>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {routeData.trip.trackingSummary.pointCount}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* Quick trip selector list for the chosen vehicle */}
              <section className="geofencing-side-panel">
                <h3 className="text-sm font-bold text-slate-950 dark:text-slate-100">
                  Recent Vehicle Trips
                </h3>
                {tripOptions.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">
                    No executed trips found for this vehicle.
                  </p>
                ) : (
                  <div className="max-h-56 divide-y divide-slate-100 dark:divide-slate-700 overflow-y-auto">
                    {tripOptions.map((t) => {
                      const active = selectedTripId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleTripChange(t.id)}
                          className={`w-full py-2 px-2 text-left transition ${
                            active ? "bg-blue-50 dark:bg-blue-900/30" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {t.origin} → {t.destination}
                            </span>
                            <span className="shrink-0 geofencing-status-badge geofencing-status-active">
                              {t.status}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {formatAddisTimestamp(t.actualStart ?? t.scheduledStart)}
                            {t.driverName ? ` • ${t.driverName}` : ""}
                            {t.summaryPointCount !== null
                              ? ` • ${t.summaryPointCount} pts`
                              : ""}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          ) : (
            <section className="geofencing-side-panel">
              <p className="text-slate-500 dark:text-slate-400">
                Select a vehicle above to load its historical GPS route and trip summaries.
              </p>
            </section>
          )}
        </aside>
      </div>
      </div>
    </main>
  );
}
