"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  requireVehicleContext,
  setVehicleOrganization,
} from "@/lib/vehicles/access";
import { validateVehicleGpsForm } from "@/lib/vehicles/gps-assignment";
import {
  createVehicleWithGps,
  updateVehicleWithGps,
  type CreatedGpsDeviceTokenInfo,
} from "@/lib/vehicles/vehicle-service";
import {
  archiveVehicle,
  VehicleArchivalBlockedError,
} from "@/lib/vehicles/archival-service";
import { validateVehicleForm } from "@/lib/vehicles/validation";
import {
  getAuthorizationContext,
  hasOperationalGpsAuthority,
  requirePermission,
  PERMISSIONS,
} from "@/lib/rbac";

export type VehicleActionState = {
  errors: Record<string, string>;
  message?: string;
  successMessage?: string;
  createdVehicleId?: string;
  createdGpsDevice?: CreatedGpsDeviceTokenInfo;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function selectVehicleOrganization(
  _previousState: VehicleActionState,
  formData: FormData,
): Promise<VehicleActionState> {
  const organizationId = readText(formData, "organizationId");
  if (!UUID_RE.test(organizationId)) {
    return { errors: { organizationId: "Choose an organization." } };
  }

  const result = await setVehicleOrganization(organizationId);
  if (!result.ok) {
    if (result.reason === "unauthenticated") {
      return { errors: {}, message: "Your session expired. Sign in again." };
    }
    if (result.reason === "forbidden") {
      return {
        errors: {},
        message: "You are not authorized to select an organization.",
      };
    }
    return {
      errors: { organizationId: "Choose an active organization." },
    };
  }

  revalidatePath("/transport/vehicles");
  redirect("/transport/vehicles");
}

function revalidateVehicleSurfaces(id?: string) {
  revalidatePath("/transport/vehicles");
  revalidatePath("/transport/tracking");
  if (id) {
    revalidatePath(`/transport/vehicles/${id}`);
    revalidatePath(`/transport/vehicles/${id}/edit`);
  }
  revalidatePath("/transport/maintenance");
  revalidatePath("/transport/maintenance/records");
  revalidatePath("/transport/maintenance/schedules");
  revalidatePath("/transport/maintenance/records/new");
  revalidatePath("/transport/maintenance/schedules/new");
}

export async function createVehicle(
  _previousState: VehicleActionState,
  formData: FormData,
): Promise<VehicleActionState> {
  const context = await requireVehicleContext();
  if (!context.isSystemAdministrator) {
    await requirePermission(PERMISSIONS.VEHICLES_CREATE);
  }
  const authContext = await getAuthorizationContext();
  const canManageGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_MANAGE),
  );

  const vehicleResult = validateVehicleForm(formData);
  const gpsResult = validateVehicleGpsForm(formData, "create");
  if (!vehicleResult.ok || !gpsResult.ok) {
    return {
      errors: {
        ...(vehicleResult.ok ? {} : vehicleResult.errors),
        ...(gpsResult.ok ? {} : gpsResult.errors),
      },
    };
  }

  const outcome = await createVehicleWithGps(
    vehicleResult.value,
    gpsResult.value,
    {
      userId: context.userId,
      actorLabel: authContext?.userName || context.role,
      organizationId: context.organizationId,
      canManageGps,
    },
  );

  if (outcome.kind === "field-errors") {
    return { errors: outcome.errors };
  }
  if (outcome.kind === "error") {
    return { errors: {}, message: outcome.message };
  }

  revalidateVehicleSurfaces(outcome.vehicleId);

  if (outcome.createdGpsDevice) {
    return {
      errors: {},
      successMessage:
        "Vehicle and GPS device registered successfully. Copy the one-time ingestion token below before leaving this page.",
      createdVehicleId: outcome.vehicleId,
      createdGpsDevice: outcome.createdGpsDevice,
    };
  }

  redirect(`/transport/vehicles/${outcome.vehicleId}?success=created`);
}

export async function updateVehicle(
  _previousState: VehicleActionState,
  formData: FormData,
): Promise<VehicleActionState> {
  const context = await requireVehicleContext();
  if (!context.isSystemAdministrator) {
    await requirePermission(PERMISSIONS.VEHICLES_UPDATE);
  }
  const authContext = await getAuthorizationContext();
  const canManageGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_MANAGE),
  );

  const id = readText(formData, "id");
  if (!UUID_RE.test(id)) {
    return { errors: {}, message: "Vehicle not found." };
  }

  const vehicleResult = validateVehicleForm(formData);
  const gpsResult = validateVehicleGpsForm(formData, "edit");
  if (!vehicleResult.ok || !gpsResult.ok) {
    return {
      errors: {
        ...(vehicleResult.ok ? {} : vehicleResult.errors),
        ...(gpsResult.ok ? {} : gpsResult.errors),
      },
    };
  }

  const outcome = await updateVehicleWithGps(
    id,
    vehicleResult.value,
    gpsResult.value,
    {
      userId: context.userId,
      actorLabel: authContext?.userName || context.role,
      organizationId: context.organizationId,
      canManageGps,
    },
  );

  if (outcome.kind === "field-errors") {
    return { errors: outcome.errors };
  }
  if (outcome.kind === "error") {
    return { errors: {}, message: outcome.message };
  }

  revalidateVehicleSurfaces(id);

  if (outcome.createdGpsDevice) {
    return {
      errors: {},
      successMessage:
        "Vehicle updated and new GPS device registered. Copy the one-time ingestion token below before leaving this page.",
      createdVehicleId: outcome.vehicleId,
      createdGpsDevice: outcome.createdGpsDevice,
    };
  }

  const returnFrom = readText(formData, "returnFrom");
  const suffix = returnFrom === "list" ? "&from=list" : "";
  redirect(`/transport/vehicles/${id}?success=updated${suffix}`);
}

export async function archiveVehicleAction(formData: FormData): Promise<void> {
  const id = readText(formData, "vehicleId");
  if (!UUID_RE.test(id)) {
    redirect("/transport/vehicles?error=vehicle-not-found");
  }

  try {
    await archiveVehicle(id);
  } catch (err) {
    if (err instanceof VehicleArchivalBlockedError) {
      redirect(
        `/transport/vehicles/${id}?error=archive-blocked&detail=${encodeURIComponent(err.message)}`,
      );
    }
    const message =
      err instanceof Error ? err.message : "Could not archive vehicle.";
    redirect(
      `/transport/vehicles/${id}?error=archive-failed&detail=${encodeURIComponent(message)}`,
    );
  }

  revalidateVehicleSurfaces(id);
  redirect("/transport/vehicles?success=archived");
}
