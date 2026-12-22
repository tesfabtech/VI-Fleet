"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthorizationContext } from "@/lib/rbac";
import { approveFuelRequest, rejectFuelRequest } from "@/lib/fuel/request-service";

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
