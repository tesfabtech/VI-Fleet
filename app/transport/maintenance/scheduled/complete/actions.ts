"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { assertCurrentCycleConfirmedFinishInTx } from "@/lib/maintenance/execution-event-service";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function decimalOrNull(input: string): Prisma.Decimal | null {
  if (!input) return null;
  const num = Number(input);
  if (!Number.isFinite(num)) return null;
  return new Prisma.Decimal(num);
}

export async function completeMaintenanceScheduleAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  const organizationId = context.organizationId;
  if (!organizationId) {
    redirect(
      "/transport/maintenance/scheduled?error=Select%20an%20organization%20before%20continuing",
    );
  }

  // Operational execution requires MAINTENANCE_UPDATE (not MAINTENANCE_REQUEST_APPROVE)
  if (!context.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE, { organizationId })) {
    redirect(
      "/transport/maintenance/scheduled?error=You%20do%20not%20have%20permission%20to%20complete%20scheduled%20maintenance.",
    );
  }

  const scheduleId = text(formData, "scheduleId");
  const vehicleId = text(formData, "vehicleId");
  const completionDate = text(formData, "completionDate");
  const actualOdometer = text(formData, "actualOdometer");
  const workPerformed = text(formData, "workPerformed");
  const serviceProvider = text(formData, "serviceProvider") || null;
  const partsCostRaw = text(formData, "partsCost");
  const labourCostRaw = text(formData, "labourCost");
  const otherChargesRaw = text(formData, "otherCharges");
  const completionNotes = text(formData, "completionNotes") || null;

  if (!scheduleId || !UUID_PATTERN.test(scheduleId)) {
    redirect(
      "/transport/maintenance/scheduled?error=Valid%20schedule%20is%20required.",
    );
  }
  if (!vehicleId || !UUID_PATTERN.test(vehicleId)) {
    redirect(
      "/transport/maintenance/scheduled?error=Valid%20vehicle%20is%20required.",
    );
  }
  if (!completionDate) {
    redirect(
      "/transport/maintenance/scheduled?error=Completion%20date%20is%20required.",
    );
  }
  const parsedCompletionDate = new Date(completionDate);
  if (Number.isNaN(parsedCompletionDate.getTime())) {
    redirect(
      "/transport/maintenance/scheduled?error=Invalid%20completion%20date.",
    );
  }
  if (!actualOdometer) {
    redirect(
      "/transport/maintenance/scheduled?error=Odometer%20reading%20is%20required.",
    );
  }
  if (!workPerformed) {
    redirect(
      "/transport/maintenance/scheduled?error=Work%20performed%20is%20required.",
    );
  }

  const odometerDecimal = decimalOrNull(actualOdometer);
  if (!odometerDecimal || odometerDecimal.isNegative()) {
    redirect(
      "/transport/maintenance/scheduled?error=Invalid%20odometer%20reading.",
    );
  }

  const partsCostDecimal =
    decimalOrNull(partsCostRaw) ?? new Prisma.Decimal(0);
  const labourCostDecimal =
    decimalOrNull(labourCostRaw) ?? new Prisma.Decimal(0);
  const otherChargesDecimal =
    decimalOrNull(otherChargesRaw) ?? new Prisma.Decimal(0);
  if (
    partsCostDecimal.isNegative() ||
    labourCostDecimal.isNegative() ||
    otherChargesDecimal.isNegative()
  ) {
    redirect(
      "/transport/maintenance/scheduled?error=Maintenance%20costs%20must%20be%20non-negative.",
    );
  }

  const actualCost = partsCostDecimal
    .plus(labourCostDecimal)
    .plus(otherChargesDecimal);

  try {
    await prisma.$transaction(async (tx) => {
      // 1. Validate active vehicle belongs to organization and is not soft-deleted
      const vehicle = await tx.vehicle.findFirst({
        where: {
          id: vehicleId,
          organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });

      if (!vehicle) {
        throw new Error("Vehicle not found or does not belong to your organization.");
      }

      // 1b. Require an authorized preventive occurrence on the CURRENT cycle with confirmed FINISHED event
      await assertCurrentCycleConfirmedFinishInTx({
        tx,
        organizationId,
        scheduleId,
      });

      // 2. Atomically claim the SCHEDULED maintenance schedule inside this transaction.
      //    Prevents concurrent requests from both completing the same schedule.
      const claim = await tx.maintenanceSchedule.updateMany({
        where: {
          id: scheduleId,
          organizationId,
          vehicleId,
          deletedAt: null,
          status: "SCHEDULED",
        },
        data: {
          status: "COMPLETED",
        },
      });

      if (claim.count !== 1) {
        throw new Error(
          "Maintenance schedule could not be completed. It may not exist for this vehicle, may be archived, or may already be completed or cancelled.",
        );
      }

      // 3. Prevent duplicate completion if a completed request already exists for this schedule
      const existingCompletion = await tx.maintenanceRequest.findFirst({
        where: {
          organizationId,
          linkedScheduleId: scheduleId,
          deletedAt: null,
          status: "COMPLETED",
        },
        select: { id: true },
      });

      if (existingCompletion) {
        throw new Error(
          "This maintenance schedule has already been completed.",
        );
      }

      // 4. Create MaintenanceRecord (persisting serviceProvider and completionNotes)
      const record = await tx.maintenanceRecord.create({
        data: {
          organizationId,
          vehicleId,
          maintenanceType: "PREVENTIVE",
          title: workPerformed,
          maintenanceDate: parsedCompletionDate,
          odometer: odometerDecimal,
          serviceProvider,
          notes: completionNotes,
          status: "COMPLETED",
          reportedById: context.userId,
          reportedAt: new Date(),
        },
      });

      // 5. Create MaintenanceRequest linked to schedule and record
      const request = await tx.maintenanceRequest.create({
        data: {
          organizationId,
          vehicleId,
          maintenanceType: "PREVENTIVE",
          title: workPerformed,
          status: "COMPLETED",
          executionStatus: "COMPLETED",
          requestedById: context.userId,
          requestedDate: parsedCompletionDate,
          linkedScheduleId: scheduleId,
          linkedRecordId: record.id,
          odometer: odometerDecimal,
          workshop: serviceProvider,
          description: completionNotes,
        },
      });

      // 6. Create MaintenanceCostReport as DRAFT (evidence & revision submitted separately)
      await tx.maintenanceCostReport.create({
        data: {
          organizationId,
          maintenanceRequestId: request.id,
          vehicleId,
          maintenanceRecordId: record.id,
          actualCost,
          partsCost: partsCostDecimal,
          labourCost: labourCostDecimal,
          otherCharges: otherChargesDecimal,
          serviceProvider,
          description: completionNotes,
          serviceDate: parsedCompletionDate,
          odometer: odometerDecimal,
          status: "DRAFT",
          submittedById: context.userId,
          verificationStatus: "PENDING",
          currentRevisionNumber: 0,
        },
      });
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to complete maintenance.";
    redirect(
      `/transport/maintenance/scheduled?error=${encodeURIComponent(message)}`,
    );
  }

  revalidatePath("/transport/maintenance/requests");
  revalidatePath("/transport/maintenance/scheduled");
  redirect(
    "/transport/maintenance/scheduled?success=Maintenance%20completed%20and%20submitted%20for%20verification.",
  );
}