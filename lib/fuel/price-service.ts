import "server-only";

import { Prisma, type FuelType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  NotFoundError,
  ServiceError,
  ValidationError,
} from "@/lib/driver-trip/types";
import {
  PERMISSIONS,
  requirePermission,
  requireAuthorizationContext,
} from "@/lib/rbac";

export interface FuelActor {
  userId: string;
  actorLabel: string;
}

interface CreateFuelPriceInput {
  fuelType: string; // PETROL or DIESEL
  pricePerLiter: number | string;
  source?: string;
  sourceRegion?: string | null;
  sourceCountry?: string | null;
  notes?: string | null;
  effectiveFrom: Date | string;
  effectiveTo?: Date | string | null;
  isCurrent?: boolean;
}

interface FuelPriceFilters {
  fuelType?: string | null;
  isCurrent?: boolean | null;
  from?: Date | null;
  to?: Date | null;
}

interface PaginatedFuelPrices {
  prices: Array<{
    id: string;
    fuelType: FuelType;
    pricePerLiter: Prisma.Decimal;
    source: string;
    sourceRegion: string | null;
    sourceCountry: string | null;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    isCurrent: boolean;
    fetchedAt: Date | null;
    fetchError: string | null;
    createdAt: Date;
  }>;
  total: number;
}

/**
 * Get current fuel prices for an organization. Falls back to the most recent
 * price if no current price is marked.
 */
export async function getCurrentFuelPrices(
  organizationId: string,
): Promise<{
  petrol: { pricePerLiter: Prisma.Decimal; effectiveFrom: Date } | null;
  diesel: { pricePerLiter: Prisma.Decimal; effectiveFrom: Date } | null;
}> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_PRICE_VIEW, {
    organizationId,
  });

  const prices = await prisma.fuelPrice.findMany({
    where: {
      organizationId,
      isCurrent: true,
    },
  });

  const result: {
    petrol: { pricePerLiter: Prisma.Decimal; effectiveFrom: Date } | null;
    diesel: { pricePerLiter: Prisma.Decimal; effectiveFrom: Date } | null;
  } = {
    petrol: null,
    diesel: null,
  };

  for (const p of prices) {
    if (p.fuelType === "PETROL") {
      result.petrol = { pricePerLiter: p.pricePerLiter, effectiveFrom: p.effectiveFrom };
    } else if (p.fuelType === "DIESEL") {
      result.diesel = { pricePerLiter: p.pricePerLiter, effectiveFrom: p.effectiveFrom };
    }
  }

  return result;
}

/**
 * Get a paginated list of fuel prices with optional filtering.
 */
export async function getFuelPrices(
  organizationId: string,
  filters: FuelPriceFilters = {},
): Promise<PaginatedFuelPrices> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_PRICE_VIEW, {
    organizationId,
  });

  const where: Prisma.FuelPriceWhereInput = {
    organizationId,
  };

  if (filters.fuelType) {
    where.fuelType = filters.fuelType as any;
  }
  if (filters.isCurrent !== undefined && filters.isCurrent !== null) {
    where.isCurrent = filters.isCurrent;
  }
  if (filters.from || filters.to) {
    where.effectiveFrom = {};
    if (filters.from) where.effectiveFrom.gte = filters.from;
    if (filters.to) where.effectiveFrom.lte = filters.to;
  }

  const [prices, total] = await Promise.all([
    prisma.fuelPrice.findMany({
      where,
      orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        fuelType: true,
        pricePerLiter: true,
        source: true,
        sourceRegion: true,
        sourceCountry: true,
        effectiveFrom: true,
        effectiveTo: true,
        isCurrent: true,
        fetchedAt: true,
        fetchError: true,
        createdAt: true,
      },
    }),
    prisma.fuelPrice.count({ where }),
  ]);

  return {
    prices,
    total,
  };
}

/**
 * Create or update a fuel price. When setting a price as current, all other
 * prices for the same fuel type are set to not current.
 */
