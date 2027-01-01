import type { MaintenanceType } from "@prisma/client";

export interface PreventiveWorkOrderSnapshot {
  schemaVersion: 1;
  workOrderNumber: string;
  organization: {
    id: string;
    name: string;
  };
  vehicle: {
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
    year: number | null;
    currentOdometer: string | null;
  };
  schedule: {
    id: string;
    title: string;
    description: string | null;
    maintenanceType: MaintenanceType;
    isRecurring: boolean;
    intervalDays: number | null;
    intervalKm: string | null;
  };
  occurrence: {
    id: string;
    cycleKey: string;
    cycleSequence: number;
    dueDate: string | null;
    dueOdometer: string | null;
    detectedAt: string;
  };
  authorization: {
    authorizedById: string;
    authorizedByName: string;
    authorizedByRoleId: string;
    authorizedByRoleName: string;
    authorizedAt: string;
    notes: string | null;
  };
  assignedExecutor: {
    driverId: string | null;
    driverName: string | null;
    driverResolutionStatus: string | null;
    personnelUserId: string | null;
    personnelName: string | null;
  };
  maintenanceRequestId: string;
  instructions: string | null;
}

/**
 * Generates a deterministic, human-readable, organization-scoped unique work-order reference.
 */
export function generateWorkOrderNumber(params: {
  scheduleId: string;
  cycleSequence: number;
  issuedAt: Date;
}): string {
  const datePart = params.issuedAt.toISOString().slice(0, 10).replace(/-/g, "");
  const schedPart = params.scheduleId.replace(/-/g, "").slice(0, 8).toUpperCase();
  const seqPart = String(params.cycleSequence).padStart(3, "0");
  return `WO-${datePart}-${schedPart}-C${seqPart}`;
}

/**
 * Builds an immutable snapshot of the authorized Preventive Maintenance Work Order.
 * Printable views MUST render from this stored snapshot, never from mutable schedule/vehicle rows.
 */
export function buildWorkOrderSnapshot(
  input: Omit<PreventiveWorkOrderSnapshot, "schemaVersion">,
): PreventiveWorkOrderSnapshot {
  return {
    schemaVersion: 1,
    ...input,
    organization: { ...input.organization },
    vehicle: { ...input.vehicle },
    schedule: { ...input.schedule },
    occurrence: { ...input.occurrence },
    authorization: { ...input.authorization },
    assignedExecutor: { ...input.assignedExecutor },
  };
}
