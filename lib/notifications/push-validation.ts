const EXPO_PUSH_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9._-]{8,220}\]$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const DRIVER_NOTIFICATION_CHANNEL_ID = "vifleet-driver-alerts";
export const MAX_PUSH_TOKEN_LENGTH = 255;
export const MAX_PUSH_TITLE_LENGTH = 120;
export const MAX_PUSH_BODY_LENGTH = 180;
export const MAX_DEVICE_NAME_LENGTH = 150;
export const MAX_APP_VERSION_LENGTH = 50;

export type PushPlatformValue = "ANDROID" | "IOS";

export function isValidExpoPushToken(token: unknown): token is string {
  if (typeof token !== "string") return false;
  const trimmed = token.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_PUSH_TOKEN_LENGTH) {
    return false;
  }
  return EXPO_PUSH_TOKEN_REGEX.test(trimmed);
}

export function maskExpoPushToken(token: string): string {
  const trimmed = token.trim();
  const bracketIdx = trimmed.indexOf("[");
  if (bracketIdx < 0) return "[invalid-token]";
  const prefix = trimmed.slice(0, bracketIdx + 1);
  const tail = trimmed.slice(-5);
  return `${prefix}...${tail}`;
}

export function normalizePushPlatform(value: unknown): PushPlatformValue | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  if (upper === "ANDROID" || upper === "IOS") {
    return upper;
  }
  return null;
}

export function sanitizeOptionalDeviceField(
  value: unknown,
  maxLength: number,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/[\r\n\t]+/g, " ");
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export interface AlertForPushPayload {
  id: string;
  alertType: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  tripId?: string | null;
}

export interface SafePushMessageData {
  notificationId: string;
  alertType: string;
  entityType: string | null;
  entityId: string | null;
  route: string;
}

export interface ExpoPushMessagePayload {
  to: string;
  title: string;
  body: string;
  sound: "default";
  priority: "high";
  channelId: string;
  data: SafePushMessageData;
}

function isValidUuidString(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

function sanitizeShortText(raw: string, maxLength: number): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed;
  return `${collapsed.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Produces a strictly allowlisted mobile navigation route. Never forwards
 * arbitrary web URLs or unvalidated paths into the push payload.
 */
export function resolveSafeMobileRoute(alert: {
  alertType: string;
  entityType?: string | null;
  entityId?: string | null;
  tripId?: string | null;
}): string {
  if (isValidUuidString(alert.tripId)) {
    return `/trips/${alert.tripId.trim()}`;
  }
  if (
    alert.entityType?.toUpperCase() === "TRIP" &&
    isValidUuidString(alert.entityId)
  ) {
    return `/trips/${alert.entityId.trim()}`;
  }
  return "/notifications";
}

/**
 * Builds a minimal, non-sensitive Expo Push Message suitable for OS-level
 * display even when VI-Fleet is closed. Sensitive trip details, credentials,
 * tokens, and private URLs are intentionally excluded; the app fetches full
 * authorized data from the backend after opening.
 */
export function buildSafePushMessage(
  expoPushToken: string,
  alert: AlertForPushPayload,
): ExpoPushMessagePayload {
  const safeEntityType = alert.entityType?.trim()
    ? alert.entityType.trim().toUpperCase().slice(0, 60)
    : isValidUuidString(alert.tripId)
      ? "TRIP"
      : null;

  const safeEntityId = isValidUuidString(alert.tripId)
    ? alert.tripId.trim()
    : isValidUuidString(alert.entityId)
      ? alert.entityId.trim()
      : null;

  const route = resolveSafeMobileRoute(alert);

  return {
    to: expoPushToken,
    title: sanitizeShortText(alert.title || "VI-Fleet Notification", MAX_PUSH_TITLE_LENGTH),
    body: sanitizeShortText(
      alert.message || "Open VI-Fleet to view your latest update.",
      MAX_PUSH_BODY_LENGTH,
    ),
    sound: "default",
    priority: "high",
    channelId: DRIVER_NOTIFICATION_CHANNEL_ID,
    data: {
      notificationId: alert.id,
      alertType: alert.alertType.slice(0, 100),
      entityType: safeEntityType,
      entityId: safeEntityId,
      route,
    },
  };
}
