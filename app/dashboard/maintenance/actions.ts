"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { createIdempotentAlert } from "@/lib/workflow/notifications";
import { getDriverAssignedVehicles } from "@/lib/maintenance/queries";
import {
  resubmitCorrectiveMaintenanceRequestInTx,
  startCorrectiveMaintenanceWorkflowInTx,
} from "@/lib/maintenance/request-service";
import { assertCurrentCycleConfirmedFinishInTx } from "@/lib/maintenance/execution-event-service";

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function decimal(raw: string): Prisma.Decimal | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? new Prisma.Decimal(n) : null;
}

// ─── Submit completion (driver) ───────────────────────────────────────────────

export async function submitMaintenanceCompletionAction(
  formData: FormData,
): Promise<void> {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const scheduleId = text(formData, "scheduleId");
  const completionDate = text(formData, "completionDate");
  const actualOdometer = text(formData, "actualOdometer");
  const workPerformed = text(formData, "workPerformed");
  const serviceProvider = text(formData, "serviceProvider") || null;
  const partsCostRaw = text(formData, "partsCost");
  const labourCostRaw = text(formData, "labourCost");
  const otherChargesRaw = text(formData, "otherCharges");
  const completionNotes = text(formData, "completionNotes") || null;

  if (!scheduleId || !completionDate || !actualOdometer || !workPerformed) {
    redirect(
      "/dashboard/maintenance?error=" +
        encodeURIComponent("Please fill in all required fields."),
    );
  }

  const odometerDecimal = decimal(actualOdometer);
  if (!odometerDecimal) {
    redirect(
      "/dashboard/maintenance?error=" +
        encodeURIComponent("Invalid odometer reading."),
    );
  }

  const partsCost = decimal(partsCostRaw) ?? new Prisma.Decimal(0);
  const labourCost = decimal(labourCostRaw) ?? new Prisma.Decimal(0);
  const otherCharges = decimal(otherChargesRaw) ?? new Prisma.Decimal(0);
  const actualCost = partsCost.plus(labourCost).plus(otherCharges);

  try {
    await prisma.$transaction(async (tx) => {
      // 1. Validate the schedule is active, preventive, authorized for the CURRENT cycle,
      //    has a confirmed FINISHED event on THAT cycle, and belongs to this actor.
      const schedule = await tx.maintenanceSchedule.findFirst({
        where: {
          id: scheduleId,
          organizationId: auth.organizationId,
          status: "SCHEDULED",
          maintenanceType: "PREVENTIVE",
          deletedAt: null,
        },
        select: { id: true, vehicleId: true, title: true },
      });
      if (!schedule) {
        throw new Error(
          "Schedule not found or already completed.",
        );
      }

      await assertCurrentCycleConfirmedFinishInTx({
        tx,
        organizationId: auth.organizationId,
        scheduleId: schedule.id,
        actorUserId: auth.userId,
        actorDriverId: auth.driver!.id,
      });

      // 2. Prevent duplicate submission
      const existing = await tx.maintenanceRequest.findFirst({
        where: {
          linkedScheduleId: scheduleId,
          organizationId: auth.organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (existing) {
        throw new Error(
          "Completion details have already been submitted for this schedule.",
        );
      }

      // 3. Create MaintenanceRecord
      const record = await tx.maintenanceRecord.create({
        data: {
          organizationId: auth.organizationId,
          vehicleId: schedule.vehicleId,
          maintenanceType: "PREVENTIVE",
          title: workPerformed,
          maintenanceDate: new Date(completionDate),
          odometer: odometerDecimal,
          status: "COMPLETED",
          reportedById: auth.userId,
          reportedAt: new Date(),
        },
      });

      // 4. Create MaintenanceRequest — driverId explicitly set
      const request = await tx.maintenanceRequest.create({
        data: {
          organizationId: auth.organizationId,
          vehicleId: schedule.vehicleId,
          maintenanceType: "PREVENTIVE",
          title: workPerformed,
          status: "COMPLETED",
          executionStatus: "COMPLETED",
          requestedById: auth.userId,
          requestedDate: new Date(completionDate),
          linkedScheduleId: scheduleId,
          linkedRecordId: record.id,
          odometer: odometerDecimal,
          driverId: auth.driver!.id,
        },
      });

      // 5. Create cost report as DRAFT (must be submitted with evidence via revision workflow)
      const costReport = await tx.maintenanceCostReport.create({
        data: {
          organizationId: auth.organizationId,
          maintenanceRequestId: request.id,
          vehicleId: schedule.vehicleId,
          actualCost,
          partsCost,
          labourCost,
          otherCharges,
          serviceDate: new Date(completionDate),
          odometer: odometerDecimal,
          serviceProvider,
          description: completionNotes,
          status: "DRAFT",
          submittedById: auth.userId,
          verificationStatus: "PENDING",
          currentRevisionNumber: 0,
        },
      });

      // 6. Notify Transport Managers
      const managers = await tx.user.findMany({
        where: {
          organizationId: auth.organizationId,
          status: "ACTIVE",
          deletedAt: null,
          role: { in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"] },
        },
        select: { id: true },
      });
      for (const mgr of managers) {
        await createIdempotentAlert({
          tx,
          organizationId: auth.organizationId,
          recipientUserId: mgr.id,
          alertType: "MAINTENANCE_COMPLETION_SUBMITTED",
          severity: "INFO",
          title: "Maintenance completion submitted",
          message: `${auth.userName} submitted completion details for schedule ${scheduleId.slice(0, 8).toUpperCase()}.`,
          entityType: "MAINTENANCE_SCHEDULE",
          entityId: scheduleId,
          actionUrl: `/transport/maintenance/scheduled/verify?scheduleId=${scheduleId}`,
          idempotencyKey: `maint-complete:${scheduleId}:${auth.driver!.id}`,
        });
      }
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to submit completion.";
    redirect(
      `/dashboard/maintenance/complete?scheduleId=${encodeURIComponent(scheduleId)}&error=${encodeURIComponent(msg)}`,
    );
  }

  revalidatePath("/dashboard/maintenance");
  redirect("/dashboard/maintenance?success=submitted");
}

// ─── Edit submitted completion (driver) ───────────────────────────────────────

export async function editMaintenanceCompletionAction(
  formData: FormData,
): Promise<void> {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const costReportId = text(formData, "costReportId");
  const scheduleId = text(formData, "scheduleId");
  const completionDate = text(formData, "completionDate");
  const actualOdometer = text(formData, "actualOdometer");
  const workPerformed = text(formData, "workPerformed");
  const serviceProvider = text(formData, "serviceProvider") || null;
  const partsCostRaw = text(formData, "partsCost");
  const labourCostRaw = text(formData, "labourCost");
  const otherChargesRaw = text(formData, "otherCharges");
  const completionNotes = text(formData, "completionNotes") || null;

  if (!costReportId || !completionDate || !actualOdometer || !workPerformed) {
    redirect(
      `/dashboard/maintenance?error=${encodeURIComponent("Please fill in all required fields.")}`,
    );
  }

  const odometerDecimal = decimal(actualOdometer);
  if (!odometerDecimal) {
    redirect(
      `/dashboard/maintenance?error=${encodeURIComponent("Invalid odometer reading.")}`,
    );
  }

  const partsCost = decimal(partsCostRaw) ?? new Prisma.Decimal(0);
  const labourCost = decimal(labourCostRaw) ?? new Prisma.Decimal(0);
  const otherCharges = decimal(otherChargesRaw) ?? new Prisma.Decimal(0);
  const actualCost = partsCost.plus(labourCost).plus(otherCharges);

  try {
    await prisma.$transaction(async (tx) => {
      // Validate the cost report belongs to this driver's submission and is editable
      const report = await tx.maintenanceCostReport.findFirst({
        where: {
          id: costReportId,
          organizationId: auth.organizationId,
          submittedById: auth.userId,
          deletedAt: null,
        },
        include: {
          maintenanceRequest: {
            select: { id: true, linkedScheduleId: true, driverId: true, vehicleId: true, linkedRecordId: true },
          },
        },
      });
      if (!report) throw new Error("Cost report not found or not yours to edit.");
      if (
        report.status !== "DRAFT" &&
        report.verificationStatus !== "RETURNED"
      ) {
        throw new Error("This report can no longer be edited.");
      }

      // Update the cost report as DRAFT (never directly SUBMITTED without a revision)
      await tx.maintenanceCostReport.update({
        where: { id: costReportId },
        data: {
          actualCost,
          partsCost,
          labourCost,
          otherCharges,
          serviceDate: new Date(completionDate),
          odometer: odometerDecimal,
          serviceProvider,
          description: completionNotes,
          status: "DRAFT",
        },
      });

      // Update the linked maintenance record
      if (report.maintenanceRequest.linkedRecordId) {
        await tx.maintenanceRecord.update({
          where: { id: report.maintenanceRequest.linkedRecordId },
          data: {
            title: workPerformed,
            maintenanceDate: new Date(completionDate),
            odometer: odometerDecimal ? odometerDecimal.toString() : null,
          },
        });
      }

      // Notify TMs of resubmission
      const linkedScheduleId = report.maintenanceRequest.linkedScheduleId ?? scheduleId;
      const managers = await tx.user.findMany({
        where: {
          organizationId: auth.organizationId,
          status: "ACTIVE",
          deletedAt: null,
          role: { in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"] },
        },
        select: { id: true },
      });
      // Use a per-manager per-report resubmit key; allows re-notification on each resubmit
      const now = new Date();
      for (const mgr of managers) {
        await createIdempotentAlert({
          tx,
          organizationId: auth.organizationId,
          recipientUserId: mgr.id,
          alertType: "MAINTENANCE_COMPLETION_RESUBMITTED",
          severity: "INFO",
          title: "Maintenance completion resubmitted",
          message: `${auth.userName} resubmitted corrected completion details.`,
          entityType: "MAINTENANCE_COST_REPORT",
          entityId: costReportId,
          actionUrl: `/transport/maintenance/scheduled/verify?scheduleId=${linkedScheduleId}`,
          idempotencyKey: `maint-resubmit:${costReportId}:${mgr.id}:${now.toISOString().slice(0, 16)}`,
        });
      }
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to update completion.";
    redirect(
      `/dashboard/maintenance/${costReportId}/edit?error=${encodeURIComponent(msg)}`,
    );
  }

  revalidatePath("/dashboard/maintenance");
  redirect("/dashboard/maintenance?success=updated");
}

// ─── Submit corrective maintenance request (driver) ───────────────────────────

export async function submitCorrectiveRequestAction(
  formData: FormData,
): Promise<void> {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const vehicleId = text(formData, "vehicleId");
  const title = text(formData, "title");
  const description = text(formData, "description") || null;
  const issueCategory = text(formData, "issueCategory") || null;
  const urgencyRaw = text(formData, "urgency") || "MEDIUM";
  const urgency = ["LOW", "MEDIUM", "HIGH", "URGENT"].includes(urgencyRaw)
    ? (urgencyRaw as "LOW" | "MEDIUM" | "HIGH" | "URGENT")
    : "MEDIUM";
  const odometerRaw = text(formData, "odometer");
  const preferredServiceDate = text(formData, "preferredServiceDate") || null;

  if (!vehicleId || !title || title.length < 3) {
    redirect(
      `/dashboard/maintenance?tab=corrective&error=${encodeURIComponent("Please fill in the vehicle and problem title.")}`,
    );
  }

  // Server-side: validate vehicle is assigned to this driver
  const assignedVehicles = await getDriverAssignedVehicles(
    auth.organizationId,
    auth.driver.id,
  );
  const isAssigned = assignedVehicles.some((v) => v.id === vehicleId);
  if (!isAssigned) {
    redirect(
      `/dashboard/maintenance?tab=corrective&error=${encodeURIComponent("You can only submit requests for vehicles assigned to you.")}`,
    );
  }

  const odometerDecimal = odometerRaw ? decimal(odometerRaw) : null;

  try {
    const request = await prisma.$transaction(async (tx) => {
      const created = await tx.maintenanceRequest.create({
        data: {
          organizationId: auth.organizationId,
          vehicleId,
          maintenanceType: "CORRECTIVE",
          title,
          description,
          issueCategory,
          urgency,
          odometer: odometerDecimal,
          requestedDate: new Date(),
          preferredServiceDate: preferredServiceDate ? new Date(preferredServiceDate) : null,
          status: "PENDING",
          executionStatus: "APPROVED",
          requestedById: auth.userId,
          driverId: auth.driver!.id,
          idempotencyKey: randomUUID(),
        },
      });

      const vehicle = assignedVehicles.find((v) => v.id === vehicleId);
      await startCorrectiveMaintenanceWorkflowInTx({
        tx,
        organizationId: auth.organizationId,
        requesterId: auth.userId,
        requestId: created.id,
        title,
        description: created.description,
        vehicleId,
        vehicleRegistration: vehicle?.registrationNumber ?? null,
        issueCategory,
        urgency,
        estimatedCost: null,
        odometer: created.odometer,
        preferredServiceDate: created.preferredServiceDate,
        driverId: created.driverId,
        beneficiaryId: null,
        requestedDate: created.requestedDate,
      });

      // Notify transport managers
      const managers = await tx.user.findMany({
        where: {
          organizationId: auth.organizationId,
          status: "ACTIVE",
          deletedAt: null,
          role: { in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"] },
        },
        select: { id: true },
      });
      for (const mgr of managers) {
        await createIdempotentAlert({
          tx,
          organizationId: auth.organizationId,
          recipientUserId: mgr.id,
          alertType: "CORRECTIVE_MAINTENANCE_REQUESTED",
          severity: "INFO",
          title: "New corrective maintenance request",
          message: `Driver ${auth.userName} submitted a corrective maintenance request: "${title}".`,
          entityType: "MAINTENANCE_REQUEST",
          entityId: created.id,
          actionUrl: `/transport/maintenance/requests/${created.id}`,
          idempotencyKey: `maint-corrective-req:${created.id}:${mgr.id}`,
        });
      }

      return created;
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to submit request.";
    redirect(
      `/dashboard/maintenance?tab=corrective&error=${encodeURIComponent(msg)}`,
    );
  }

  revalidatePath("/dashboard/maintenance");
  redirect("/dashboard/maintenance?tab=corrective&success=corrective_submitted");
}

// ─── Edit corrective maintenance request (driver, PENDING only) ───────────────

export async function editCorrectiveRequestAction(
  formData: FormData,
): Promise<void> {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const requestId = text(formData, "requestId");
  const title = text(formData, "title");
  const description = text(formData, "description") || null;
  const issueCategory = text(formData, "issueCategory") || null;
  const urgencyRaw = text(formData, "urgency") || "MEDIUM";
  const urgency = ["LOW", "MEDIUM", "HIGH", "URGENT"].includes(urgencyRaw)
    ? (urgencyRaw as "LOW" | "MEDIUM" | "HIGH" | "URGENT")
    : "MEDIUM";
  const odometerRaw = text(formData, "odometer");
  const preferredServiceDate = text(formData, "preferredServiceDate") || null;

  if (!requestId || !title || title.length < 3) {
    redirect(
      `/dashboard/maintenance?tab=corrective&error=${encodeURIComponent("Please fill in all required fields.")}`,
    );
  }

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.maintenanceRequest.findFirst({
        where: {
          id: requestId,
          organizationId: auth.organizationId,
          requestedById: auth.userId,
          maintenanceType: "CORRECTIVE",
          deletedAt: null,
        },
        select: { id: true, status: true },
      });
      if (!existing) throw new Error("Request not found or not yours to edit.");
      if (existing.status !== "PENDING" && existing.status !== "CHANGES_REQUESTED") {
        throw new Error("Only PENDING or CHANGES_REQUESTED requests can be edited.");
      }

      const odometerDecimal = odometerRaw ? decimal(odometerRaw) : null;
      const preferredDate = preferredServiceDate ? new Date(preferredServiceDate) : null;

      if (existing.status === "CHANGES_REQUESTED") {
        await resubmitCorrectiveMaintenanceRequestInTx({
          tx,
          organizationId: auth.organizationId,
          requesterId: auth.userId,
          input: {
            requestId,
            title,
            description,
            issueCategory,
            urgency,
            odometer: odometerDecimal ? odometerDecimal.toString() : null,
            preferredServiceDate: preferredDate,
            comment: text(formData, "resubmissionComment") || null,
          },
        });
      } else {
        await tx.maintenanceRequest.update({
          where: { id: requestId },
          data: {
            title,
            description,
            issueCategory,
            urgency,
            odometer: odometerDecimal ? odometerDecimal.toString() : null,
            preferredServiceDate: preferredDate,
          },
        });
      }
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to update request.";
    redirect(
      `/dashboard/maintenance/corrective/${requestId}/edit?error=${encodeURIComponent(msg)}`,
    );
  }

  revalidatePath("/dashboard/maintenance");
  redirect("/dashboard/maintenance?tab=corrective&success=corrective_updated");
}

// ─── Submit corrective completion (driver, APPROVED request) ─────────────────

export async function submitCorrectiveCompletionAction(
  formData: FormData,
): Promise<void> {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const requestId = text(formData, "requestId");
  const completionDate = text(formData, "completionDate");
  const actualOdometer = text(formData, "actualOdometer");
  const workPerformed = text(formData, "workPerformed");
  const serviceProvider = text(formData, "serviceProvider") || null;
  const partsCostRaw = text(formData, "partsCost");
  const labourCostRaw = text(formData, "labourCost");
  const otherChargesRaw = text(formData, "otherCharges");
  const completionNotes = text(formData, "completionNotes") || null;

  if (!requestId || !completionDate || !actualOdometer || !workPerformed) {
    redirect(
      `/dashboard/maintenance/corrective/${requestId}/complete?error=${encodeURIComponent("Please fill in all required fields.")}`,
    );
  }

  const odometerDecimal = decimal(actualOdometer);
  if (!odometerDecimal) {
    redirect(
      `/dashboard/maintenance/corrective/${requestId}/complete?error=${encodeURIComponent("Invalid odometer reading.")}`,
    );
  }

  const partsCost = decimal(partsCostRaw) ?? new Prisma.Decimal(0);
  const labourCost = decimal(labourCostRaw) ?? new Prisma.Decimal(0);
  const otherCharges = decimal(otherChargesRaw) ?? new Prisma.Decimal(0);
  const actualCost = partsCost.plus(labourCost).plus(otherCharges);

  try {
    await prisma.$transaction(async (tx) => {
      // Lock parent request row before validating mutable lifecycle state
      await tx.$executeRawUnsafe(
        `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
        requestId,
        auth.organizationId,
      );

      // Validate the request belongs to this driver, is APPROVED, not CLOSED, and has confirmed FINISHED event
      const request = await tx.maintenanceRequest.findFirst({
        where: {
          id: requestId,
          organizationId: auth.organizationId,
          requestedById: auth.userId,
          maintenanceType: "CORRECTIVE",
          status: "APPROVED",
          deletedAt: null,
        },
        select: { id: true, vehicleId: true, title: true, executionStatus: true, lifecycleStage: true },
      });
      if (!request) throw new Error("Request not found, not yours, or not yet approved.");
      if (request.lifecycleStage === "CLOSED") {
        throw new Error("Cannot submit completion for a maintenance request that is already CLOSED.");
      }

      const confirmedFinish = await tx.maintenanceExecutionEvent.findFirst({
        where: {
          organizationId: auth.organizationId,
          maintenanceRequestId: requestId,
          eventType: "FINISHED",
          confirmationStatus: "CONFIRMED",
        },
        select: { id: true },
      });
      if (!confirmedFinish) {
        throw new Error(
          "Corrective maintenance completion requires a confirmed Maintenance Started and Maintenance Finished event before final submission.",
        );
      }

      // Prevent duplicate completion
      const existingReport = await tx.maintenanceCostReport.findFirst({
        where: { maintenanceRequestId: requestId, organizationId: auth.organizationId, deletedAt: null },
        select: { id: true },
      });
      if (existingReport) throw new Error("Completion has already been submitted for this request.");

      // Create maintenance record
      const record = await tx.maintenanceRecord.create({
        data: {
          organizationId: auth.organizationId,
          vehicleId: request.vehicleId,
          maintenanceType: "CORRECTIVE",
          title: workPerformed,
          maintenanceDate: new Date(completionDate),
          odometer: odometerDecimal,
          status: "COMPLETED",
          reportedById: auth.userId,
          reportedAt: new Date(),
        },
      });

      // Update request lifecycle consistently with execution-event service (Task 3 ready)
      const reqUpdated = await tx.maintenanceRequest.updateMany({
        where: {
          id: requestId,
          organizationId: auth.organizationId,
          deletedAt: null,
          OR: [{ lifecycleStage: null }, { lifecycleStage: { not: "CLOSED" } }],
        },
        data: {
          status: "APPROVED",
          executionStatus: "COMPLETED",
          lifecycleStage: "AWAITING_EVIDENCE",
          linkedRecordId: record.id,
        },
      });
      if (reqUpdated.count === 0) {
        throw new Error("Cannot submit completion for a maintenance request that is already CLOSED.");
      }

      // Create cost report as DRAFT (must be submitted with evidence via revision workflow)
      const costReport = await tx.maintenanceCostReport.create({
        data: {
          organizationId: auth.organizationId,
          maintenanceRequestId: requestId,
          vehicleId: request.vehicleId,
          maintenanceRecordId: record.id,
          actualCost,
          partsCost,
          labourCost,
          otherCharges,
          serviceDate: new Date(completionDate),
          odometer: odometerDecimal,
          serviceProvider,
          description: completionNotes,
          status: "DRAFT",
          submittedById: auth.userId,
          verificationStatus: "PENDING",
          currentRevisionNumber: 0,
        },
      });

      // Notify transport managers
      const managers = await tx.user.findMany({
        where: {
          organizationId: auth.organizationId,
          status: "ACTIVE",
          deletedAt: null,
          role: { in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"] },
        },
        select: { id: true },
      });
      for (const mgr of managers) {
        await createIdempotentAlert({
          tx,
          organizationId: auth.organizationId,
          recipientUserId: mgr.id,
          alertType: "CORRECTIVE_MAINTENANCE_COMPLETED",
          severity: "INFO",
          title: "Corrective maintenance completion submitted",
          message: `${auth.userName} submitted completion for corrective request "${request.title}".`,
          entityType: "MAINTENANCE_REQUEST",
          entityId: requestId,
          actionUrl: `/transport/maintenance/requests/${requestId}`,
          idempotencyKey: `maint-corrective-complete:${requestId}:${mgr.id}`,
        });
      }
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to submit completion.";
    redirect(
      `/dashboard/maintenance/corrective/${requestId}/complete?error=${encodeURIComponent(msg)}`,
    );
  }

  revalidatePath("/dashboard/maintenance");
  redirect("/dashboard/maintenance?tab=corrective&success=corrective_completed");
}
