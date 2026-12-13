import "server-only";

import type { GPSSourceType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decodeSpecialRequirements } from "@/lib/department-auth";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/driver-trip/types";
import {
  bindGpsDeviceToVehicleInTx,
  registerGpsDeviceInTx,
  unbindGpsDeviceFromVehicleInTx,
  type DeviceActor,
} from "@/lib/gps/device-service";
import { publishVehicleTrackingUpdate } from "@/lib/gps/realtime-hub";
import {
  findActiveOrScheduledTripsForVehicle,
  lockVehicleRows,
} from "@/lib/trips/scheduling-service";
import { validateVehicleTripState } from "@/lib/vehicles/business-logic";
import type { VehicleGpsFormInput } from "@/lib/vehicles/gps-assignment";
import type { VehicleFieldErrors, VehicleInput } from "@/lib/vehicles/validation";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CreatedGpsDeviceTokenInfo = {
  id: string;
  deviceIdentifier: string;
  sourceType: GPSSourceType;
  rawToken: string;
};

export type VehicleMutationOutcome =
  | { kind: "field-errors"; errors: VehicleFieldErrors }
  | { kind: "error"; message: string }
  | {
      kind: "success";
      vehicleId: string;
      gpsChanged: boolean;
      createdGpsDevice?: CreatedGpsDeviceTokenInfo;
    };

export interface VehicleMutationActor {
  userId: string;
  actorLabel: string;
  organizationId: string;
  canManageGps: boolean;
}

async function findDuplicateVehicleInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  registrationNumber: string,
  vin: string | null,
  excludedId?: string,
) {
  const duplicate = await tx.vehicle.findFirst({
    where: {
      organizationId,
      deletedAt: null,
      ...(excludedId ? { id: { not: excludedId } } : {}),
      OR: [
        {
          registrationNumber: {
            equals: registrationNumber,
            mode: "insensitive",
          },
        },
        ...(vin
          ? [{ vin: { equals: vin, mode: "insensitive" as const } }]
          : []),
      ],
    },
    select: { registrationNumber: true, vin: true },
  });
  if (!duplicate) return null;
  if (duplicate.registrationNumber.toUpperCase() === registrationNumber) {
    return {
      field: "registrationNumber",
      message: "A vehicle with this registration number already exists.",
    };
  }
  return {
    field: "vin",
    message: "A vehicle with this VIN already exists.",
  };
}

function mapGpsErrorToOutcome(err: unknown): VehicleMutationOutcome {
  if (err instanceof ValidationError) {
    const msg = err.message;
    if (msg.toLowerCase().includes("identifier")) {
      return { kind: "field-errors", errors: { gpsDeviceIdentifier: msg } };
    }
    if (msg.toLowerCase().includes("sourcetype")) {
      return { kind: "field-errors", errors: { gpsSourceType: msg } };
    }
    if (msg.toLowerCase().includes("active")) {
      return { kind: "field-errors", errors: { gpsStatus: msg, gpsDeviceId: msg } };
    }
    return { kind: "field-errors", errors: { gpsMode: msg } };
  }
  if (err instanceof ConflictError) {
    const msg = err.message;
    if (msg.toLowerCase().includes("identifier")) {
      return { kind: "field-errors", errors: { gpsDeviceIdentifier: msg } };
    }
    return { kind: "field-errors", errors: { gpsDeviceId: msg } };
  }
  if (err instanceof NotFoundError || err instanceof ForbiddenError) {
    return { kind: "field-errors", errors: { gpsDeviceId: err.message } };
  }
  throw err;
}

async function unbindReplacedDeviceInTx(
  tx: Prisma.TransactionClient,
  replaceDeviceId: string | null,
  vehicleId: string,
  actor: DeviceActor,
) {
  if (!replaceDeviceId) return;
  const oldDevice = await tx.gPSDevice.findFirst({
    where: {
      id: replaceDeviceId,
      organizationId: actor.organizationId,
      deletedAt: null,
    },
    select: { id: true, vehicleId: true },
  });
  if (!oldDevice || oldDevice.vehicleId !== vehicleId) {
    throw new NotFoundError(
      "The GPS device selected for replacement is not assigned to this vehicle.",
    );
  }
  await unbindGpsDeviceFromVehicleInTx(
    tx,
    replaceDeviceId,
    "Replaced with another GPS device during vehicle edit",
    actor,
  );
}

