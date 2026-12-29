import type {
  FuelRequestType,
  MaintenanceType,
  OperationalLifecycleStage,
  OperationalResponsibilityType,
  PreventiveOccurrenceStatus,
} from "@prisma/client";

export type {
  FuelRequestType,
  MaintenanceType,
  OperationalLifecycleStage,
  OperationalResponsibilityType,
  PreventiveOccurrenceStatus,
};

/**
 * Reuses existing repository Fuel classifications (no duplicate enums).
 */
export const FUEL_REQUEST_TYPE_VALUES: readonly FuelRequestType[] = [
  "TRIP_BASED",
  "DAILY_OPERATION",
] as const;

/**
 * Reuses existing repository Maintenance classifications (no duplicate enums).
 */
export const MAINTENANCE_TYPE_VALUES: readonly MaintenanceType[] = [
  "PREVENTIVE",
  "CORRECTIVE",
  "INSPECTION",
  "OTHER",
] as const;

/**
 * All valid operational lifecycle stages, explicitly separated from approval workflow status.
 */
export const OPERATIONAL_LIFECYCLE_STAGES: readonly OperationalLifecycleStage[] = [
  "APPROVAL_PENDING",
  "AWAITING_OPERATIONAL_AUTH",
  "READY_FOR_EXECUTION",
  "IN_EXECUTION",
  "AWAITING_EVIDENCE",
  "EVIDENCE_SUBMITTED",
  "EVIDENCE_RETURNED",
  "EVIDENCE_VERIFIED",
  "REPORTING_PENDING",
  "CLOSED",
  "CANCELLED",
  "REJECTED",
] as const;

export const PREVENTIVE_OCCURRENCE_STATUSES: readonly PreventiveOccurrenceStatus[] = [
  "DUE",
  "AWAITING_AUTHORIZATION",
  "AUTHORIZED",
  "DEFERRED",
  "CANCELLED",
  "IN_EXECUTION",
  "COMPLETED",
] as const;

export const TERMINAL_LIFECYCLE_STAGES: ReadonlySet<OperationalLifecycleStage> =
  new Set(["CLOSED", "CANCELLED", "REJECTED"]);

export const TERMINAL_OCCURRENCE_STATUSES: ReadonlySet<PreventiveOccurrenceStatus> =
  new Set(["CANCELLED", "COMPLETED"]);

export function isValidFuelRequestType(value: unknown): value is FuelRequestType {
  return (
    typeof value === "string" &&
    (FUEL_REQUEST_TYPE_VALUES as readonly string[]).includes(value)
  );
}

export function isValidMaintenanceType(value: unknown): value is MaintenanceType {
  return (
    typeof value === "string" &&
    (MAINTENANCE_TYPE_VALUES as readonly string[]).includes(value)
  );
}

export function requiresApprovalWorkflow(maintenanceType: MaintenanceType): boolean {
  // Preventive maintenance uses separate operational authorization, not generic approval workflow.
  return maintenanceType === "CORRECTIVE";
}

export function isPreventiveOperationalType(maintenanceType: MaintenanceType): boolean {
  return maintenanceType === "PREVENTIVE";
}

/**
 * Domain-specific responsibility resolution result.
 * Always fails closed when configuration is missing, inactive, cross-org, or lacks required permissions.
 */
export interface ResponsibilityCheckResult {
  allowed: boolean;
  reason?: string;
  roleId?: string;
  roleName?: string;
  source?:
    | "WORKFLOW_VERSION_OVERRIDE"
    | "WORKFLOW_INSTANCE_SNAPSHOT"
    | "FINAL_RESPONSIBLE_ROLE_DEFAULT"
    | "ORG_OPERATIONAL_CONFIG";
}

/**
 * Pure error class for operational lifecycle violations.
 */
export class OperationalLifecycleError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(
    message: string,
    code = "OPERATIONAL_LIFECYCLE_ERROR",
    statusCode = 400,
  ) {
    super(message);
    this.name = "OperationalLifecycleError";
    this.code = code;
    this.statusCode = statusCode;
  }
}
