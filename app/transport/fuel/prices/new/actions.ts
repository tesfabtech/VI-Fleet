"use server";

import { redirect } from "next/navigation";
import { createFuelPrice } from "@/lib/fuel/price-service";
import { requireAuthorizationContext } from "@/lib/rbac";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function createFuelPriceAction(formData: FormData): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    redirect("/transport/fuel/prices/new?error=Select%20an%20organization%20before%20continuing");
  }

  const fuelType = text(formData, "fuelType").toUpperCase();
  const priceText = text(formData, "pricePerLiter");
  const effectiveFromText = text(formData, "effectiveFrom");
  const source = text(formData, "source") || "Manual Entry";
  const notes = text(formData, "notes") || null;
  const pricePerLiter = Number(priceText);
  const effectiveFrom = new Date(effectiveFromText);

  if (!["PETROL", "DIESEL"].includes(fuelType)) {
    redirect("/transport/fuel/prices/new?error=Choose%20a%20valid%20fuel%20type");
  }
  if (!Number.isFinite(pricePerLiter) || pricePerLiter <= 0) {
    redirect("/transport/fuel/prices/new?error=Enter%20a%20valid%20price");
  }
  if (!effectiveFromText || Number.isNaN(effectiveFrom.getTime())) {
    redirect("/transport/fuel/prices/new?error=Choose%20a%20valid%20effective%20date");
  }

  try {
    await createFuelPrice(
      context.organizationId,
      {
        userId: context.userId,
        actorLabel: context.userName || context.userEmail || "User",
      },
      {
        fuelType,
        pricePerLiter,
        source,
        notes,
        effectiveFrom,
        isCurrent: true,
      },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to save the fuel price.";
    redirect(
      `/transport/fuel/prices/new?error=${encodeURIComponent(message)}`,
    );
  }

  redirect("/transport/fuel/prices?success=created");
}
