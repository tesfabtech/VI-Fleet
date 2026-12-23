"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS, requireAuthorizationContext } from "@/lib/rbac";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function updateFuelConsumptionConfiguration(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    redirect("/transport/fuel/prices?error=Organization%20not%20selected");
  }

  const canManage =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, {
      organizationId: context.organizationId,
    }) ||
    context.hasPermission(PERMISSIONS.ORG_UPDATE, {
      organizationId: context.organizationId,
    });

  if (!canManage) {
    redirect(
      "/transport/fuel/prices?error=You%20do%20not%20have%20permission%20to%20update%20fuel%20configuration",
    );
  }

  const smallRate = Number(text(formData, "smallVehicleConsumption"));
  const largeRate = Number(text(formData, "largeVehicleConsumption"));
  const reservePercent = Number(text(formData, "fuelReservePercent"));

  if (
    !Number.isFinite(smallRate) ||
    smallRate <= 0 ||
    !Number.isFinite(largeRate) ||
    largeRate <= 0
  ) {
    redirect(
      "/transport/fuel/prices?error=Consumption%20rates%20must%20be%20positive",
    );
  }
  if (
    !Number.isFinite(reservePercent) ||
    reservePercent < 0 ||
    reservePercent > 100
  ) {
    redirect(
      "/transport/fuel/prices?error=Reserve%20allowance%20must%20be%20between%200%25%20and%20100%25",
    );
  }

  const updated = await prisma.organization.updateMany({
    where: {
      id: context.organizationId,
      deletedAt: null,
    },
    data: {
      smallVehicleConsumptionLPer100Km: smallRate,
      largeVehicleConsumptionLPer100Km: largeRate,
      fuelReservePercent: reservePercent,
      fuelSettingsUpdatedById: context.userId,
    },
  });

  if (updated.count !== 1) {
    redirect(
      "/transport/fuel/prices?error=Fuel%20configuration%20could%20not%20be%20updated",
    );
  }

  redirect("/transport/fuel/prices?success=fuel-config-updated");
}
