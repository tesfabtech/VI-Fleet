import "server-only";

import { Prisma, type FuelRequestStatus, type FuelRequestType, type FuelType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { issueApprovalCertificateInTx } from "@/lib/workflow/approval-certificate-service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/driver-trip/types";
import {
  BUILT_IN_ROLES,
  evaluateAssignmentPermission,
  PERMISSIONS,
  requireAuthorizationContext,
  type AuthorizationContext,
} from "@/lib/rbac";

/**
 * Checks whether the authenticated user holds an active, organization-wide
 * built-in `driver` assignment granting `trips:execute` (independent of legacyRole).
 */
export function isAuthorizedDriverForFuelRequest(
  context: AuthorizationContext,
  organizationId: string,
): boolean {
  return context.assignments.some(
    (assignment) =>
      assignment.roleType === "BUILT_IN" &&
      assignment.roleSlug === BUILT_IN_ROLES.DRIVER &&
      assignment.scope.type === "ORGANIZATION" &&
      evaluateAssignmentPermission(
        assignment,
        PERMISSIONS.TRIPS_EXECUTE,
        { organizationId },
        context.organizationId,
      ),
  );
}
import { decodeSpecialRequirements } from "@/lib/department-auth";
import { lockDriverRows, lockVehicleRows } from "@/lib/trips/scheduling-service";
import {
  notifyFinalResponsibilityEntered,
  notifyFinalResponsibilityMissingUsers,
  notifyOperationalWorkflowApproved,
  notifyStageEntered,
  notifyWorkflowRejected,
  recordApprovalDecision,
  resolveDedicatedCategoryWorkflow,
  resubmitWorkflowInstance,
  startWorkflowInstance,
} from "@/lib/workflow";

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
  verificationStatus?: "PENDING" | "VERIFIED" | "RETURNED" | "REJECTED" | null;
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
  const authorizedDriver = isAuthorizedDriverForFuelRequest(
    context,
    organizationId,
  );
  if (!authorizedDriver) {
    context.requirePermission(PERMISSIONS.FUEL_REQUEST_CREATE, {
      organizationId,
    });
  }

  // Resolve the driver profile when the actor holds an active driver assignment.
  let driverProfileId: string | null = null;
  if (authorizedDriver) {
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

    // Acquire shared row locks in global order (vehicles → drivers) before reading/validating
    await lockVehicleRows(tx, organizationId, [input.vehicleId]);
    if (driverProfileId || input.driverId) {
      await lockDriverRows(tx, organizationId, [driverProfileId, input.driverId]);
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

    // Mandatory dedicated FUEL_REQUEST workflow (never falls back to NORMAL).
    const dedicatedWorkflow = await resolveDedicatedCategoryWorkflow({
      organizationId,
      category: "FUEL_REQUEST",
      tx,
    });

    const requestSnapshot: Prisma.InputJsonValue = {
      vehicleId: vehicle.id,
      vehicleRegistration: vehicle.registrationNumber,
      driverId: resolvedDriverId,
      tripId: input.tripId ?? null,
      requestType: input.requestType,
      fuelType: requestedFuelType,
      estimatedLiters: estimatedLiters.toString(),
      estimatedUnitPrice:
        created.estimatedUnitPrice !== null
          ? created.estimatedUnitPrice.toString()
          : null,
      estimatedTotalCost: estimatedTotalCost.toString(),
      currentOdometer:
        created.currentOdometer !== null
          ? created.currentOdometer.toString()
          : null,
      distanceKm:
        created.distanceKm !== null ? created.distanceKm.toString() : null,
      consumptionRate:
        created.consumptionRate !== null
          ? created.consumptionRate.toString()
          : null,
      consumptionRateSource: created.consumptionRateSource ?? null,
      calculationSnapshot: created.calculationSnapshot ?? null,
      purpose: input.purpose.trim(),
      requestedDate: created.requestedDate.toISOString(),
    };

    const started = await startWorkflowInstance({
      organizationId,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: created.id,
      requesterId: actor.userId,
      departmentId: null,
      requestSnapshot,
      tx,
      resolvedWorkflow: dedicatedWorkflow,
    });

    if (started.stageInstance && started.firstStage) {
      await notifyStageEntered({
        tx,
        organizationId,
        instanceId: started.instance.id,
        stageInstanceId: started.stageInstance.id,
        stageId: started.firstStage.id,
        stageName: started.firstStage.name,
        stageOrder: started.firstStage.stageOrder,
        cycleNumber: started.cycle.cycleNumber,
        requesterId: actor.userId,
        departmentId: null,
        requestPurpose: created.purpose,
        requestEntityId: created.id,
        entityType: "FUEL_REQUEST",
        isResubmission: false,
      });
      return { request: created, deduplicated: false, workflowInstance: started.instance };
    }

    if (
      started.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
      started.finalResponsibleRoleId
    ) {
      if (started.missingEligibleUsers) {
        await notifyFinalResponsibilityMissingUsers({
          tx,
          organizationId,
          instanceId: started.instance.id,
          workflowId: started.instance.workflowId,
          cycleNumber: started.cycle.cycleNumber,
          finalResponsibleRoleId: started.finalResponsibleRoleId,
          entityType: "FUEL_REQUEST",
          requestEntityId: created.id,
          requestTitle: created.purpose,
        });
      } else {
        await notifyFinalResponsibilityEntered({
          tx,
          organizationId,
          instanceId: started.instance.id,
          cycleNumber: started.cycle.cycleNumber,
          finalResponsibleRoleId: started.finalResponsibleRoleId,
          requesterId: actor.userId,
          departmentId: null,
          entityType: "FUEL_REQUEST",
          requestEntityId: created.id,
          requestTitle: created.purpose,
          eligibleUserIds: started.eligibleFinalUserIds,
        });
      }
      return { request: created, deduplicated: false, workflowInstance: started.instance };
    }

    if (started.outcome === "WORKFLOW_APPROVED") {
      // Phase 1 all-stage automatic skip: approve request without fabricating a human approver.
      const approved = await tx.fuelRequest.update({
        where: { id: created.id },
        data: {
          status: "APPROVED",
          approvedById: null,
          approvedAt: started.instance.completedAt ?? new Date(),
          rejectionReason: null,
        },
      });

      await issueApprovalCertificateInTx({
        tx,
        organizationId,
        domain: "FUEL_REQUEST",
        requestId: created.id,
        workflowInstanceId: started.instance.id,
        cycleNumber: started.cycle.cycleNumber,
        issuedById: null,
        approvalMode: "AUTO_APPROVED",
        issuedAt: approved.approvedAt ?? new Date(),
        issuerNote: "Automatic approval (all stages skipped / self-approval prevention)",
      });

      await notifyOperationalWorkflowApproved({
        tx,
        organizationId,
        instanceId: started.instance.id,
        cycleNumber: started.cycle.cycleNumber,
        actorName: "System (automatic self-approval prevention)",
        requesterId: actor.userId,
        entityType: "FUEL_REQUEST",
        requestEntityId: created.id,
        requestTitle: created.purpose,
        actionUrl: `/transport/fuel/requests/${created.id}`,
      });

      return { request: approved, deduplicated: false, workflowInstance: started.instance };
    }

    return { request: created, deduplicated: false, workflowInstance: started.instance };
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Approve a fuel request through the workflow engine.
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

    const wfInstance = await tx.approvalWorkflowInstance.findFirst({
      where: {
        organizationId,
        entityType: "FUEL_REQUEST",
        entityId: existing.id,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!wfInstance) {
      throw new ConflictError(
        "This fuel request has no associated approval workflow instance and cannot be approved directly.",
      );
    }

    if (wfInstance.status === "FINAL_RESPONSIBILITY_PENDING") {
      throw new ConflictError(
        "This fuel request has completed all intermediate approval stages and is pending a final responsibility decision. Use the final responsibility approval action instead.",
      );
    }

    const decisionResult = await recordApprovalDecision({
      organizationId,
      instanceId: wfInstance.id,
      approverId: actor.userId,
      decisionType: "APPROVE",
      comment: input.rejectionReason ?? null,
      tx,
    });

    if (
      decisionResult.outcome === "STAGE_ADVANCED" &&
      decisionResult.nextStageInstance
    ) {
      const nextStage = await tx.approvalWorkflowStage.findUnique({
        where: { id: decisionResult.nextStageInstance.stageId },
        select: { id: true, name: true, stageOrder: true },
      });
      if (nextStage) {
        await notifyStageEntered({
          tx,
          organizationId,
          instanceId: wfInstance.id,
          stageInstanceId: decisionResult.nextStageInstance.id,
          stageId: nextStage.id,
          stageName: nextStage.name,
          stageOrder: nextStage.stageOrder,
          cycleNumber: decisionResult.nextStageInstance.cycleNumber,
          requesterId: existing.requestedById,
          departmentId: wfInstance.departmentId,
          requestPurpose: existing.purpose,
          requestEntityId: existing.id,
          entityType: "FUEL_REQUEST",
          isResubmission: false,
        });
      }
      return existing;
    }

    if (
      decisionResult.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
      decisionResult.finalResponsibleRoleId
    ) {
      if (decisionResult.missingEligibleUsers) {
        await notifyFinalResponsibilityMissingUsers({
          tx,
          organizationId,
          instanceId: wfInstance.id,
          workflowId: wfInstance.workflowId,
          cycleNumber: decisionResult.stageInstance.cycleNumber,
          finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
          entityType: "FUEL_REQUEST",
          requestEntityId: existing.id,
          requestTitle: existing.purpose,
        });
      } else {
        await notifyFinalResponsibilityEntered({
          tx,
          organizationId,
          instanceId: wfInstance.id,
          cycleNumber: decisionResult.stageInstance.cycleNumber,
          finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
          requesterId: existing.requestedById,
          departmentId: wfInstance.departmentId,
          entityType: "FUEL_REQUEST",
          requestEntityId: existing.id,
          requestTitle: existing.purpose,
          eligibleUserIds: decisionResult.eligibleFinalUserIds,
        });
      }
      return existing;
    }

    if (decisionResult.outcome === "WORKFLOW_APPROVED") {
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

      await issueApprovalCertificateInTx({
        tx,
        organizationId,
        domain: "FUEL_REQUEST",
        requestId: existing.id,
        workflowInstanceId: wfInstance.id,
        cycleNumber: decisionResult.stageInstance.cycleNumber,
        issuedById: actor.userId,
        approvalMode: "HUMAN_APPROVAL",
        issuedAt: now,
      });

      await notifyOperationalWorkflowApproved({
        tx,
        organizationId,
        instanceId: wfInstance.id,
        cycleNumber: decisionResult.stageInstance.cycleNumber,
        actorName: actor.actorLabel,
        requesterId: existing.requestedById,
        entityType: "FUEL_REQUEST",
        requestEntityId: existing.id,
        requestTitle: existing.purpose,
        actionUrl: `/transport/fuel/requests/${existing.id}`,
      });

      return updated;
    }

    return existing;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Reject a fuel request through the workflow engine. Requires a rejection reason.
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

    const wfInstance = await tx.approvalWorkflowInstance.findFirst({
      where: {
        organizationId,
        entityType: "FUEL_REQUEST",
        entityId: existing.id,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!wfInstance) {
      throw new ConflictError(
        "This fuel request has no associated approval workflow instance and cannot be rejected directly.",
      );
    }

    if (wfInstance.status === "FINAL_RESPONSIBILITY_PENDING") {
      throw new ConflictError(
        "This fuel request has completed all intermediate approval stages and is pending a final responsibility decision. Use the final responsibility rejection action instead.",
      );
    }

    const trimmedReason = input.reason.trim();
    const decisionResult = await recordApprovalDecision({
      organizationId,
      instanceId: wfInstance.id,
      approverId: actor.userId,
      decisionType: "REJECT",
      comment: trimmedReason,
      tx,
    });

    if (decisionResult.outcome !== "REJECTED") {
      throw new ConflictError(
        `Unexpected workflow outcome "${decisionResult.outcome}" when rejecting fuel request.`,
      );
    }

    const now = new Date();
    const updated = await tx.fuelRequest.update({
      where: { id: existing.id },
      data: {
        status: "REJECTED",
        approvedById: actor.userId,
        approvedAt: now,
        rejectionReason: trimmedReason,
      },
    });

    await notifyWorkflowRejected({
      tx,
      organizationId,
      instanceId: wfInstance.id,
      stageInstanceId: decisionResult.stageInstance.id,
      stageName: decisionResult.stage.name,
      cycleNumber: decisionResult.stageInstance.cycleNumber,
      actorId: actor.userId,
      actorName: actor.actorLabel,
      requesterId: existing.requestedById,
      requestPurpose: existing.purpose,
      requestEntityId: existing.id,
      reason: trimmedReason,
      entityType: "FUEL_REQUEST",
      requesterActionUrl: `/transport/fuel/requests/${existing.id}`,
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

export interface ResubmitFuelRequestInput {
  requestId: string;
  purpose?: string;
  estimatedLiters?: number | string;
  estimatedUnitPrice?: number | string | null;
  estimatedTotalCost?: number | string | null;
  currentOdometer?: number | string | null;
  requestedDate?: Date | string;
  comment?: string | null;
}

/**
 * Shared atomic helper to resubmit a CHANGES_REQUESTED fuel request.
 * Reuses the existing workflow instance and pinned published version, starts a new
 * approval cycle, preserves prior cycle history, and handles Phase 1 auto-skip completion.
 */
export async function resubmitFuelRequestInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  actor: FuelActor;
  input: ResubmitFuelRequestInput;
}) {
  const { tx, organizationId, actor, input } = params;

  await lockFuelRequestRow(tx, organizationId, input.requestId);

  const existing = await tx.fuelRequest.findFirst({
    where: {
      id: input.requestId,
      organizationId,
      deletedAt: null,
    },
    include: {
      vehicle: { select: { id: true, registrationNumber: true, currentOdometer: true } },
    },
  });

  if (!existing) {
    throw new NotFoundError(
      "Fuel request not found or does not belong to your organization.",
    );
  }

  if (existing.requestedById !== actor.userId) {
    throw new ForbiddenError(
      "Only the original requester may resubmit this fuel request.",
    );
  }

  if (existing.status !== "CHANGES_REQUESTED") {
    throw new ConflictError(
      `Only CHANGES_REQUESTED fuel requests can be resubmitted (current status: ${existing.status}).`,
    );
  }

  if (existing.purchaseActionAt !== null) {
    throw new ConflictError(
      "Cannot resubmit a fuel request after purchase confirmation has already occurred.",
    );
  }

  const nextPurpose = input.purpose !== undefined ? input.purpose.trim() : existing.purpose;
  if (!nextPurpose || nextPurpose.length < 3 || nextPurpose.length > 200) {
    throw new ValidationError("Purpose must be between 3 and 200 characters.");
  }

  const trimmedComment = input.comment !== undefined && input.comment !== null
    ? input.comment.trim()
    : "";
  if (trimmedComment.length > 1000) {
    throw new ValidationError("Resubmission notes must not exceed 1000 characters.");
  }

  const parseFiniteDecimal = (
    raw: number | string,
    label: string,
    { allowZero }: { allowZero: boolean },
  ): Prisma.Decimal => {
    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) {
      throw new ValidationError(`${label} must be a finite number.`);
    }
    if (allowZero ? numeric < 0 : numeric <= 0) {
      throw new ValidationError(
        allowZero
          ? `${label} cannot be negative.`
          : `${label} must be greater than zero.`,
      );
    }
    return new Prisma.Decimal(raw);
  };

  // Preserve server-calculated trip quantities for TRIP_BASED requests.
  const isTripBased = existing.requestType === "TRIP_BASED";

  const nextEstimatedLiters =
    !isTripBased && input.estimatedLiters !== undefined
      ? parseFiniteDecimal(input.estimatedLiters, "Estimated quantity", { allowZero: false })
      : existing.estimatedLiters;

  const nextUnitPrice =
    !isTripBased && input.estimatedUnitPrice !== undefined
      ? input.estimatedUnitPrice === null
        ? null
        : parseFiniteDecimal(input.estimatedUnitPrice, "Estimated unit price", { allowZero: true })
      : existing.estimatedUnitPrice;

  const nextTotalCost = isTripBased
    ? existing.estimatedTotalCost
    : nextUnitPrice !== null
      ? nextEstimatedLiters.times(nextUnitPrice)
      : input.estimatedTotalCost !== undefined && input.estimatedTotalCost !== null
        ? parseFiniteDecimal(input.estimatedTotalCost, "Estimated total cost", { allowZero: true })
        : existing.estimatedTotalCost;

  if (nextTotalCost.lessThan(0)) {
    throw new ValidationError("Estimated total cost cannot be negative.");
  }

  const nextRequestedDate =
    input.requestedDate !== undefined
      ? input.requestedDate instanceof Date
        ? input.requestedDate
        : new Date(input.requestedDate)
      : existing.requestedDate;
  if (Number.isNaN(nextRequestedDate.getTime())) {
    throw new ValidationError("Invalid requested date.");
  }

  let nextOdometer = existing.currentOdometer;
  if (input.currentOdometer !== undefined) {
    if (input.currentOdometer === null) {
      nextOdometer = null;
    } else {
      const odo = Number(input.currentOdometer);
      if (!Number.isFinite(odo) || odo <= 0) {
        throw new ValidationError("Current odometer must be a positive number.");
      }
      if (existing.vehicle.currentOdometer && odo < existing.vehicle.currentOdometer.toNumber()) {
        throw new ValidationError(
          "Current odometer cannot be lower than the latest trusted vehicle odometer.",
        );
      }
      nextOdometer = new Prisma.Decimal(odo);
    }
  }

  const wfInstance = await tx.approvalWorkflowInstance.findFirst({
    where: {
      organizationId,
      entityType: "FUEL_REQUEST",
      entityId: existing.id,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!wfInstance) {
    throw new ConflictError(
      "This fuel request has no associated approval workflow instance and cannot be resubmitted.",
    );
  }

  const mergedCalculationSnapshot: Prisma.JsonObject =
    existing.calculationSnapshot &&
    typeof existing.calculationSnapshot === "object" &&
    !Array.isArray(existing.calculationSnapshot)
      ? {
          ...(existing.calculationSnapshot as Prisma.JsonObject),
          estimatedQuantity: nextEstimatedLiters.toString(),
          estimatedTotalCost: nextTotalCost.toString(),
          resubmittedAt: new Date().toISOString(),
        }
      : {
          estimatedQuantity: nextEstimatedLiters.toString(),
          estimatedTotalCost: nextTotalCost.toString(),
          resubmittedAt: new Date().toISOString(),
        };

  const requestSnapshot: Prisma.InputJsonValue = {
    vehicleId: existing.vehicleId,
    vehicleRegistration: existing.vehicle.registrationNumber,
    driverId: existing.driverId,
    tripId: existing.tripId,
    requestType: existing.requestType,
    fuelType: existing.fuelType,
    estimatedLiters: nextEstimatedLiters.toString(),
    estimatedUnitPrice: nextUnitPrice ? nextUnitPrice.toString() : null,
    estimatedTotalCost: nextTotalCost.toString(),
    currentOdometer: nextOdometer ? nextOdometer.toString() : null,
    distanceKm: existing.distanceKm ? existing.distanceKm.toString() : null,
    consumptionRate: existing.consumptionRate ? existing.consumptionRate.toString() : null,
    consumptionRateSource: existing.consumptionRateSource ?? null,
    calculationSnapshot: mergedCalculationSnapshot,
    purpose: nextPurpose,
    requestedDate: nextRequestedDate.toISOString(),
  };

  const resubmitted = await resubmitWorkflowInstance({
    organizationId,
    instanceId: wfInstance.id,
    requesterId: actor.userId,
    comment: trimmedComment || undefined,
    requestSnapshot,
    tx,
  });

  if (resubmitted.stageInstance && resubmitted.firstStage) {
    const updated = await tx.fuelRequest.update({
      where: { id: existing.id },
      data: {
        purpose: nextPurpose,
        estimatedLiters: nextEstimatedLiters,
        estimatedUnitPrice: nextUnitPrice,
        estimatedTotalCost: nextTotalCost,
        currentOdometer: nextOdometer,
        requestedDate: nextRequestedDate,
        calculationSnapshot: mergedCalculationSnapshot,
        status: "PENDING",
        rejectionReason: null,
      },
    });

    await notifyStageEntered({
      tx,
      organizationId,
      instanceId: wfInstance.id,
      stageInstanceId: resubmitted.stageInstance.id,
      stageId: resubmitted.firstStage.id,
      stageName: resubmitted.firstStage.name,
      stageOrder: resubmitted.firstStage.stageOrder,
      cycleNumber: resubmitted.cycle.cycleNumber,
      requesterId: actor.userId,
      departmentId: wfInstance.departmentId,
      requestPurpose: nextPurpose,
      requestEntityId: existing.id,
      entityType: "FUEL_REQUEST",
      isResubmission: true,
    });

    return {
      request: updated,
      workflowInstance: resubmitted.instance,
      cycle: resubmitted.cycle,
      autoApproved: false,
    };
  }

  if (
    resubmitted.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
    resubmitted.finalResponsibleRoleId
  ) {
    const updated = await tx.fuelRequest.update({
      where: { id: existing.id },
      data: {
        purpose: nextPurpose,
        estimatedLiters: nextEstimatedLiters,
        estimatedUnitPrice: nextUnitPrice,
        estimatedTotalCost: nextTotalCost,
        currentOdometer: nextOdometer,
        requestedDate: nextRequestedDate,
        calculationSnapshot: mergedCalculationSnapshot,
        status: "PENDING",
        rejectionReason: null,
      },
    });

    if (resubmitted.missingEligibleUsers) {
      await notifyFinalResponsibilityMissingUsers({
        tx,
        organizationId,
        instanceId: wfInstance.id,
        workflowId: wfInstance.workflowId,
        cycleNumber: resubmitted.cycle.cycleNumber,
        finalResponsibleRoleId: resubmitted.finalResponsibleRoleId,
        entityType: "FUEL_REQUEST",
        requestEntityId: existing.id,
        requestTitle: nextPurpose,
      });
    } else {
      await notifyFinalResponsibilityEntered({
        tx,
        organizationId,
        instanceId: wfInstance.id,
        cycleNumber: resubmitted.cycle.cycleNumber,
        finalResponsibleRoleId: resubmitted.finalResponsibleRoleId,
        requesterId: actor.userId,
        departmentId: wfInstance.departmentId,
        entityType: "FUEL_REQUEST",
        requestEntityId: existing.id,
        requestTitle: nextPurpose,
        eligibleUserIds: resubmitted.eligibleFinalUserIds,
      });
    }
    return {
      request: updated,
      workflowInstance: resubmitted.instance,
      cycle: resubmitted.cycle,
      autoApproved: false,
    };
  }

  if (resubmitted.outcome === "WORKFLOW_APPROVED") {
    const updated = await tx.fuelRequest.update({
      where: { id: existing.id },
      data: {
        purpose: nextPurpose,
        estimatedLiters: nextEstimatedLiters,
        estimatedUnitPrice: nextUnitPrice,
        estimatedTotalCost: nextTotalCost,
        currentOdometer: nextOdometer,
        requestedDate: nextRequestedDate,
        calculationSnapshot: mergedCalculationSnapshot,
        status: "APPROVED",
        approvedById: null,
        approvedAt: resubmitted.instance.completedAt ?? new Date(),
        rejectionReason: null,
      },
    });

    await issueApprovalCertificateInTx({
      tx,
      organizationId,
      domain: "FUEL_REQUEST",
      requestId: existing.id,
      workflowInstanceId: resubmitted.instance.id,
      cycleNumber: resubmitted.cycle.cycleNumber,
      issuedById: null,
      approvalMode: "AUTO_APPROVED",
      issuedAt: updated.approvedAt ?? new Date(),
      issuerNote: "Automatic approval on resubmission",
    });

    await notifyOperationalWorkflowApproved({
      tx,
      organizationId,
      instanceId: wfInstance.id,
      cycleNumber: resubmitted.cycle.cycleNumber,
      actorName: "System (automatic self-approval prevention)",
      requesterId: actor.userId,
      entityType: "FUEL_REQUEST",
      requestEntityId: existing.id,
      requestTitle: nextPurpose,
      actionUrl: `/transport/fuel/requests/${existing.id}`,
    });

    return {
      request: updated,
      workflowInstance: resubmitted.instance,
      cycle: resubmitted.cycle,
      autoApproved: true,
    };
  }

  throw new ConflictError(
    `Unexpected workflow outcome "${resubmitted.outcome}" when resubmitting fuel request.`,
  );
}

/**
 * Resubmit a CHANGES_REQUESTED fuel request into a new approval cycle on the
 * existing workflow instance.
 */
export async function resubmitFuelRequest(
  organizationId: string,
  actor: FuelActor,
  input: ResubmitFuelRequestInput,
) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ForbiddenError(
      "Organization context does not match the authenticated user.",
    );
  }
  if (actor.userId !== context.userId) {
    throw new ForbiddenError(
      "Actor identity does not match the authenticated user.",
    );
  }
  const authorizedDriver = isAuthorizedDriverForFuelRequest(
    context,
    organizationId,
  );
  if (!authorizedDriver) {
    context.requirePermission(PERMISSIONS.FUEL_REQUEST_CREATE, {
      organizationId,
    });
  }

  return prisma.$transaction(
    (tx) => resubmitFuelRequestInTx({ tx, organizationId, actor, input }),
    { timeout: 15000, maxWait: 10000 },
  );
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
  const canManageOrApprove =
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_APPROVE, {
      organizationId,
    }) ||
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_REJECT, {
      organizationId,
    });
  const canCreate = context.hasPermission(PERMISSIONS.FUEL_REQUEST_CREATE, {
    organizationId,
  });

  if (!canManageOrApprove && !canCreate) {
    throw new ForbiddenError(
      "You do not have permission to cancel this fuel request.",
    );
  }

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

    // Requesters may cancel only their own requests unless they hold managerial/approval authority
    if (!canManageOrApprove && existing.requestedById !== actor.userId) {
      throw new ForbiddenError(
        "You can only cancel fuel requests that you submitted.",
      );
    }

    if (existing.lifecycleStage === "CLOSED") {
      throw new ConflictError(
        "Cannot cancel a fuel request that is already CLOSED.",
      );
    }

    if (!["PENDING", "CHANGES_REQUESTED", "APPROVED"].includes(existing.status)) {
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
  // Active driver assignments confirm via TRIPS_EXECUTE; other users need FUEL_REQUEST_CREATE
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ForbiddenError(
      "Organization context does not match the authenticated user.",
    );
  }
  if (actor.userId !== context.userId) {
    throw new ForbiddenError(
      "Actor identity does not match the authenticated user.",
    );
  }
  const authorizedDriver = isAuthorizedDriverForFuelRequest(
    context,
    organizationId,
  );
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
        // Preserve legacy driver FK when present, and always record the authenticated acting user ID.
        purchaseActionById: existing.driverId ?? null,
        purchaseActionByUserId: context.userId,
      },
    });

    // Notify active users holding effective fuel approval or purchase-report verification authority.
    const managers = await tx.user.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
        roleAssignments: {
          some: {
            organizationId,
            status: "ACTIVE",
            role: {
              status: "ACTIVE",
              deletedAt: null,
              rolePermissions: {
                some: {
                  permission: {
                    code: {
                      in: [
                        PERMISSIONS.FUEL_REQUEST_APPROVE,
                        PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
                      ],
                    },
                    isPlatformOnly: false,
                  },
                },
              },
            },
          },
        },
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
