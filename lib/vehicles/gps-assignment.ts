import type {
  GPSDeviceStatus,
  GPSSourceRecoveryPolicy,
  GPSSourceType,
} from "@prisma/client";
import type { VehicleFieldErrors } from "@/lib/vehicles/validation";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PERSISTENT_SOURCE_TYPES = [
  "HARDWARE",
  "OEM",
  "SIMULATOR",
] as const satisfies readonly GPSSourceType[];

const DEVICE_STATUSES = [
  "ACTIVE",
  "INACTIVE",
  "OFFLINE",
] as const satisfies readonly GPSDeviceStatus[];

const RECOVERY_POLICIES = [
  "MANUAL",
  "AUTO_AFTER_HEALTHY",
] as const satisfies readonly GPSSourceRecoveryPolicy[];

export type VehicleGpsFormMode =
  | "none"
  | "keep"
  | "assign_existing"
  | "register_new"
  | "unassign";

export type VehicleGpsFormInput =
  | { mode: "none" | "keep" }
  | {
      mode: "assign_existing";
      gpsDeviceId: string;
      setPrimary: boolean;
      replaceDeviceId: string | null;
      confirmed: boolean;
    }
  | {
      mode: "register_new";
      deviceIdentifier: string;
      sourceType: GPSSourceType;
      deviceModel: string | null;
      status: GPSDeviceStatus;
      isPrimary: boolean;
      priority: number;
      staleThresholdSeconds: number;
      recoveryPolicy: GPSSourceRecoveryPolicy;
      notes: string | null;
      replaceDeviceId: string | null;
      confirmed: boolean;
    }
  | {
      mode: "unassign";
      targetDeviceId: string;
      reason: string | null;
      confirmed: boolean;
    };

export type VehicleGpsValidationResult =
  | { ok: true; value: VehicleGpsFormInput }
  | { ok: false; errors: VehicleFieldErrors };

function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function readChecked(formData: FormData, name: string): boolean {
  const values = formData.getAll(name);
  return values.some(
    (v) => v === "on" || v === "true" || v === "1" || v === "yes",
  );
}

/**
 * Validates optional GPS device registration/assignment fields submitted alongside
 * vehicle creation or editing forms.
 */
