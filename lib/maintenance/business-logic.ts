import type { MaintenanceStatus } from "@prisma/client";

export const SERVICE_INTERVAL_KM = 5000;

export type MaintenanceAlert = "UPCOMING" | "OVERDUE" | null;

export type ServiceCondition = "UPCOMING" | "DUE" | "OVERDUE" | "NOT_CONFIGURED" | null;

export type MaintenanceAlertSchedule = {
  status: MaintenanceStatus;
  deletedAt?: Date | null;
  nextServiceDate: Date | null;
  nextServiceOdometer: number | string | { toString(): string } | null;
  currentOdometer: number | string | { toString(): string } | null;
};

export type MaintenanceAlertThresholds = {
  upcomingDays: number;
  upcomingKilometers: number;
};

export const MAINTENANCE_ALERT_THRESHOLDS: MaintenanceAlertThresholds = {
  upcomingDays: 7,
  upcomingKilometers: 500,
};

function getDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getAddisDateKey(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return getDateKey(date);
}

function toFiniteNumber(value: number | string | { toString(): string } | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const number = Number(value.toString());
  return Number.isFinite(number) ? number : null;
}

export function getMaintenanceScheduleAlert(
  schedule: MaintenanceAlertSchedule,
  now: Date = new Date(),
  thresholds: MaintenanceAlertThresholds = MAINTENANCE_ALERT_THRESHOLDS,
): MaintenanceAlert {
  if (schedule.deletedAt || schedule.status !== "SCHEDULED") return null;

  const today = getAddisDateKey(now);
  const nextDate = schedule.nextServiceDate
    ? getDateKey(schedule.nextServiceDate)
    : null;
  const dateOverdue = nextDate !== null && nextDate < today;
  const dateUpcoming =
    nextDate !== null &&
    nextDate >= today &&
    nextDate <= addDays(today, thresholds.upcomingDays);

  const nextOdometer = toFiniteNumber(schedule.nextServiceOdometer);
  const currentOdometer = toFiniteNumber(schedule.currentOdometer);
  const mileageOverdue =
    nextOdometer !== null &&
    currentOdometer !== null &&
    currentOdometer >= nextOdometer;
  const mileageUpcoming =
    nextOdometer !== null &&
    currentOdometer !== null &&
    currentOdometer < nextOdometer &&
    nextOdometer - currentOdometer <= thresholds.upcomingKilometers;

  if (dateOverdue || mileageOverdue) return "OVERDUE";
  if (dateUpcoming || mileageUpcoming) return "UPCOMING";
  return null;
}

/**
 * Computes the Service Condition for a vehicle based on remaining mileage percentage.
 * Service Condition is separate from Workflow Status.
 *
 * Thresholds:
 * - NOT_CONFIGURED: remainingMileagePercentage is null or serviceMileage is not set
 * - OVERDUE: remainingMileagePercentage <= 0 (service is past due)
 * - DUE: remainingMileagePercentage > 0 and <= 10 (within 10% of interval, approaching due)
 * - UPCOMING: remainingMileagePercentage > 10 (more than 10% remaining, not yet due)
 */
export function computeServiceCondition(
  remainingMileagePercentage: number | null | undefined,
  serviceMileage: number | null | undefined,
): ServiceCondition {
  if (
    remainingMileagePercentage === null ||
    remainingMileagePercentage === undefined ||
    serviceMileage === null ||
    serviceMileage === undefined
  ) {
    return "NOT_CONFIGURED";
  }

  const pct = Number(remainingMileagePercentage);
  if (!Number.isFinite(pct)) return "NOT_CONFIGURED";

  if (pct <= 0) return "OVERDUE";
  if (pct <= 10) return "DUE";
  return "UPCOMING";
}

/**
 * Computes the next service odometer reading: current odometer + service interval.
 * Uses the fixed SERVICE_INTERVAL_KM (5,000 KM) when serviceMileage is not provided.
 */
export function computeNextServiceOdometer(
  currentOdometer: number | null | undefined,
  serviceMileage: number | null | undefined,
): number | null {
  if (!currentOdometer || !Number.isFinite(currentOdometer)) return null;
  const interval = serviceMileage && Number.isFinite(serviceMileage)
    ? serviceMileage
    : SERVICE_INTERVAL_KM;
  return currentOdometer + interval;
}

