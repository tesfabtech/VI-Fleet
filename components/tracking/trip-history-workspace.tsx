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
    <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            GPS Route & Timeline Playback
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-slate-950">
            Trip History & Route Replay
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review recorded historical trajectories, trip summaries, and timestamp-driven telemetry playback for{" "}
            <span className="font-medium text-slate-800">{organizationName}</span>.
          </p>
        </div>

        <Link
          href="/organization/reports"
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          View Tracking Reports
        </Link>
      </header>

      {/* Filter Bar */}
      <form
        onSubmit={handleApplySubmit}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="lg:col-span-1">
          <label className="block font-semibold text-slate-700">
            Vehicle *
          </label>
          <select
            aria-label="Vehicle"
            value={selectedVehicleId}
            onChange={(e) => handleVehicleChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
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

        <div className="lg:col-span-2">
          <label className="block font-semibold text-slate-700">
            Trip {loadingTrips ? "(Loading...)" : "(Optional)"}
          </label>
          <select
            aria-label="Trip"
            value={selectedTripId}
            onChange={(e) => handleTripChange(e.target.value)}
            disabled={!selectedVehicleId || loadingTrips}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 disabled:bg-slate-50"
          >
            <option value="">All recorded GPS samples in time range</option>
            {tripOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.origin} → {t.destination} • {t.status} (
                {formatAddisTimestamp(t.actualStart ?? t.scheduledStart)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700">
            Start (EAT)
          </label>
          <input
            type="datetime-local"
            aria-label="Start date-time (EAT)"
            value={startInput}
            onChange={(e) => setStartInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700">
            End (EAT)
          </label>
          <input
            type="datetime-local"
            aria-label="End date-time (EAT)"
            value={endInput}
            onChange={(e) => setEndInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900"
          />
        </div>

        <div className="flex items-end gap-2">
          <button
            type="submit"
            disabled={loadingRoute || !selectedVehicleId}
            className="flex-1 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loadingRoute ? "Loading..." : "Apply"}
          </button>
          <button
            type="button"
            onClick={handleResetFilters}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
          >
            Reset
          </button>
        </div>
      </form>

      <p className="text-[11px] text-slate-500">
        Maximum date window is {HISTORICAL_ROUTE_MAX_RANGE_DAYS} days (raw GPS retention: 35 days; trip summary retention: 70 days). All timestamps displayed in Africa/Addis_Ababa (EAT).
      </p>

      {errorMessage ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {errorMessage}
        </div>
      ) : null}

      {routeData?.pagination.hasMore ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          Showing {routeData.pagination.returnedCount.toLocaleString()} of{" "}
          {routeData.pagination.totalCount.toLocaleString()} GPS samples in this query (capped at{" "}
          {routeData.pagination.limit.toLocaleString()} per view). Narrow the time window or select a specific trip for full resolution.
        </div>
      ) : null}

      {routeData?.rawGpsStatus === "EXPIRED_SUMMARY_ONLY" ? (
        <div className="rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-xs text-slate-800">
          <strong>Raw GPS samples expired:</strong> Detailed per-point telemetry was pruned after the 35-day raw GPS retention window, so granular timeline playback is unavailable. Retained 70-day trip summary metrics are shown below.
        </div>
      ) : null}

      {/* Main Split Grid: Map + Playback Controls + Trip Details */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <HistoricalRouteMap
            track={track}
            activePoint={playbackFrame.activePoint}
            fallbackSummaryGeometry={
              routeData?.trip?.trackingSummary?.routeGeometry ?? null
            }
            rawGpsStatus={routeData?.rawGpsStatus ?? "EMPTY"}
            routeKey={routeVersionKey}
          />

          {/* Timestamp-Driven Playback Controller */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {playbackStatus === "PLAYING" ? (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={track.points.length <= 1}
                    onClick={handlePlayOrResume}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {playbackStatus === "PAUSED" ? "Resume" : "Play"}
                  </button>
                )}

                <button
                  type="button"
                  disabled={track.points.length === 0}
                  onClick={handleStopReset}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Stop / Reset
                </button>

                <label className="ml-1 inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <span>Speed</span>
                  <select
                    aria-label="Playback speed"
                    value={playbackSpeed}
                    onChange={(e) =>
                      setPlaybackSpeed(
                        Number(e.target.value) as PlaybackSpeedMultiplier,
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-900"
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
                <p className="font-mono font-semibold text-slate-950">
                  {playbackFrame.displayTimestampEat}
                </p>
                <p className="text-[11px] text-slate-500">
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
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{formatAddisTimestamp(track.startMs)}</span>
                  <span>{formatAddisTimestamp(track.endMs)}</span>
                </div>
              ) : null}
            </div>

            {playbackFrame.activeGap ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <strong>Telemetry Gap ({formatDurationCompact(playbackFrame.activeGap.durationMs)}):</strong>{" "}
                No GPS samples recorded between{" "}
                {formatAddisTimestamp(playbackFrame.activeGap.fromMs)} and{" "}
                {formatAddisTimestamp(playbackFrame.activeGap.toMs)}. Marker holds at last recorded fix.
              </div>
            ) : track.gaps.length > 0 ? (
              <p className="text-[11px] text-slate-500">
                Detected {track.gaps.length} irregular telemetry gap(s) (&gt; 5m) in this trajectory.
              </p>
            ) : null}

            {playbackFrame.activePoint ? (
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2.5 sm:grid-cols-4">
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Recorded Fix</p>
                  <p className="font-medium text-slate-900">
                    {playbackFrame.sampleTimestampEat}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Coordinates</p>
                  <p className="font-mono text-slate-900">
                    {playbackFrame.activePoint.latitude.toFixed(5)},{" "}
                    {playbackFrame.activePoint.longitude.toFixed(5)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Speed / Heading</p>
                  <p className="font-medium text-slate-900">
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
                  <p className="text-[10px] uppercase text-slate-500">Source / Accuracy</p>
                  <p className="font-medium text-slate-900">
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
              <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-950">
                    {routeData.vehicle.registrationNumber}
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                    {routeData.vehicle.status}
                  </span>
                </div>
                <p className="text-slate-600">
                  {[
                    routeData.vehicle.make,
                    routeData.vehicle.model,
                    routeData.vehicle.year,
                  ]
                    .filter(Boolean)
                    .join(" ") || "Fleet Vehicle"}
                </p>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
                  <div>
                    <p className="text-[11px] text-slate-500">Raw Samples</p>
                    <p className="text-base font-bold text-slate-950">
                      {routeData.pagination.totalCount.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">GPS Availability</p>
                    <p className="font-semibold text-slate-900">
                      {routeData.rawGpsStatus.replaceAll("_", " ")}
                    </p>
                  </div>
                </div>
              </section>

              {routeData.trip ? (
                <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-950">
                      Trip Context
                    </h3>
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                      {routeData.trip.status}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900">
                    {routeData.trip.purpose}
                  </p>
                  <p className="text-slate-600">
                    {routeData.trip.origin} → {routeData.trip.destination}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Department: {routeData.trip.departmentName}
                  </p>

                  <div className="space-y-1 border-t border-slate-100 pt-2 text-[11px]">
                    <p>
                      <span className="text-slate-500">Actual Start:</span>{" "}
                      <span className="font-medium text-slate-800">
                        {formatAddisTimestamp(routeData.trip.actualStart)}
                      </span>
                    </p>
                    <p>
                      <span className="text-slate-500">Actual End:</span>{" "}
                      <span className="font-medium text-slate-800">
                        {formatAddisTimestamp(routeData.trip.actualEnd)}
                      </span>
                    </p>
                    {routeData.trip.driver ? (
                      <p>
                        <span className="text-slate-500">Driver:</span>{" "}
                        <span className="font-medium text-slate-800">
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
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                      <div>
                        <p className="text-slate-500">Summary Distance</p>
                        <p className="font-semibold text-slate-900">
                          {routeData.trip.trackingSummary.gpsDistanceKm !== null
                            ? `${routeData.trip.trackingSummary.gpsDistanceKm.toFixed(2)} km`
                            : "Not recorded"}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Max / Avg Speed</p>
                        <p className="font-semibold text-slate-900">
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
                        <p className="text-slate-500">Moving Time</p>
                        <p className="font-semibold text-slate-900">
                          {formatDurationCompact(
                            routeData.trip.trackingSummary.movingDurationSeconds *
                              1000,
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Summary Points</p>
                        <p className="font-semibold text-slate-900">
                          {routeData.trip.trackingSummary.pointCount}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* Quick trip selector list for the chosen vehicle */}
              <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-2">
                <h3 className="text-sm font-bold text-slate-950">
                  Recent Vehicle Trips
                </h3>
                {tripOptions.length === 0 ? (
                  <p className="text-slate-500">
                    No executed trips found for this vehicle.
                  </p>
                ) : (
                  <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto">
                    {tripOptions.map((t) => {
                      const active = selectedTripId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleTripChange(t.id)}
                          className={`w-full py-2 px-2 text-left transition ${
                            active ? "bg-blue-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-slate-900">
                              {t.origin} → {t.destination}
                            </span>
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {t.status}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">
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
            <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
              Select a vehicle above to load its historical GPS route and trip summaries.
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
