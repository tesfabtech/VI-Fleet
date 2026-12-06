import type {
  DriverUnavailabilityType,
  MaintenanceStatus,
  TripStatus,
  UserStatus,
  VehicleAvailability,
  VehicleStatus,
} from "@prisma/client";
import type { VehiclePreferenceOption } from "@/lib/department-auth";
import { getMaintenanceScheduleAlert } from "@/lib/maintenance/business-logic";
import {
  ADDIS_ABABA_OFFSET_MS,
  MAX_ADVANCE_DAYS,
  addOneCalendarMonthAddis,
  parseAddisDateTime,
} from "@/lib/request-schedule";

export const TURNAROUND_BUFFER_MINUTES = 30;
const DAY_MS = 86_400_000;

export function getBufferedWindow(
  start: Date,
  end: Date,
  bufferMinutes = TURNAROUND_BUFFER_MINUTES,
): { bufferedStart: Date; bufferedEnd: Date } {
  const ms = bufferMinutes * 60_000;
  return {
    bufferedStart: new Date(start.getTime() - ms),
    bufferedEnd: new Date(end.getTime() + ms),
  };
}

export function windowsOverlapWithBuffer(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
  bufferMinutes = TURNAROUND_BUFFER_MINUTES,
): boolean {
  const { bufferedStart, bufferedEnd } = getBufferedWindow(
    bStart,
    bEnd,
    bufferMinutes,
  );
  return (
    aStart.getTime() < bufferedEnd.getTime() &&
    aEnd.getTime() > bufferedStart.getTime()
  );
}

export function windowsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}

/**
 * Formats an instant into its `YYYY-MM-DD` calendar date in `Africa/Addis_Ababa` (UTC+3).
 */
