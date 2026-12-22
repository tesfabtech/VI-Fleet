import "server-only";

import { Prisma, type FuelRequestStatus, type FuelRequestType, type FuelType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/driver-trip/types";
import {
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";
import { decodeSpecialRequirements } from "@/lib/department-auth";

export interface FuelActor {
  userId: string;
  actorLabel: string;
}

interface CreateFuelRequestInput {
  vehicleId: string;
  driverId?: string | null;
  tripId?: string | null;
  requestType: FuelRequestType;
  fuelType: string;
  estimatedLiters: number | string;
  estimatedUnitPrice?: number | string | null;
  estimatedTotalCost?: number | string | null;
  currentOdometer?: number | string | null;
  distanceKm?: number | string | null;
  consumptionRate?: number | string | null;
  consumptionRateSource?: string | null;
  calculationSnapshot?: Prisma.InputJsonValue | null;
  purpose: string;
  requestedDate: Date | string;
  idempotencyKey?: string | null;
}

interface FuelRequestFilters {
  vehicleId?: string | null;
  vehicleRegistration?: string | null;
  driverId?: string | null;
  tripId?: string | null;
  status?: FuelRequestStatus | null;
  requestType?: FuelRequestType | null;
  fuelType?: string | null;
  requestedById?: string | null;
  from?: Date | null;
  to?: Date | null;
  search?: string | null;
  completionStatus?: "AWAITING_COMPLETION" | "COMPLETED" | null;
  statusFilter?: "PENDING" | "APPROVED" | "PURCHASED" | "FULFILLED" | "REJECTED" | "RETURNED" | null;
  verificationStatus?: "PENDING" | "VERIFIED" | "RETURNED" | null;
  purchasedCompletedOnly?: boolean;
  purchasedOnly?: boolean;
}

interface PaginatedFuelRequests {
  fuelRequests: Array<{
    id: string;
    vehicleId: string;
    vehicleRegistration: string | null;
    vehicleMake: string | null;
    vehicleModel: string | null;
    driverId: string | null;
    driverName: string | null;
    tripId: string | null;
    tripReference: string | null;
    tripRoute: string | null;
    requestType: FuelRequestType;
    fuelType: string;
    estimatedLiters: Prisma.Decimal;
    estimatedUnitPrice: Prisma.Decimal | null;
    estimatedTotalCost: Prisma.Decimal;
    purpose: string;
    requestedDate: Date;
    status: FuelRequestStatus;
    purchaseActionAt: Date | null;
    approvedById: string | null;
    approvedAt: Date | null;
    rejectionReason: string | null;
    requestedById: string;
    requestedByName: string | null;
    idempotencyKey: string | null;
    createdAt: Date;
    updatedAt: Date;
    hasPurchaseReport: boolean;
    purchaseReportId: string | null;
    purchaseReportStatus: string | null;
    purchaseReportVerificationStatus: string | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface ApproveFuelRequestInput {
  requestId: string;
  rejectionReason?: string | null;
}

interface RejectFuelRequestInput {
  requestId: string;
  reason: string;
}

/**
 * Lock a fuel request row for update to prevent concurrent modifications.
 */
async function lockFuelRequestRow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  requestId: string,
) {
  await tx.$executeRawUnsafe(
    `SELECT id FROM fuel_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
    requestId,
    organizationId,
  );
}

/**
 * Create a new fuel request. Supports trip-based and daily-operation requests.
 * Includes idempotency support via idempotencyKey.
 */
export async function createFuelRequest(
  organizationId: string,
  actor: FuelActor,
  input: CreateFuelRequestInput,
) {
  const context = await requireAuthorizationContext();
  const authorizedDriver =
    context.legacyRole === "DRIVER" &&
    context.hasPermission(PERMISSIONS.TRIPS_EXECUTE, { organizationId });
  if (!authorizedDriver) {
    context.requirePermission(PERMISSIONS.FUEL_REQUEST_CREATE, {
      organizationId,
    });
  }

  // Resolve the driver profile when the actor is a driver, for assignment validation.
  let driverProfileId: string | null = null;
  if (context.legacyRole === "DRIVER") {
    const driver = await prisma.driver.findFirst({
      where: {
        userId: context.userId,
        organizationId,
        deletedAt: null,
        status: "ACTIVE",
      },
      select: { id: true },
    });
    driverProfileId = driver?.id ?? null;
  }

  return prisma.$transaction(async (tx) => {
    if (input.requestType === "TRIP_BASED" && !input.tripId) {
      throw new ValidationError("A trip is required for trip-based fuel requests.");
    }
    if (input.requestType === "DAILY_OPERATION" && input.tripId) {
      throw new ValidationError("Daily operation requests cannot be linked to a trip.");
    }

    // Idempotency check
    if (input.idempotencyKey) {
      const existing = await tx.fuelRequest.findFirst({
        where: {
          organizationId,
          idempotencyKey: input.idempotencyKey,
          deletedAt: null,
        },
        select: { id: true, status: true, createdAt: true },
      });
      if (existing) {
        return { request: existing, deduplicated: true };
      }
    }

    // Validate vehicle exists and belongs to organization
    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: input.vehicleId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        registrationNumber: true,
        fuelType: true,
        powertrainType: true,
        seatingCapacity: true,
        tankCapacityLiters: true,
        currentOdometer: true,
        expectedFuelConsumptionKmPerLiter: true,
        expectedElectricityKwhPer100Km: true,
      },
    });

    if (!vehicle) {
      throw new NotFoundError(
        "Vehicle not found or does not belong to your organization.",
      );
    }

    // Drivers may only create daily-operation requests for vehicles assigned to them.
    if (
      input.requestType === "DAILY_OPERATION" &&
      driverProfileId
    ) {
      const assignedVehicle = await tx.vehicle.findFirst({
        where: {
          id: input.vehicleId,
          organizationId,
          deletedAt: null,
          preferredDrivers: {
            some: {
              id: driverProfileId,
              deletedAt: null,
              status: "ACTIVE",
            },
          },
        },
        select: { id: true },
      });
      if (!assignedVehicle) {
        throw new ValidationError(
          "You can only request fuel for vehicles assigned to you.",
        );
      }
    }

    const requestedFuelType = input.fuelType.toUpperCase();
    if (!["PETROL", "DIESEL", "ELECTRICITY"].includes(requestedFuelType)) {
      throw new ValidationError("Invalid fuel or energy type.");
    }

    const powertrain = vehicle.powertrainType?.toUpperCase();
    const compatibleFuelType =
      powertrain === "ELECTRIC"
        ? "ELECTRICITY"
        : powertrain === "PETROL"
          ? "PETROL"
          : powertrain === "DIESEL"
            ? "DIESEL"
            : powertrain === "HYBRID" || powertrain === "PLUGIN_HYBRID"
              ? null
              : vehicle.fuelType?.toUpperCase() || null;
    if (
      compatibleFuelType &&
      requestedFuelType !== compatibleFuelType
    ) {
      throw new ValidationError(
        `This vehicle is not compatible with ${requestedFuelType}.`,
      );
    }

    if (
      input.currentOdometer !== null &&
      input.currentOdometer !== undefined
    ) {
      const submittedOdometer = Number(input.currentOdometer);
      if (!Number.isFinite(submittedOdometer) || submittedOdometer <= 0) {
        throw new ValidationError("Current odometer must be a positive number.");
      }
      const trustedOdometer = vehicle.currentOdometer?.toNumber();
      if (
        trustedOdometer !== undefined &&
        submittedOdometer < trustedOdometer
      ) {
        throw new ValidationError(
          "Current odometer cannot be lower than the latest trusted vehicle odometer.",
        );
      }
    }

    // Validate driver if provided
    if (input.driverId) {
      const driver = await tx.driver.findFirst({
        where: {
          id: input.driverId,
          organizationId,
          deletedAt: null,
        },
        select: { id: true, firstName: true, lastName: true },
      });
      if (!driver) {
        throw new NotFoundError(
          "Driver not found or does not belong to your organization.",
        );
      }
    }

    let resolvedDriverId = input.driverId ?? null;
    // Validate trip if provided
    if (input.tripId) {
      const trip = await tx.trip.findFirst({
        where: {
          id: input.tripId,
          organizationId,
          vehicleId: input.vehicleId,
          deletedAt: null,
        },
        select: {
          id: true,
          status: true,
          driverId: true,
          distanceKm: true,
          routeSnapshots: {
            where: { isSuperseded: false },
            orderBy: { calculatedAt: "desc" },
            take: 1,
            select: {
              journeyType: true,
              origin: true,
              destination: true,
              totalDistanceKm: true,
            },
          },
          transportationRequest: { select: { specialRequirements: true } },
        },
      });
      if (!trip) {
        throw new ValidationError(
          "Linked trip was not found for this vehicle in your organization.",
          { tripId: "Select a valid trip for this vehicle." },
        );
      }
      if (resolvedDriverId && resolvedDriverId !== trip.driverId) {
        throw new ValidationError("The selected driver does not match the trip assignment.");
      }
      resolvedDriverId = trip.driverId;

      // Drivers may only create trip-based requests for trips assigned to them.
      if (driverProfileId && trip.driverId !== driverProfileId) {
        throw new ValidationError(
          "You can only create fuel requests for trips assigned to you.",
        );
      }

      const activeRequest = await tx.fuelRequest.findFirst({
        where: {
          organizationId,
          tripId: trip.id,
          // PURCHASED and FULFILLED are terminal success states – also block new requests
          status: { in: ["PENDING", "APPROVED", "PURCHASED", "FULFILLED"] },
          deletedAt: null,
        },
        select: { id: true, status: true },
      });
      if (activeRequest) {
        throw new ConflictError(
          `An active fuel request already exists for this trip (${activeRequest.status}).`,
        );
      }
    }

    let authoritativeEstimatedLiters = new Prisma.Decimal(input.estimatedLiters);
    let serverTripCalculation: Record<string, unknown> | null = null;
    if (input.requestType === "TRIP_BASED" && input.tripId) {
      const trip = await tx.trip.findFirst({
        where: { id: input.tripId, organizationId, vehicleId: input.vehicleId, deletedAt: null },
        select: {
          id: true,
          distanceKm: true,
          routeSnapshots: {
            where: { isSuperseded: false },
            orderBy: { calculatedAt: "desc" },
            take: 1,
            select: { journeyType: true, totalDistanceKm: true },
          },
          transportationRequest: { select: { specialRequirements: true } },
        },
      });
      if (!trip) throw new NotFoundError("Trip not found.");
      const oneWayDistance =
        trip.distanceKm?.toNumber() ??
        trip.routeSnapshots[0]?.totalDistanceKm?.toNumber() ??
        0;
      if (!Number.isFinite(oneWayDistance) || oneWayDistance <= 0) {
        throw new ValidationError("The selected trip has no reliable saved route distance.");
      }

      const snapshotJourneyType = trip.routeSnapshots[0]?.journeyType;
      const savedDistanceIsCompleteRoundTrip =
        snapshotJourneyType === "ROUND_TRIP" ||
        snapshotJourneyType === "DIFFERENT_RETURN_LOCATION";
      const requestTripType = decodeSpecialRequirements(
        trip.transportationRequest.specialRequirements,
      ).tripType;
      const multiplier =
        requestTripType === "ROUND_TRIP" && !savedDistanceIsCompleteRoundTrip ? 2 : 1;
      const totalDistance = oneWayDistance * multiplier;

      if (vehicle.seatingCapacity === null) {
        throw new ValidationError("The selected vehicle has no seating capacity configured.");
      }
      const organization = await tx.organization.findUnique({
        where: { id: organizationId },
        select: {
          smallVehicleConsumptionLPer100Km: true,
          largeVehicleConsumptionLPer100Km: true,
          fuelReservePercent: true,
        },
      });
      const reservePercent = organization?.fuelReservePercent?.toNumber() ?? -1;
      const vehicleSizeCategory = vehicle.seatingCapacity < 20 ? "Small" : "Large";
      let consumptionRate = 0;
      let consumptionRateSource = "organization_vehicle_size_configuration";
      if (requestedFuelType === "ELECTRICITY") {
        consumptionRate = vehicle.expectedElectricityKwhPer100Km?.toNumber() ?? 0;
        consumptionRateSource = "vehicle_expected_electricity_kwh_per_100km";
      } else {
        consumptionRate =
          vehicleSizeCategory === "Small"
            ? organization?.smallVehicleConsumptionLPer100Km?.toNumber() ?? 0
            : organization?.largeVehicleConsumptionLPer100Km?.toNumber() ?? 0;
      }
      if (consumptionRate <= 0 || reservePercent < 0) {
        throw new ValidationError(
          requestedFuelType === "ELECTRICITY"
            ? "The vehicle has no valid electricity consumption configuration."
            : "Trip fuel calculation settings are not configured for this organization.",
        );
      }
      const baseQuantity = (totalDistance * consumptionRate) / 100;
      const reserveQuantity = (baseQuantity * reservePercent) / 100;
      authoritativeEstimatedLiters = new Prisma.Decimal(
        (baseQuantity + reserveQuantity).toFixed(3),
      );
      serverTripCalculation = {
        tripId: trip.id,
        vehicleId: vehicle.id,
        tripType: requestTripType,
        oneWayRouteDistanceKm: oneWayDistance,
        totalTravelDistanceKm: totalDistance,
        roundTripMultiplier: multiplier,
        seatingCapacity: vehicle.seatingCapacity,
        vehicleSizeCategory,
        consumptionRate,
        consumptionRateSource,
        baseEstimatedFuelQuantity: Number(baseQuantity.toFixed(3)),
        reservePercent,
        reserveFuelQuantity: Number(reserveQuantity.toFixed(3)),
        finalEstimatedFuelQuantity: Number(authoritativeEstimatedLiters.toString()),
        calculatedAt: new Date().toISOString(),
      };
    }
    if (authoritativeEstimatedLiters.lessThanOrEqualTo(0)) {
      throw new ValidationError("Estimated quantity must be greater than zero.");
    }
    const estimatedLiters = authoritativeEstimatedLiters;
    let calculationSnapshot: Prisma.JsonObject =
      input.calculationSnapshot &&
      typeof input.calculationSnapshot === "object" &&
      !Array.isArray(input.calculationSnapshot)
        ? {
            ...(input.calculationSnapshot as Prisma.JsonObject),
            ...(serverTripCalculation ?? {}),
            estimatedQuantity: estimatedLiters.toString(),
            serverCalculatedAt: new Date().toISOString(),
          }
        : {
            ...(serverTripCalculation ?? {}),
            estimatedQuantity: estimatedLiters.toString(),
            serverCalculatedAt: new Date().toISOString(),
          };
    const estimatedUnitPrice =
      input.estimatedUnitPrice !== null && input.estimatedUnitPrice !== undefined
        ? new Prisma.Decimal(input.estimatedUnitPrice)
        : null;
    let resolvedEstimatedTotalCost =
      input.estimatedTotalCost !== null && input.estimatedTotalCost !== undefined
        ? new Prisma.Decimal(input.estimatedTotalCost)
        : null;

    // If unit price not provided, try to get current fuel price
    const currentPrice = await tx.fuelPrice.findFirst({
      where: {
        organizationId,
        fuelType: requestedFuelType as FuelType,
        isCurrent: true,
        effectiveFrom: { lte: new Date() },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
      },
      select: { pricePerLiter: true, currency: true },
    });
    if (input.requestType === "TRIP_BASED" && !currentPrice) {
      throw new ValidationError(
        "No applicable organization fuel price exists for this vehicle fuel type.",
      );
    }
    const resolvedUnitPrice =
      input.requestType === "TRIP_BASED" ? currentPrice?.pricePerLiter ?? null : estimatedUnitPrice ?? currentPrice?.pricePerLiter ?? null;
    if (serverTripCalculation && currentPrice) {
      serverTripCalculation.fuelType = requestedFuelType;
      serverTripCalculation.unitPrice = currentPrice.pricePerLiter.toString();
      serverTripCalculation.currency = currentPrice.currency;
      calculationSnapshot = {
        ...calculationSnapshot,
        ...serverTripCalculation,
        estimatedTotalCost: estimatedLiters
          .times(currentPrice.pricePerLiter)
          .toString(),
      };
    }
    if (resolvedUnitPrice) {
      resolvedEstimatedTotalCost = estimatedLiters.times(resolvedUnitPrice);
    }
    const estimatedTotalCost = resolvedEstimatedTotalCost ?? new Prisma.Decimal(0);

    const created = await tx.fuelRequest.create({
      data: {
        organizationId,
        vehicleId: vehicle.id,
        driverId: resolvedDriverId,
        tripId: input.tripId ?? null,
        requestType: input.requestType,
        fuelType: requestedFuelType as FuelType,
        estimatedLiters,
        estimatedUnitPrice: resolvedUnitPrice,
        estimatedTotalCost,
        currentOdometer:
          input.currentOdometer !== null && input.currentOdometer !== undefined
            ? new Prisma.Decimal(input.currentOdometer)
            : null,
        distanceKm:
          input.distanceKm !== null && input.distanceKm !== undefined
            ? new Prisma.Decimal(input.distanceKm)
            : null,
        consumptionRate:
          input.consumptionRate !== null && input.consumptionRate !== undefined
            ? new Prisma.Decimal(input.consumptionRate)
            : null,
        consumptionRateSource: input.consumptionRateSource ?? null,
        calculationSnapshot,
        purpose: input.purpose.trim(),
        requestedDate:
          input.requestedDate instanceof Date
            ? input.requestedDate
            : new Date(input.requestedDate),
        status: "PENDING",
        requestedById: actor.userId,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });

    return { request: created, deduplicated: false };
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Approve a fuel request. Only users with FUEL_REQUEST_APPROVE permission can approve.
 * Approval does not mean fuel was purchased - it authorizes the purchase.
 */
export async function approveFuelRequest(
  organizationId: string,
  actor: FuelActor,
  input: ApproveFuelRequestInput,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_REQUEST_APPROVE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    await lockFuelRequestRow(tx, organizationId, input.requestId);

    const existing = await tx.fuelRequest.findFirst({
      where: {
        id: input.requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Fuel request not found or does not belong to your organization.",
      );
    }

    if (existing.status !== "PENDING") {
      throw new ConflictError(
        `Cannot approve a fuel request that is currently ${existing.status}.`,
      );
    }

    const now = new Date();
    const updated = await tx.fuelRequest.update({
      where: { id: existing.id },
      data: {
        status: "APPROVED",
        approvedById: actor.userId,
        approvedAt: now,
        rejectionReason: null,
      },
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Reject a fuel request. Requires a rejection reason.
 */
export async function rejectFuelRequest(
  organizationId: string,
  actor: FuelActor,
  input: RejectFuelRequestInput,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_REQUEST_REJECT, {
    organizationId,
  });

  if (!input.reason || input.reason.trim().length < 3) {
    throw new ValidationError(
      "A rejection reason (at least 3 characters) is required.",
      { reason: "A rejection reason (at least 3 characters) is required." },
    );
  }

  return prisma.$transaction(async (tx) => {
    await lockFuelRequestRow(tx, organizationId, input.requestId);

    const existing = await tx.fuelRequest.findFirst({
      where: {
        id: input.requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Fuel request not found or does not belong to your organization.",
      );
    }

    if (existing.status !== "PENDING") {
      throw new ConflictError(
        `Cannot reject a fuel request that is currently ${existing.status}.`,
      );
    }

    const now = new Date();
    const updated = await tx.fuelRequest.update({
      where: { id: existing.id },
      data: {
        status: "REJECTED",
        approvedById: actor.userId,
        approvedAt: now,
        rejectionReason: input.reason.trim(),
      },
    });

    await tx.alert.createMany({
      data: [{
        organizationId,
        recipientUserId: existing.requestedById,
        vehicleId: existing.vehicleId,
        tripId: existing.tripId,
        alertType: "FUEL_REQUEST_REJECTED",
        severity: "WARNING",
        title: "Fuel request rejected",
        message: `Your fuel request was rejected: ${input.reason.trim()}`,
        entityType: "FUEL_REQUEST",
        entityId: existing.id,
        actionUrl: `/driver/fuel-requests/${existing.id}`,
        idempotencyKey: `fuel-request-rejected:${existing.id}`,
        occurredAt: now,
      }],
      skipDuplicates: true,
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Cancel a fuel request. Only the requester or an authorized user can cancel.
 */
export async function cancelFuelRequest(
  organizationId: string,
  actor: FuelActor,
  requestId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_REQUEST_CREATE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    await lockFuelRequestRow(tx, organizationId, requestId);

    const existing = await tx.fuelRequest.findFirst({
      where: {
        id: requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Fuel request not found or does not belong to your organization.",
      );
    }

    if (!["PENDING", "APPROVED"].includes(existing.status)) {
      throw new ConflictError(
        `Cannot cancel a fuel request that is currently ${existing.status}.`,
      );
    }

    const updated = await tx.fuelRequest.update({
      where: { id: existing.id },
      data: {
        status: "CANCELLED",
        rejectionReason: "Cancelled by authorized user",
      },
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Get a paginated list of fuel requests with optional filtering.
 * Enforces organization isolation.
 */
export async function getFuelRequestSummary(organizationId: string) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_REQUEST_VIEW, {
    organizationId,
  });

  const where = { organizationId, deletedAt: null };
  const [total, pendingApproval, approved, purchased, rejected, awaitingCompletion, completed] =
    await Promise.all([
      prisma.fuelRequest.count({ where }),
      prisma.fuelRequest.count({ where: { ...where, status: "PENDING" } }),
      prisma.fuelRequest.count({ where: { ...where, status: "APPROVED" } }),
      prisma.fuelRequest.count({ where: { ...where, status: "PURCHASED" } }),
      prisma.fuelRequest.count({ where: { ...where, status: "REJECTED" } }),
      prisma.fuelRequest.count({
        where: { ...where, status: "APPROVED", purchaseActionAt: null },
      }),
      prisma.fuelRequest.count({
        where: {
          ...where,
          OR: [{ status: "FULFILLED" }, { status: "PURCHASED" }, { purchaseActionAt: { not: null } }],
        },
      }),
    ]);

  return {
    total,
    pendingApproval,
    approved,
    purchased,
    rejected,
    awaitingCompletion,
    completed,
  };
}

export async function getFuelRequests(
  organizationId: string,
  page: number,
  pageSize: number,
  filters: FuelRequestFilters = {},
): Promise<PaginatedFuelRequests> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_REQUEST_VIEW, {
    organizationId,
  });

  const skip = (page - 1) * pageSize;
  const take = Math.min(pageSize, 100);

  const where: Prisma.FuelRequestWhereInput = {
    organizationId,
    deletedAt: null,
  };

  if (filters.vehicleId) {
    where.vehicleId = filters.vehicleId;
  }
  if (filters.purchasedOnly) {
    where.status = "PURCHASED";
  }
  if (filters.purchasedCompletedOnly) {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        OR: [
          { status: "FULFILLED" },
          { status: "PURCHASED" },
          { purchaseActionAt: { not: null } },
        ],
      },
    ];
  }
  if (filters.vehicleRegistration) {
    where.vehicle = {
      registrationNumber: {
        contains: filters.vehicleRegistration,
        mode: "insensitive",
      },
    };
  }
  if (filters.statusFilter === "PENDING") {
    where.status = "PENDING";
  } else if (filters.statusFilter === "APPROVED") {
    where.status = "APPROVED";
  } else if (filters.statusFilter === "PURCHASED") {
    where.status = "PURCHASED";
  } else if (filters.statusFilter === "FULFILLED") {
    where.status = "FULFILLED";
  } else if (filters.statusFilter === "REJECTED") {
    where.status = "REJECTED";
  } else if (filters.statusFilter === "RETURNED") {
    where.OR = [
      { status: "CANCELLED" },
      { purchaseReport: { is: { status: "RETURNED" } } },
      { purchaseReport: { is: { status: "REJECTED" } } },
    ];
  }
  if (filters.verificationStatus === "PENDING") {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        OR: [
          { purchaseReport: null },
          { purchaseReport: { is: { verificationStatus: "PENDING" } } },
        ],
      },
    ];
  } else if (filters.verificationStatus) {
    where.purchaseReport = {
      is: { verificationStatus: filters.verificationStatus },
    };
  }
  if (filters.driverId) {
    where.driverId = filters.driverId;
  }
  if (filters.tripId) {
    where.tripId = filters.tripId;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.requestType) {
    where.requestType = filters.requestType;
  }
  if (filters.fuelType) {
    where.fuelType = filters.fuelType as FuelType;
  }
  if (filters.requestedById) {
    where.requestedById = filters.requestedById;
  }
  if (filters.completionStatus === "AWAITING_COMPLETION") {
    where.status = "APPROVED";
    where.purchaseActionAt = null;
  }
  if (filters.completionStatus === "COMPLETED") {
    where.AND = [
      {
        OR: [
          { status: "FULFILLED" },
          { status: "PURCHASED" },
          { purchaseActionAt: { not: null } },
        ],
      },
    ];
  }
  if (filters.from || filters.to) {
    where.requestedDate = {};
    if (filters.from) where.requestedDate.gte = filters.from;
    if (filters.to) where.requestedDate.lte = filters.to;
  }
  if (filters.search) {
    const searchFilter: Prisma.FuelRequestWhereInput = {
      OR: [
        { purpose: { contains: filters.search, mode: "insensitive" } },
        { idempotencyKey: { contains: filters.search, mode: "insensitive" } },
        { vehicle: { registrationNumber: { contains: filters.search, mode: "insensitive" } } },
        { driver: { firstName: { contains: filters.search, mode: "insensitive" } } },
        { driver: { lastName: { contains: filters.search, mode: "insensitive" } } },
        { requestedBy: { firstName: { contains: filters.search, mode: "insensitive" } } },
        { requestedBy: { lastName: { contains: filters.search, mode: "insensitive" } } },
        { trip: { transportationRequest: { origin: { contains: filters.search, mode: "insensitive" } } } },
        { trip: { transportationRequest: { destination: { contains: filters.search, mode: "insensitive" } } } },
      ],
    };
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      searchFilter,
    ];
  }

  const [rawRequests, total] = await Promise.all([
    prisma.fuelRequest.findMany({
      where,
      skip,
      take,
      orderBy: [{ requestedDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        vehicleId: true,
        vehicle: { select: { registrationNumber: true, make: true, model: true } },
        driverId: true,
        driver: { select: { firstName: true, lastName: true } },
        tripId: true,
        trip: {
          select: {
            id: true,
            transportationRequest: { select: { origin: true, destination: true } },
          },
        },
        requestType: true,
        fuelType: true,
        estimatedLiters: true,
        estimatedUnitPrice: true,
        estimatedTotalCost: true,
        purpose: true,
        requestedDate: true,
        status: true,
        purchaseActionAt: true,
        approvedById: true,
        approvedAt: true,
        rejectionReason: true,
        requestedById: true,
        requestedBy: { select: { firstName: true, lastName: true } },
        idempotencyKey: true,
        createdAt: true,
        updatedAt: true,
        purchaseReport: {
          select: { id: true, status: true, verificationStatus: true },
        },
      },
    }),
    prisma.fuelRequest.count({ where }),
  ]);

  const fuelRequests = rawRequests.map((r) => ({
    id: r.id,
    vehicleId: r.vehicleId,
    vehicleRegistration: r.vehicle?.registrationNumber ?? null,
    vehicleMake: r.vehicle?.make ?? null,
    vehicleModel: r.vehicle?.model ?? null,
    driverId: r.driverId,
    driverName: r.driver
      ? `${r.driver.firstName ?? ""} ${r.driver.lastName ?? ""}`.trim() || null
      : null,
    tripId: r.tripId,
    tripReference: r.trip?.id ? r.trip.id.slice(0, 8).toUpperCase() : null,
    tripRoute:
      r.trip?.transportationRequest
        ? [r.trip.transportationRequest.origin, r.trip.transportationRequest.destination]
            .filter(Boolean)
            .join(" → ") || null
        : null,
    requestType: r.requestType,
    fuelType: r.fuelType,
    estimatedLiters: r.estimatedLiters,
    estimatedUnitPrice: r.estimatedUnitPrice,
    estimatedTotalCost: r.estimatedTotalCost,
    purpose: r.purpose,
    requestedDate: r.requestedDate,
    status: r.status,
    purchaseActionAt: r.purchaseActionAt,
    approvedById: r.approvedById,
    approvedAt: r.approvedAt,
    rejectionReason: r.rejectionReason,
    requestedById: r.requestedById,
    requestedByName: r.requestedBy
      ? `${r.requestedBy.firstName ?? ""} ${r.requestedBy.lastName ?? ""}`.trim() ||
        null
      : null,
    idempotencyKey: r.idempotencyKey,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    hasPurchaseReport: !!r.purchaseReport,
    purchaseReportId: r.purchaseReport?.id ?? null,
    purchaseReportStatus: r.purchaseReport?.status ?? null,
    purchaseReportVerificationStatus: r.purchaseReport?.verificationStatus ?? null,
  }));

  return {
    fuelRequests,
    total,
    page,
    pageSize: take,
    totalPages: Math.ceil(total / take),
  };
}

/**
 * Confirm that a fuel purchase has been made.
 *
 * Transitions status: APPROVED → PURCHASED.
 * Records purchaseActionAt and purchaseActionById.
 * Does NOT touch approvedById or approvedAt — approval history is fully preserved.
 *
 * Legacy FULFILLED records (status=FULFILLED or purchaseActionAt already set) are
 * treated as idempotent — returns the existing record without re-writing anything.
 *
 * Row-level locking prevents concurrent duplicate confirmations.
 */
export async function confirmFuelRequestPurchase(
  organizationId: string,
  actor: FuelActor,
  requestId: string,
) {
  // Drivers confirm via TRIPS_EXECUTE; other users need FUEL_REQUEST_CREATE
  const context = await requireAuthorizationContext();
  const authorizedDriver =
    context.legacyRole === "DRIVER" &&
    context.hasPermission(PERMISSIONS.TRIPS_EXECUTE, { organizationId });
  if (!authorizedDriver) {
    context.requirePermission(PERMISSIONS.FUEL_REQUEST_CREATE, { organizationId });
  }

  return prisma.$transaction(async (tx) => {
    await lockFuelRequestRow(tx, organizationId, requestId);

    const existing = await tx.fuelRequest.findFirst({
      where: { id: requestId, organizationId, deletedAt: null },
      select: {
        id: true,
        status: true,
        purchaseActionAt: true,
        approvedById: true,   // read-only: must remain unchanged
        approvedAt: true,     // read-only: must remain unchanged
        requestedById: true,
        vehicleId: true,
        tripId: true,
        driverId: true,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Fuel request not found or does not belong to your organization.",
      );
    }

    // Legacy FULFILLED records and already-confirmed PURCHASED records are idempotent
    if (
      existing.status === "FULFILLED" ||
      existing.status === "PURCHASED" ||
      existing.purchaseActionAt !== null
    ) {
      return existing;
    }

    if (existing.status !== "APPROVED") {
      throw new ConflictError(
        `Only APPROVED fuel requests can be confirmed as purchased (current status: ${existing.status}).`,
      );
    }

    const now = new Date();

    // Update status and purchase timestamp only.
    // approvedById and approvedAt are intentionally not touched.
    const updated = await tx.fuelRequest.update({
      where: {
        organizationId_id: {
          organizationId,
          id: existing.id,
        },
      },
      data: {
        status: "PURCHASED",
        purchaseActionAt: now,
        // purchaseActionById refers to the driver relation, so use driverId of the request.
        // If the actor is not a driver (e.g. transport manager confirming), leave null.
        purchaseActionById: existing.driverId ?? null,
      },
    });

    // Notify transport managers via Alert.
    // Uses a unique idempotency key so re-runs (e.g. server action double-submit) don't double-notify.
    const managers = await tx.user.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
        role: { in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"] },
      },
      select: { id: true },
    });

    if (managers.length > 0) {
      await tx.alert.createMany({
        data: managers.map((manager) => ({
          organizationId,
          recipientUserId: manager.id,
          vehicleId: existing.vehicleId,
          tripId: existing.tripId,
          alertType: "DRIVER_FUEL_REQUEST_PURCHASED",
          severity: "INFO" as const,
          title: "Fuel purchase confirmed",
          message: `${actor.actorLabel} confirmed the fuel purchase for request ${requestId.slice(0, 8).toUpperCase()}.`,
          entityType: "FUEL_REQUEST",
          entityId: existing.id,
          actionUrl: `/transport/fuel/requests/${existing.id}`,
          idempotencyKey: `fuel-request-purchased:${existing.id}`,
          status: "OPEN" as const,
          occurredAt: now,
        })),
        skipDuplicates: true,
      });
    }

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Get a single fuel request by ID with organization isolation.
 */
export async function getFuelRequestById(
  organizationId: string,
  requestId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_REQUEST_VIEW, {
    organizationId,
  });

  const request = await prisma.fuelRequest.findFirst({
    where: {
      id: requestId,
      organizationId,
      deletedAt: null,
    },
    include: {
      vehicle: { select: { registrationNumber: true, fuelType: true } },
      driver: { select: { firstName: true, lastName: true } },
      trip: { select: { id: true, status: true } },
      requestedBy: { select: { firstName: true, lastName: true } },
      approvedBy: { select: { firstName: true, lastName: true } },
      purchaseReport: {
        select: {
          id: true,
          actualLiters: true,
          actualTotalCost: true,
          status: true,
          verificationStatus: true,
        },
      },
    },
  });

  if (!request) {
    throw new NotFoundError("Fuel request not found.");
  }

  return request;
}
