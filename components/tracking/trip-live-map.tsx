"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AttributionControl,
  getVersion,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import {
  FALLBACK_OSM_RASTER_STYLE,
  resolveMapStyleUrl,
  resolveMapWorkerUrl,
} from "@/lib/gps/live-map-helpers";
import type { TripLiveFreshnessStatus } from "@/lib/gps/trip-live-map-helpers";
import type { TripLiveSmartphoneLocationDTO } from "@/lib/gps/types";

interface TripLiveMapProps {
  location: TripLiveSmartphoneLocationDTO | null;
  freshness: TripLiveFreshnessStatus;
  vehicleRegistration: string;
}

function createMarkerElement(
  vehicleRegistration: string,
  freshness: TripLiveFreshnessStatus,
  headingDeg: number | null,
): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.className = "flex flex-col items-center select-none";
  wrapper.setAttribute("aria-label", `Trip vehicle ${vehicleRegistration}`);

  const dot = document.createElement("div");
  dot.dataset.role = "dot";
  dot.style.width = "22px";
  dot.style.height = "22px";
  dot.style.borderRadius = "9999px";
  dot.style.border = "3px solid #ffffff";
  dot.style.boxShadow = "0 2px 8px rgba(15,23,42,0.35)";
  dot.style.display = "flex";
  dot.style.alignItems = "center";
  dot.style.justifyContent = "center";
  dot.style.backgroundColor = freshness === "STALE" ? "#d97706" : "#059669";

  const arrow = document.createElement("div");
  arrow.dataset.role = "arrow";
  arrow.style.width = "0";
  arrow.style.height = "0";
  arrow.style.borderLeft = "4px solid transparent";
  arrow.style.borderRight = "4px solid transparent";
  arrow.style.borderBottom = "8px solid #ffffff";
  if (typeof headingDeg === "number" && Number.isFinite(headingDeg)) {
    arrow.style.display = "block";
    arrow.style.transform = `rotate(${headingDeg}deg)`;
  } else {
    arrow.style.display = "none";
  }
  dot.appendChild(arrow);

  const label = document.createElement("div");
  label.textContent = vehicleRegistration;
  label.style.marginTop = "4px";
  label.style.padding = "1px 6px";
  label.style.borderRadius = "9999px";
  label.style.backgroundColor = "rgba(255,255,255,0.95)";
  label.style.border = "1px solid #cbd5e1";
  label.style.fontSize = "11px";
  label.style.fontWeight = "700";
  label.style.color = "#0f172a";
  label.style.whiteSpace = "nowrap";
  label.style.boxShadow = "0 1px 3px rgba(15,23,42,0.12)";

  wrapper.appendChild(dot);
  wrapper.appendChild(label);
  return wrapper;
}

