import type { GeoJsonPolygonGeometry } from "./geometry";

export type GeofenceStatusValue = "ACTIVE" | "INACTIVE";
export type GeofencePurposeValue = "OPERATIONAL" | "RESTRICTED";
export type GeofenceRestrictionRuleValue = "NO_ENTRY" | "NO_EXIT";
export type GeofenceVehicleScopeValue = "ALL_ORGANIZATION_VEHICLES" | "SELECTED_VEHICLES";
export type GeofencePositionStatusValue = "UNKNOWN" | "INSIDE" | "OUTSIDE";
export type GeofenceEventTypeValue = "ENTRY" | "EXIT";
export type GeofenceAlertSeverityValue = "INFO" | "WARNING" | "CRITICAL";

export const GEOFENCE_NAME_MAX_LENGTH = 150;

export interface GeofenceAssignedVehicleSummary {
  vehicleId: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  status: string;
}

export interface GeofenceVehicleSelectorItem {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  status: string;
  trackingStatus: string | null;
}

export interface GeofenceDTO {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  geometry: GeoJsonPolygonGeometry;
  status: GeofenceStatusValue;
  purpose: GeofencePurposeValue;
  restrictionRule: GeofenceRestrictionRuleValue | null;
  vehicleScope: GeofenceVehicleScopeValue;
  assignedVehicles: GeofenceAssignedVehicleSummary[];
  alertOnEntry: boolean;
  alertOnExit: boolean;
  violationAlertEnabled: boolean;
  violationAlertSeverity: GeofenceAlertSeverityValue;
  insideVehicleCount: number;
  eventCount: number;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface GeofenceEventDTO {
  id: string;
  organizationId: string;
  geofenceId: string;
  geofenceName: string;
  geofencePurpose: GeofencePurposeValue;
  geofenceDeleted: boolean;
  vehicleId: string;
  vehicleRegistrationNumber: string;
  vehicleMake: string | null;
  vehicleModel: string | null;
  gpsLocationId: string | null;
  latitude: number | null;
  longitude: number | null;
  speedKmh: number | null;
  eventType: GeofenceEventTypeValue;
  violationType: GeofenceRestrictionRuleValue | null;
  isInferredPassThrough: boolean;
  occurredAt: string;
  createdAt: string;
}

export interface CreateGeofenceInput {
  name: string;
  description?: string | null;
  geometry: unknown;
  status?: GeofenceStatusValue;
  purpose: GeofencePurposeValue;
  restrictionRule?: GeofenceRestrictionRuleValue | null;
  vehicleScope?: GeofenceVehicleScopeValue;
  assignedVehicleIds?: string[];
  alertOnEntry?: boolean;
  alertOnExit?: boolean;
  violationAlertEnabled?: boolean;
  violationAlertSeverity?: GeofenceAlertSeverityValue;
}

export interface UpdateGeofenceInput {
  name?: string;
  description?: string | null;
  geometry?: unknown;
  status?: GeofenceStatusValue;
  purpose?: GeofencePurposeValue;
  restrictionRule?: GeofenceRestrictionRuleValue | null;
  vehicleScope?: GeofenceVehicleScopeValue;
  assignedVehicleIds?: string[];
  alertOnEntry?: boolean;
  alertOnExit?: boolean;
  violationAlertEnabled?: boolean;
  violationAlertSeverity?: GeofenceAlertSeverityValue;
}

export interface GeofenceListFilters {
  status?: GeofenceStatusValue | "ALL";
  purpose?: GeofencePurposeValue | "ALL";
  search?: string;
}

export interface GeofenceEventFilters {
  from?: string;
  to?: string;
  geofenceId?: string;
  vehicleId?: string;
  eventType?: GeofenceEventTypeValue | "ALL";
  violationType?: GeofenceRestrictionRuleValue | "VIOLATIONS_ONLY" | "ALL";
  page?: number;
  pageSize?: number;
}

export interface PaginatedGeofenceEventsResult {
  events: GeofenceEventDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
