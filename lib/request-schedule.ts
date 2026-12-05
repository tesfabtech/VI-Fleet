/**
 * Shared transportation request schedule parsing and validation helpers.
 * Safe for both Client Components and Server Actions (no server-only imports).
 *
 * All naive datetime-local inputs (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss`)
 * are interpreted in East Africa Time (`Africa/Addis_Ababa`, fixed UTC+03:00).
 */

export const ADDIS_ABABA_TIMEZONE = "Africa/Addis_Ababa";
export const ADDIS_ABABA_OFFSET_MS = 3 * 60 * 60 * 1000;
export const URGENT_LEAD_MINUTES = 15;
export const STANDARD_LEAD_MINUTES = 120;
export const MAX_TRIP_DURATION_MONTHS = 1;
export const MAX_ADVANCE_DAYS = 180;

const DAY_MS = 86_400_000;

/**
 * Adds one calendar month to an instant in `Africa/Addis_Ababa` (fixed UTC+3),
 * clamping month-end days (e.g., Jan 31 -> Feb 28 in non-leap years / Feb 29 in leap years).
 */
export function addOneCalendarMonthAddis(start: Date): Date {
  const shifted = new Date(start.getTime() + ADDIS_ABABA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month0 = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const ms = shifted.getUTCMilliseconds();

  const totalMonths = month0 + MAX_TRIP_DURATION_MONTHS;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth0 = totalMonths % 12;
  const daysInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth0 + 1, 0),
  ).getUTCDate();
  const targetDay = Math.min(day, daysInTargetMonth);

  const utcMs =
    Date.UTC(
      targetYear,
      targetMonth0,
      targetDay,
      hour,
      minute,
      second,
      ms,
    ) - ADDIS_ABABA_OFFSET_MS;
  return new Date(utcMs);
}

export type SchedulePriority = "STANDARD" | "URGENT";
export type ScheduleValidationMode = "create" | "edit" | "resubmit";

export interface ScheduleFieldErrors {
  requestedStart?: string;
  requestedEnd?: string;
}

export interface ValidateRequestScheduleInput {
  requestedStart: string | Date | null | undefined;
  requestedEnd: string | Date | null | undefined;
  priority?: SchedulePriority;
  mode?: ScheduleValidationMode;
  now?: Date | number;
}

export interface ValidateRequestScheduleResult {
  ok: boolean;
  requestedStart: Date | null;
  requestedEnd: Date | null;
  errors: ScheduleFieldErrors;
}

const NAIVE_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?$/;

const OFFSET_OR_Z_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidCalendarParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): boolean {
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return false;
  }

  const probe = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    !Number.isNaN(probe.getTime()) &&
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day &&
    probe.getUTCHours() === hour &&
    probe.getUTCMinutes() === minute &&
    probe.getUTCSeconds() === second
  );
}

/**
 * Parses a datetime string into a UTC `Date`, interpreting timezone-naive
 * ISO local strings (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss`) in EAT (UTC+3).
 * Rejects impossible calendar dates such as `2026-02-31T10:00`.
 */
export function parseAddisDateTime(val: string): Date | null {
  const s = val.trim();
  if (!s) return null;

  const naiveMatch = NAIVE_DATETIME_RE.exec(s);
  if (naiveMatch) {
    const year = Number(naiveMatch[1]);
    const month = Number(naiveMatch[2]);
    const day = Number(naiveMatch[3]);
    const hour = Number(naiveMatch[4]);
    const minute = Number(naiveMatch[5]);
    const second = Number(naiveMatch[6] ?? "0");
    if (!isValidCalendarParts(year, month, day, hour, minute, second)) {
      return null;
    }
    const utcMs =
      Date.UTC(year, month - 1, day, hour, minute, second) -
      ADDIS_ABABA_OFFSET_MS;
    const d = new Date(utcMs);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const tzMatch = OFFSET_OR_Z_DATETIME_RE.exec(s);
  if (tzMatch) {
    const year = Number(tzMatch[1]);
    const month = Number(tzMatch[2]);
    const day = Number(tzMatch[3]);
    const hour = Number(tzMatch[4]);
    const minute = Number(tzMatch[5]);
    const second = Number(tzMatch[6] ?? "0");
    if (!isValidCalendarParts(year, month, day, hour, minute, second)) {
      return null;
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Fallback for other valid RFC/ISO timestamps only when explicit TZ offset is present
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  return null;
}

/**
 * Formats a `Date` or epoch ms as `YYYY-MM-DDTHH:mm` in `Africa/Addis_Ababa` (UTC+3)
 * for `<input type="datetime-local">` `value` / `min`.
 */
export function formatAddisDateTimeLocalInput(date: Date | number): string {
  const ms = typeof date === "number" ? date : date.getTime();
  if (!Number.isFinite(ms)) return "";
  const shifted = new Date(ms + ADDIS_ABABA_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
    `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`
  );
}

function coerceScheduleDate(val: string | Date | null | undefined): Date | null {
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (typeof val === "string") {
    return parseAddisDateTime(val);
  }
  return null;
}

/**
 * Validates departure (`requestedStart`) and return/end (`requestedEnd`) datetimes
 * consistently across request creation, editing, resubmission, and client forms.
 */
export function validateRequestSchedule(
  input: ValidateRequestScheduleInput,
): ValidateRequestScheduleResult {
  const nowMs =
    input.now === undefined
      ? Date.now()
      : typeof input.now === "number"
        ? input.now
        : input.now.getTime();
  const priority: SchedulePriority =
    input.priority === "URGENT" ? "URGENT" : "STANDARD";
  const mode: ScheduleValidationMode = input.mode ?? "create";

  const requestedStart = coerceScheduleDate(input.requestedStart);
  const requestedEnd = coerceScheduleDate(input.requestedEnd);
  const errors: ScheduleFieldErrors = {};

  if (!requestedStart) {
    errors.requestedStart = "Valid departure date/time is required.";
  } else {
    if (requestedStart.getTime() < nowMs) {
      errors.requestedStart = "Departure date/time cannot be in the past.";
    } else if (mode === "create") {
      const minLeadMs =
        (priority === "URGENT" ? URGENT_LEAD_MINUTES : STANDARD_LEAD_MINUTES) *
        60_000;
      if (requestedStart.getTime() < nowMs + minLeadMs) {
        errors.requestedStart =
          priority === "URGENT"
            ? "Urgent requests must be at least 15 minutes from now."
            : "Standard requests require at least 2 hours lead time (or switch Priority to Urgent).";
      }
    }

    if (
      !errors.requestedStart &&
      requestedStart.getTime() > nowMs + MAX_ADVANCE_DAYS * DAY_MS
    ) {
      errors.requestedStart =
        "Requests cannot be scheduled more than 180 days ahead.";
    }
  }

  if (!requestedEnd) {
    errors.requestedEnd = "Valid return/end date/time is required.";
  } else if (requestedStart) {
    if (requestedEnd.getTime() <= requestedStart.getTime()) {
      errors.requestedEnd =
        "Return / end date/time must be after departure date/time.";
    } else if (
      requestedEnd.getTime() > addOneCalendarMonthAddis(requestedStart).getTime()
    ) {
      errors.requestedEnd = "Single trip duration cannot exceed 1 month.";
    }
  } else if (requestedEnd.getTime() <= nowMs) {
    errors.requestedEnd = "Return / end date/time cannot be in the past.";
  }

  return {
    ok: !errors.requestedStart && !errors.requestedEnd,
    requestedStart,
    requestedEnd,
    errors,
  };
}
