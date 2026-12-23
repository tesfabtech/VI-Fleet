import "server-only";

import { Prisma, type FuelType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NotFoundError, ValidationError } from "@/lib/driver-trip/types";
import {
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";

export interface FuelActor {
  userId: string;
  actorLabel: string;
}

interface EstimateFuelInput {
  vehicleId: string;
  distanceKm: number | string;
  fuelType?: string; // PETROL or DIESEL - if not provided, uses vehicle's fuel type
  consumptionKmPerLiter?: number | string; // override consumption rate
}

interface EstimateFuelResult {
  estimatedLiters: Prisma.Decimal;
  estimatedTotalCost: Prisma.Decimal | null;
  consumptionKmPerLiter: Prisma.Decimal;
  distanceKm: Prisma.Decimal;
  fuelType: string;
  source: "vehicle_expected" | "manual_override" | "manufacturer_reference";
  pricePerLiter: Prisma.Decimal | null;
  priceSource: string | null;
}

/**
 * Estimate fuel consumption for a trip or daily operation.
 * Uses the vehicle's expected consumption baseline (km per liter) as the default,
 * with optional manual override.
 * Falls back to manufacturer reference values if the vehicle has no expected consumption.
 */
export async function estimateFuelConsumption(
  organizationId: string,
  actor: FuelActor,
  input: EstimateFuelInput,
): Promise<EstimateFuelResult> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_REQUEST_CREATE, {
    organizationId,
  });

  const distanceKm = new Prisma.Decimal(input.distanceKm);
  if (distanceKm.lessThanOrEqualTo(0)) {
    throw new ValidationError("Distance must be greater than zero.");
  }

  // Validate vehicle exists and belongs to organization
  const vehicle = await prisma.vehicle.findFirst({
    where: {
      id: input.vehicleId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      fuelType: true,
      powertrainType: true,
      expectedFuelConsumptionKmPerLiter: true,
      tankCapacityLiters: true,
    },
  });

  if (!vehicle) {
    throw new NotFoundError("Vehicle not found or does not belong to your organization.");
  }

  // Determine fuel type
  const requestedFuelType = (input.fuelType || vehicle.fuelType || "PETROL").toUpperCase();
  if (requestedFuelType !== "PETROL" && requestedFuelType !== "DIESEL") {
    throw new ValidationError("Invalid fuel type. Must be PETROL or DIESEL.");
  }

  // Electric vehicles don't use liquid fuel
  if (vehicle.powertrainType === "ELECTRIC") {
    throw new ValidationError(
      "Electric vehicles do not use liquid fuel. Use electricity consumption estimation instead.",
    );
  }

  // Determine consumption rate
  let consumptionKmPerLiter: Prisma.Decimal;
  let source: "vehicle_expected" | "manual_override" | "manufacturer_reference";

  if (input.consumptionKmPerLiter !== null && input.consumptionKmPerLiter !== undefined) {
    consumptionKmPerLiter = new Prisma.Decimal(input.consumptionKmPerLiter);
    source = "manual_override";
  } else if (vehicle.expectedFuelConsumptionKmPerLiter) {
    consumptionKmPerLiter = vehicle.expectedFuelConsumptionKmPerLiter;
    source = "vehicle_expected";
  } else {
    throw new ValidationError(
      "No configured consumption rate is available for this vehicle.",
    );
  }

  if (consumptionKmPerLiter.lessThanOrEqualTo(0)) {
    throw new ValidationError("Consumption rate must be greater than zero.");
  }

  // Calculate estimated liters: distance / consumption (km per liter)
  const estimatedLiters = distanceKm.dividedBy(consumptionKmPerLiter);

  // Get current fuel price for cost estimation
  let pricePerLiter: Prisma.Decimal | null = null;
  let priceSource: string | null = null;

  const currentPrice = await prisma.fuelPrice.findFirst({
    where: {
      organizationId,
      fuelType: requestedFuelType as FuelType,
      isCurrent: true,
    },
    select: { pricePerLiter: true, source: true },
  });

  if (currentPrice) {
    pricePerLiter = currentPrice.pricePerLiter;
    priceSource = currentPrice.source;
  }

  const estimatedTotalCost =
    pricePerLiter !== null ? estimatedLiters.times(pricePerLiter) : null;

  return {
    estimatedLiters,
    estimatedTotalCost,
    consumptionKmPerLiter,
    distanceKm,
    fuelType: requestedFuelType,
    source,
    pricePerLiter,
    priceSource,
  };
}

/**
 * Get manufacturer reference fuel consumption (km per liter) based on vehicle type.
 * These are fallback values when the vehicle has no expected consumption configured.
 */
export function getManufacturerReferenceConsumption(
  powertrainType: string | null,
  fuelType: string,
): Prisma.Decimal {
  // Reference values in km per liter for conventional vehicles
  const referenceValues: Record<string, Record<string, number>> = {
    PETROL: {
      PETROL: 12.0,
      DIESEL: 14.0,
    },
    DIESEL: {
      PETROL: 10.0,
      DIESEL: 16.0,
    },
    HYBRID: {
      PETROL: 18.0,
      DIESEL: 20.0,
    },
    PLUGIN_HYBRID: {
      PETROL: 22.0,
      DIESEL: 24.0,
    },
    ELECTRIC: {
      PETROL: 0,
      DIESEL: 0,
    },
  };

  const pt = powertrainType || "PETROL";
  const byFuel = referenceValues[pt];
  if (!byFuel) {
    return new Prisma.Decimal(10.0);
  }

  const value = byFuel[fuelType];
  if (value === undefined) {
    return new Prisma.Decimal(10.0);
  }

  return new Prisma.Decimal(value);
}

/**
 * Get fuel price for cost estimation without requiring full permission context.
 * Used internally by estimation.
 */
export async function getFuelPriceForEstimation(
  organizationId: string,
  fuelType: string,
): Promise<{ pricePerLiter: Prisma.Decimal; source: string } | null> {
  const type = fuelType.toUpperCase();
  if (type !== "PETROL" && type !== "DIESEL") {
    return null;
  }

  const price = await prisma.fuelPrice.findFirst({
    where: {
      organizationId,
      fuelType: type as FuelType,
      isCurrent: true,
    },
    select: { pricePerLiter: true, source: true },
  });

  return price ?? null;
}
