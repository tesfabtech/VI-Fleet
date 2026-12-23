"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createPreventiveMaintenanceSchedule } from "@/lib/maintenance/schedule-service";
import { requireAuthorizationContext } from "@/lib/rbac";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function createPreventiveScheduleAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    redirect(
      "/transport/maintenance/schedule/eligible?error=Select%20an%20organization%20before%20continuing",
    );
  }

  const vehicleId = text(formData, "vehicleId");
  const scheduledServiceDate = text(formData, "scheduledServiceDate");
  const plannedServiceDescription = text(formData, "plannedServiceDescription");
  const serviceProvider = text(formData, "serviceProvider") || null;
  const technician = text(formData, "technician") || null;
  const additionalNotes = text(formData, "additionalNotes") || null;
  const driverId = text(formData, "driverId") || null;

  if (!vehicleId) {
    redirect(
      "/transport/maintenance/schedule/eligible?error=Vehicle%20is%20required.",
    );
  }
  if (!scheduledServiceDate) {
    redirect(
      "/transport/maintenance/schedule/preventive/new?error=Scheduled%20service%20date%20is%20required.&vehicleId=" +
        encodeURIComponent(vehicleId),
    );
  }
  if (!plannedServiceDescription || plannedServiceDescription.length < 3) {
    redirect(
      "/transport/maintenance/schedule/preventive/new?error=Service%20description%20must%20be%20at%20least%203%20characters.&vehicleId=" +
        encodeURIComponent(vehicleId),
    );
  }

  try {
    await createPreventiveMaintenanceSchedule(
      context.organizationId,
      {
        userId: context.userId,
        actorLabel: context.userName || context.userEmail || "User",
      },
      {
        vehicleId,
        scheduledServiceDate: new Date(scheduledServiceDate),
        plannedServiceDescription,
        serviceProvider,
        technician,
        additionalNotes,
        driverId,
      },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to create preventive maintenance schedule.";
    redirect(
      `/transport/maintenance/schedule/preventive/new?error=${encodeURIComponent(message)}&vehicleId=${encodeURIComponent(vehicleId)}`,
    );
  }

  revalidatePath("/transport/maintenance/requests");
  revalidatePath("/transport/maintenance/schedule/eligible");
  redirect(
    `/transport/maintenance/schedule/eligible?success=Schedule%20created%20for%20vehicle%20${encodeURIComponent(vehicleId)}`,
  );
}