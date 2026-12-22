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
import {
  validateGeofencePolygon,
  type GeoJsonPolygonGeometry,
  type GeoJsonPosition,
} from "@/lib/geofences/geometry";
import {
  buildDraftPolygonGeoJson,
  buildFocusGeofenceGeoJson,
  buildGeofencesGeoJson,
} from "@/lib/geofences/map-helpers";
import type { GeofenceDTO, GeofencePurposeValue } from "@/lib/geofences/types";

export interface GeofenceDrawingState {
  active: boolean;
  vertices: GeoJsonPosition[];
  previewGeometry: GeoJsonPolygonGeometry | null;
  purpose: GeofencePurposeValue;
  onChangeVertices: (nextVertices: GeoJsonPosition[]) => void;
}

interface LiveFleetMapProps {
  vehicles: LiveVehicleDTO[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  focusSequence?: number;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  geofences?: GeofenceDTO[];
  showGeofences?: boolean;
  selectedGeofenceId?: string | null;
  onSelectGeofence?: (geofenceId: string) => void;
  focusGeofenceSequence?: number;
  focusGeofence?: GeofenceDTO | null;
  deepLinkVehicleId?: string | null;
  followVehicle?: boolean;
  onFollowVehicleChange?: (follow: boolean) => void;
  enableZonesToggle?: boolean;
  zonesLoading?: boolean;
  onToggleZones?: () => void;
  drawingState?: GeofenceDrawingState | null;
  showVehicleLegend?: boolean;
}

const SOURCE_ID = "vi-fleet-vehicles";
const GEOFENCE_SOURCE_ID = "vi-fleet-geofences";
const GEOFENCE_FOCUS_SOURCE_ID = "vi-fleet-geofence-focus";
const GEOFENCE_DRAFT_SOURCE_ID = "vi-fleet-geofence-draft";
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
  geofences = [],
  showGeofences = true,
  selectedGeofenceId = null,
  onSelectGeofence,
  focusGeofenceSequence = 0,
  focusGeofence = null,
  deepLinkVehicleId = null,
  followVehicle = false,
  onFollowVehicleChange,
  enableZonesToggle = false,
  zonesLoading = false,
  onToggleZones,
  drawingState = null,
  showVehicleLegend = true,
}: LiveFleetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapReadyRef = useRef(false);
  const initialFitDoneRef = useRef(false);
  const fallbackAppliedRef = useRef(false);
  const onSelectRef = useRef(onSelectVehicle);
  const onSelectGeofenceRef = useRef(onSelectGeofence);
  const onFollowVehicleChangeRef = useRef(onFollowVehicleChange);
  const deepLinkVehicleIdRef = useRef(deepLinkVehicleId);
  const vehiclesRef = useRef(vehicles);
  const lastFollowedCoordKeyRef = useRef<string | null>(null);
  const drawingStateRef = useRef<GeofenceDrawingState | null>(drawingState);
  const vertexMarkersRef = useRef<Marker[]>([]);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelectVehicle;
  }, [onSelectVehicle]);

  useEffect(() => {
    onSelectGeofenceRef.current = onSelectGeofence;
  }, [onSelectGeofence]);

  useEffect(() => {
    onFollowVehicleChangeRef.current = onFollowVehicleChange;
  }, [onFollowVehicleChange]);

  useEffect(() => {
    deepLinkVehicleIdRef.current = deepLinkVehicleId;
  }, [deepLinkVehicleId]);

  useEffect(() => {
    vehiclesRef.current = vehicles;
  }, [vehicles]);

  useEffect(() => {
    drawingStateRef.current = drawingState;
  }, [drawingState]);

  const geojson = useMemo(
    () => buildLiveVehiclesGeoJson(vehicles, selectedVehicleId),
    [vehicles, selectedVehicleId],
  );
  const latestGeoJsonRef = useRef(geojson);

  useEffect(() => {
    latestGeoJsonRef.current = geojson;
  }, [geojson]);

  const geofenceGeoJson = useMemo(
    () =>
      showGeofences
        ? buildGeofencesGeoJson(geofences, {
            selectedGeofenceId,
            excludeGeofenceId: focusGeofence?.id ?? null,
            includeInactive: false,
          })
        : { type: "FeatureCollection" as const, features: [] },
    [geofences, selectedGeofenceId, showGeofences, focusGeofence?.id],
  );
  const latestGeofenceGeoJsonRef = useRef(geofenceGeoJson);

  useEffect(() => {
    latestGeofenceGeoJsonRef.current = geofenceGeoJson;
  }, [geofenceGeoJson]);

  const focusGeofenceGeoJson = useMemo(
    () => buildFocusGeofenceGeoJson(focusGeofence),
    [focusGeofence],
  );
  const latestFocusGeoJsonRef = useRef(focusGeofenceGeoJson);

  useEffect(() => {
    latestFocusGeoJsonRef.current = focusGeofenceGeoJson;
  }, [focusGeofenceGeoJson]);

  const draftGeoJson = useMemo(
    () =>
      drawingState?.active
        ? buildDraftPolygonGeoJson(
            drawingState.vertices,
            drawingState.purpose,
            drawingState.previewGeometry,
          )
        : { type: "FeatureCollection" as const, features: [] },
    [drawingState],
  );
  const latestDraftGeoJsonRef = useRef(draftGeoJson);

  useEffect(() => {
    latestDraftGeoJsonRef.current = draftGeoJson;
  }, [draftGeoJson]);

  const installGeofenceLayers = useCallback((map: MapLibreMap) => {
    const vehicleBeforeId = map.getLayer("fleet-clusters")
      ? "fleet-clusters"
      : undefined;

    if (!map.getSource(GEOFENCE_SOURCE_ID)) {
      map.addSource(GEOFENCE_SOURCE_ID, {
        type: "geojson",
        data: latestGeofenceGeoJsonRef.current,
      });

      map.addLayer(
        {
          id: "geofence-fill",
          type: "fill",
          source: GEOFENCE_SOURCE_ID,
          paint: {
            "fill-color": [
              "case",
              ["==", ["get", "purpose"], "RESTRICTED"],
              "#dc2626",
              "#0284c7",
            ],
            "fill-opacity": [
              "case",
              ["==", ["get", "isSelected"], true],
              0.28,
              0.14,
            ],
          },
        },
        vehicleBeforeId,
      );

      map.addLayer(
        {
          id: "geofence-outline",
          type: "line",
          source: GEOFENCE_SOURCE_ID,
          paint: {
            "line-color": [
              "case",
              ["==", ["get", "purpose"], "RESTRICTED"],
              "#b91c1c",
              "#0369a1",
            ],
            "line-width": [
              "case",
              ["==", ["get", "isSelected"], true],
              3,
              2,
            ],
            "line-dasharray": [
              "case",
              ["==", ["get", "purpose"], "RESTRICTED"],
              ["literal", [4, 2]],
              ["literal", [1, 0]],
            ],
          },
        },
        vehicleBeforeId,
      );

      map.addLayer(
        {
          id: "geofence-label",
          type: "symbol",
          source: GEOFENCE_SOURCE_ID,
          layout: {
            "text-field": ["get", "label"],
            "text-size": 11,
            "text-anchor": "center",
            "text-allow-overlap": false,
            "text-optional": true,
          },
          paint: {
            "text-color": [
              "case",
              ["==", ["get", "purpose"], "RESTRICTED"],
              "#991b1b",
              "#075985",
            ],
            "text-halo-color": "#ffffff",
            "text-halo-width": 1.6,
          },
        },
        vehicleBeforeId,
      );
    }

    if (!map.getSource(GEOFENCE_FOCUS_SOURCE_ID)) {
      map.addSource(GEOFENCE_FOCUS_SOURCE_ID, {
        type: "geojson",
        data: latestFocusGeoJsonRef.current,
      });

      map.addLayer(
        {
          id: "geofence-focus-fill",
          type: "fill",
          source: GEOFENCE_FOCUS_SOURCE_ID,
          paint: {
            "fill-color": ["get", "color"],
            "fill-opacity": 0.2,
          },
        },
        vehicleBeforeId,
      );

      map.addLayer(
        {
          id: "geofence-focus-outline",
          type: "line",
          source: GEOFENCE_FOCUS_SOURCE_ID,
          paint: {
            "line-color": ["get", "color"],
            "line-width": 2,
            "line-dasharray": [4, 2],
          },
        },
        vehicleBeforeId,
      );

      map.addLayer(
        {
          id: "geofence-focus-label",
          type: "symbol",
          source: GEOFENCE_FOCUS_SOURCE_ID,
          layout: {
            "text-field": ["get", "label"],
            "text-size": 12,
            "text-anchor": "center",
            "text-allow-overlap": false,
            "text-optional": true,
          },
          paint: {
            "text-color": "#0f172a",
            "text-halo-color": "#ffffff",
            "text-halo-width": 1.8,
          },
        },
        vehicleBeforeId,
      );
    }

    if (!map.getSource(GEOFENCE_DRAFT_SOURCE_ID)) {
      map.addSource(GEOFENCE_DRAFT_SOURCE_ID, {
        type: "geojson",
        data: latestDraftGeoJsonRef.current,
      });

      map.addLayer({
        id: "geofence-draft-fill",
        type: "fill",
        source: GEOFENCE_DRAFT_SOURCE_ID,
        filter: ["==", ["get", "kind"], "polygon"],
        paint: {
          "fill-color": [
            "case",
            ["==", ["get", "purpose"], "RESTRICTED"],
            "#e11d48",
            "#7c3aed",
          ],
          "fill-opacity": 0.22,
        },
      });

      map.addLayer({
        id: "geofence-draft-line",
        type: "line",
        source: GEOFENCE_DRAFT_SOURCE_ID,
        filter: ["==", ["get", "kind"], "line"],
        paint: {
          "line-color": [
            "case",
            ["==", ["get", "purpose"], "RESTRICTED"],
            "#be123c",
            "#6d28d9",
          ],
          "line-width": 2.5,
          "line-dasharray": [3, 2],
        },
      });
    }
  }, []);

  const installFleetLayers = useCallback((map: MapLibreMap) => {
    installGeofenceLayers(map);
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
  }, [installGeofenceLayers]);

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
        const dlId = deepLinkVehicleIdRef.current;
        if (dlId) {
          const dlVehicle = vehiclesRef.current.find((v) => v.vehicleId === dlId);
          if (dlVehicle && hasValidCoordinates(dlVehicle)) {
            initialFitDoneRef.current = true;
            lastFollowedCoordKeyRef.current = `${dlVehicle.latitude},${dlVehicle.longitude}`;
            map.flyTo({
              center: [dlVehicle.longitude, dlVehicle.latitude],
              zoom: Math.max(map.getZoom(), 15),
              duration: 900,
            });
            return;
          }
          if (latestFocusGeoJsonRef.current.features.length > 0) {
            initialFitDoneRef.current = true;
            const bounds = new LngLatBounds();
            for (const f of latestFocusGeoJsonRef.current.features) {
              for (const pos of f.geometry.coordinates[0] ?? []) {
                bounds.extend(pos);
              }
            }
            if (!bounds.isEmpty()) {
              map.fitBounds(bounds, { padding: 72, maxZoom: 15, duration: 700 });
              return;
            }
          }
        }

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
        } else if (latestFocusGeoJsonRef.current.features.length > 0) {
          initialFitDoneRef.current = true;
          const bounds = new LngLatBounds();
          for (const f of latestFocusGeoJsonRef.current.features) {
            for (const pos of f.geometry.coordinates[0] ?? []) {
              bounds.extend(pos);
            }
          }
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, { padding: 72, maxZoom: 15, duration: 500 });
          }
        } else if (latestGeofenceGeoJsonRef.current.features.length > 0) {
          initialFitDoneRef.current = true;
          const bounds = new LngLatBounds();
          for (const f of latestGeofenceGeoJsonRef.current.features) {
            for (const pos of f.geometry.coordinates[0] ?? []) {
              bounds.extend(pos);
            }
          }
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, { padding: 72, maxZoom: 15, duration: 500 });
          }
        }
      }
    };

    map.on("load", onStyleLoad);
    map.on("style.load", onStyleLoad);
    map.on("styledata", () => {
      if (mapReadyRef.current) {
        installFleetLayers(map);
      }
    });

    // Automatically turn Follow mode OFF when the user manually pans/drags the map
    map.on("dragstart", (evt) => {
      if (evt.originalEvent) {
        onFollowVehicleChangeRef.current?.(false);
      }
    });

    map.on("click", (evt: MapLayerMouseEvent) => {
      const ds = drawingStateRef.current;
      if (ds?.active) {
        const nextVertex: GeoJsonPosition = [
          Number(evt.lngLat.lng.toFixed(6)),
          Number(evt.lngLat.lat.toFixed(6)),
        ];
        ds.onChangeVertices([...ds.vertices, nextVertex]);
        return;
      }

      const vehicleHits = map.queryRenderedFeatures(evt.point, {
        layers: ["fleet-vehicle-circle", "fleet-clusters"].filter((id) =>
          Boolean(map.getLayer(id)),
        ),
      });
      if (vehicleHits.length > 0) return;

      if (map.getLayer("geofence-fill")) {
        const gfHits = map.queryRenderedFeatures(evt.point, {
          layers: ["geofence-fill"],
        });
        const geofenceId = gfHits[0]?.properties?.geofenceId;
        if (typeof geofenceId === "string") {
          onSelectGeofenceRef.current?.(geofenceId);
        }
      }
    });

    map.on("click", "fleet-clusters", async (evt: MapLayerMouseEvent) => {
      if (drawingStateRef.current?.active) return;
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
      if (drawingStateRef.current?.active) return;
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
      for (const marker of vertexMarkersRef.current) {
        marker.remove();
      }
      vertexMarkersRef.current = [];
      resizeObserver?.disconnect();
      mapReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [installFleetLayers]);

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

  // Push geofence overlays whenever geofences, visibility, or selection change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    installFleetLayers(map);
    const source = map.getSource(GEOFENCE_SOURCE_ID) as GeoJSONSource | undefined;
    if (source) {
      source.setData(geofenceGeoJson);
    }
  }, [geofenceGeoJson, installFleetLayers]);

  // Push read-only Focus Fence overlay whenever focusGeofence changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    installFleetLayers(map);
    const source = map.getSource(GEOFENCE_FOCUS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    if (source) {
      source.setData(focusGeofenceGeoJson);
    }
  }, [focusGeofenceGeoJson, installFleetLayers]);

  // Follow Vehicle mode: smoothly pan camera when incoming SSE/polling pings move selected vehicle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current || !followVehicle || !selectedVehicleId) {
      if (!followVehicle) {
        lastFollowedCoordKeyRef.current = null;
      }
      return;
    }
    const target = vehicles.find((v) => v.vehicleId === selectedVehicleId);
    if (!target || !hasValidCoordinates(target)) return;
    const coordKey = `${target.latitude},${target.longitude}`;
    if (lastFollowedCoordKeyRef.current === coordKey) return;
    lastFollowedCoordKeyRef.current = coordKey;
    map.easeTo({
      center: [target.longitude, target.latitude],
      zoom: Math.max(map.getZoom(), 14),
      duration: 500,
    });
  }, [followVehicle, selectedVehicleId, vehicles]);

  // Push draft polygon preview & interactive draggable vertex markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    installFleetLayers(map);
    const draftSource = map.getSource(GEOFENCE_DRAFT_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    if (draftSource) {
      draftSource.setData(draftGeoJson);
    }

    map.getCanvas().style.cursor = drawingState?.active ? "crosshair" : "";

    // Rebuild draggable vertex markers cleanly
    for (const marker of vertexMarkersRef.current) {
      marker.remove();
    }
    vertexMarkersRef.current = [];

    if (!drawingState?.active) return;

    drawingState.vertices.forEach((coord, idx) => {
      const el = document.createElement("button");
      el.type = "button";
      el.title = `Vertex ${idx + 1} (drag to move, right-click to remove)`;
      el.textContent = String(idx + 1);
      el.className =
        idx === 0
          ? "flex h-5 w-5 -translate-x-0 -translate-y-0 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-[10px] font-bold text-white shadow"
          : "flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-violet-700 text-[10px] font-bold text-white shadow";

      el.addEventListener("click", (e) => {
        e.stopPropagation();
      });
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ds = drawingStateRef.current;
        if (!ds?.active) return;
        const next = ds.vertices.filter((_, vIdx) => vIdx !== idx);
        ds.onChangeVertices(next);
      });

      const marker = new Marker({
        element: el,
        draggable: true,
      })
        .setLngLat(coord)
        .addTo(map);

      marker.on("dragend", () => {
        const ds = drawingStateRef.current;
        if (!ds?.active) return;
        const lngLat = marker.getLngLat();
        const updated = ds.vertices.map((v, vIdx): GeoJsonPosition =>
          vIdx === idx
            ? [
                Number(lngLat.lng.toFixed(6)),
                Number(lngLat.lat.toFixed(6)),
              ]
            : v,
        );
        ds.onChangeVertices(updated);
      });

      vertexMarkersRef.current.push(marker);
    });
  }, [draftGeoJson, drawingState, installFleetLayers]);

  // Focus map onto selected geofence bounds when requested
  useEffect(() => {
    const map = mapRef.current;
    if (
      !map ||
      !mapReadyRef.current ||
      !selectedGeofenceId ||
      focusGeofenceSequence === 0
    ) {
      return;
    }
    const target = geofences.find((g) => g.id === selectedGeofenceId);
    if (!target) return;
    const validation = validateGeofencePolygon(target.geometry);
    if (!validation.ok) return;
    const { minLng, minLat, maxLng, maxLat } = validation.bbox;
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 72, maxZoom: 16, duration: 500 },
    );
  }, [focusGeofenceSequence, selectedGeofenceId, geofences]);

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

      {(onToggleFullscreen || enableZonesToggle) ? (
        <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
          {onToggleFullscreen ? (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? "Exit Full Screen" : "Full Screen"}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-xs transition hover:bg-white"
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

          {enableZonesToggle && onToggleZones ? (
            <button
              type="button"
              onClick={onToggleZones}
              aria-pressed={showGeofences}
              aria-label="Toggle Zones overlay"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-xs transition ${
                showGeofences
                  ? "border-sky-400 bg-sky-50/95 text-sky-900 hover:bg-sky-100"
                  : "border-slate-300 bg-white/95 text-slate-700 hover:bg-white"
              }`}
            >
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
                {showGeofences ? (
                  <>
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </>
                ) : (
                  <>
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </>
                )}
              </svg>
              <span>{zonesLoading ? "Zones..." : "Zones"}</span>
            </button>
          ) : null}
        </div>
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

      {(showVehicleLegend || showGeofences || Boolean(focusGeofence)) ? (
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] text-slate-700 shadow-sm">
          {showVehicleLegend ? (
            <>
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
            </>
          ) : null}
          {showGeofences ? (
            <>
              {showVehicleLegend ? (
                <span className="mx-0.5 text-slate-300">|</span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs border border-sky-700 bg-sky-500/30" />{" "}
                Operational Zone
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-red-700 bg-red-500/30" />{" "}
                Restricted Zone
              </span>
            </>
          ) : null}
          {focusGeofence ? (
            <>
              {(showVehicleLegend || showGeofences) ? (
                <span className="mx-0.5 text-slate-300">|</span>
              ) : null}
              <span className="inline-flex items-center gap-1 font-medium text-slate-900">
                <span className="h-2.5 w-2.5 rounded-xs border-2 border-dashed border-slate-800 bg-sky-400/30" />{" "}
                Focus: {focusGeofence.name}
              </span>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