export function validateVehicleGpsForm(
  formData: FormData,
  formKind: "create" | "edit",
): VehicleGpsValidationResult {
  const errors: VehicleFieldErrors = {};
  const defaultMode: VehicleGpsFormMode = formKind === "create" ? "none" : "keep";
  const rawMode = readText(formData, "gpsMode") || defaultMode;

  const allowedModes: VehicleGpsFormMode[] =
    formKind === "create"
      ? ["none", "assign_existing", "register_new"]
      : ["keep", "assign_existing", "register_new", "unassign"];

  if (!allowedModes.includes(rawMode as VehicleGpsFormMode)) {
    return {
      ok: false,
      errors: { gpsMode: "Choose a valid GPS device option." },
    };
  }

  const mode = rawMode as VehicleGpsFormMode;
  if (mode === "none" || mode === "keep") {
    return { ok: true, value: { mode } };
  }

  const confirmed = readChecked(formData, "gpsConfirmChange");
  const rawReplaceId = readText(formData, "gpsReplaceDeviceId");
  const replaceDeviceId = rawReplaceId || null;

  if (replaceDeviceId && formKind !== "edit") {
    errors.gpsMode = "Device replacement is only valid when editing a vehicle.";
  } else if (replaceDeviceId && !UUID_RE.test(replaceDeviceId)) {
    errors.gpsReplaceDeviceId = "Choose a valid GPS device to replace.";
  }

  if (mode === "assign_existing") {
    const gpsDeviceId = readText(formData, "gpsDeviceId");
    if (!gpsDeviceId) {
      errors.gpsDeviceId = "Select an available GPS device to assign.";
    } else if (!UUID_RE.test(gpsDeviceId)) {
      errors.gpsDeviceId = "Selected GPS device is invalid.";
    }

    if (replaceDeviceId && replaceDeviceId === gpsDeviceId) {
      errors.gpsDeviceId = "Select a different GPS device to replace the current one.";
    }
    if (replaceDeviceId && !confirmed) {
      errors.gpsConfirmChange =
        "Confirm replacing the currently assigned GPS device before saving.";
    }

    const rawSetPrimary = readText(formData, "gpsSetPrimary");
    const setPrimary = rawSetPrimary ? rawSetPrimary === "true" || rawSetPrimary === "on" : true;

    if (Object.keys(errors).length > 0) {
      return { ok: false, errors };
    }

    return {
      ok: true,
      value: {
        mode: "assign_existing",
        gpsDeviceId,
        setPrimary,
        replaceDeviceId,
        confirmed,
      },
    };
  }

  if (mode === "register_new") {
    const deviceIdentifier = readText(formData, "gpsDeviceIdentifier");
    if (!deviceIdentifier) {
      errors.gpsDeviceIdentifier = "Device identifier is required.";
    } else if (deviceIdentifier.length > 150) {
      errors.gpsDeviceIdentifier = "Device identifier must be 150 characters or fewer.";
    }

    const rawSourceType = readText(formData, "gpsSourceType") || "HARDWARE";
    if (!PERSISTENT_SOURCE_TYPES.includes(rawSourceType as (typeof PERSISTENT_SOURCE_TYPES)[number])) {
      errors.gpsSourceType = "Source type must be HARDWARE, OEM, or SIMULATOR.";
    }

    const deviceModel = readText(formData, "gpsDeviceModel") || null;
    if (deviceModel && deviceModel.length > 100) {
      errors.gpsDeviceModel = "Device model must be 100 characters or fewer.";
    }

    const rawStatus = readText(formData, "gpsStatus") || "ACTIVE";
    if (!DEVICE_STATUSES.includes(rawStatus as GPSDeviceStatus)) {
      errors.gpsStatus = "Select a valid GPS device status.";
    } else if (rawStatus !== "ACTIVE") {
      errors.gpsStatus =
        "Only ACTIVE GPS devices can be assigned to a vehicle. Set status to ACTIVE or register without assigning.";
    }

    const rawRecovery = readText(formData, "gpsRecoveryPolicy") || "MANUAL";
    if (!RECOVERY_POLICIES.includes(rawRecovery as GPSSourceRecoveryPolicy)) {
      errors.gpsRecoveryPolicy = "Select a valid recovery policy.";
    }

    const rawPriority = readText(formData, "gpsPriority") || "100";
    const priority = Number(rawPriority);
    if (!/^\d+$/.test(rawPriority) || !Number.isInteger(priority) || priority < 1 || priority > 1000) {
      errors.gpsPriority = "Priority must be a whole number between 1 and 1000.";
    }

    const rawStale = readText(formData, "gpsStaleThresholdSeconds") || "180";
    const staleThresholdSeconds = Number(rawStale);
    if (
      !/^\d+$/.test(rawStale) ||
      !Number.isInteger(staleThresholdSeconds) ||
      staleThresholdSeconds < 10 ||
      staleThresholdSeconds > 86_400
    ) {
      errors.gpsStaleThresholdSeconds =
        "Stale threshold must be between 10 and 86400 seconds.";
    }

    const notes = readText(formData, "gpsNotes") || null;
    if (notes && notes.length > 1000) {
      errors.gpsNotes = "GPS device notes must be 1000 characters or fewer.";
    }

    if (replaceDeviceId && !confirmed) {
      errors.gpsConfirmChange =
        "Confirm replacing the currently assigned GPS device before saving.";
    }

    const rawIsPrimary = readText(formData, "gpsSetPrimary");
    const isPrimary = rawIsPrimary ? rawIsPrimary === "true" || rawIsPrimary === "on" : true;

    if (Object.keys(errors).length > 0) {
      return { ok: false, errors };
    }

    return {
      ok: true,
      value: {
        mode: "register_new",
        deviceIdentifier,
        sourceType: rawSourceType as GPSSourceType,
        deviceModel,
        status: rawStatus as GPSDeviceStatus,
        isPrimary,
        priority,
        staleThresholdSeconds,
        recoveryPolicy: rawRecovery as GPSSourceRecoveryPolicy,
        notes,
        replaceDeviceId,
        confirmed,
      },
    };
  }

  // mode === "unassign"
  const targetDeviceId = readText(formData, "gpsTargetDeviceId");
  if (!targetDeviceId || !UUID_RE.test(targetDeviceId)) {
    errors.gpsTargetDeviceId = "Choose a valid assigned GPS device to remove.";
  }
  if (!confirmed) {
    errors.gpsConfirmChange =
      "Confirm removing the GPS device assignment from this vehicle.";
  }
  const reason = readText(formData, "gpsUnassignReason") || null;
  if (reason && reason.length > 300) {
    errors.gpsUnassignReason = "Reason must be 300 characters or fewer.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      mode: "unassign",
      targetDeviceId,
      reason: reason ?? "Unassigned from vehicle edit form",
      confirmed,
    },
  };
}
