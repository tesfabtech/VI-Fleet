import type {
  GeofencePurposeValue,
  GeofenceRestrictionRuleValue,
} from "@/lib/geofences/types";

export interface AlertFocusDTO {
  id: string;
  alertType: string;
  severity: string;
  title: string;
  message: string;
  vehicleId: string | null;
  geofenceId: string | null;
  geofenceName: string | null;
  purpose: GeofencePurposeValue | null;
  restrictionRule: GeofenceRestrictionRuleValue | null;
  occurredAt: string;
}

export interface NotificationCapabilities {
  canViewLiveTracking: boolean;
  canViewGpsReports: boolean;
}

/**
 * Pure URL builders for cross-linking Alerts, Geofencing Events, Live Tracking, and Trip History.
 */
export function buildTrackLiveUrl(params: {
  vehicleId: string;
  focusGeofenceId?: string | null;
  alertId?: string | null;
}): string {
  const sp = new URLSearchParams();
  sp.set("vehicleId", params.vehicleId);
  if (params.focusGeofenceId) {
    sp.set("focusGeofenceId", params.focusGeofenceId);
  }
  if (params.alertId) {
    sp.set("alertId", params.alertId);
  }
  return `/transport/tracking?${sp.toString()}`;
}

export function buildReplayMomentUrl(params: {
  vehicleId: string;
  atIso?: string | null;
}): string {
  const sp = new URLSearchParams();
  sp.set("vehicleId", params.vehicleId);
  if (params.atIso) {
    sp.set("at", params.atIso);
  }
  return `/transport/trip-history?${sp.toString()}`;
}

export function buildGeofencingVehicleUrl(vehicleId: string): string {
  const sp = new URLSearchParams();
  sp.set("vehicleId", vehicleId);
  return `/transport/geofencing?${sp.toString()}`;
}

export function isGeofenceAlertItem(item: {
  alertType: string;
  geofenceId?: string | null;
  entityType?: string | null;
}): boolean {
  return (
    Boolean(item.geofenceId) ||
    item.entityType === "GEOFENCE_EVENT" ||
    item.alertType.startsWith("GEOFENCE_")
  );
}

/**
 * Resolves exact Focus Fence colors specified by VI-Fleet deep-link rules:
 * - OPERATIONAL: #0EA5E9
 * - RESTRICTED + NO_ENTRY: #EF4444
 * - RESTRICTED + NO_EXIT: #F59E0B
 */
export function getFocusGeofenceColor(
  purpose: GeofencePurposeValue,
  restrictionRule: GeofenceRestrictionRuleValue | null,
): string {
  if (purpose === "RESTRICTED") {
    return restrictionRule === "NO_EXIT" ? "#F59E0B" : "#EF4444";
  }
  return "#0EA5E9";
}

export interface GeofenceAlertBadgeInfo {
  label: string;
  tone: "red" | "amber" | "blue";
}

/**
 * Resolves the rule/severity badge label and color tone for a geofence alert item:
 * - RESTRICTED NO_ENTRY violation -> red
 * - RESTRICTED NO_EXIT violation -> amber
 * - OPERATIONAL entry/exit -> blue
 */
export function getGeofenceAlertBadgeInfo(item: {
  alertType: string;
  restrictionRule?: GeofenceRestrictionRuleValue | null;
}): GeofenceAlertBadgeInfo {
  if (
    item.alertType === "GEOFENCE_RESTRICTED_ENTRY_VIOLATION" ||
    item.restrictionRule === "NO_ENTRY"
  ) {
    return { label: "NO_ENTRY Violation", tone: "red" };
  }
  if (
    item.alertType === "GEOFENCE_RESTRICTED_EXIT_VIOLATION" ||
    item.restrictionRule === "NO_EXIT"
  ) {
    return { label: "NO_EXIT Violation", tone: "amber" };
  }
  if (item.alertType === "GEOFENCE_ENTRY") {
    return { label: "Operational Entry", tone: "blue" };
  }
  if (item.alertType === "GEOFENCE_EXIT") {
    return { label: "Operational Exit", tone: "blue" };
  }
  return { label: "Geofence Alert", tone: "blue" };
}

/**
 * Resolves the primary navigation destination when a user clicks a notification card.
 * Geofence alerts route to Live Tracking deep-linking when `gps:view` is granted and
 * vehicle context is present, falling back safely to Geofencing or existing `actionUrl`.
 */
export function resolveNotificationPrimaryUrl(
  item: {
    id: string;
    alertType: string;
    vehicleId?: string | null;
    geofenceId?: string | null;
    geofenceDeleted?: boolean;
    entityType?: string | null;
    actionUrl: string | null;
  },
  capabilities: Pick<NotificationCapabilities, "canViewLiveTracking">,
): string | null {
  if (!isGeofenceAlertItem(item)) {
    return item.actionUrl;
  }

  const activeGeofenceId = item.geofenceDeleted ? null : item.geofenceId;

  if (capabilities.canViewLiveTracking) {
    if (item.vehicleId) {
      return buildTrackLiveUrl({
        vehicleId: item.vehicleId,
        focusGeofenceId: activeGeofenceId,
        alertId: item.id,
      });
    }
    if (activeGeofenceId) {
      return `/transport/geofencing?geofenceId=${encodeURIComponent(activeGeofenceId)}`;
    }
    return "/transport/tracking";
  }

  if (activeGeofenceId) {
    return `/transport/geofencing?geofenceId=${encodeURIComponent(activeGeofenceId)}`;
  }

  return item.actionUrl;
}

const HISTORY_AT_HALF_WINDOW_MS = 2 * 60 * 60 * 1000;

export interface HistoryAtWindow {
  targetIso: string;
  start: Date;
  end: Date;
}

/**
 * Resolves a safe 4-hour UTC replay window centered around an alert/event `at` timestamp.
 * Returns null if missing, non-string, or invalid so malformed URL params never break SSR.
 */
export function resolveHistoryAtWindow(
  atRaw: unknown,
): HistoryAtWindow | null {
  if (typeof atRaw !== "string") return null;
  const trimmed = atRaw.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;

  const targetMs = parsed.getTime();
  return {
    targetIso: parsed.toISOString(),
    start: new Date(targetMs - HISTORY_AT_HALF_WINDOW_MS),
    end: new Date(targetMs + HISTORY_AT_HALF_WINDOW_MS),
  };
}

/**
 * Computes initial timeline cursor in epoch ms, clamping an optional `at` focus timestamp
 * cleanly into `[startMs, endMs]`.
 */
export function resolveInitialPlaybackMs(
  startMs: number | null,
  endMs: number | null,
  focusAtIso?: string | null,
): number {
  if (startMs === null || endMs === null) return 0;
  if (!focusAtIso) return startMs;
  const targetMs = new Date(focusAtIso).getTime();
  if (!Number.isFinite(targetMs)) return startMs;
  return Math.min(endMs, Math.max(startMs, targetMs));
}
