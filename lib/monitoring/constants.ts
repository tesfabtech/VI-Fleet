import "server-only";

/**
 * Default monitoring thresholds used as fallback when
 * OrganizationMonitoringConfig is not set.
 *
 * These values align with the business logic defined in Part 2.
 */
export const MONITORING_DEFAULTS = {
  // Idle Detection (minutes)
  PROLONGED_IDLE_THRESHOLD_MINUTES: 15,
  MAX_IDLE_BEFORE_STOP_MINUTES: 5,
  IDLE_CONTINUITY_WINDOW_MINUTES: 10,
  MAX_IDLE_DURATION_BEFORE_INACTIVE_HOURS: 2,

  // Inactivity Detection (hours)
  INACTIVE_THRESHOLD_HOURS: 24,

  // Stop Detection (minutes)
  STOP_DURATION_THRESHOLD_MINUTES: 10,
  UNUSUAL_STOP_DURATION_MINUTES: 60,

  // Offline Alerting (minutes)
  OFFLINE_ALERT_THRESHOLD_MINUTES: 30,

  // State Classification (minutes)
  MIN_DATA_DURATION_FOR_STATE_MINUTES: 5,

  // Speed Events (optional, disabled by default)
  SPEED_THRESHOLD_KMH: null as number | null,
  SPEED_VIOLATION_DURATION_SECONDS: 10,

  // Event Resolution Cooldown
  EVENT_RESOLUTION_COOLDOWN_SECONDS: 300, // 5 minutes to avoid flapping
} as const;

/**
 * Operational state confidence levels
 */
export type StateConfidence = "HIGH" | "MEDIUM" | "LOW";

/**
 * Vehicle operational state (computed from GPS + trip context)
 */
export type VehicleOperationalState =
  | "ACTIVE"
  | "IDLE"
  | "OFFLINE"
  | "INACTIVE"
  | "UNKNOWN";

/**
 * Event deduplication window (seconds)
 * Active events within this window are considered the same occurrence
 */
export const EVENT_DEDUP_WINDOW_SECONDS = 60;

/**
 * Batch size for event detection processing
 */
export const EVENT_DETECTION_BATCH_SIZE = 100;

/**
 * Maximum number of batches to process in one run
 */
export const EVENT_DETECTION_MAX_BATCHES = 50;