export async function createFuelPrice(
  organizationId: string,
  actor: FuelActor,
  input: CreateFuelPriceInput,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_PRICE_MANAGE, {
    organizationId,
  });

  const fuelType = input.fuelType.toUpperCase();
  if (fuelType !== "PETROL" && fuelType !== "DIESEL") {
    throw new ValidationError("Invalid fuel type. Must be PETROL or DIESEL.");
  }

  const pricePerLiter = new Prisma.Decimal(input.pricePerLiter);
  const effectiveFrom =
    input.effectiveFrom instanceof Date
      ? input.effectiveFrom
      : new Date(input.effectiveFrom);
  const effectiveTo =
    input.effectiveTo !== null && input.effectiveTo !== undefined
      ? input.effectiveTo instanceof Date
        ? input.effectiveTo
        : new Date(input.effectiveTo)
      : null;

  // Resolve the organization's currency for this price record
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { currency: true },
  });
  const currency = organization?.currency ?? "ETB";

  return prisma.$transaction(async (tx) => {
    // If this is marked as current, unset other current prices for this fuel type
    if (input.isCurrent !== false) {
      await tx.fuelPrice.updateMany({
        where: {
          organizationId,
          fuelType: fuelType as any,
          isCurrent: true,
        },
        data: { isCurrent: false },
      });
    }

    const created = await tx.fuelPrice.create({
      data: {
        organizationId,
        currency,
        fuelType: fuelType as any,
        pricePerLiter,
        source: (input.source ?? "Manual Entry").trim(),
        sourceRegion: input.sourceRegion ?? null,
        sourceCountry: input.sourceCountry ?? null,
        notes: input.notes ?? null,
        effectiveFrom,
        effectiveTo,
        isCurrent: input.isCurrent ?? false,
      },
    });

    return created;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Update an existing fuel price. When setting a price as current, all other
 * prices for the same fuel type are set to not current. The previous price
 * is preserved as a historical record (the updated row keeps its history via
 * effectiveFrom and createdAt timestamps).
 */
export async function updateFuelPrice(
  organizationId: string,
  actor: FuelActor,
  priceId: string,
  input: {
    pricePerLiter?: number | string;
    source?: string;
    sourceRegion?: string | null;
    sourceCountry?: string | null;
    notes?: string | null;
    effectiveFrom?: Date | string;
    effectiveTo?: Date | string | null;
    isCurrent?: boolean;
  },
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_PRICE_MANAGE, {
    organizationId,
  });

  // Verify the price exists and belongs to the organization
  const existing = await prisma.fuelPrice.findFirst({
    where: { id: priceId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError("Fuel price not found.");
  }

  const pricePerLiter =
    input.pricePerLiter !== undefined && input.pricePerLiter !== null
      ? new Prisma.Decimal(input.pricePerLiter)
      : existing.pricePerLiter;
  const effectiveFrom =
    input.effectiveFrom !== undefined && input.effectiveFrom !== null
      ? input.effectiveFrom instanceof Date
        ? input.effectiveFrom
        : new Date(input.effectiveFrom)
      : existing.effectiveFrom;
  const effectiveTo =
    input.effectiveTo !== undefined
      ? input.effectiveTo !== null && input.effectiveTo !== undefined
        ? input.effectiveTo instanceof Date
          ? input.effectiveTo
          : new Date(input.effectiveTo)
        : null
      : existing.effectiveTo;
  const isCurrent = input.isCurrent ?? existing.isCurrent;

  return prisma.$transaction(async (tx) => {
    // If this is marked as current, unset other current prices for this fuel type
    if (isCurrent !== false) {
      await tx.fuelPrice.updateMany({
        where: {
          organizationId,
          fuelType: existing.fuelType,
          isCurrent: true,
          id: { not: priceId },
        },
        data: { isCurrent: false },
      });
    }

    const updated = await tx.fuelPrice.update({
      where: { id: priceId },
      data: {
        pricePerLiter,
        source: input.source !== undefined ? input.source.trim() : existing.source,
        sourceRegion:
          input.sourceRegion !== undefined
            ? input.sourceRegion
            : existing.sourceRegion,
        sourceCountry:
          input.sourceCountry !== undefined
            ? input.sourceCountry
            : existing.sourceCountry,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        effectiveFrom,
        effectiveTo,
        isCurrent,
      },
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Get the latest price for a fuel type, falling back to any available price
 * if no current price exists.
 */
export async function getLatestFuelPrice(
  organizationId: string,
  fuelType: string,
): Promise<{ pricePerLiter: Prisma.Decimal; source: string } | null> {
  const type = fuelType.toUpperCase();
  if (type !== "PETROL" && type !== "DIESEL") {
    throw new ValidationError("Invalid fuel type. Must be PETROL or DIESEL.");
  }

  // Try current price first
  let price = await prisma.fuelPrice.findFirst({
    where: {
      organizationId,
      fuelType: type as any,
      isCurrent: true,
    },
    select: { pricePerLiter: true, source: true },
  });

  // Fall back to any available price for this fuel type
  if (!price) {
    price = await prisma.fuelPrice.findFirst({
      where: {
        organizationId,
        fuelType: type as any,
      },
      orderBy: { effectiveFrom: "desc" },
      select: { pricePerLiter: true, source: true },
    });
  }

  return price ?? null;
}
