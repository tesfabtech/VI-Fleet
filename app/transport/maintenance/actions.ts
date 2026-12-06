"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { resolveMaintenanceAccess, setMaintenanceOrganization } from "@/lib/maintenance/access";
import {
  validateMaintenanceRecord,
  validateMaintenanceSchedule,
  type MaintenanceFieldErrors,
} from "@/lib/maintenance/validation";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getAddisDayBounds } from "@/lib/trip-scheduling";
import {
  findConflictingTripsForWindow,
  formatConflictingTripSummary,
  lockVehicleRows,
  recalculateVehicleAvailabilityInTx,
} from "@/lib/trips/scheduling-service";

export type MaintenanceActionState = {
  errors: MaintenanceFieldErrors;
  message?: string;
};

function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function actionError(
  status: "unauthenticated" | "forbidden" | "select-organization",
): MaintenanceActionState {
  if (status === "unauthenticated") {
    return { errors: {}, message: "Your session expired. Sign in again." };
  }
  if (status === "select-organization") {
    return { errors: {}, message: "Select an organization before continuing." };
  }
  return { errors: {}, message: "You are not authorized to manage maintenance." };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function revalidateMaintenance() {
  revalidatePath("/transport/maintenance");
  revalidatePath("/transport/maintenance/records");
  revalidatePath("/transport/maintenance/schedules");
}

export async function selectMaintenanceOrganization(
  _previousState: MaintenanceActionState,
  formData: FormData,
): Promise<MaintenanceActionState> {
  const organizationId = readText(formData, "organizationId");
  if (!isUuid(organizationId)) {
    return { errors: { organizationId: "Choose an organization." } };
  }

  const result = await setMaintenanceOrganization(organizationId);
  if (!result.ok) {
    if (result.reason === "unauthenticated") {
      return actionError("unauthenticated");
    }
    if (result.reason === "forbidden") return actionError("forbidden");
    return { errors: { organizationId: "Choose an active organization." } };
  }

  revalidateMaintenance();
  redirect("/transport/maintenance");
}

export async function createMaintenanceRecord(
  _previousState: MaintenanceActionState,
  formData: FormData,
): Promise<MaintenanceActionState> {
  const access = await resolveMaintenanceAccess();
  if (access.status !== "ready") return actionError(access.status);

  if (!access.context.isSystemAdministrator) {
    const authContext = await getAuthorizationContext();
    if (!authContext?.hasPermission(PERMISSIONS.MAINTENANCE_CREATE)) {
      return {
        errors: {},
        message: "You are not authorized to create maintenance records.",
      };
    }
  }

  const result = validateMaintenanceRecord(formData);
  if (!result.ok) return { errors: result.errors };
  if (!isUuid(result.value.vehicleId)) {
    return { errors: { vehicleId: "Choose a valid vehicle." } };
  }

  const outcome = await prisma.$transaction(async (tx) => {
    await lockVehicleRows(tx, access.context.organizationId, [
      result.value.vehicleId,
    ]);

    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: result.value.vehicleId,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      select: { id: true, registrationNumber: true },
    });
    if (!vehicle) {
      return {
        ok: false as const,
        errors: {
          vehicleId: "Choose a vehicle in this organization.",
        } as MaintenanceFieldErrors,
      };
    }

    if (result.value.status === "SCHEDULED") {
      const { dateKey, dayStart, dayEndExclusive } = getAddisDayBounds(
        result.value.maintenanceDate,
      );
      const conflictingTrips = await findConflictingTripsForWindow(tx, {
        organizationId: access.context.organizationId,
        vehicleId: vehicle.id,
        windowStart: dayStart,
        windowEnd: dayEndExclusive,
        useTurnaroundBuffer: false,
      });
      if (conflictingTrips.length > 0) {
        return {
          ok: false as const,
          errors: {
            maintenanceDate: `Cannot schedule maintenance on ${dateKey} for ${vehicle.registrationNumber}: conflicts with ${conflictingTrips.length} trip(s): ${formatConflictingTripSummary(conflictingTrips)}. Resolve or reassign those trips first.`,
          } as MaintenanceFieldErrors,
        };
      }
    }

    await tx.maintenanceRecord.create({
      data: {
        ...result.value,
        organizationId: access.context.organizationId,
      },
    });

    await recalculateVehicleAvailabilityInTx(
      tx,
      access.context.organizationId,
      vehicle.id,
    );

    return { ok: true as const };
  });
  if (!outcome.ok) {
    return { errors: outcome.errors };
  }

  revalidateMaintenance();
  redirect("/transport/maintenance/records?success=created");
}