export default function TripLiveMap({
  location,
  freshness,
  vehicleRegistration,
}: TripLiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const markerElRef = useRef<HTMLDivElement | null>(null);
  const mapReadyRef = useRef(false);
  const initialCenteredRef = useRef(false);
  const fallbackAppliedRef = useRef(false);
  const latestLocationRef = useRef(location);
  const latestFreshnessRef = useRef(freshness);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    latestLocationRef.current = location;
  }, [location]);

  useEffect(() => {
    latestFreshnessRef.current = freshness;
  }, [freshness]);

  const syncMarker = useCallback(
    (
      map: MapLibreMap,
      loc: TripLiveSmartphoneLocationDTO | null,
      status: TripLiveFreshnessStatus,
    ) => {
      if (!loc) {
        if (markerRef.current) {
          markerRef.current.remove();
          markerRef.current = null;
          markerElRef.current = null;
        }
        return;
      }

      if (!markerRef.current || !markerElRef.current) {
        const el = createMarkerElement(
          vehicleRegistration,
          status,
          loc.headingDeg,
        );
        markerElRef.current = el;
        markerRef.current = new Marker({ element: el, anchor: "center" })
          .setLngLat([loc.longitude, loc.latitude])
          .addTo(map);
      } else {
        markerRef.current.setLngLat([loc.longitude, loc.latitude]);
        const dot = markerElRef.current.querySelector<HTMLDivElement>(
          '[data-role="dot"]',
        );
        if (dot) {
          dot.style.backgroundColor = status === "STALE" ? "#d97706" : "#059669";
        }
        const arrow = markerElRef.current.querySelector<HTMLDivElement>(
          '[data-role="arrow"]',
        );
        if (arrow) {
          if (
            typeof loc.headingDeg === "number" &&
            Number.isFinite(loc.headingDeg)
          ) {
            arrow.style.display = "block";
            arrow.style.transform = `rotate(${loc.headingDeg}deg)`;
          } else {
            arrow.style.display = "none";
          }
        }
      }

      if (!initialCenteredRef.current) {
        initialCenteredRef.current = true;
        map.easeTo({
          center: [loc.longitude, loc.latitude],
          zoom: 15,
          duration: 500,
        });
      }
    },
    [vehicleRegistration],
  );

  const hasLocation = location !== null;

  useEffect(() => {
    const el = containerRef.current;
    const initialLoc = latestLocationRef.current;
    if (!el || !hasLocation || !initialLoc) return;

    if (typeof window !== "undefined") {
      setWorkerUrl(resolveMapWorkerUrl(window.location.origin, getVersion()));
    }

    const map = new MapLibreMap({
      container: el,
      style: resolveMapStyleUrl(),
      center: [initialLoc.longitude, initialLoc.latitude],
      zoom: 15,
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

    const onReady = () => {
      mapReadyRef.current = true;
      setMapError(null);
      syncMarker(map, latestLocationRef.current, latestFreshnessRef.current);
    };

    map.on("load", onReady);
    map.on("style.load", onReady);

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
          setMapError("Map tiles are temporarily unavailable.");
        }
      }
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.resize())
        : null;
    resizeObserver?.observe(el);

    return () => {
      resizeObserver?.disconnect();
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
        markerElRef.current = null;
      }
      mapReadyRef.current = false;
      initialCenteredRef.current = false;
      fallbackAppliedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [hasLocation, syncMarker]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    syncMarker(map, location, freshness);
  }, [location, freshness, syncMarker]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map || !location) return;
    map.flyTo({
      center: [location.longitude, location.latitude],
      zoom: Math.max(map.getZoom(), 15),
      duration: 500,
    });
  };

  if (!hasLocation) {
    const emptyTitle =
      freshness === "TRACKING_ENDED"
        ? "Live tracking ended"
        : freshness === "UNAVAILABLE"
          ? "Map position unavailable"
          : "No GPS position reported yet";
    const emptyDetail =
      freshness === "TRACKING_ENDED"
        ? "No active vehicle marker is shown because this trip is no longer in progress."
        : freshness === "UNAVAILABLE"
          ? "Unable to retrieve a verified smartphone GPS position for this trip right now."
          : "The map will appear and center automatically once the driver's first accepted GPS location is received.";

    return (
      <div
        className="flex h-full min-h-[320px] w-full flex-col items-center justify-center bg-slate-100 px-6 text-center"
        role="status"
      >
        <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-sm font-semibold text-slate-900">{emptyTitle}</p>
          <p className="mt-1.5 text-xs text-slate-600">{emptyDetail}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full min-h-[320px] bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />

      {location && (
        <button
          type="button"
          onClick={handleRecenter}
          className="absolute bottom-3 left-3 z-10 rounded-lg border border-slate-300 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50 cursor-pointer"
        >
          Re-center on vehicle
        </button>
      )}

      {mapError && (
        <div
          role="alert"
          className="absolute inset-x-3 top-3 z-10 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 shadow-xs"
        >
          {mapError}
        </div>
      )}
    </div>
  );
}
