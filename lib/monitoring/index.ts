/**
 * Vehicle Monitoring and Event Detection
 * 
 * Part of GPS Monitoring Feature (Issues #2, #13 extension)
 * 
 * This module provides vehicle operational state detection and event monitoring
 * capabilities, extending the existing GPS tracking infrastructure without
 * rebuilding any core GPS functionality.
 * 
 * @module lib/monitoring
 */

// Configuration
export { getMonitoringConfig, upsertMonitoringConfig, clearMonitoringConfigCache } from "./config-service";

// State Detection
export { detectVehicleOperationalState, detectFleetOperationalStates } from "./state-detection";

// Event Detection
export {
  createVehicleEvent,
  resolveVehicleEvent,
  detectEventsForVehicle,
  detectEventsForOrganization,
} from "./event-detection";

// Query Service
export {
  getFleetMonitoringStates,
  getVehicleDetailMonitoring,
  listVehicleEvents,
  acknowledgeEvent,
  dismissEvent,
  getUtilizationSummary,
} from "./query-service";
export type {
  VehicleMonitoringState,
  VehicleDetailMonitoring,
  EventListFilters,
  EventListResult,
  UtilizationSummary,
} from "./query-service";

// Types
export type {
  MonitoringConfig,
  VehicleOperationalStateResult,
  CreateVehicleEventInput,
  EventDetectionResult,
  ActiveEventSummary,
} from "./types";

// Constants
export { MONITORING_DEFAULTS, EVENT_DETECTION_BATCH_SIZE, EVENT_DETECTION_MAX_BATCHES } from "./constants";
export type { StateConfidence, VehicleOperationalState } from "./constants";
