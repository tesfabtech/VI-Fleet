"use server";

import { redirect } from "next/navigation";
import { saveFuelEvidenceDraft } from "@/lib/evidence/report-revision-service";
import { requireAuthorizationContext } from "@/lib/rbac";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(formData: FormData, name: string): number | null {
  const raw = text(formData, name);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/**
 * Creates or updates a Fuel evidence DRAFT using the immutable revision architecture.
 * Never creates a SUBMITTED report directly; the requester uploads required receipt
 * evidence on the detail page and submits an immutable revision.
 */
export async function submitFuelPurchaseReportAction(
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
      "/transport/fuel/purchase-reports/new?error=Select%20an%20organization%20before%20continuing",
    );
  }

  const fuelRequestId = text(formData, "fuelRequestId");
  const actualLiters = numberValue(formData, "actualLiters");
  const actualUnitPrice = numberValue(formData, "actualUnitPrice");
  const actualTotalCost = numberValue(formData, "actualTotalCost");
  const actualOdometer = numberValue(formData, "actualOdometer");
  const transactionDate = text(formData, "transactionDate");
  const stationProvider = text(formData, "stationProvider");
  const supplierPhone = text(formData, "supplierPhone");

  if (
    !fuelRequestId ||
    actualLiters === null ||
    actualLiters <= 0 ||
    actualUnitPrice === null ||
    actualUnitPrice < 0 ||
    actualTotalCost === null ||
    actualTotalCost < 0 ||
    !stationProvider ||
    !supplierPhone
  ) {
    redirect(
      "/transport/fuel/purchase-reports/new?error=Complete%20the%20required%20fuel%20draft%20fields%20including%20supplier%20name%20and%20phone.",
    );
  }

  let draftId: string;
  try {
    const draft = await saveFuelEvidenceDraft({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      actorOrganizationId: context.organizationId,
      fuelRequestId,
      actualLiters,
      actualUnitPrice,
      actualTotalCost,
      actualOdometer,
      transactionDate: transactionDate
        ? new Date(transactionDate)
        : new Date(),
      stationProvider,
      supplierPhone,
      receiptNumber: text(formData, "receiptNumber") || null,
      paymentReference: text(formData, "paymentReference") || null,
    });
    draftId = draft.id;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unable to save the fuel evidence draft.";
    redirect(
      `/transport/fuel/purchase-reports/new?error=${encodeURIComponent(message)}`,
    );
  }

  redirect(
    `/transport/fuel/purchase-reports/${draftId}?success=${encodeURIComponent(
      "Draft saved. Upload your receipt attachment and submit the draft for verification.",
    )}`,
  );
}
