"use server";

import { Prisma } from "@prisma/client";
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
import { isPreventiveMaintenanceEligible } from "./business-logic";

/**
 * Returns the count of APPROVED preventive maintenance requests eligible for scheduling.
 * A request is eligible when:
 * - status is APPROVED
 * - executionStatus is not SCHEDULED (not already scheduled)
 * - linkedScheduleId is null (not already linked to a schedule)
 * - the linked vehicle has remaining mileage <= 500 KM (computed from authoritative fields)
 */
export async function getEligiblePreventiveRequestCount(
  organizationId: string,
): Promise<number> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_VIEW, {
    organizationId,
  });

  // Use raw SQL to compute remaining mileage from authoritative fields
  // remainingMileage = nextServiceOdometer - currentOdometer
  // Eligible when remainingMileage <= 500
  const result = await prisma.$queryRaw<[{ count: bigint }]>(Prisma.sql`
    SELECT COUNT(*)::bigint as count
    FROM maintenance_requests mr
    JOIN vehicles v ON mr.vehicle_id = v.id
    WHERE mr.organization_id = ${organizationId}
      AND mr.deleted_at IS NULL
      AND mr.maintenance_type = 'PREVENTIVE'
      AND mr.status = 'APPROVED'
      AND mr.execution_status != 'SCHEDULED'
      AND mr.linked_schedule_id IS NULL
      AND v.deleted_at IS NULL
      AND v.current_odometer IS NOT NULL
      AND v.next_service_odometer IS NOT NULL
      AND v.service_mileage IS NOT NULL
      AND (v.next_service_odometer - v.current_odometer) <= 500
  `);

  return Number(result[0]?.count ?? 0);
}

/**
 * Returns the count of vehicles eligible for preventive maintenance scheduling.
 * A vehicle is eligible when remaining mileage <= 500 KM (computed from authoritative fields).
 * Includes overdue vehicles (remaining mileage <= 0).
 */
export async function getEligiblePreventiveVehicleCount(
  organizationId: string,
): Promise<number> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_VIEW, {
    organizationId,
  });

  const result = await prisma.$queryRaw<[{ count: bigint }]>(Prisma.sql`
    SELECT COUNT(*)::bigint as count
    FROM vehicles
    WHERE organization_id = ${organizationId}
      AND deleted_at IS NULL
      AND current_odometer IS NOT NULL
      AND next_service_odometer IS NOT NULL
      AND service_mileage IS NOT NULL
      AND (next_service_odometer - current_odometer) <= 500
  `);

  return Number(result[0]?.count ?? 0);
}

/**
 * Returns the list of vehicles eligible for preventive maintenance scheduling.
 * Includes mileage information for display.
 * Eligible when remaining mileage <= 500 KM (computed from authoritative fields).
 */
export async function getEligiblePreventiveVehicles(
  organizationId: string,
): Promise<
  Array<{
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
    currentOdometer: Prisma.Decimal | null;
    serviceMileage: Prisma.Decimal | null;
    lastServiceOdometer: Prisma.Decimal | null;
    nextServiceOdometer: Prisma.Decimal | null;
    remainingMileage: Prisma.Decimal | null;
    remainingMileagePercentage: Prisma.Decimal | null;
  }>
> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_VIEW, {
    organizationId,
  });

  return prisma.$queryRaw<
    Array<{
      id: string;
      registrationNumber: string;
      make: string | null;
      model: string | null;
      currentOdometer: Prisma.Decimal | null;
      serviceMileage: Prisma.Decimal | null;
      lastServiceOdometer: Prisma.Decimal | null;
      nextServiceOdometer: Prisma.Decimal | null;
      remainingMileage: Prisma.Decimal | null;
      remainingMileagePercentage: Prisma.Decimal | null;
    }>
  >(Prisma.sql`
    SELECT 
      id,
      registration_number as "registrationNumber",
      make,
      model,
      current_odometer as "currentOdometer",
      service_mileage as "serviceMileage",
      last_service_odometer as "lastServiceOdometer",
      next_service_odometer as "nextServiceOdometer",
      remaining_mileage as "remainingMileage",
      remaining_mileage_percentage as "remainingMileagePercentage"
    FROM vehicles
    WHERE organization_id = ${organizationId}
      AND deleted_at IS NULL
      AND current_odometer IS NOT NULL
      AND next_service_odometer IS NOT NULL
      AND service_mileage IS NOT NULL
      AND (next_service_odometer - current_odometer) <= 500
    ORDER BY (next_service_odometer - current_odometer) ASC, registration_number ASC
  `);
}

