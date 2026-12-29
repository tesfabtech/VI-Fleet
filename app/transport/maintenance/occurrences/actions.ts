"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  authorizePreventiveOccurrence,
  deferPreventiveOccurrence,
} from "@/lib/maintenance/preventive-authorization-service";
import {
  confirmMaintenanceEvent,
  rejectMaintenanceEvent,
} from "@/lib/maintenance/execution-event-service";

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export async function authorizePreventiveOccurrenceAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/maintenance/scheduled?error=Missing%20organization%20context.");
  }

  const occurrenceId = text(formData, "occurrenceId");
  const notes = text(formData, "notes") || null;
  const assignedPersonnelId = text(formData, "assignedPersonnelId") || null;

  try {
    const result = await authorizePreventiveOccurrence({
      organizationId: context.organizationId,
      occurrenceId,
      actorId: context.userId,
      actorName: context.userName || context.userEmail || "Transport Manager",
      notes,
      assignedPersonnelId,
    });
    revalidatePath("/transport/maintenance/scheduled");
    revalidatePath("/transport/maintenance/requests");
    redirect(
      `/transport/maintenance/scheduled?success=${encodeURIComponent(
        result.deduplicated
          ? "Occurrence was already authorized."
          : `Authorized and work order ${result.occurrence.workOrderNumber} issued.`,
      )}`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to authorize occurrence.";
    redirect(`/transport/maintenance/scheduled?error=${encodeURIComponent(msg)}`);
  }
}

export async function deferPreventiveOccurrenceAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/maintenance/scheduled?error=Missing%20organization%20context.");
  }

  const occurrenceId = text(formData, "occurrenceId");
  const reason = text(formData, "reason");
  const postponedDueDateRaw = text(formData, "postponedDueDate");
  const postponedDueDate = postponedDueDateRaw
    ? new Date(`${postponedDueDateRaw}T00:00:00.000Z`)
    : null;

  try {
    await deferPreventiveOccurrence({
      organizationId: context.organizationId,
      occurrenceId,
      actorId: context.userId,
      reason,
      postponedDueDate:
        postponedDueDate && !Number.isNaN(postponedDueDate.getTime())
          ? postponedDueDate
          : null,
    });
    revalidatePath("/transport/maintenance/scheduled");
    redirect("/transport/maintenance/scheduled?success=Occurrence%20deferred.");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to defer occurrence.";
    redirect(`/transport/maintenance/scheduled?error=${encodeURIComponent(msg)}`);
  }
}

export async function confirmMaintenanceEventAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/maintenance/scheduled?error=Missing%20organization%20context.");
  }

  const eventId = text(formData, "eventId");
  try {
    await confirmMaintenanceEvent({
      organizationId: context.organizationId,
      eventId,
      actorId: context.userId,
    });
    revalidatePath("/transport/maintenance/scheduled");
    revalidatePath("/transport/vehicles");
    redirect("/transport/maintenance/scheduled?success=Execution%20event%20confirmed.");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to confirm event.";
    redirect(`/transport/maintenance/scheduled?error=${encodeURIComponent(msg)}`);
  }
}

export async function rejectMaintenanceEventAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/maintenance/scheduled?error=Missing%20organization%20context.");
  }

  const eventId = text(formData, "eventId");
  const reason = text(formData, "reason");
  try {
    await rejectMaintenanceEvent({
      organizationId: context.organizationId,
      eventId,
      actorId: context.userId,
      reason,
    });
    revalidatePath("/transport/maintenance/scheduled");
    redirect("/transport/maintenance/scheduled?success=Execution%20event%20rejected.");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to reject event.";
    redirect(`/transport/maintenance/scheduled?error=${encodeURIComponent(msg)}`);
  }
}