export async function updateMaintenanceRecord(
  _previousState: MaintenanceActionState,
  formData: FormData,
): Promise<MaintenanceActionState> {
  const access = await resolveMaintenanceAccess();
  if (access.status !== "ready") return actionError(access.status);

  if (!access.context.isSystemAdministrator) {
    const authContext = await getAuthorizationContext();
    if (!authContext?.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE)) {
      return {
        errors: {},
        message: "You are not authorized to update maintenance records.",
      };
    }
  }

  const id = readText(formData, "id");
  if (!isUuid(id)) return { errors: {}, message: "Maintenance record not found." };

  const result = validateMaintenanceRecord(formData);
  if (!result.ok) return { errors: result.errors };
  if (!isUuid(result.value.vehicleId)) {
    return { errors: { vehicleId: "Choose a valid vehicle." } };
  }

  const updateOutcome = await prisma.$transaction(async (tx) => {
    const existingRecord = await tx.maintenanceRecord.findFirst({
      where: {
        id,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      select: { id: true, vehicleId: true },
    });
    if (!existingRecord) {
      return { kind: "not-found" as const };
    }

    await lockVehicleRows(tx, access.context.organizationId, [
      existingRecord.vehicleId,
      result.value.vehicleId,
    ]);

    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: result.value.vehicleId,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      select: { id: true, registrationNumber: true },
    });
    if (!vehicle) {
      return {
        kind: "field-errors" as const,
        errors: {
          vehicleId: "Choose a vehicle in this organization.",
        } as MaintenanceFieldErrors,
      };
    }

    if (result.value.status === "SCHEDULED") {
      const { dateKey, dayStart, dayEndExclusive } = getAddisDayBounds(
        result.value.maintenanceDate,
      );
      const conflictingTrips = await findConflictingTripsForWindow(tx, {
        organizationId: access.context.organizationId,
        vehicleId: vehicle.id,
        windowStart: dayStart,
        windowEnd: dayEndExclusive,
        useTurnaroundBuffer: false,
      });
      if (conflictingTrips.length > 0) {
        return {
          kind: "field-errors" as const,
          errors: {
            maintenanceDate: `Cannot schedule maintenance on ${dateKey} for ${vehicle.registrationNumber}: conflicts with ${conflictingTrips.length} trip(s): ${formatConflictingTripSummary(conflictingTrips)}. Resolve or reassign those trips first.`,
          } as MaintenanceFieldErrors,
        };
      }
    }

    const updated = await tx.maintenanceRecord.updateMany({
      where: {
        id,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      data: result.value,
    });
    if (!updated.count) {
      return { kind: "not-found" as const };
    }

    if (existingRecord.vehicleId !== vehicle.id) {
      await recalculateVehicleAvailabilityInTx(
        tx,
        access.context.organizationId,
        existingRecord.vehicleId,
      );
    }
    await recalculateVehicleAvailabilityInTx(
      tx,
      access.context.organizationId,
      vehicle.id,
    );

    return { kind: "updated" as const };
  });
  if (updateOutcome.kind === "field-errors") {
    return { errors: updateOutcome.errors };
  }
  if (updateOutcome.kind === "not-found") {
    return { errors: {}, message: "Maintenance record not found." };
  }

  revalidateMaintenance();
  revalidatePath(`/transport/maintenance/records/${id}`);
  redirect(`/transport/maintenance/records/${id}?success=updated`);
}

export async function deleteMaintenanceRecord(
  formData: FormData,
): Promise<void> {
  const access = await resolveMaintenanceAccess();
  if (access.status !== "ready") {
    if (access.status === "unauthenticated") redirect("/login");
    redirect("/transport");
  }

  if (!access.context.isSystemAdministrator) {
    const authContext = await getAuthorizationContext();
    if (!authContext?.hasPermission(PERMISSIONS.MAINTENANCE_DELETE)) {
      redirect("/transport/maintenance/records");
    }
  }

  const id = readText(formData, "id");
  if (!isUuid(id)) redirect("/transport/maintenance/records");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.maintenanceRecord.findFirst({
      where: {
        id,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      select: { id: true, vehicleId: true },
    });
    if (!existing) return;

    await lockVehicleRows(tx, access.context.organizationId, [existing.vehicleId]);
    await tx.maintenanceRecord.updateMany({
      where: {
        id,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      data: { deletedAt: new Date() },
    });
    await recalculateVehicleAvailabilityInTx(
      tx,
      access.context.organizationId,
      existing.vehicleId,
    );
  });
  revalidateMaintenance();
  redirect("/transport/maintenance/records?success=deleted");
}

