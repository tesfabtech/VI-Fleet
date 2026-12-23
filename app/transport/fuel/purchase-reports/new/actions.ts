"use server";

import { redirect } from "next/navigation";
import { createFuelPurchaseReport } from "@/lib/fuel/purchase-report-service";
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
  const vehicleId = text(formData, "vehicleId");
  const fuelRecordId = text(formData, "fuelRecordId") || null;
  const actualLiters = numberValue(formData, "actualLiters");
  const actualUnitPrice = numberValue(formData, "actualUnitPrice");
  const actualTotalCost = numberValue(formData, "actualTotalCost");
  const actualOdometer = numberValue(formData, "actualOdometer");
  const transactionDate = text(formData, "transactionDate");

  if (
    !fuelRequestId ||
    !vehicleId ||
    actualLiters === null ||
    actualLiters <= 0 ||
    actualUnitPrice === null ||
    actualUnitPrice < 0 ||
    actualTotalCost === null ||
    actualTotalCost < 0
  ) {
    redirect(
      "/transport/fuel/purchase-reports/new?error=Complete%20the%20required%20purchase%20report%20fields",
    );
  }

  try {
    await createFuelPurchaseReport(
      context.organizationId,
      {
        userId: context.userId,
        actorLabel: context.userName || context.userEmail || "User",
      },
      {
        fuelRequestId,
        vehicleId,
        fuelRecordId,
        actualLiters,
        actualUnitPrice,
        actualTotalCost,
        actualOdometer,
        transactionDate: transactionDate
          ? new Date(transactionDate)
          : new Date(),
        stationProvider: text(formData, "stationProvider") || null,
        receiptNumber: text(formData, "receiptNumber") || null,
        paymentReference: text(formData, "paymentReference") || null,
      },
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unable to submit the fuel purchase report.";
    redirect(
      `/transport/fuel/purchase-reports/new?error=${encodeURIComponent(message)}`,
    );
  }

  redirect("/transport/fuel/purchase-reports?success=created");
}
