"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ExpenditureVerificationAction } from "@prisma/client";
import type { MaintenancePartLineInput } from "@/lib/evidence/expenditure-lifecycle";
import {
  decideExpenditureRevision,
  saveMaintenanceEvidenceDraft,
  submitMaintenanceEvidenceDraft,
} from "@/lib/evidence/report-revision-service";
import { requireAuthorizationContext } from "@/lib/rbac";

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function parseParts(fd: FormData): MaintenancePartLineInput[] {
  const raw = text(fd, "partsJson");
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("Invalid parts line items payload.");
  }
  return parsed as MaintenancePartLineInput[];
}

export async function saveMaintenanceDraftAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/maintenance/cost-reports?error=Missing%20organization%20context.");
  }

  const reportId = text(formData, "reportId");
  const maintenanceRequestId = text(formData, "maintenanceRequestId");
  const serviceDateRaw = text(formData, "serviceDate");
  const daysRaw = Number(text(formData, "daysInGarage") || "0");

  try {
    const parts = parseParts(formData);
    await saveMaintenanceEvidenceDraft({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      actorOrganizationId: context.organizationId,
      maintenanceRequestId,
      actualCost: text(formData, "actualCost"),
      parts,
      labourCost: text(formData, "labourCost") || "0",
      otherCharges: text(formData, "otherCharges") || "0",
      serviceProvider: text(formData, "serviceProvider"),
      serviceProviderPhone: text(formData, "serviceProviderPhone"),
      serviceDate: serviceDateRaw ? new Date(serviceDateRaw) : new Date(),
      odometer: text(formData, "odometer") || null,
      workReport: text(formData, "workReport"),
      daysInGarage: Number.isInteger(daysRaw) ? daysRaw : -1,
    });
    revalidatePath(`/transport/maintenance/cost-reports/${reportId}`);
    revalidatePath("/transport/maintenance/cost-reports");
    redirect(
      `/transport/maintenance/cost-reports/${reportId}?success=Draft%20saved.`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to save maintenance draft.";
    redirect(
      `/transport/maintenance/cost-reports/${reportId}?error=${encodeURIComponent(msg)}`,
    );
  }
}

export async function submitMaintenanceDraftAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/maintenance/cost-reports?error=Missing%20organization%20context.");
  }

  const reportId = text(formData, "reportId");
  const maintenanceRequestId = text(formData, "maintenanceRequestId");
  const serviceDateRaw = text(formData, "serviceDate");
  const daysRaw = Number(text(formData, "daysInGarage") || "0");
  const idempotencyKey = text(formData, "idempotencyKey") || null;

  try {
    const parts = parseParts(formData);
    // Ensure latest draft values are persisted and validated before creating the immutable revision
    await saveMaintenanceEvidenceDraft({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      actorOrganizationId: context.organizationId,
      maintenanceRequestId,
      actualCost: text(formData, "actualCost"),
      parts,
      labourCost: text(formData, "labourCost") || "0",
      otherCharges: text(formData, "otherCharges") || "0",
      serviceProvider: text(formData, "serviceProvider"),
      serviceProviderPhone: text(formData, "serviceProviderPhone"),
      serviceDate: serviceDateRaw ? new Date(serviceDateRaw) : new Date(),
      odometer: text(formData, "odometer") || null,
      workReport: text(formData, "workReport"),
      daysInGarage: Number.isInteger(daysRaw) ? daysRaw : -1,
    });

    await submitMaintenanceEvidenceDraft({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      actorOrganizationId: context.organizationId,
      reportId,
      parts,
      idempotencyKey,
    });
    revalidatePath(`/transport/maintenance/cost-reports/${reportId}`);
    revalidatePath("/transport/maintenance/cost-reports");
    redirect(
      `/transport/maintenance/cost-reports/${reportId}?success=Evidence%20submitted%20for%20verification.`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to submit maintenance draft.";
    redirect(
      `/transport/maintenance/cost-reports/${reportId}?error=${encodeURIComponent(msg)}`,
    );
  }
}

export async function decideMaintenanceRevisionAction(
  formData: FormData,
): Promise<void> {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }
  if (!context.organizationId) {
    redirect("/transport/maintenance/cost-reports?error=Missing%20organization%20context.");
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
    revalidatePath(`/transport/maintenance/cost-reports/${reportId}`);
    revalidatePath("/transport/maintenance/cost-reports");
    redirect(
      `/transport/maintenance/cost-reports/${reportId}?success=${encodeURIComponent(
        `Evidence ${action.toLowerCase()}ed.`,
      )}`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to record decision.";
    redirect(
      `/transport/maintenance/cost-reports/${reportId}?error=${encodeURIComponent(msg)}`,
    );
  }
}
