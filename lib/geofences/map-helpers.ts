import { getFocusGeofenceColor } from "@/lib/gps/deep-link";
import type { GeoJsonPolygonGeometry, GeoJsonPosition } from "./geometry";
import type { GeofenceDTO, GeofencePurposeValue } from "./types";

export interface GeofenceGeoJsonFeature {
  type: "Feature";
  geometry: GeoJsonPolygonGeometry;
  properties: {
    geofenceId: string;
    name: string;
    purpose: GeofencePurposeValue;
    restrictionRule: string;
    status: string;
    isSelected: boolean;
    insideVehicleCount: number;
    label: string;
  };
}

export interface GeofenceFeatureCollection {
  type: "FeatureCollection";
  features: GeofenceGeoJsonFeature[];
}

export interface GeofenceDraftFeatureCollection {
  type: "FeatureCollection";
  features: Array<
    | {
        type: "Feature";
        geometry: GeoJsonPolygonGeometry;
        properties: { kind: "polygon"; purpose: GeofencePurposeValue };
      }
    | {
        type: "Feature";
        geometry: { type: "LineString"; coordinates: GeoJsonPosition[] };
        properties: { kind: "line"; purpose: GeofencePurposeValue };
      }
  >;
}

export function buildGeofencesGeoJson(
  geofences: GeofenceDTO[],
  options?: {
    selectedGeofenceId?: string | null;
    excludeGeofenceId?: string | null;
    includeInactive?: boolean;
  },
): GeofenceFeatureCollection {
  const selectedId = options?.selectedGeofenceId ?? null;
  const excludeId = options?.excludeGeofenceId ?? null;
  const includeInactive = options?.includeInactive ?? false;

  const features: GeofenceGeoJsonFeature[] = [];
  for (const gf of geofences) {
    if (gf.deletedAt) continue;
    if (excludeId && gf.id === excludeId) continue;
    if (!includeInactive && gf.status !== "ACTIVE" && gf.id !== selectedId) {
      continue;
    }
    const ruleTag =
      gf.purpose === "RESTRICTED" && gf.restrictionRule
        ? gf.restrictionRule === "NO_ENTRY"
          ? " • NO ENTRY"
          : " • NO EXIT"
        : "";

    features.push({
      type: "Feature",
      geometry: gf.geometry,
      properties: {
        geofenceId: gf.id,
        name: gf.name,
        purpose: gf.purpose,
        restrictionRule: gf.restrictionRule ?? "",
        status: gf.status,
        isSelected: gf.id === selectedId,
        insideVehicleCount: gf.insideVehicleCount,
        label: `${gf.name}${ruleTag}${gf.status === "INACTIVE" ? " (Inactive)" : ""}`,
      },
    });
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

export function buildDraftPolygonGeoJson(
  vertices: GeoJsonPosition[],
  purpose: GeofencePurposeValue,
  previewGeometry?: GeoJsonPolygonGeometry | null,
): GeofenceDraftFeatureCollection {
  const features: GeofenceDraftFeatureCollection["features"] = [];

  if (previewGeometry) {
    features.push({
      type: "Feature",
      geometry: previewGeometry,
      properties: { kind: "polygon", purpose },
    });
    const outer = previewGeometry.coordinates[0];
    if (outer && outer.length >= 2) {
      features.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: outer },
        properties: { kind: "line", purpose },
      });
    }
    return { type: "FeatureCollection", features };
  }

  if (vertices.length >= 3) {
    const closed: GeoJsonPosition[] = [...vertices, vertices[0]];
    features.push({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [closed] },
      properties: { kind: "polygon", purpose },
    });
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: closed },
      properties: { kind: "line", purpose },
    });
  } else if (vertices.length >= 2) {
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: vertices },
      properties: { kind: "line", purpose },
    });
  }

  return { type: "FeatureCollection", features };
}

export interface FocusGeofenceFeatureCollection {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: GeoJsonPolygonGeometry;
    properties: {
      geofenceId: string;
      name: string;
      color: string;
      label: string;
    };
  }>;
}

export function buildFocusGeofenceGeoJson(
  geofence: GeofenceDTO | null | undefined,
): FocusGeofenceFeatureCollection {
  if (!geofence || geofence.deletedAt) {
    return { type: "FeatureCollection", features: [] };
  }
  const color = getFocusGeofenceColor(
    geofence.purpose,
    geofence.restrictionRule,
  );
  const ruleTag =
    geofence.purpose === "RESTRICTED" && geofence.restrictionRule
      ? geofence.restrictionRule === "NO_ENTRY"
        ? " • NO ENTRY"
        : " • NO EXIT"
      : "";

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: geofence.geometry,
        properties: {
          geofenceId: geofence.id,
          name: geofence.name,
          color,
          label: `Focus: ${geofence.name}${ruleTag}`,
        },
      },
    ],
  };
}

export function formatPolygonAreaLabel(areaSqMeters: number): string {
  if (!Number.isFinite(areaSqMeters) || areaSqMeters <= 0) return "0 m²";
  if (areaSqMeters >= 1_000_000) {
    return `${(areaSqMeters / 1_000_000).toFixed(2)} km²`;
  }
  if (areaSqMeters >= 10_000) {
    return `${(areaSqMeters / 10_000).toFixed(2)} ha`;
  }
  return `${Math.round(areaSqMeters).toLocaleString()} m²`;
}
