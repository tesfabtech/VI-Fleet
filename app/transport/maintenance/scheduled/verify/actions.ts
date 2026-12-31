"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { verifyMaintenanceCostReport } from "@/lib/maintenance/cost-report-service";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function verifyMaintenanceScheduleAction(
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
      "/transport/maintenance/scheduled?error=Select%20an%20organization%20before%20continuing",
    );
  }

  const scheduleId = text(formData, "scheduleId");
  const action = text(formData, "action"); // VERIFY | RETURN | REJECT
  const notes = text(formData, "verificationNotes") || null;

  if (!scheduleId) {
    redirect(
      "/transport/maintenance/scheduled?error=Schedule%20is%20required.",
    );
  }
  if (!action || !["VERIFY", "RETURN", "REJECT"].includes(action)) {
    redirect(
      "/transport/maintenance/scheduled?error=Invalid%20verification%20action.",
    );
  }

  // Find the schedule and its linked cost report
  const schedule = await prisma.maintenanceSchedule.findFirst({
    where: {
      id: scheduleId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    include: {
      maintenanceRequests: {
        where: { deletedAt: null },
        include: {
          costReport: true,
        },
      },
    },
  });

  if (!schedule) {
    redirect(
      "/transport/maintenance/scheduled?error=Schedule%20not%20found.",
    );
  }

  const costReport = schedule.maintenanceRequests[0]?.costReport;
  if (!costReport) {
    redirect(
      "/transport/maintenance/scheduled?error=No%20cost%20report%20found%20for%20this%20schedule.",
    );
  }

  if (costReport.verificationStatus !== "PENDING") {
    redirect(
      `/transport/maintenance/scheduled?error=Cost%20report%20is%20already%20${costReport.verificationStatus.toLowerCase()}.`,
    );
  }

  try {
    // Verify/Return/Reject the cost report
    await verifyMaintenanceCostReport(
      context.organizationId,
      {
        userId: context.userId,
        actorLabel:
          context.userName || context.userEmail || "User",
      },
      {
        reportId: costReport.id,
        action: action as "VERIFY" | "RETURN" | "REJECT",
        notes,
      },
    );

    // If verified and the schedule is one-time (NOT recurring), mark COMPLETED.
    // Recurring schedules remain SCHEDULED on their advanced cycle managed by execution-event-service.
    if (action === "VERIFY" && !schedule.isRecurring) {
      await prisma.maintenanceSchedule.updateMany({
        where: {
          id: scheduleId,
          organizationId: context.organizationId,
          isRecurring: false,
        },
        data: { status: "COMPLETED" },
      });
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to process verification.";
    redirect(
      `/transport/maintenance/scheduled?error=${encodeURIComponent(message)}`,
    );
  }

  revalidatePath("/transport/maintenance/requests");
  revalidatePath("/transport/maintenance/scheduled");
  revalidatePath("/transport/vehicles");
  revalidatePath("/transport/maintenance/schedule/eligible");
  redirect(
    `/transport/maintenance/scheduled?success=Maintenance%20${action.toLowerCase()}%20successfully.`,
  );
}