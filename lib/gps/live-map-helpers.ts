import type { StyleSpecification } from "maplibre-gl";
import type {
  LiveTrackingFilters,
  LiveVehicleDTO,
  VehicleMovementStatus,
  VehicleTrackingStatus,
} from "./types";

export const DEFAULT_PUBLIC_MAP_STYLE_URL =
  "https://tiles.openfreemap.org/styles/liberty";

export const ADDIS_ABABA_CENTER: [number, number] = [38.7578, 9.0054];

export const FALLBACK_OSM_RASTER_STYLE: StyleSpecification = {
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

export function resolveMapWorkerUrl(origin: string, version: string): string {
  return `${origin}/api/v1/transport/tracking/worker?v=${encodeURIComponent(version)}`;
}

export function resolveMapStyleUrl(): string {
  const configured = process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_PUBLIC_MAP_STYLE_URL;
}

export function hasValidCoordinates(
  v: Pick<LiveVehicleDTO, "latitude" | "longitude">,
): v is { latitude: number; longitude: number } {
  return (
    typeof v.latitude === "number" &&
    Number.isFinite(v.latitude) &&
    v.latitude >= -90 &&
    v.latitude <= 90 &&
    typeof v.longitude === "number" &&
    Number.isFinite(v.longitude) &&
    v.longitude >= -180 &&
    v.longitude <= 180
  );
}

export function filterLiveVehicles(
  vehicles: LiveVehicleDTO[],
  filters: LiveTrackingFilters,
): LiveVehicleDTO[] {
  const query = filters.search?.trim().toLowerCase() ?? "";

  return vehicles.filter((v) => {
    if (query) {
      const regMatch = v.registrationNumber.toLowerCase().includes(query);
      const makeModelMatch = `${v.make ?? ""} ${v.model ?? ""}`
        .toLowerCase()
        .includes(query);
      const driverMatch = v.activeTrip
        ? `${v.activeTrip.driver.firstName} ${v.activeTrip.driver.lastName}`
            .toLowerCase()
            .includes(query)
        : false;
      if (!regMatch && !makeModelMatch && !driverMatch) return false;
    }

    if (filters.trackingStatus && filters.trackingStatus !== "ALL") {
      if (v.trackingStatus !== filters.trackingStatus) return false;
    }

    if (filters.movement && filters.movement !== "ALL") {
      if (v.movementStatus !== filters.movement) return false;
    }

    if (filters.activeTrip === "ACTIVE" && !v.activeTrip) return false;
    if (filters.activeTrip === "NONE" && v.activeTrip) return false;

    if (filters.sourceType && filters.sourceType !== "ALL") {
      const hasMatch =
        v.activeSourceType === filters.sourceType ||
        v.devices.some((d) => d.sourceType === filters.sourceType);
      if (!hasMatch) return false;
    }

    return true;
  });
}

export interface LiveVehicleGeoJsonFeature {
  type: "Feature";
  id: string;
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
  properties: {
    vehicleId: string;
    registrationNumber: string;
    trackingStatus: VehicleTrackingStatus;
    movementStatus: VehicleMovementStatus;
    isStale: boolean;
    speedKmh: number | null;
    headingDeg: number;
    hasHeading: boolean;
    hasActiveTrip: boolean;
    activeSourceType: string;
    isFallbackActive: boolean;
    selected: boolean;
  };
}

export function buildLiveVehiclesGeoJson(
  vehicles: LiveVehicleDTO[],
  selectedVehicleId: string | null,
): {
  type: "FeatureCollection";
  features: LiveVehicleGeoJsonFeature[];
} {
  const features: LiveVehicleGeoJsonFeature[] = [];

  for (const v of vehicles) {
    if (!hasValidCoordinates(v)) {
      // Never place 0,0 markers for untracked or coordinate-less vehicles
      continue;
    }

    const hasHeading =
      typeof v.headingDeg === "number" && Number.isFinite(v.headingDeg);

    features.push({
      type: "Feature",
      id: v.vehicleId,
      geometry: {
        type: "Point",
        coordinates: [v.longitude, v.latitude],
      },
      properties: {
        vehicleId: v.vehicleId,
        registrationNumber: v.registrationNumber,
        trackingStatus: v.trackingStatus,
        movementStatus: v.movementStatus,
        isStale: v.isStale,
        speedKmh:
          typeof v.speedKmh === "number" && Number.isFinite(v.speedKmh)
            ? Math.round(v.speedKmh * 10) / 10
            : null,
        headingDeg: hasHeading ? v.headingDeg! : 0,
        hasHeading,
        hasActiveTrip: Boolean(v.activeTrip),
        activeSourceType: v.activeSourceType ?? "NONE",
        isFallbackActive: v.isFallbackActive,
        selected: v.vehicleId === selectedVehicleId,
      },
    });
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

export function formatSpeedDisplay(speedKmh: number | null): string {
  if (typeof speedKmh !== "number" || !Number.isFinite(speedKmh)) return "—";
  return `${speedKmh.toFixed(1)} km/h`;
}

export function formatHeadingDisplay(headingDeg: number | null): string {
  if (typeof headingDeg !== "number" || !Number.isFinite(headingDeg)) return "—";
  return `${Math.round(headingDeg)}°`;
}

export function formatCoordinatePair(
  latitude: number | null,
  longitude: number | null,
): string {
  if (
    typeof latitude !== "number" ||
    !Number.isFinite(latitude) ||
    typeof longitude !== "number" ||
    !Number.isFinite(longitude)
  ) {
    return "Unavailable";
  }
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

export function formatRelativeAge(isoTimestamp: string | null): string {
  if (!isoTimestamp) return "Never";
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return "Unknown";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function resolveInitialSelectedVehicleId(
  vehicles: LiveVehicleDTO[],
  requestedVehicleId?: string | null,
): string | null {
  if (requestedVehicleId) {
    const requested = vehicles.find((v) => v.vehicleId === requestedVehicleId);
    if (requested) return requested.vehicleId;
  }
  return (
    vehicles.find((v) => hasValidCoordinates(v))?.vehicleId ??
    vehicles[0]?.vehicleId ??
    null
  );
}

export function getVehiclePrimaryDeviceLabel(v: LiveVehicleDTO): string {
  if (v.activeDeviceIdentifier) {
    return v.activeSourceType
      ? `${v.activeDeviceIdentifier} (${v.activeSourceType})`
      : v.activeDeviceIdentifier;
  }
  const primary = v.devices.find((d) => d.isPrimary) ?? v.devices[0];
  if (primary) {
    return `${primary.deviceIdentifier} (${primary.sourceType})`;
  }
  if (v.activeSourceType === "SMARTPHONE") {
    return "Driver Smartphone";
  }
  return "No GPS device assigned";
}
