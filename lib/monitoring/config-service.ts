import "server-only";

import { prisma } from "@/lib/prisma";
import { MONITORING_DEFAULTS } from "./constants";
import type { MonitoringConfig } from "./types";

/**
 * Cache for monitoring configurations (1-hour TTL)
 */
const configCache = new Map<
  string,
  { config: MonitoringConfig; expiresAt: number }
>();

/**
 * Loads monitoring configuration for an organization.
 * Uses cached value if available and fresh, otherwise fetches from database.
 * Falls back to system defaults if no org-specific config exists.
 */
export async function getMonitoringConfig(
  organizationId: string,
): Promise<MonitoringConfig> {
  const now = Date.now();
  const cached = configCache.get(organizationId);

  if (cached && cached.expiresAt > now) {
    return cached.config;
  }

  const orgConfig = await prisma.organizationMonitoringConfig.findUnique({
    where: { organizationId },
  });

  const config: MonitoringConfig = {
    prolongedIdleThresholdMinutes:
      orgConfig?.prolongedIdleThresholdMinutes ??
      MONITORING_DEFAULTS.PROLONGED_IDLE_THRESHOLD_MINUTES,
    maxIdleBeforeStopMinutes:
      orgConfig?.maxIdleBeforeStopMinutes ??
      MONITORING_DEFAULTS.MAX_IDLE_BEFORE_STOP_MINUTES,
    idleContinuityWindowMinutes:
      orgConfig?.idleContinuityWindowMinutes ??
      MONITORING_DEFAULTS.IDLE_CONTINUITY_WINDOW_MINUTES,
    maxIdleDurationBeforeInactiveHours:
      orgConfig?.maxIdleDurationBeforeInactiveHours ??
      MONITORING_DEFAULTS.MAX_IDLE_DURATION_BEFORE_INACTIVE_HOURS,
    inactiveThresholdHours:
      orgConfig?.inactiveThresholdHours ??
      MONITORING_DEFAULTS.INACTIVE_THRESHOLD_HOURS,
    stopDurationThresholdMinutes:
      orgConfig?.stopDurationThresholdMinutes ??
      MONITORING_DEFAULTS.STOP_DURATION_THRESHOLD_MINUTES,
    unusualStopDurationMinutes:
      orgConfig?.unusualStopDurationMinutes ??
      MONITORING_DEFAULTS.UNUSUAL_STOP_DURATION_MINUTES,
    offlineAlertThresholdMinutes:
      orgConfig?.offlineAlertThresholdMinutes ??
      MONITORING_DEFAULTS.OFFLINE_ALERT_THRESHOLD_MINUTES,
    minDataDurationForStateMinutes:
      orgConfig?.minDataDurationForStateMinutes ??
      MONITORING_DEFAULTS.MIN_DATA_DURATION_FOR_STATE_MINUTES,
    speedThresholdKmh:
      orgConfig?.speedThresholdKmh ?? MONITORING_DEFAULTS.SPEED_THRESHOLD_KMH,
    speedViolationDurationSeconds:
      orgConfig?.speedViolationDurationSeconds ??
      MONITORING_DEFAULTS.SPEED_VIOLATION_DURATION_SECONDS,
  };

  // Cache for 1 hour
  configCache.set(organizationId, {
    config,
    expiresAt: now + 60 * 60 * 1000,
  });

  return config;
}

/**
 * Creates or updates organization monitoring configuration.
 * Clears cache for the organization.
 */
export async function upsertMonitoringConfig(
  organizationId: string,
  input: Partial<Omit<MonitoringConfig, "organizationId">>,
): Promise<MonitoringConfig> {
  await prisma.organizationMonitoringConfig.upsert({
    where: { organizationId },
    create: {
      organizationId,
      ...input,
    },
    update: input,
  });

  // Clear cache
  configCache.delete(organizationId);

  return getMonitoringConfig(organizationId);
}

/**
 * Clears monitoring config cache (useful after bulk updates or tests)
 */
export function clearMonitoringConfigCache(organizationId?: string): void {
  if (organizationId) {
    configCache.delete(organizationId);
  } else {
    configCache.clear();
  }
}
