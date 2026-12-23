"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";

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

  if (!scheduleId) {
    redirect(
      "/transport/maintenance/scheduled?error=Schedule%20is%20required.",
    );
  }
  if (!vehicleId) {
    redirect(
      "/transport/maintenance/scheduled?error=Vehicle%20is%20required.",
    );
  }
  if (!completionDate) {
    redirect(
      "/transport/maintenance/scheduled?error=Completion%20date%20is%20required.",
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
  if (!odometerDecimal) {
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
  const actualCost = partsCostDecimal
    .plus(labourCostDecimal)
    .plus(otherChargesDecimal);

  try {
    await prisma.$transaction(async (tx) => {
      // 1. Create MaintenanceRecord
      const record = await tx.maintenanceRecord.create({
        data: {
          organizationId,
          vehicleId,
          maintenanceType: "PREVENTIVE",
          title: workPerformed,
          maintenanceDate: new Date(completionDate),
          odometer: odometerDecimal,
          status: "COMPLETED",
          reportedById: context.userId,
          reportedAt: new Date(),
        },
      });

      // 2. Create MaintenanceRequest linked to schedule and record
      const request = await tx.maintenanceRequest.create({
        data: {
          organizationId,
          vehicleId,
          maintenanceType: "PREVENTIVE",
          title: workPerformed,
          status: "COMPLETED",
          executionStatus: "COMPLETED",
          requestedById: context.userId,
          requestedDate: new Date(completionDate),
          linkedScheduleId: scheduleId,
          linkedRecordId: record.id,
          odometer: odometerDecimal,
        },
      });

      // 3. Create MaintenanceCostReport linked to request (PENDING verification)
      await tx.maintenanceCostReport.create({
        data: {
          organizationId,
          maintenanceRequestId: request.id,
          vehicleId,
          actualCost,
          partsCost: partsCostDecimal,
          labourCost: labourCostDecimal,
          otherCharges: otherChargesDecimal,
          serviceDate: new Date(completionDate),
          odometer: odometerDecimal,
          status: "SUBMITTED",
          submittedById: context.userId,
          verificationStatus: "PENDING",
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