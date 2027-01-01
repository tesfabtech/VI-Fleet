"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ExpenditureVerificationAction } from "@prisma/client";
import {
  decideExpenditureRevision,
  saveFuelEvidenceDraft,
  submitFuelEvidenceDraft,
} from "@/lib/evidence/report-revision-service";
import { requireAuthorizationContext } from "@/lib/rbac";

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export async function saveFuelDraftAction(formData: FormData): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/fuel/purchase-reports?error=Missing%20organization%20context.");
  }

  const reportId = text(formData, "reportId");
  const fuelRequestId = text(formData, "fuelRequestId");
  const transactionDateRaw = text(formData, "transactionDate");

  try {
    await saveFuelEvidenceDraft({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      actorOrganizationId: context.organizationId,
      fuelRequestId,
      actualLiters: text(formData, "actualLiters"),
      actualUnitPrice: text(formData, "actualUnitPrice"),
      actualTotalCost: text(formData, "actualTotalCost"),
      actualOdometer: text(formData, "actualOdometer") || null,
      transactionDate: transactionDateRaw
        ? new Date(transactionDateRaw)
        : new Date(),
      stationProvider: text(formData, "stationProvider"),
      supplierPhone: text(formData, "supplierPhone"),
      receiptNumber: text(formData, "receiptNumber") || null,
      paymentReference: text(formData, "paymentReference") || null,
    });
    revalidatePath(`/transport/fuel/purchase-reports/${reportId}`);
    revalidatePath("/transport/fuel/purchase-reports");
    redirect(
      `/transport/fuel/purchase-reports/${reportId}?success=Draft%20saved.`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to save fuel draft.";
    redirect(
      `/transport/fuel/purchase-reports/${reportId}?error=${encodeURIComponent(msg)}`,
    );
  }
}

export async function decideFuelRevisionAction(formData: FormData): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/fuel/purchase-reports?error=Missing%20organization%20context.");
  }

  const reportId = text(formData, "reportId");
  const revisionId = text(formData, "revisionId");
  const action = text(formData, "action").toUpperCase() as ExpenditureVerificationAction;
  const reason = text(formData, "reason") || null;

  try {
    await decideExpenditureRevision({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      actorOrganizationId: context.organizationId,
      revisionId,
      action,
      reason,
    });
    revalidatePath(`/transport/fuel/purchase-reports/${reportId}`);
    revalidatePath("/transport/fuel/purchase-reports");
    redirect(
      `/transport/fuel/purchase-reports/${reportId}?success=${encodeURIComponent(
        `Evidence ${action.toLowerCase()}ed.`,
      )}`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to record decision.";
    redirect(
      `/transport/fuel/purchase-reports/${reportId}?error=${encodeURIComponent(msg)}`,
    );
  }
}

export async function submitFuelDraftAction(formData: FormData): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/fuel/purchase-reports?error=Missing%20organization%20context.");
  }

  const reportId = text(formData, "reportId");
  const idempotencyKey = text(formData, "idempotencyKey") || null;
  try {
    await submitFuelEvidenceDraft({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      actorOrganizationId: context.organizationId,
      reportId,
      idempotencyKey,
    });
    revalidatePath(`/transport/fuel/purchase-reports/${reportId}`);
    revalidatePath("/transport/fuel/purchase-reports");
    redirect(
      `/transport/fuel/purchase-reports/${reportId}?success=Evidence%20submitted%20for%20verification.`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to submit evidence draft.";
    redirect(
      `/transport/fuel/purchase-reports/${reportId}?error=${encodeURIComponent(msg)}`,
    );
  }
}