export async function createMaintenanceSchedule(
  _previousState: MaintenanceActionState,
  formData: FormData,
): Promise<MaintenanceActionState> {
  const access = await resolveMaintenanceAccess();
  if (access.status !== "ready") return actionError(access.status);

  if (!access.context.isSystemAdministrator) {
    const authContext = await getAuthorizationContext();
    if (!authContext?.hasPermission(PERMISSIONS.MAINTENANCE_CREATE)) {
      return {
        errors: {},
        message: "You are not authorized to create maintenance schedules.",
      };
    }
  }

  const result = validateMaintenanceSchedule(formData);
  if (!result.ok) return { errors: result.errors };
  if (!isUuid(result.value.vehicleId)) {
    return { errors: { vehicleId: "Choose a valid vehicle." } };
  }

  const created = await prisma.$transaction(async (tx) => {
    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: result.value.vehicleId,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!vehicle) return false;

    await tx.maintenanceSchedule.create({
      data: {
        ...result.value,
        organizationId: access.context.organizationId,
      },
    });
    await recalculateVehicleAvailabilityInTx(
      tx,
      access.context.organizationId,
      vehicle.id,
    );
    return true;
  });
  if (!created) {
    return { errors: { vehicleId: "Choose a vehicle in this organization." } };
  }

  revalidateMaintenance();
  redirect("/transport/maintenance/schedules?success=created");
}

export async function updateMaintenanceSchedule(
  _previousState: MaintenanceActionState,
  formData: FormData,
): Promise<MaintenanceActionState> {
  const access = await resolveMaintenanceAccess();
  if (access.status !== "ready") return actionError(access.status);

  if (!access.context.isSystemAdministrator) {
    const authContext = await getAuthorizationContext();
    if (!authContext?.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE)) {
      return {
        errors: {},
        message: "You are not authorized to update maintenance schedules.",
      };
    }
  }

  const id = readText(formData, "id");
  if (!isUuid(id)) return { errors: {}, message: "Service schedule not found." };

  const result = validateMaintenanceSchedule(formData);
  if (!result.ok) return { errors: result.errors };
  if (!isUuid(result.value.vehicleId)) {
    return { errors: { vehicleId: "Choose a valid vehicle." } };
  }

  const updateCount = await prisma.$transaction(async (tx) => {
    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: result.value.vehicleId,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!vehicle) return -1;

    const updated = await tx.maintenanceSchedule.updateMany({
      where: {
        id,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      data: result.value,
    });
    if (updated.count > 0) {
      await recalculateVehicleAvailabilityInTx(
        tx,
        access.context.organizationId,
        vehicle.id,
      );
    }
    return updated.count;
  });
  if (updateCount === -1) {
    return { errors: { vehicleId: "Choose a vehicle in this organization." } };
  }
  if (!updateCount) return { errors: {}, message: "Service schedule not found." };

  revalidateMaintenance();
  revalidatePath(`/transport/maintenance/schedules/${id}`);
  redirect(`/transport/maintenance/schedules/${id}?success=updated`);
}

export async function deleteMaintenanceSchedule(
  formData: FormData,
): Promise<void> {
  const access = await resolveMaintenanceAccess();
  if (access.status !== "ready") {
    if (access.status === "unauthenticated") redirect("/login");
    redirect("/transport");
  }

  if (!access.context.isSystemAdministrator) {
    const authContext = await getAuthorizationContext();
    if (!authContext?.hasPermission(PERMISSIONS.MAINTENANCE_DELETE)) {
      redirect("/transport/maintenance/schedules");
    }
  }

  const id = readText(formData, "id");
  if (!isUuid(id)) redirect("/transport/maintenance/schedules");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.maintenanceSchedule.findFirst({
      where: {
        id,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      select: { id: true, vehicleId: true },
    });
    if (!existing) return;

    await lockVehicleRows(tx, access.context.organizationId, [existing.vehicleId]);
    await tx.maintenanceSchedule.updateMany({
      where: {
        id,
        organizationId: access.context.organizationId,
        deletedAt: null,
      },
      data: { deletedAt: new Date() },
    });
    await recalculateVehicleAvailabilityInTx(
      tx,
      access.context.organizationId,
      existing.vehicleId,
    );
  });
  revalidateMaintenance();
  redirect("/transport/maintenance/schedules?success=deleted");
}