/**
 * Authoritative preventive maintenance eligibility check.
 * 
 * A vehicle is eligible for preventive maintenance scheduling when:
 * 1. All required mileage fields are valid (currentOdometer, nextServiceOdometer, serviceMileage)
 * 2. Remaining mileage (nextServiceOdometer - currentOdometer) <= 500 KM
 * 
 * This is the single source of truth for eligibility. All other code paths
 * (notification counts, scheduling, request creation, dashboard) must use this.
 * 
 * @param vehicle - Vehicle object with currentOdometer, nextServiceOdometer, serviceMileage fields
 * @returns true if eligible for preventive maintenance, false otherwise
 */
export function isPreventiveMaintenanceEligible(vehicle: {
  currentOdometer: number | string | { toString(): string } | null | undefined;
  nextServiceOdometer: number | string | { toString(): string } | null | undefined;
  serviceMileage: number | string | { toString(): string } | null | undefined;
}): boolean {
  const currentOdometer = toFiniteNumber(vehicle.currentOdometer);
  const nextServiceOdometer = toFiniteNumber(vehicle.nextServiceOdometer);
  const serviceMileage = toFiniteNumber(vehicle.serviceMileage);

  // All three values must be present and finite
  if (currentOdometer === null || nextServiceOdometer === null || serviceMileage === null) {
    return false;
  }

  // Remaining mileage = next service odometer - current odometer
  const remainingMileage = nextServiceOdometer - currentOdometer;

  // Eligible when remaining mileage <= 500 KM (DUE or OVERDUE)
  return remainingMileage <= 500;
}

/**
 * Computes remaining mileage from authoritative source fields.
 * Returns null if any required field is missing or invalid.
 */
export function computeRemainingMileage(vehicle: {
  currentOdometer: number | string | { toString(): string } | null | undefined;
  nextServiceOdometer: number | string | { toString(): string } | null | undefined;
}): number | null {
  const currentOdometer = toFiniteNumber(vehicle.currentOdometer);
  const nextServiceOdometer = toFiniteNumber(vehicle.nextServiceOdometer);

  if (currentOdometer === null || nextServiceOdometer === null) {
    return null;
  }

  return nextServiceOdometer - currentOdometer;
}

/**
 * Computes remaining mileage percentage from authoritative source fields.
 * Returns null if any required field is missing or invalid.
 */
export function computeRemainingMileagePercentage(vehicle: {
  currentOdometer: number | string | { toString(): string } | null | undefined;
  nextServiceOdometer: number | string | { toString(): string } | null | undefined;
  serviceMileage: number | string | { toString(): string } | null | undefined;
}): number | null {
  const remainingMileage = computeRemainingMileage(vehicle);
  const serviceMileage = toFiniteNumber(vehicle.serviceMileage);

  if (remainingMileage === null || serviceMileage === null || serviceMileage === 0) {
    return null;
  }

  return (remainingMileage / serviceMileage) * 100;
}

/**
 * Computes the authoritative service condition based on remaining mileage in KM.
 * This replaces the percentage-based computeServiceCondition for consistency.
 * 
 * Thresholds:
 * - NOT_CONFIGURED: required mileage fields are null or invalid
 * - OVERDUE: remainingMileage <= 0 (service is past due)
 * - DUE: remainingMileage > 0 and <= 500 (within 500 KM of interval, approaching due)
 * - UPCOMING: remainingMileage > 500 (more than 500 KM remaining, not yet due)
 */
export function computeServiceConditionFromMileage(vehicle: {
  currentOdometer: number | string | { toString(): string } | null | undefined;
  nextServiceOdometer: number | string | { toString(): string } | null | undefined;
  serviceMileage: number | string | { toString(): string } | null | undefined;
}): ServiceCondition {
  const remainingMileage = computeRemainingMileage(vehicle);
  const serviceMileage = toFiniteNumber(vehicle.serviceMileage);

  if (remainingMileage === null || serviceMileage === null) {
    return "NOT_CONFIGURED";
  }

  if (remainingMileage <= 0) return "OVERDUE";
  if (remainingMileage <= 500) return "DUE";
  return "UPCOMING";
}
