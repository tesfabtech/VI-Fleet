"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createMaintenanceRequest } from "@/lib/maintenance/request-service";
import { requireAuthorizationContext } from "@/lib/rbac";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(formData: FormData, name: string): number | null {
  const value = text(formData, name);
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function createMaintenanceRequestAction(formData: FormData): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    redirect("/transport/maintenance/requests/new?error=Select%20an%20organization%20before%20continuing");
  }

  const vehicleId = text(formData, "vehicleId");
  const maintenanceType = text(formData, "maintenanceType") as "PREVENTIVE" | "CORRECTIVE" | "INSPECTION" | "OTHER";
  const title = text(formData, "title");
  const description = text(formData, "description") || null;
  const estimatedCost = numberValue(formData, "estimatedCost");
  const issueCategory = text(formData, "issueCategory") || null;
  const urgencyText = text(formData, "urgency");
  const urgency =
    maintenanceType === "PREVENTIVE"
      ? null
      : (urgencyText || "MEDIUM") as "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  const odometer = numberValue(formData, "odometer");
  const beneficiaryId = text(formData, "beneficiaryId") || null;
  const driverId = text(formData, "driverId") || null;
  const requestedDate = text(formData, "requestedDate");
  const preferredServiceDate = text(formData, "preferredServiceDate");
  const linkedScheduleId = text(formData, "linkedScheduleId") || null;
  const linkedRecordId = text(formData, "linkedRecordId") || null;

  if (!vehicleId) {
    redirect("/transport/maintenance/requests/new?error=Complete%20the%20required%20maintenance%20request%20fields");
  }
  if (maintenanceType !== "PREVENTIVE" && title.length < 3) {
    redirect("/transport/maintenance/requests/new?error=Complete%20the%20required%20maintenance%20request%20fields");
  }
  if (!["PREVENTIVE", "CORRECTIVE", "INSPECTION", "OTHER"].includes(maintenanceType)) {
    redirect("/transport/maintenance/requests/new?error=Choose%20a%20valid%20maintenance%20type");
  }
  if (urgency !== null && !["LOW", "MEDIUM", "HIGH", "URGENT"].includes(urgency)) {
    redirect("/transport/maintenance/requests/new?error=Choose%20a%20valid%20urgency");
  }
  if (estimatedCost !== null && estimatedCost < 0) {
    redirect("/transport/maintenance/requests/new?error=Estimated%20cost%20cannot%20be%20negative");
  }
  if (odometer !== null && odometer < 0) {
    redirect("/transport/maintenance/requests/new?error=Odometer%20cannot%20be%20negative");
  }

  try {
    await createMaintenanceRequest(context.organizationId, {
      userId: context.userId,
      actorLabel: context.userName || context.userEmail || "User",
    }, {
      vehicleId,
      maintenanceType,
      title,
      description,
      issueCategory,
      urgency,
      estimatedCost,
      odometer,
      requestedDate: requestedDate ? new Date(requestedDate) : new Date(),
      preferredServiceDate: preferredServiceDate ? new Date(preferredServiceDate) : null,
      beneficiaryId,
      driverId,
      linkedScheduleId,
      linkedRecordId,
      idempotencyKey: randomUUID(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to submit the maintenance request.";
    redirect(`/transport/maintenance/requests/new?error=${encodeURIComponent(message)}`);
  }

  revalidatePath("/transport/maintenance/requests");
  redirect("/transport/maintenance/requests?success=created");
}