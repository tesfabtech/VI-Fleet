"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  approveFuelRequest,
  rejectFuelRequest,
  resubmitFuelRequest,
} from "@/lib/fuel/request-service";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalNumber(formData: FormData, name: string): number | null | undefined {
  const raw = text(formData, name);
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export async function approveFuelRequestAction(formData: FormData) {
  const requestId = String(formData.get("requestId") || "");
  const context = await requireAuthorizationContext();
  if (!context.organizationId) redirect("/login");

  await approveFuelRequest(
    context.organizationId,
    {
      userId: context.userId,
      actorLabel: context.userName || context.userEmail || "User",
    },
    { requestId },
  );
  revalidatePath("/transport/fuel/requests");
  redirect("/transport/fuel/requests?success=approved");
}

export async function rejectFuelRequestAction(formData: FormData) {
  const requestId = String(formData.get("requestId") || "");
  const reason = String(formData.get("rejectionReason") || "").trim();
  const context = await requireAuthorizationContext();
  if (!context.organizationId) redirect("/login");

  if (reason.length < 3) {
    redirect(
      `/transport/fuel/requests/${requestId}?error=${encodeURIComponent("A rejection reason (at least 3 characters) is required.")}`,
    );
  }

  await rejectFuelRequest(
    context.organizationId,
    {
      userId: context.userId,
      actorLabel: context.userName || context.userEmail || "User",
    },
    { requestId, reason },
  );
  revalidatePath("/transport/fuel/requests");
  redirect("/transport/fuel/requests?success=rejected");
}

export async function resubmitFuelRequestAction(formData: FormData) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId) redirect("/login");

  const requestId = text(formData, "requestId");
  if (!UUID_REGEX.test(requestId)) {
    redirect(`/transport/fuel/requests?error=${encodeURIComponent("Invalid fuel request ID.")}`);
  }

  const purpose = text(formData, "purpose");
  const estimatedLitersRaw = text(formData, "estimatedLiters");
  const estimatedLiters = Number(estimatedLitersRaw);
  const estimatedUnitPrice = optionalNumber(formData, "estimatedUnitPrice");
  const estimatedTotalCost = optionalNumber(formData, "estimatedTotalCost");
  const currentOdometer = optionalNumber(formData, "currentOdometer");
  const requestedDateRaw = text(formData, "requestedDate");
  const comment = text(formData, "comment") || null;

  if (!purpose || purpose.length < 3) {
    redirect(
      `/transport/fuel/requests/${requestId}?error=${encodeURIComponent("Purpose must be at least 3 characters.")}`,
    );
  }
  if (!estimatedLitersRaw || !Number.isFinite(estimatedLiters) || estimatedLiters <= 0) {
    redirect(
      `/transport/fuel/requests/${requestId}?error=${encodeURIComponent("Estimated quantity must be greater than zero.")}`,
    );
  }
  if (estimatedUnitPrice !== undefined && estimatedUnitPrice !== null && (Number.isNaN(estimatedUnitPrice) || estimatedUnitPrice < 0)) {
    redirect(
      `/transport/fuel/requests/${requestId}?error=${encodeURIComponent("Estimated unit price cannot be negative.")}`,
    );
  }
  if (estimatedTotalCost !== undefined && estimatedTotalCost !== null && (Number.isNaN(estimatedTotalCost) || estimatedTotalCost < 0)) {
    redirect(
      `/transport/fuel/requests/${requestId}?error=${encodeURIComponent("Estimated total cost cannot be negative.")}`,
    );
  }
  if (currentOdometer !== undefined && currentOdometer !== null && (Number.isNaN(currentOdometer) || currentOdometer <= 0)) {
    redirect(
      `/transport/fuel/requests/${requestId}?error=${encodeURIComponent("Current odometer must be a positive number.")}`,
    );
  }

  let requestedDate: Date | undefined;
  if (requestedDateRaw) {
    requestedDate = new Date(requestedDateRaw);
    if (Number.isNaN(requestedDate.getTime())) {
      redirect(
        `/transport/fuel/requests/${requestId}?error=${encodeURIComponent("Please provide a valid requested date.")}`,
      );
    }
  }

  let result;
  try {
    result = await resubmitFuelRequest(
      context.organizationId,
      {
        userId: context.userId,
        actorLabel: context.userName || context.userEmail || "User",
      },
      {
        requestId,
        purpose,
        estimatedLiters,
        estimatedUnitPrice,
        estimatedTotalCost,
        currentOdometer,
        requestedDate,
        comment,
      },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to resubmit fuel request.";
    redirect(
      `/transport/fuel/requests/${requestId}?error=${encodeURIComponent(message)}`,
    );
  }

  revalidatePath("/transport/fuel/requests");
  revalidatePath(`/transport/fuel/requests/${requestId}`);
  revalidatePath("/approvals");
  if (result.workflowInstance?.id) {
    revalidatePath(`/approvals/${result.workflowInstance.id}`);
  }

  redirect(
    `/transport/fuel/requests/${requestId}?success=${result.autoApproved ? "resubmitted_approved" : "resubmitted"}`,
  );
}
