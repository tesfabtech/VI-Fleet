"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { createFuelRequest } from "@/lib/fuel/request-service";
import { requireAuthorizationContext } from "@/lib/rbac";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(formData: FormData, name: string): number | null {
  const value = text(formData, name);
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function createFuelRequestAction(formData: FormData): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    redirect("/transport/fuel/requests/new?error=Select%20an%20organization%20before%20continuing");
  }

  const vehicleId = text(formData, "vehicleId");
  const driverId = text(formData, "driverId") || null;
  const tripId = text(formData, "tripId") || null;
  const requestType = text(formData, "requestType") as "TRIP_BASED" | "DAILY_OPERATION";
  const fuelType = text(formData, "fuelType") as "PETROL" | "DIESEL" | "ELECTRICITY";
  const estimatedLiters = numberValue(formData, "estimatedLiters");
  const estimatedUnitPrice = numberValue(formData, "estimatedUnitPrice");
  const estimatedTotalCost = numberValue(formData, "estimatedTotalCost");
  const currentOdometer = numberValue(formData, "currentOdometer");
  const distanceKm = numberValue(formData, "distanceKm");
  const consumptionRate = numberValue(formData, "consumptionRate");
  const consumptionRateSource = text(formData, "consumptionRateSource") || null;
  const calculationSnapshotText = text(formData, "calculationSnapshot");
  const purpose = text(formData, "purpose");
  const requestedDate = text(formData, "requestedDate");

  if (!vehicleId || !estimatedLiters || estimatedLiters <= 0 || !purpose || purpose.length < 3) {
    redirect("/transport/fuel/requests/new?error=Complete%20the%20required%20fuel%20request%20fields");
  }
  if (!["TRIP_BASED", "DAILY_OPERATION"].includes(requestType)) {
    redirect("/transport/fuel/requests/new?error=Choose%20a%20valid%20request%20type");
  }
  if (!["PETROL", "DIESEL", "ELECTRICITY"].includes(fuelType)) {
    redirect("/transport/fuel/requests/new?error=Choose%20a%20valid%20fuel%20type");
  }
  if (estimatedUnitPrice !== null && estimatedUnitPrice < 0) {
    redirect("/transport/fuel/requests/new?error=Estimated%20unit%20price%20cannot%20be%20negative");
  }

  try {
    let calculationSnapshot = null;
    if (calculationSnapshotText) {
      try {
        calculationSnapshot = JSON.parse(calculationSnapshotText);
      } catch {
        calculationSnapshot = null;
      }
    }
    await createFuelRequest(context.organizationId, {
      userId: context.userId,
      actorLabel: context.userName || context.userEmail || "User",
    }, {
      vehicleId,
      driverId,
      tripId,
      requestType,
      fuelType,
      estimatedLiters,
      estimatedUnitPrice,
      estimatedTotalCost:
        estimatedUnitPrice !== null
          ? estimatedLiters * estimatedUnitPrice
          : estimatedTotalCost,
      currentOdometer,
      distanceKm,
      consumptionRate,
      consumptionRateSource,
      calculationSnapshot,
      purpose,
      requestedDate: requestedDate ? new Date(requestedDate) : new Date(),
      idempotencyKey: randomUUID(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to submit the fuel request.";
    redirect(`/transport/fuel/requests/new?error=${encodeURIComponent(message)}`);
  }

  redirect("/transport/fuel/requests?success=created");
}