async function applyVehicleGpsChangeInTx(
  tx: Prisma.TransactionClient,
  params: {
    vehicleId: string;
    gpsInput: VehicleGpsFormInput;
    actor: DeviceActor;
  },
): Promise<{ gpsChanged: boolean; createdGpsDevice?: CreatedGpsDeviceTokenInfo }> {
  const { vehicleId, gpsInput, actor } = params;

  if (gpsInput.mode === "none" || gpsInput.mode === "keep") {
    return { gpsChanged: false };
  }

  if (gpsInput.mode === "unassign") {
    const target = await tx.gPSDevice.findFirst({
      where: {
        id: gpsInput.targetDeviceId,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
      select: { id: true, vehicleId: true },
    });
    if (!target || target.vehicleId !== vehicleId) {
      throw new NotFoundError(
        "The selected GPS device is not currently assigned to this vehicle.",
      );
    }

    await unbindGpsDeviceFromVehicleInTx(
      tx,
      gpsInput.targetDeviceId,
      gpsInput.reason,
      actor,
    );
    return { gpsChanged: true };
  }

  if (gpsInput.mode === "assign_existing") {
    await unbindReplacedDeviceInTx(
      tx,
      gpsInput.replaceDeviceId,
      vehicleId,
      actor,
    );

    await bindGpsDeviceToVehicleInTx(
      tx,
      gpsInput.gpsDeviceId,
      vehicleId,
      { setPrimary: gpsInput.setPrimary },
      actor,
    );
    return { gpsChanged: true };
  }

  if (gpsInput.mode === "register_new") {
    await unbindReplacedDeviceInTx(
      tx,
      gpsInput.replaceDeviceId,
      vehicleId,
      actor,
    );

    const registered = await registerGpsDeviceInTx(
      tx,
      {
        deviceIdentifier: gpsInput.deviceIdentifier,
        deviceModel: gpsInput.deviceModel,
        sourceType: gpsInput.sourceType,
        vehicleId,
        status: gpsInput.status,
        isPrimary: gpsInput.isPrimary,
        priority: gpsInput.priority,
        autoFailoverEnabled: true,
        recoveryPolicy: gpsInput.recoveryPolicy,
        staleThresholdSeconds: gpsInput.staleThresholdSeconds,
        notes: gpsInput.notes,
      },
      actor,
    );

    return {
      gpsChanged: true,
      createdGpsDevice: {
        id: registered.device.id,
        deviceIdentifier: registered.device.deviceIdentifier,
        sourceType: registered.device.sourceType,
        rawToken: registered.rawToken,
      },
    };
  }

  return { gpsChanged: false };
}

/**
 * Atomically creates a vehicle and optionally assigns or registers a GPS device
 * within the same database transaction.
 */
export async function createVehicleWithGps(
  vehicleInput: VehicleInput,
  gpsInput: VehicleGpsFormInput,
  actor: VehicleMutationActor,
): Promise<VehicleMutationOutcome> {
  if (gpsInput.mode !== "none" && !actor.canManageGps) {
    return {
      kind: "field-errors",
      errors: {
        gpsMode: "You do not have permission to assign or register GPS devices.",
      },
    };
  }

  const tripErrors = validateVehicleTripState(
    vehicleInput.status,
    vehicleInput.availability,
    0,
  );
  if (Object.keys(tripErrors).length > 0) {
    return { kind: "field-errors", errors: tripErrors };
  }

  const deviceActor: DeviceActor = {
    userId: actor.userId,
    actorLabel: actor.actorLabel,
    organizationId: actor.organizationId,
  };

  let txResult: VehicleMutationOutcome;
  try {
    txResult = await prisma.$transaction(async (tx) => {
      const duplicate = await findDuplicateVehicleInTx(
        tx,
        actor.organizationId,
        vehicleInput.registrationNumber,
        vehicleInput.vin,
      );
      if (duplicate) {
        return {
          kind: "field-errors",
          errors: { [duplicate.field]: duplicate.message },
        };
      }

      const vehicle = await tx.vehicle.create({
        data: {
          ...vehicleInput,
          organizationId: actor.organizationId,
        },
        select: { id: true },
      });

      const gpsOutcome = await applyVehicleGpsChangeInTx(tx, {
        vehicleId: vehicle.id,
        gpsInput,
        actor: deviceActor,
      });

      return {
        kind: "success",
        vehicleId: vehicle.id,
        gpsChanged: gpsOutcome.gpsChanged,
        createdGpsDevice: gpsOutcome.createdGpsDevice,
      };
    });
  } catch (err) {
    return mapGpsErrorToOutcome(err);
  }

  if (txResult.kind === "success" && txResult.gpsChanged) {
    await publishVehicleTrackingUpdate({
      organizationId: actor.organizationId,
      vehicleId: txResult.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return txResult;
}

/**
 * Atomically updates vehicle details and applies any requested GPS device
 * assignment, replacement, registration, or unassignment.
 */
export async function updateVehicleWithGps(
  vehicleId: string,
  vehicleInput: VehicleInput,
  gpsInput: VehicleGpsFormInput,
  actor: VehicleMutationActor,
): Promise<VehicleMutationOutcome> {
  if (!UUID_RE.test(vehicleId)) {
    return { kind: "error", message: "Vehicle not found." };
  }

  if (gpsInput.mode !== "keep" && !actor.canManageGps) {
    return {
      kind: "field-errors",
      errors: {
        gpsMode: "You do not have permission to modify GPS device assignments.",
      },
    };
  }

  const deviceActor: DeviceActor = {
    userId: actor.userId,
    actorLabel: actor.actorLabel,
    organizationId: actor.organizationId,
  };

  let txResult: VehicleMutationOutcome;
  try {
    txResult = await prisma.$transaction(async (tx) => {
      await lockVehicleRows(tx, actor.organizationId, [vehicleId]);

      const vehicle = await tx.vehicle.findFirst({
        where: { id: vehicleId, organizationId: actor.organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!vehicle) {
        return { kind: "error", message: "Vehicle not found." };
      }

      const duplicate = await findDuplicateVehicleInTx(
        tx,
        actor.organizationId,
        vehicleInput.registrationNumber,
        vehicleInput.vin,
        vehicleId,
      );
      if (duplicate) {
        return {
          kind: "field-errors",
          errors: { [duplicate.field]: duplicate.message },
        };
      }

      const activeTrips = await findActiveOrScheduledTripsForVehicle(
        tx,
        actor.organizationId,
        vehicleId,
      );
      const tripErrors = validateVehicleTripState(
        vehicleInput.status,
        vehicleInput.availability,
        activeTrips.length,
      );

      if (vehicleInput.seatingCapacity !== null) {
        const capacityConflict = activeTrips.find((t) => {
          const meta = decodeSpecialRequirements(
            t.transportationRequest.specialRequirements,
          );
          return (
            meta.vehiclePreference !== "PICKUP_CARGO" &&
            t.transportationRequest.passengerCount > vehicleInput.seatingCapacity!
          );
        });
        if (capacityConflict) {
          tripErrors.seatingCapacity = `Cannot lower seating capacity below ${capacityConflict.transportationRequest.passengerCount} while assigned to "${capacityConflict.transportationRequest.purpose}" (${capacityConflict.status}).`;
        }
      }

      if (Object.keys(tripErrors).length > 0) {
        return { kind: "field-errors", errors: tripErrors };
      }

      const updated = await tx.vehicle.updateMany({
        where: { id: vehicleId, organizationId: actor.organizationId, deletedAt: null },
        data: vehicleInput,
      });
      if (!updated.count) {
        return { kind: "error", message: "Vehicle not found." };
      }

      const gpsOutcome = await applyVehicleGpsChangeInTx(tx, {
        vehicleId,
        gpsInput,
        actor: deviceActor,
      });

      return {
        kind: "success",
        vehicleId,
        gpsChanged: gpsOutcome.gpsChanged,
        createdGpsDevice: gpsOutcome.createdGpsDevice,
      };
    });
  } catch (err) {
    return mapGpsErrorToOutcome(err);
  }

  if (txResult.kind === "success" && txResult.gpsChanged) {
    await publishVehicleTrackingUpdate({
      organizationId: actor.organizationId,
      vehicleId: txResult.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return txResult;
}
