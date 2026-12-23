"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { randomUUID } from "node:crypto";
import { createFuelRequest, confirmFuelRequestPurchase } from "@/lib/fuel/request-service";

export async function createDriverFuelRequestAction(formData: FormData): Promise<void> {
  let authContext;
  try {
    authContext = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!authContext.driver) redirect("/driver/fuel-requests");

  const number = (name: string) => {
    const value = String(formData.get(name) ?? "").trim();
    if (!value) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const text = (name: string) => String(formData.get(name) ?? "").trim();

  try {
    await createFuelRequest(authContext.organizationId, {
      userId: authContext.userId,
      actorLabel: authContext.userName,
    }, {
      vehicleId: text("vehicleId"),
      driverId: authContext.driver.id,
      tripId: text("tripId") || null,
      requestType: text("requestType") as "TRIP_BASED" | "DAILY_OPERATION",
      fuelType: text("fuelType") as "PETROL" | "DIESEL" | "ELECTRICITY",
      estimatedLiters: number("estimatedLiters") ?? 0,
      estimatedUnitPrice: number("estimatedUnitPrice"),
      estimatedTotalCost: number("estimatedTotalCost"),
      currentOdometer: number("currentOdometer"),
      distanceKm: number("distanceKm"),
      consumptionRate: number("consumptionRate"),
      consumptionRateSource: text("consumptionRateSource") || null,
      calculationSnapshot: text("calculationSnapshot") ? JSON.parse(text("calculationSnapshot")) : null,
      purpose: text("purpose"),
      requestedDate: text("requestedDate") ? new Date(text("requestedDate")) : new Date(),
      idempotencyKey: randomUUID(),
    });
  } catch (error) {
    redirect(`/dashboard/fuel-requests/new?error=${encodeURIComponent(error instanceof Error ? error.message : "Unable to submit fuel request.")}`);
  }
  revalidatePath("/dashboard/fuel-requests");
  redirect("/dashboard/fuel-requests?created=1");
}

export async function confirmPurchaseDriverAction(formData: FormData): Promise<void> {
  let authContext;
  try {
    authContext = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!authContext.driver) redirect("/driver/fuel-requests");

  const requestId = String(formData.get("requestId") ?? "").trim();
  if (!requestId) redirect("/dashboard/fuel-requests");

  try {
    await confirmFuelRequestPurchase(
      authContext.organizationId,
      { userId: authContext.userId, actorLabel: authContext.userName },
      requestId,
    );
  } catch (error) {
    redirect(
      `/dashboard/fuel-requests/${requestId}?error=${encodeURIComponent(
        error instanceof Error ? error.message : "Unable to confirm purchase.",
      )}`,
    );
  }

  revalidatePath("/dashboard/fuel-requests");
  revalidatePath(`/dashboard/fuel-requests/${requestId}`);
  redirect("/dashboard/fuel-requests?purchased=1");
}
