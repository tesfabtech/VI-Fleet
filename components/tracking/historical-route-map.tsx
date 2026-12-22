"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionControl,
  getVersion,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
} from "maplibre-gl";
import type { RawGpsAvailabilityStatus } from "@/lib/gps/history-helpers";
import {
  ADDIS_ABABA_CENTER,
  FALLBACK_OSM_RASTER_STYLE,
  resolveMapStyleUrl,
  resolveMapWorkerUrl,
} from "@/lib/gps/live-map-helpers";
import {
  isValidRouteCoordinate,
  type PreparedRoutePoint,
  type PreparedRouteTrack,
} from "@/lib/gps/playback-engine";

interface HistoricalRouteMapProps {
  track: PreparedRouteTrack;
  activePoint: PreparedRoutePoint | null;
  fallbackSummaryGeometry?: {
    type: "LineString";
    coordinates: Array<[number, number]>;
  } | null;
  rawGpsStatus: RawGpsAvailabilityStatus;
  routeKey: string;
}

const ROUTE_LINE_SOURCE_ID = "vi-history-route-line";
const ROUTE_POINTS_SOURCE_ID = "vi-history-route-points";

export default function HistoricalRouteMap({
  track,
  activePoint,
  fallbackSummaryGeometry = null,
  rawGpsStatus,
  routeKey,
}: HistoricalRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapReadyRef = useRef(false);
  const fallbackAppliedRef = useRef(false);
  const startMarkerRef = useRef<Marker | null>(null);
  const endMarkerRef = useRef<Marker | null>(null);
  const playbackMarkerRef = useRef<Marker | null>(null);
  const playbackElRef = useRef<HTMLDivElement | null>(null);

  const [mapError, setMapError] = useState<string | null>(null);

  const validSummaryCoords = useMemo(() => {
    if (!fallbackSummaryGeometry?.coordinates) return [];
    return fallbackSummaryGeometry.coordinates.filter((pair) =>
      isValidRouteCoordinate(pair[1], pair[0]),
    );
  }, [fallbackSummaryGeometry]);

  const routeLineGeoJson = useMemo(() => {
    if (track.points.length >= 2) {
      return {
        type: "FeatureCollection" as const,
        features: [
          {
            type: "Feature" as const,
            geometry: {
              type: "LineString" as const,
              coordinates: track.points.map(
                (p): [number, number] => [p.longitude, p.latitude],
              ),
            },
            properties: { kind: "recorded" },
          },
        ],
      };
    }

    if (
      track.points.length === 0 &&
      rawGpsStatus === "EXPIRED_SUMMARY_ONLY" &&
      validSummaryCoords.length >= 2
    ) {
      return {
        type: "FeatureCollection" as const,
        features: [
          {
            type: "Feature" as const,
            geometry: {
              type: "LineString" as const,
              coordinates: validSummaryCoords,
            },
            properties: { kind: "summary" },
          },
        ],
      };
    }

    return {
      type: "FeatureCollection" as const,
      features: [],
    };
  }, [track.points, rawGpsStatus, validSummaryCoords]);

  const routePointsGeoJson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: track.points.map((p, idx) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [p.longitude, p.latitude] as [number, number],
        },
        properties: {
          index: idx,
          isMoving: p.isMoving === true,
        },
      })),
    }),
    [track.points],
  );

  const latestLineRef = useRef(routeLineGeoJson);
  const latestPointsRef = useRef(routePointsGeoJson);

  useEffect(() => {
    latestLineRef.current = routeLineGeoJson;
  }, [routeLineGeoJson]);

  useEffect(() => {
    latestPointsRef.current = routePointsGeoJson;
  }, [routePointsGeoJson]);

  const installHistoryLayers = useCallback((map: MapLibreMap) => {
    if (!map.getSource(ROUTE_LINE_SOURCE_ID)) {
      map.addSource(ROUTE_LINE_SOURCE_ID, {
        type: "geojson",
        data: latestLineRef.current,
      });

      map.addLayer({
        id: "history-route-line-recorded",
        type: "line",
        source: ROUTE_LINE_SOURCE_ID,
        filter: ["==", ["get", "kind"], "recorded"],
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#1d4ed8",
          "line-width": 4,
          "line-opacity": 0.85,
        },
      });

      map.addLayer({
        id: "history-route-line-summary",
        type: "line",
        source: ROUTE_LINE_SOURCE_ID,
        filter: ["==", ["get", "kind"], "summary"],
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#64748b",
          "line-width": 3,
          "line-dasharray": [3, 2],
          "line-opacity": 0.8,
        },
      });
    }

    if (!map.getSource(ROUTE_POINTS_SOURCE_ID)) {
      map.addSource(ROUTE_POINTS_SOURCE_ID, {
        type: "geojson",
        data: latestPointsRef.current,
      });

      map.addLayer({
        id: "history-route-samples",
        type: "circle",
        source: ROUTE_POINTS_SOURCE_ID,
        paint: {
          "circle-radius": 3.5,
          "circle-color": "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#1d4ed8",
          "circle-opacity": 0.9,
        },
      });
    }
  }, []);

  const fitMapToCurrentRoute = useCallback(
    (map: MapLibreMap) => {
      if (track.points.length === 1) {
        map.easeTo({
          center: [track.points[0].longitude, track.points[0].latitude],
          zoom: 14,
          duration: 450,
        });
        return;
      }

      if (track.bounds && track.hasMultipleDistinctPositions) {
        map.fitBounds(
          [
            [track.bounds.minLng, track.bounds.minLat],
            [track.bounds.maxLng, track.bounds.maxLat],
          ],
          { padding: 56, maxZoom: 16, duration: 500 },
        );
        return;
      }

      if (track.points.length > 1) {
        map.easeTo({
          center: [track.points[0].longitude, track.points[0].latitude],
          zoom: 15,
          duration: 450,
        });
        return;
      }

      if (validSummaryCoords.length >= 2) {
        const bounds = new LngLatBounds();
        for (const c of validSummaryCoords) bounds.extend(c);
        map.fitBounds(bounds, { padding: 56, maxZoom: 15, duration: 500 });
      }
    },
    [track, validSummaryCoords],
  );

  // Initialize isolated MapLibre instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (typeof window !== "undefined") {
      setWorkerUrl(resolveMapWorkerUrl(window.location.origin, getVersion()));
    }

    const map = new MapLibreMap({
      container: el,
      style: resolveMapStyleUrl(),
      center: ADDIS_ABABA_CENTER,
      zoom: 11,
      attributionControl: false,
    });

    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: true }), "top-right");
    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors",
      }),
      "bottom-right",
    );

    const onStyleReady = () => {
      mapReadyRef.current = true;
      setMapError(null);
      installHistoryLayers(map);
    };

    map.on("load", onStyleReady);
    map.on("style.load", onStyleReady);
    map.on("styledata", () => {
      if (mapReadyRef.current) {
        installHistoryLayers(map);
      }
    });

    map.on("error", (evt) => {
      const msg = evt?.error?.message ?? "";
      if (msg.toLowerCase().includes("worker")) {
        setMapError("Map worker failed to initialize. Refresh the page to retry.");
        return;
      }
      if (!mapReadyRef.current && !fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        try {
          map.setStyle(FALLBACK_OSM_RASTER_STYLE);
        } catch {
          setMapError("Map tiles temporarily unavailable.");
        }
      }
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.resize())
        : null;
    resizeObserver?.observe(el);

    return () => {
      startMarkerRef.current?.remove();
      startMarkerRef.current = null;
      endMarkerRef.current?.remove();
      endMarkerRef.current = null;
      playbackMarkerRef.current?.remove();
      playbackMarkerRef.current = null;
      playbackElRef.current = null;
      resizeObserver?.disconnect();
      mapReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [installHistoryLayers]);

  // Sync route geometry, sample points, Start/End markers, and bounds whenever track changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyTrack = () => {
      if (!mapReadyRef.current) return;
      installHistoryLayers(map);

      const lineSrc = map.getSource(ROUTE_LINE_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (lineSrc) {
        lineSrc.setData(routeLineGeoJson);
      }
      const ptsSrc = map.getSource(ROUTE_POINTS_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (ptsSrc) {
        ptsSrc.setData(routePointsGeoJson);
      }

      startMarkerRef.current?.remove();
      startMarkerRef.current = null;
      endMarkerRef.current?.remove();
      endMarkerRef.current = null;

      if (track.points.length >= 1) {
        const first = track.points[0];
        const startEl = document.createElement("div");
        startEl.className =
          "flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-[11px] font-bold text-white shadow";
        startEl.title = "Route Start";
        startEl.textContent = "S";
        startMarkerRef.current = new Marker({ element: startEl })
          .setLngLat([first.longitude, first.latitude])
          .addTo(map);
      }

      if (track.points.length >= 2) {
        const last = track.points[track.points.length - 1];
        const endEl = document.createElement("div");
        endEl.className =
          "flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-rose-600 text-[11px] font-bold text-white shadow";
        endEl.title = "Route End";
        endEl.textContent = "E";
        endMarkerRef.current = new Marker({ element: endEl })
          .setLngLat([last.longitude, last.latitude])
          .addTo(map);
      }

      fitMapToCurrentRoute(map);
    };

    if (mapReadyRef.current) {
      applyTrack();
    } else {
      map.once("load", applyTrack);
    }
  }, [
    routeKey,
    track,
    routeLineGeoJson,
    routePointsGeoJson,
    installHistoryLayers,
    fitMapToCurrentRoute,
  ]);

  // Update playback position marker smoothly without recreating route layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;

    if (!activePoint) {
      playbackMarkerRef.current?.remove();
      playbackMarkerRef.current = null;
      playbackElRef.current = null;
      return;
    }

    if (!playbackMarkerRef.current || !playbackElRef.current) {
      const el = document.createElement("div");
      el.className =
        "flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-slate-950 shadow-md ring-4 ring-amber-400/35";
      el.innerHTML =
        '<svg viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M12 2L19 20L12 16L5 20L12 2Z" /></svg>';
      playbackElRef.current = el;
      playbackMarkerRef.current = new Marker({ element: el })
        .setLngLat([activePoint.longitude, activePoint.latitude])
        .addTo(map);
    } else {
      playbackMarkerRef.current.setLngLat([
        activePoint.longitude,
        activePoint.latitude,
      ]);
    }

    if (playbackElRef.current) {
      const svg = playbackElRef.current.querySelector("svg");
      if (svg) {
        svg.style.transform =
          activePoint.headingDeg !== null
            ? `rotate(${activePoint.headingDeg}deg)`
            : "rotate(0deg)";
      }
    }
  }, [activePoint]);

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />

      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        {track.points.length > 0 || validSummaryCoords.length >= 2 ? (
          <button
            type="button"
            onClick={() => {
              if (mapRef.current) fitMapToCurrentRoute(mapRef.current);
            }}
            className="rounded-lg border border-slate-300 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-xs hover:bg-white"
          >
            Fit Route
          </button>
        ) : null}

        {track.invalidPointCount > 0 ? (
          <span className="rounded-lg border border-amber-300 bg-amber-50/95 px-2.5 py-1 text-[11px] font-medium text-amber-900 shadow-xs">
            Ignored {track.invalidPointCount} invalid coordinate sample(s)
          </span>
        ) : null}
      </div>

      {track.points.length === 0 ? (
        <div className="pointer-events-none absolute inset-x-0 top-14 z-10 flex justify-center px-4">
          <div className="max-w-md rounded-xl border border-slate-200 bg-white/95 px-4 py-3 text-center text-xs text-slate-700 shadow-sm">
            {rawGpsStatus === "EXPIRED_SUMMARY_ONLY" ? (
              <p>
                Raw GPS points have expired after the 35-day retention window.{" "}
                {validSummaryCoords.length >= 2
                  ? "Showing simplified summary route geometry (playback unavailable)."
                  : "Summary metrics remain available in the trip panel."}
              </p>
            ) : (
              <p>No valid GPS coordinates recorded for the selected filters.</p>
            )}
          </div>
        </div>
      ) : track.points.length === 1 ? (
        <div className="pointer-events-none absolute bottom-12 left-3 z-10 rounded-lg border border-sky-200 bg-sky-50/95 px-3 py-1.5 text-[11px] font-medium text-sky-900 shadow-xs">
          Single GPS sample recorded — showing stationary point marker.
        </div>
      ) : null}

      {mapError ? (
        <div className="pointer-events-none absolute bottom-12 right-3 z-10 rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-xs">
          {mapError}
        </div>
      ) : null}

      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] text-slate-700 shadow-xs">
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-full bg-emerald-600 text-[8px] font-bold text-white flex items-center justify-center">
            S
          </span>
          Start
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-full bg-rose-600 text-[8px] font-bold text-white flex items-center justify-center">
            E
          </span>
          End
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-full border border-white bg-amber-500 ring-2 ring-amber-300" />
          Playback Position
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-blue-700" />
          Recorded Route
        </span>
      </div>
    </div>
  );
}