export function getAddisDateKey(instant: Date): string {
  const shifted = new Date(instant.getTime() + ADDIS_ABABA_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/**
 * Extracts the `YYYY-MM-DD` key from a PostgreSQL `@db.Date` column value.
 */
export function getDbDateKey(dbDate: Date): string {
  return dbDate.toISOString().slice(0, 10);
}

/**
 * Returns the exact UTC instant bounds for a calendar date in `Africa/Addis_Ababa` (UTC+3).
 * Accepts either a `YYYY-MM-DD` string or a Prisma `@db.Date` Date object.
 */
export function getAddisDayBounds(dateOrKey: Date | string): {
  dateKey: string;
  dayStart: Date;
  dayEndExclusive: Date;
  dayEndInclusive: Date;
} {
  const dateKey =
    typeof dateOrKey === "string" ? dateOrKey.trim() : getDbDateKey(dateOrKey);
  const [year, month, day] = dateKey.split("-").map(Number);
  const dayStartMs =
    Date.UTC(year, month - 1, day, 0, 0, 0, 0) - ADDIS_ABABA_OFFSET_MS;
  const dayStart = new Date(dayStartMs);
  const dayEndExclusive = new Date(dayStartMs + DAY_MS);
  const dayEndInclusive = new Date(dayEndExclusive.getTime() - 1);
  return { dateKey, dayStart, dayEndExclusive, dayEndInclusive };
}

/**
 * Checks whether a `@db.Date` calendar day in `Africa/Addis_Ababa` overlaps `[windowStart, windowEnd)`.
 */
export function doesAddisDateOverlapWindow(
  dbDate: Date,
  windowStart: Date,
  windowEnd: Date,
): boolean {
  const { dayStart, dayEndExclusive } = getAddisDayBounds(dbDate);
  return (
    windowStart.getTime() < dayEndExclusive.getTime() &&
    windowEnd.getTime() > dayStart.getTime()
  );
}

/**
 * Returns the inclusive `[startDateKey, endDateKey]` Addis Ababa date range touched by `[windowStart, windowEnd)`.
 */
export function getAddisDateRangeForWindow(
  windowStart: Date,
  windowEnd: Date,
): {
  startDateKey: string;
  endDateKey: string;
  startDbDate: Date;
  endDbDate: Date;
} {
  const startDateKey = getAddisDateKey(windowStart);
  const lastOccupiedInstant = new Date(
    Math.max(windowStart.getTime(), windowEnd.getTime() - 1),
  );
  const endDateKey = getAddisDateKey(lastOccupiedInstant);
  return {
    startDateKey,
    endDateKey,
    startDbDate: new Date(`${startDateKey}T00:00:00.000Z`),
    endDbDate: new Date(`${endDateKey}T00:00:00.000Z`),
  };
}

/**
 * Computes the effective occupancy window for a trip.
 * An IN_PROGRESS trip with no `actualEnd` is treated as occupying its resources until at least `now`.
 */
export function getEffectiveTripWindow(
  trip: {
    status: TripStatus;
    scheduledStart: Date;
    scheduledEnd: Date;
    actualStart?: Date | null;
    actualEnd?: Date | null;
  },
  now: Date = new Date(),
): { start: Date; end: Date } {
  const start =
    trip.status === "IN_PROGRESS" &&
    trip.actualStart &&
    trip.actualStart.getTime() < trip.scheduledStart.getTime()
      ? trip.actualStart
      : trip.scheduledStart;

  const end =
    trip.status === "IN_PROGRESS" && !trip.actualEnd
      ? new Date(Math.max(trip.scheduledEnd.getTime(), now.getTime()))
      : trip.scheduledEnd;

  return { start, end };
}

export function doesTripOverlapWindowWithBuffer(
  trip: {
    status: TripStatus;
    scheduledStart: Date;
    scheduledEnd: Date;
    actualStart?: Date | null;
    actualEnd?: Date | null;
  },
  targetStart: Date,
  targetEnd: Date,
  now: Date = new Date(),
  bufferMinutes = TURNAROUND_BUFFER_MINUTES,
): boolean {
  const { start, end } = getEffectiveTripWindow(trip, now);
  return windowsOverlapWithBuffer(
    start,
    end,
    targetStart,
    targetEnd,
    bufferMinutes,
  );
}

export type ValidateTripScheduleWindowInput = {
  scheduledStart: string | Date | null | undefined;
  scheduledEnd: string | Date | null | undefined;
  mode: "schedule" | "reassign";
  originalScheduledStart?: Date | null;
  now?: Date;
};

export type ValidateTripScheduleWindowResult = {
  ok: boolean;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  error?: string;
};

function coerceAddisInstant(
  val: string | Date | null | undefined,
): Date | null {
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (typeof val === "string") {
    return parseAddisDateTime(val);
  }
  return null;
}

/**
 * Validates scheduling/reassignment start and end instants using Africa/Addis_Ababa parsing
 * and the Issue #62 one-calendar-month maximum trip duration rule.
 */
export function validateTripScheduleWindow(
  input: ValidateTripScheduleWindowInput,
): ValidateTripScheduleWindowResult {
  const now = input.now ?? new Date();
  const scheduledStart = coerceAddisInstant(input.scheduledStart);
  const scheduledEnd = coerceAddisInstant(input.scheduledEnd);

  if (!scheduledStart || !scheduledEnd) {
    return {
      ok: false,
      scheduledStart,
      scheduledEnd,
      error: "Please provide valid scheduled start and end dates/times.",
    };
  }

  if (scheduledEnd.getTime() <= scheduledStart.getTime()) {
    return {
      ok: false,
      scheduledStart,
      scheduledEnd,
      error: "Scheduled end time must be after the scheduled start time.",
    };
  }

  const startChangedInReassign =
    input.mode === "reassign" &&
    (!input.originalScheduledStart ||
      scheduledStart.getTime() !== input.originalScheduledStart.getTime());

  if (
    (input.mode === "schedule" || startChangedInReassign) &&
    scheduledStart.getTime() < now.getTime()
  ) {
    return {
      ok: false,
      scheduledStart,
      scheduledEnd,
      error: "Scheduled departure date/time cannot be in the past.",
    };
  }

  if (scheduledStart.getTime() > now.getTime() + MAX_ADVANCE_DAYS * DAY_MS) {
    return {
      ok: false,
      scheduledStart,
      scheduledEnd,
      error: "Trips cannot be scheduled more than 180 days ahead.",
    };
  }

  const maxEnd = addOneCalendarMonthAddis(scheduledStart);
  if (scheduledEnd.getTime() > maxEnd.getTime()) {
    return {
      ok: false,
      scheduledStart,
      scheduledEnd,
      error: "Single trip duration cannot exceed 1 month.",
    };
  }

  return {
    ok: true,
    scheduledStart,
    scheduledEnd,
  };
}

export function canTransitionTripStatus(
  from: TripStatus,
  to: TripStatus,
): boolean {
  if (from === "SCHEDULED") {
    return to === "IN_PROGRESS" || to === "CANCELLED";
  }
  if (from === "IN_PROGRESS") {
    return to === "COMPLETED" || to === "CANCELLED";
  }
  return false;
}

export type VehicleEvaluationInput = {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  vehicleType: string | null;
  status: VehicleStatus;
  availability: VehicleAvailability;
  seatingCapacity: number | null;
  currentOdometer: number | null;
  overlappingTrips: Array<{
    id: string;
    scheduledStart: Date;
    scheduledEnd: Date;
    destination: string;
    status?: TripStatus;
  }>;
  scheduledMaintenances: Array<{
    title: string;
    date: Date | null;
    status?: MaintenanceStatus;
    nextServiceDate?: Date | null;
    nextOdometer: number | null;
  }>;
  weeklyTripCount: number;
};

export type EvaluatedVehicleCandidate = {
  id: string;
  label: string;
  seatingCapacity: number | null;
  vehicleType: string | null;
  eligible: boolean;
  reasons: string[];
  warnings: string[];
  fitBadge: string;
  score: number;
};

function matchesVehiclePreference(
  vehicleType: string | null,
  pref: VehiclePreferenceOption,
): boolean {
  if (pref === "ANY") return true;
  const vt = (vehicleType ?? "").toUpperCase();
  if (pref === "SEDAN")
    return vt.includes("SEDAN") || vt.includes("CAR") || vt.includes("AUTO");
  if (pref === "SUV_4X4")
    return (
      vt.includes("4X4") ||
      vt.includes("SUV") ||
      vt.includes("CRUISER") ||
      vt.includes("PICKUP") ||
      vt.includes("HILUX")
    );
  if (pref === "MINIBUS")
    return vt.includes("MINI") || vt.includes("HIACE") || vt.includes("VAN");
  if (pref === "BUS") return vt.includes("BUS") || vt.includes("COASTER");
  if (pref === "PICKUP_CARGO")
    return (
      vt.includes("PICKUP") ||
      vt.includes("TRUCK") ||
      vt.includes("CARGO") ||
      vt.includes("HILUX")
    );
  return false;
}

export function evaluateVehicleCandidate(
  vehicle: VehicleEvaluationInput,
  passengerCount: number,
  vehiclePreference: VehiclePreferenceOption,
  options?: {
    windowStart?: Date;
    windowEnd?: Date;
    now?: Date;
  },
): EvaluatedVehicleCandidate {
  const now = options?.now ?? new Date();
  const reasons: string[] = [];
  const warnings: string[] = [];

  if (vehicle.status !== "ACTIVE") {
    reasons.push(`Status is ${vehicle.status}`);
  }
  if (vehicle.availability === "UNAVAILABLE") {
    reasons.push("Marked UNAVAILABLE");
  }

  const isCargoOverride = vehiclePreference === "PICKUP_CARGO";
  if (
    vehicle.seatingCapacity !== null &&
    vehicle.seatingCapacity < passengerCount &&
    !isCargoOverride
  ) {
    reasons.push(
      `Seats ${vehicle.seatingCapacity} (needs ${passengerCount} pax)`,
    );
  }

  if (vehicle.overlappingTrips.length > 0) {
    const first = vehicle.overlappingTrips[0];
    if (first.status === "IN_PROGRESS") {
      reasons.push(
        `Currently IN_PROGRESS on trip (${first.destination}) within 30m turnaround window`,
      );
    } else {
      reasons.push(`Booked (${first.destination}) within 30m turnaround window`);
    }
  }

  const todayAddisKey = getAddisDateKey(now);
  const tripEndAddisKey =
    options?.windowEnd && options?.windowStart
      ? getAddisDateKey(
          new Date(
            Math.max(
              options.windowStart.getTime(),
              options.windowEnd.getTime() - 1,
            ),
          ),
        )
      : options?.windowEnd
        ? getAddisDateKey(options.windowEnd)
        : todayAddisKey;

  for (const maint of vehicle.scheduledMaintenances) {
    if (maint.status && maint.status !== "SCHEDULED") {
      continue;
    }

    if (maint.date) {
      const overlaps =
        options?.windowStart && options?.windowEnd
          ? doesAddisDateOverlapWindow(
              maint.date,
              options.windowStart,
              options.windowEnd,
            )
          : true;
      if (overlaps) {
        reasons.push(
          `Scheduled maintenance: ${maint.title} (${getDbDateKey(maint.date)})`,
        );
      }
      continue;
    }

    const scheduleAlert = getMaintenanceScheduleAlert(
      {
        status: maint.status ?? "SCHEDULED",
        deletedAt: null,
        nextServiceDate: maint.nextServiceDate ?? null,
        nextServiceOdometer: maint.nextOdometer,
        currentOdometer: vehicle.currentOdometer,
      },
      now,
    );

    const odoOverdue =
      maint.nextOdometer !== null &&
      vehicle.currentOdometer !== null &&
      vehicle.currentOdometer >= maint.nextOdometer;

    if (odoOverdue) {
      reasons.push(`Service due at ${maint.nextOdometer} km (${maint.title})`);
    }

    if (maint.nextServiceDate) {
      const nextDateKey = getDbDateKey(maint.nextServiceDate);
      if (nextDateKey < todayAddisKey) {
        reasons.push(
          `Service overdue since ${nextDateKey} (${maint.title})`,
        );
      } else if (options?.windowEnd && nextDateKey < tripEndAddisKey) {
        reasons.push(
          `Scheduled service (${maint.title}) due on ${nextDateKey} before trip ends`,
        );
      }
    }

    if (scheduleAlert === "UPCOMING" && !odoOverdue) {
      warnings.push(`Upcoming maintenance schedule: ${maint.title}`);
    }
  }

  const prefMatch = matchesVehiclePreference(
    vehicle.vehicleType,
    vehiclePreference,
  );
  if (!prefMatch && vehiclePreference !== "ANY") {
    warnings.push(
      `Type is ${vehicle.vehicleType || "Standard"} (requested ${vehiclePreference})`,
    );
  }

  const eligible = reasons.length === 0;
  const capacitySlack =
    vehicle.seatingCapacity !== null
      ? Math.max(0, vehicle.seatingCapacity - passengerCount)
      : 50;

  const score =
    (eligible ? 0 : 10_000) +
    capacitySlack * 10 +
    (prefMatch ? 0 : 50) +
    vehicle.weeklyTripCount * 15;

  const fitParts = [
    vehicle.seatingCapacity !== null
      ? `${vehicle.seatingCapacity} seats`
      : "Capacity N/A",
    `${vehicle.weeklyTripCount} trip(s) this week`,
  ];
  if (prefMatch && vehiclePreference !== "ANY") {
    fitParts.unshift(`Matches ${vehiclePreference}`);
  }

  return {
    id: vehicle.id,
    label: `${vehicle.registrationNumber} — ${
      [vehicle.make, vehicle.model].filter(Boolean).join(" ") ||
      vehicle.vehicleType ||
      "Fleet Vehicle"
    }`,
    seatingCapacity: vehicle.seatingCapacity,
    vehicleType: vehicle.vehicleType,
    eligible,
    reasons,
    warnings,
    fitBadge: fitParts.join(" • "),
    score,
  };
}

export type DriverEvaluationInput = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  licenseNumber: string;
  licenseExpiryDate: Date | null;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  userId: string | null;
  user?: {
    id: string;
    status: UserStatus;
    deletedAt: Date | null;
  } | null;
  preferredVehicleId?: string | null;
  preferredVehicleLabel?: string | null;
  overlappingTrips: Array<{
    id: string;
    scheduledStart: Date;
    scheduledEnd: Date;
    destination: string;
    status?: TripStatus;
  }>;
  overlappingUnavailabilities?: Array<{
    id: string;
    type: DriverUnavailabilityType;
    startAt: Date;
    endAt: Date;
    reason: string;
  }>;
  weeklyTripCount: number;
};

export type EvaluatedDriverCandidate = {
  id: string;
  label: string;
  phone: string | null;
  licenseNumber: string;
  preferredVehicleId: string | null;
  preferredVehicleLabel: string | null;
  eligible: boolean;
  reasons: string[];
  warnings: string[];
  workloadBadge: string;
  score: number;
};

export function evaluateDriverCandidate(
  driver: DriverEvaluationInput,
  scheduledEnd: Date,
  now: Date = new Date(),
): EvaluatedDriverCandidate {
  const reasons: string[] = [];
  const warnings: string[] = [];

  if (driver.status !== "ACTIVE") {
    reasons.push(`Status is ${driver.status}`);
  }

  if (driver.userId) {
    if (!driver.user || driver.user.deletedAt !== null) {
      reasons.push("Linked user account is deleted");
    } else if (driver.user.status !== "ACTIVE") {
      reasons.push(`Linked user account is ${driver.user.status}`);
    }
  } else {
    warnings.push("No driver login account linked yet");
  }

  if (driver.licenseExpiryDate) {
    const { dateKey, dayEndInclusive } = getAddisDayBounds(
      driver.licenseExpiryDate,
    );
    if (dayEndInclusive.getTime() < now.getTime()) {
      reasons.push(
        `License #${driver.licenseNumber} is expired (${dateKey})`,
      );
    } else if (dayEndInclusive.getTime() < scheduledEnd.getTime()) {
      reasons.push(
        `License #${driver.licenseNumber} expires before trip ends (${dateKey})`,
      );
    }
  }

  if (
    driver.overlappingUnavailabilities &&
    driver.overlappingUnavailabilities.length > 0
  ) {
    const first = driver.overlappingUnavailabilities[0];
    reasons.push(`Unavailable (${first.type}: ${first.reason})`);
  }

  if (driver.overlappingTrips.length > 0) {
    const first = driver.overlappingTrips[0];
    if (first.status === "IN_PROGRESS") {
      reasons.push(
        `Currently IN_PROGRESS on trip (${first.destination}) within 30m turnaround window`,
      );
    } else {
      reasons.push(
        `Assigned to trip (${first.destination}) within 30m turnaround window`,
      );
    }
  }

  const eligible = reasons.length === 0;
  const score = (eligible ? 0 : 10_000) + driver.weeklyTripCount * 20;

  const badgeParts = [`${driver.weeklyTripCount} trip(s) this week`];
  if (driver.preferredVehicleLabel) {
    badgeParts.unshift(`Preferred: ${driver.preferredVehicleLabel}`);
  }
  if (!driver.userId) {
    badgeParts.push("No web login linked");
  }

  return {
    id: driver.id,
    label: `${driver.firstName} ${driver.lastName} (Lic: ${driver.licenseNumber})`,
    phone: driver.phone,
    licenseNumber: driver.licenseNumber,
    preferredVehicleId: driver.preferredVehicleId ?? null,
    preferredVehicleLabel: driver.preferredVehicleLabel ?? null,
    eligible,
    reasons,
    warnings,
    workloadBadge: badgeParts.join(" • "),
    score,
  };
}

export type PreferredVehicleSuggestion = {
  suggestedVehicleId: string;
  status: "PREFERRED_AVAILABLE" | "PREFERRED_UNAVAILABLE" | "NO_PREFERENCE";
  message: string | null;
};

/**
 * Resolves which vehicle to auto-suggest when a Transport Manager selects a driver:
 * - If the driver has a preferredVehicleId and that vehicle is eligible/available for the trip,
 *   automatically suggests the driver's preferred vehicle.
 * - If the driver's preferred vehicle is unavailable or ineligible (e.g., booked, maintenance, or insufficient seats),
 *   explains why and suggests the top-ranked available alternative vehicle.
 */
export function resolveRecommendedVehicleForDriver(
  driver: EvaluatedDriverCandidate | undefined,
  vehicles: EvaluatedVehicleCandidate[],
): PreferredVehicleSuggestion {
  const bestAvailableId = vehicles.find((v) => v.eligible)?.id ?? "";

  if (!driver || !driver.preferredVehicleId) {
    return {
      suggestedVehicleId: bestAvailableId,
      status: "NO_PREFERENCE",
      message: null,
    };
  }

  const preferred = vehicles.find((v) => v.id === driver.preferredVehicleId);
  if (!preferred) {
    return {
      suggestedVehicleId: bestAvailableId,
      status: "PREFERRED_UNAVAILABLE",
      message: `Driver's preferred vehicle (${driver.preferredVehicleLabel || "assigned vehicle"}) is no longer active in the fleet. Suggested best available vehicle instead.`,
    };
  }

  if (preferred.eligible) {
    return {
      suggestedVehicleId: preferred.id,
      status: "PREFERRED_AVAILABLE",
      message: `Auto-suggested ${driver.label.split(" (")[0]}'s preferred vehicle: ${preferred.label}. You can keep this suggestion or choose another available vehicle.`,
    };
  }

  return {
    suggestedVehicleId: bestAvailableId,
    status: "PREFERRED_UNAVAILABLE",
    message: `Driver's preferred vehicle (${preferred.label}) cannot be assigned for this trip (${preferred.reasons.join("; ")}). Suggested best available vehicle instead.`,
  };
}

/**
 * Computes the authoritative VehicleAvailability state from vehicle status,
 * active/scheduled trips, deliberate UNAVAILABLE marker, and current maintenance restrictions.
 */
export function computeNextVehicleAvailability(params: {
  status: VehicleStatus;
  currentAvailability: VehicleAvailability;
  activeScheduledOrInProgressTripCount: number;
  hasActiveMaintenanceRestrictionNow: boolean;
}): VehicleAvailability {
  if (params.status !== "ACTIVE") {
    return "UNAVAILABLE";
  }
  if (params.activeScheduledOrInProgressTripCount > 0) {
    return "ASSIGNED";
  }
  if (params.currentAvailability === "UNAVAILABLE") {
    return "UNAVAILABLE";
  }
  if (params.hasActiveMaintenanceRestrictionNow) {
    return "UNAVAILABLE";
  }
  return "AVAILABLE";
}

export type TripHistoryEntry = {
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
};

const HISTORY_MARKER = "[TRIP-HISTORY]";

export function appendTripHistoryEntry(
  existingNotes: string | null | undefined,
  entry: TripHistoryEntry,
  userNote?: string | null,
): string {
  const parsed = parseTripNotesAndHistory(existingNotes);
  const nextNote =
    userNote !== undefined ? (userNote ?? "").trim() : parsed.cleanNotes;
  const cleanField = (s: string) => s.replace(/[|\n\r]/g, " ").trim();
  const serializedEntry = `${HISTORY_MARKER}${cleanField(entry.timestamp)}|${cleanField(entry.actor)}|${cleanField(entry.action)}|${cleanField(entry.detail)}`;
  const historyLines = [
    ...parsed.history.map(
      (h) =>
        `${HISTORY_MARKER}${cleanField(h.timestamp)}|${cleanField(h.actor)}|${cleanField(h.action)}|${cleanField(h.detail)}`,
    ),
    serializedEntry,
  ];
  return [nextNote, ...historyLines].filter(Boolean).join("\n");
}

export function parseTripNotesAndHistory(raw?: string | null): {
  cleanNotes: string;
  history: TripHistoryEntry[];
} {
  if (!raw) return { cleanNotes: "", history: [] };
  const lines = raw.split("\n");
  const noteLines: string[] = [];
  const history: TripHistoryEntry[] = [];

  for (const line of lines) {
    if (line.startsWith(HISTORY_MARKER)) {
      const [timestamp = "", actor = "", action = "", detail = ""] = line
        .slice(HISTORY_MARKER.length)
        .split("|");
      history.push({ timestamp, actor, action, detail });
    } else {
      noteLines.push(line);
    }
  }

  return {
    cleanNotes: noteLines.join("\n").trim(),
    history,
  };
}
