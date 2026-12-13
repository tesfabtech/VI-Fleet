"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionControl,
  getVersion,
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import type { LiveVehicleDTO } from "@/lib/gps/types";
import {
  ADDIS_ABABA_CENTER,
  buildLiveVehiclesGeoJson,
  hasValidCoordinates,
  resolveMapStyleUrl,
} from "@/lib/gps/live-map-helpers";

interface LiveFleetMapProps {
  vehicles: LiveVehicleDTO[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  focusSequence?: number;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

const SOURCE_ID = "vi-fleet-vehicles";
const ARROW_ICON_ID = "vi-fleet-arrow";

function createHeadingArrowImageData(size = 44): ImageData | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Upward-pointing white chevron arrow for SDF coloring/rotation
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 8, cy + 9);
  ctx.lineTo(cx, cy + 4);
  ctx.lineTo(cx - 8, cy + 9);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  return ctx.getImageData(0, 0, size, size);
}

const FALLBACK_RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm-base",
      type: "raster",
      source: "osm",
    },
  ],
};

export default function LiveFleetMap({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
  focusSequence = 0,
  isFullscreen = false,
  onToggleFullscreen,
}: LiveFleetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapReadyRef = useRef(false);
  const initialFitDoneRef = useRef(false);
  const fallbackAppliedRef = useRef(false);
  const onSelectRef = useRef(onSelectVehicle);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelectVehicle;
  }, [onSelectVehicle]);

  const geojson = useMemo(
    () => buildLiveVehiclesGeoJson(vehicles, selectedVehicleId),
    [vehicles, selectedVehicleId],
  );
  const latestGeoJsonRef = useRef(geojson);

  useEffect(() => {
    latestGeoJsonRef.current = geojson;
  }, [geojson]);

  function installFleetLayers(map: MapLibreMap) {
    if (map.getSource(SOURCE_ID)) return;

    if (!map.hasImage(ARROW_ICON_ID)) {
      const img = createHeadingArrowImageData(44);
      if (img) {
        map.addImage(ARROW_ICON_ID, img, { sdf: true });
      }
    }

    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: latestGeoJsonRef.current,
      cluster: true,
      clusterMaxZoom: 13,
      clusterRadius: 46,
    });

    map.addLayer({
      id: "fleet-clusters",
      type: "circle",
      source: SOURCE_ID,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": "#0f172a",
        "circle-radius": [
          "step",
          ["get", "point_count"],
          18,
          10,
          23,
          50,
          28,
        ],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
      },
    });

    map.addLayer({
      id: "fleet-cluster-count",
      type: "symbol",
      source: SOURCE_ID,
      filter: ["has", "point_count"],
      layout: {
        "text-field": "{point_count_abbreviated}",
        "text-size": 12,
        "text-allow-overlap": true,
      },
      paint: {
        "text-color": "#ffffff",
      },
    });

    map.addLayer({
      id: "fleet-selected-ring",
      type: "circle",
      source: SOURCE_ID,
      filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "selected"], true]],
      paint: {
        "circle-radius": 20,
        "circle-color": "rgba(37, 99, 235, 0.18)",
        "circle-stroke-width": 2.5,
        "circle-stroke-color": "#2563eb",
      },
    });

    map.addLayer({
      id: "fleet-vehicle-circle",
      type: "circle",
      source: SOURCE_ID,
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-radius": 13,
        "circle-stroke-width": 2.5,
        "circle-stroke-color": "#ffffff",
        "circle-color": [
          "case",
          ["==", ["get", "trackingStatus"], "DISCONNECTED"],
          "#dc2626",
          ["==", ["get", "trackingStatus"], "STALE"],
          "#ea580c",
          ["==", ["get", "movementStatus"], "MOVING"],
          "#059669",
          ["==", ["get", "movementStatus"], "STATIONARY"],
          "#2563eb",
          "#475569",
        ],
      },
    });

    map.addLayer({
      id: "fleet-vehicle-heading",
      type: "symbol",
      source: SOURCE_ID,
      filter: ["!", ["has", "point_count"]],
      layout: {
        "icon-image": ARROW_ICON_ID,
        "icon-size": 0.45,
        "icon-rotate": ["get", "headingDeg"],
        "icon-rotation-alignment": "map",
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
      paint: {
        "icon-color": "#ffffff",
        "icon-opacity": ["case", ["get", "hasHeading"], 0.95, 0.45],
      },
    });

    map.addLayer({
      id: "fleet-vehicle-label",
      type: "symbol",
      source: SOURCE_ID,
      filter: ["!", ["has", "point_count"]],
      layout: {
        "text-field": ["get", "registrationNumber"],
        "text-size": 11,
        "text-offset": [0, 1.85],
        "text-anchor": "top",
        "text-optional": true,
      },
      paint: {
        "text-color": "#0f172a",
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.5,
      },
    });
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (typeof window !== "undefined") {
      setWorkerUrl(
        `${window.location.origin}/api/v1/transport/tracking/worker?v=${encodeURIComponent(getVersion())}`,
      );
    }

    const map = new MapLibreMap({
      container: el,
      style: resolveMapStyleUrl(),
      center: ADDIS_ABABA_CENTER,
      zoom: 11,
      attributionControl: false,
    });

    mapRef.current = map;
    map.addControl(
      new NavigationControl({ showCompass: true }),
      "top-right",
    );
    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution: "© OpenStreetMap contributors",
      }),
      "bottom-right",
    );

    const onStyleLoad = () => {
      mapReadyRef.current = true;
      setMapError(null);
      installFleetLayers(map);

      if (!initialFitDoneRef.current) {
        const valid = latestGeoJsonRef.current.features;
        if (valid.length === 1) {
          initialFitDoneRef.current = true;
          map.easeTo({
            center: valid[0].geometry.coordinates,
            zoom: 14,
            duration: 500,
          });
        } else if (valid.length > 1) {
          initialFitDoneRef.current = true;
          const bounds = new LngLatBounds();
          for (const f of valid) {
            bounds.extend(f.geometry.coordinates);
          }
          map.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 500 });
        }
      }
    };

    map.on("load", onStyleLoad);
    map.on("style.load", onStyleLoad);

    map.on("click", "fleet-clusters", async (evt: MapLayerMouseEvent) => {
      const features = map.queryRenderedFeatures(evt.point, {
        layers: ["fleet-clusters"],
      });
      const clusterId = features[0]?.properties?.cluster_id;
      const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
      if (!source || clusterId === undefined) return;
      try {
        const zoom = await source.getClusterExpansionZoom(Number(clusterId));
        const geom = features[0].geometry;
        if (geom.type === "Point") {
          map.easeTo({
            center: [geom.coordinates[0], geom.coordinates[1]],
            zoom,
            duration: 400,
          });
        }
      } catch {
        // Ignore transient cluster query errors
      }
    });

    map.on("click", "fleet-vehicle-circle", (evt: MapLayerMouseEvent) => {
      const feature = evt.features?.[0];
      const vehicleId = feature?.properties?.vehicleId;
      if (typeof vehicleId === "string") {
        onSelectRef.current(vehicleId);
      }
    });

    map.on("mouseenter", "fleet-vehicle-circle", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "fleet-vehicle-circle", () => {
      map.getCanvas().style.cursor = "";
    });
    map.on("mouseenter", "fleet-clusters", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "fleet-clusters", () => {
      map.getCanvas().style.cursor = "";
    });

    map.on("error", (evt) => {
      const errMsg = evt?.error?.message ?? "";
      if (errMsg.toLowerCase().includes("worker")) {
        setMapError("Map worker failed to initialize. Refresh the page to retry.");
        return;
      }
      if (!mapReadyRef.current && !fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        try {
          map.setStyle(FALLBACK_RASTER_STYLE);
        } catch {
          setMapError("Map tiles temporarily unavailable. Live telemetry list remains active.");
        }
      }
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    resizeObserver?.observe(el);

    return () => {
      resizeObserver?.disconnect();
      mapReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Ensure MapLibre recalculates canvas dimensions smoothly when toggling full screen
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const rafId = requestAnimationFrame(() => {
      map.resize();
    });
    const timerId = setTimeout(() => {
      map.resize();
    }, 60);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [isFullscreen]);

  // Push updated GeoJSON positions whenever live data or selected vehicle changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (source) {
      source.setData(geojson);
    }

    if (!initialFitDoneRef.current && geojson.features.length > 0) {
      initialFitDoneRef.current = true;
      if (geojson.features.length === 1) {
        map.easeTo({
          center: geojson.features[0].geometry.coordinates,
          zoom: 14,
          duration: 450,
        });
      } else {
        const bounds = new LngLatBounds();
        for (const f of geojson.features) {
          bounds.extend(f.geometry.coordinates);
        }
        map.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 450 });
      }
    }
  }, [geojson]);

  // Center on explicitly focused vehicle when user clicks a row or clicks "Center"
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current || !selectedVehicleId || focusSequence === 0) {
      return;
    }
    const target = vehicles.find((v) => v.vehicleId === selectedVehicleId);
    if (target && hasValidCoordinates(target)) {
      map.easeTo({
        center: [target.longitude, target.latitude],
        zoom: Math.max(map.getZoom(), 14),
        duration: 450,
      });
    }
  }, [focusSequence, selectedVehicleId, vehicles]);

  return (
    <div
      className={
        isFullscreen
          ? "relative h-full min-h-[280px] w-full overflow-hidden bg-slate-100"
          : "relative h-full min-h-[460px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
      }
    >
      <div
        ref={containerRef}
        className={
          isFullscreen
            ? "h-full min-h-[280px] w-full"
            : "h-full min-h-[460px] w-full"
        }
      />

      {onToggleFullscreen ? (
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? "Exit Full Screen" : "Full Screen"}
          className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-xs transition hover:bg-white"
        >
          {isFullscreen ? (
            <>
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
              </svg>
              <span>Exit Full Screen</span>
            </>
          ) : (
            <>
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 3h6v6" />
                <path d="M9 21H3v-6" />
                <path d="M21 3l-7 7" />
                <path d="M3 21l7-7" />
              </svg>
              <span>Full Screen</span>
            </>
          )}
        </button>
      ) : null}

      {mapError ? (
        <div
          className={`pointer-events-none absolute left-3 z-10 max-w-sm rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-sm ${
            onToggleFullscreen ? "top-12" : "top-3"
          }`}
        >
          {mapError}
        </div>
      ) : null}

      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] text-slate-700 shadow-sm">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Moving
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Stationary
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-orange-600" /> Stale
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Disconnected
        </span>
      </div>
    </div>
  );
}
