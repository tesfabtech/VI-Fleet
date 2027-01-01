"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthorizationContext } from "@/lib/rbac";
import { reportMaintenanceEvent } from "@/lib/maintenance/execution-event-service";

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export async function reportMaintenanceStartAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/dashboard/maintenance?error=Missing%20organization%20context.");
  }

  const maintenanceRequestId = text(formData, "maintenanceRequestId");
  const odometer = text(formData, "odometer") || null;
  const notes = text(formData, "notes") || null;

  try {
    const result = await reportMaintenanceEvent({
      organizationId: context.organizationId,
      maintenanceRequestId,
      actorId: context.userId,
      eventType: "STARTED",
      odometer,
      notes,
    });
    revalidatePath("/dashboard/maintenance");
    revalidatePath("/transport/maintenance/scheduled");
    const code =
      result.event.confirmationStatus === "CONFIRMED"
        ? "start_confirmed"
        : "start_reported";
    redirect(`/dashboard/maintenance?success=${code}`);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Unable to report maintenance start.";
    redirect(`/dashboard/maintenance?error=${encodeURIComponent(msg)}`);
  }
}

export async function reportMaintenanceFinishAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/dashboard/maintenance?error=Missing%20organization%20context.");
  }

  const maintenanceRequestId = text(formData, "maintenanceRequestId");
  const odometer = text(formData, "odometer") || null;
  const notes = text(formData, "notes") || null;

  try {
    const result = await reportMaintenanceEvent({
      organizationId: context.organizationId,
      maintenanceRequestId,
      actorId: context.userId,
      eventType: "FINISHED",
      odometer,
      notes,
    });
    revalidatePath("/dashboard/maintenance");
    revalidatePath("/transport/maintenance/scheduled");
    const code =
      result.event.confirmationStatus === "CONFIRMED"
        ? "finish_confirmed"
        : "finish_reported";
    redirect(`/dashboard/maintenance?success=${code}`);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Unable to report maintenance finish.";
    redirect(`/dashboard/maintenance?error=${encodeURIComponent(msg)}`);
  }
}
