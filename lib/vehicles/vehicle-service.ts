import "server-only";

import type { GPSSourceType } from "@prisma/client";
import { Prisma } from "@prisma/client";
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
import { SERVICE_INTERVAL_KM } from "@/lib/maintenance/business-logic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseDecimal(value: string | null): Prisma.Decimal | null {
  if (!value) return null;
  return new Prisma.Decimal(value);
}

/**
 * Calculates mileage tracking fields for initial vehicle registration.
 * Sets up the first service cycle with current odometer as baseline.
 */
function calculateMileageTracking(
  currentOdometer: string | null,
  serviceMileage: string | null,
  existingLastServiceOdometer?: string | null,
): {
  lastServiceOdometer: Prisma.Decimal | null;
  nextServiceOdometer: Prisma.Decimal | null;
  remainingMileage: Prisma.Decimal | null;
  remainingMileagePercentage: Prisma.Decimal | null;
} {
  const current = currentOdometer ? new Prisma.Decimal(currentOdometer) : null;
  const service = serviceMileage ? new Prisma.Decimal(serviceMileage) : null;

  if (!current || !service) {
    return {
      lastServiceOdometer: null,
      nextServiceOdometer: null,
      remainingMileage: null,
      remainingMileagePercentage: null,
    };
  }

  // Use existing last service odometer if provided (update case), otherwise
  // use current odometer as the initial service baseline (create case).
  const lastServiceOdometer = existingLastServiceOdometer
    ? new Prisma.Decimal(existingLastServiceOdometer)
    : current;

  // Next service = last service + service mileage interval
  const nextServiceOdometer = lastServiceOdometer.add(service);

  // Remaining = next service - current odometer
  const remainingMileage = nextServiceOdometer.sub(current);

  // Remaining percentage = (remaining / service mileage) * 100
  const remainingMileagePercentage = remainingMileage
    .div(service)
    .mul(new Prisma.Decimal(100));

  return {
    lastServiceOdometer,
    nextServiceOdometer,
    remainingMileage,
    remainingMileagePercentage,
  };
}

/**
 * AUTHORITATIVE: Recalculates ONLY remaining mileage fields when current odometer changes.
 * Preserves the existing service cycle (lastServiceOdometer, nextServiceOdometer, serviceMileage).
 * 
 * This is used for ordinary odometer updates (manual edits, trip completions).
 * DO NOT use this when resetting the service cycle after preventive maintenance verification.
 * 
 * @param currentOdometer - New current odometer reading
 * @param existingNextServiceOdometer - Existing next service odometer (from current cycle)
 * @param existingServiceMileage - Existing service mileage interval
 * @returns Only remainingMileage and remainingMileagePercentage (other fields unchanged)
 */
export function recalculateRemainingMileage(
  currentOdometer: Prisma.Decimal | number | string,
  existingNextServiceOdometer: Prisma.Decimal | number | string,
  existingServiceMileage: Prisma.Decimal | number | string,
): {
  remainingMileage: Prisma.Decimal;
  remainingMileagePercentage: Prisma.Decimal;
} {
  const current = new Prisma.Decimal(currentOdometer.toString());
  const nextService = new Prisma.Decimal(existingNextServiceOdometer.toString());
  const service = new Prisma.Decimal(existingServiceMileage.toString());

  // Remaining = next service - current odometer
  const remainingMileage = nextService.sub(current);

  // Remaining percentage = (remaining / service mileage) * 100
  const remainingMileagePercentage = remainingMileage
    .div(service)
    .mul(new Prisma.Decimal(100));

  return {
    remainingMileage,
    remainingMileagePercentage,
  };
}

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

      const mileageTracking = calculateMileageTracking(
        vehicleInput.currentOdometer,
        vehicleInput.serviceMileage ?? SERVICE_INTERVAL_KM.toString(),
      );

      const vehicle = await tx.vehicle.create({
        data: {
          ...vehicleInput,
          organizationId: actor.organizationId,
          ...mileageTracking,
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

      const existing = await tx.vehicle.findFirst({
        where: { id: vehicleId, organizationId: actor.organizationId, deletedAt: null },
        select: {
          id: true,
          currentOdometer: true,
          lastServiceOdometer: true,
          serviceMileage: true,
          nextServiceOdometer: true,
          remainingMileage: true,
          remainingMileagePercentage: true,
        },
      });
      if (!existing) {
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

      // Odometer rollback validation: new reading must not be lower than existing
      if (vehicleInput.currentOdometer !== null && existing.currentOdometer !== null) {
        const newOdometer = new Prisma.Decimal(vehicleInput.currentOdometer);
        const currentOdometer = existing.currentOdometer;
        if (newOdometer.lessThan(currentOdometer)) {
          tripErrors.currentOdometer = `Odometer cannot be rolled back below the current reading of ${currentOdometer.toString()} km.`;
        }
      }

      if (Object.keys(tripErrors).length > 0) {
        return { kind: "field-errors", errors: tripErrors };
      }

      // Recalculate mileage tracking when odometer or service mileage changes
      const effectiveServiceMileage =
        vehicleInput.serviceMileage ??
        existing.serviceMileage?.toString() ??
        SERVICE_INTERVAL_KM.toString();

      let mileageUpdate: Partial<{
        serviceMileage: string;
        lastServiceOdometer: Prisma.Decimal;
        nextServiceOdometer: Prisma.Decimal;
        remainingMileage: Prisma.Decimal;
        remainingMileagePercentage: Prisma.Decimal;
      }> = {};

      // Determine if we need full recalculation (serviceMileage changed) or just remaining mileage
      const serviceMileageChanged =
        vehicleInput.serviceMileage !== null &&
        vehicleInput.serviceMileage !== existing.serviceMileage?.toString();

      if (serviceMileageChanged) {
        // Full recalculation: service mileage changed, need to recalculate entire service cycle
        const fullTracking = calculateMileageTracking(
          vehicleInput.currentOdometer ?? existing.currentOdometer?.toString() ?? null,
          effectiveServiceMileage,
          existing.lastServiceOdometer?.toString() ?? null,
        );
        mileageUpdate = {
          serviceMileage: effectiveServiceMileage,
          lastServiceOdometer: fullTracking.lastServiceOdometer ?? undefined,
          nextServiceOdometer: fullTracking.nextServiceOdometer ?? undefined,
          remainingMileage: fullTracking.remainingMileage ?? undefined,
          remainingMileagePercentage: fullTracking.remainingMileagePercentage ?? undefined,
        };
      } else if (
        vehicleInput.currentOdometer !== null &&
        existing.nextServiceOdometer !== null &&
        existing.serviceMileage !== null
      ) {
        // Partial recalculation: only current odometer changed, preserve service cycle
        const newOdometer = new Prisma.Decimal(vehicleInput.currentOdometer);
        const recalculated = recalculateRemainingMileage(
          newOdometer,
          existing.nextServiceOdometer,
          existing.serviceMileage,
        );
        mileageUpdate = {
          serviceMileage: effectiveServiceMileage,
          remainingMileage: recalculated.remainingMileage,
          remainingMileagePercentage: recalculated.remainingMileagePercentage,
        };
      } else {
        // No odometer or service mileage provided, just preserve existing serviceMileage
        mileageUpdate = {
          serviceMileage: effectiveServiceMileage,
        };
      }

      const updated = await tx.vehicle.updateMany({
        where: { id: vehicleId, organizationId: actor.organizationId, deletedAt: null },
        data: {
          ...vehicleInput,
          ...mileageUpdate,
        },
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