/**
 * Input for creating a preventive maintenance schedule.
 */
interface CreatePreventiveScheduleInput {
  vehicleId: string;
  scheduledServiceDate: Date | string;
  plannedServiceDescription: string;
  serviceProvider?: string | null;
  technician?: string | null;
  additionalNotes?: string | null;
  driverId?: string | null;
}

/**
 * Creates a preventive maintenance schedule for an eligible vehicle.
 * Validates eligibility on the backend and prevents duplicate active schedules
 * for the same vehicle and service cycle.
 */
export async function createPreventiveMaintenanceSchedule(
  organizationId: string,
  actor: { userId: string; actorLabel: string },
  input: CreatePreventiveScheduleInput,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_CREATE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    // Lock the vehicle row to prevent concurrent schedule creation
    await tx.$executeRawUnsafe(
      `SELECT id FROM vehicles WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      input.vehicleId,
      organizationId,
    );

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
        serviceMileage: true,
        lastServiceOdometer: true,
        nextServiceOdometer: true,
        remainingMileage: true,
        remainingMileagePercentage: true,
        currentOdometer: true,
      },
    });

    if (!vehicle) {
      throw new NotFoundError(
        "Vehicle not found or does not belong to your organization.",
      );
    }

    // Validate eligibility using authoritative function
    if (!isPreventiveMaintenanceEligible(vehicle)) {
      const remainingMileage = vehicle.nextServiceOdometer
        ? vehicle.nextServiceOdometer.sub(vehicle.currentOdometer ?? new Prisma.Decimal(0))
        : null;
      throw new ValidationError(
        `Vehicle ${vehicle.registrationNumber} is not eligible for preventive maintenance scheduling. Remaining mileage is ${remainingMileage?.toString() ?? "not configured"} km. Eligible when 500 km or less remains.`,
      );
    }

    // Prevent duplicate active schedules for the same vehicle and service cycle.
    // An active schedule is one with status SCHEDULED and not deleted.
    const existingActiveSchedule = await tx.maintenanceSchedule.findFirst({
      where: {
        organizationId,
        vehicleId: input.vehicleId,
        deletedAt: null,
        status: "SCHEDULED",
        maintenanceType: "PREVENTIVE",
      },
      select: { id: true, nextServiceDate: true, nextServiceOdometer: true },
    });

    if (existingActiveSchedule) {
      throw new ConflictError(
        `An active preventive maintenance schedule already exists for vehicle ${vehicle.registrationNumber}. Complete or cancel the existing schedule before creating a new one.`,
      );
    }

    const scheduledDate =
      input.scheduledServiceDate instanceof Date
        ? input.scheduledServiceDate
        : new Date(input.scheduledServiceDate);

    if (isNaN(scheduledDate.getTime())) {
      throw new ValidationError("Invalid scheduled service date.");
    }

    // Calculate expected service odometer: current odometer + service mileage interval
    // If service mileage is configured, expected = current + serviceMileage
    // Otherwise, expected = nextServiceOdometer from vehicle record
    let expectedServiceOdometer: Prisma.Decimal | null = null;
    if (vehicle.serviceMileage && vehicle.currentOdometer) {
      expectedServiceOdometer = vehicle.currentOdometer.add(
        vehicle.serviceMileage,
      );
    } else if (vehicle.nextServiceOdometer) {
      expectedServiceOdometer = vehicle.nextServiceOdometer;
    }

    const created = await tx.maintenanceSchedule.create({
      data: {
        organizationId,
        vehicleId: vehicle.id,
        maintenanceType: "PREVENTIVE",
        title: input.plannedServiceDescription.trim(),
        description: input.additionalNotes ?? null,
        intervalKm: vehicle.serviceMileage ?? null,
        lastServiceDate: null,
        lastServiceOdometer: vehicle.currentOdometer ?? null,
        nextServiceDate: scheduledDate,
        nextServiceOdometer: expectedServiceOdometer,
        status: "SCHEDULED",
        driverId: input.driverId ?? null,
      },
      select: {
        id: true,
        title: true,
        maintenanceType: true,
        nextServiceDate: true,
        nextServiceOdometer: true,
        status: true,
        createdAt: true,
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            currentOdometer: true,
            serviceMileage: true,
            lastServiceOdometer: true,
            nextServiceOdometer: true,
            remainingMileage: true,
            remainingMileagePercentage: true,
          },
        },
      },
    });

    return { schedule: created };
  }, { timeout: 15000, maxWait: 10000 });
}