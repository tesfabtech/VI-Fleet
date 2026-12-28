import { NextRequest, NextResponse } from "next/server";
import type { CostReportStatus, VerificationStatus } from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  createMaintenanceCostReport,
  verifyMaintenanceCostReport,
  getMaintenanceCostReports,
  getMaintenanceCostReportById,
} from "@/lib/maintenance/cost-report-service";
import { uploadEvidence, listEvidenceForEntity } from "@/lib/evidence/service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

const STATUSES: readonly CostReportStatus[] = [
  "SUBMITTED",
  "VERIFIED",
  "RETURNED",
  "REJECTED",
];
const VERIFICATION_STATUSES: readonly VerificationStatus[] = [
  "PENDING",
  "VERIFIED",
  "RETURNED",
  "REJECTED",
];

async function resolveContext() {
  const context = await requireAuthorizationContext();
  if (!context.organizationId) {
    throw new Error("Operation requires an active organization membership.");
  }
  return {
    organizationId: context.organizationId,
    actor: {
      userId: context.userId,
      actorLabel: context.userName || context.userEmail || "User",
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const { organizationId } = await resolveContext();

    const sp = req.nextUrl.searchParams;
    const pageRaw = Number(sp.get("page") || "1");
    const page = Number.isSafeInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const pageSizeRaw = Number(sp.get("pageSize") || "20");
    const pageSize =
      Number.isSafeInteger(pageSizeRaw) && pageSizeRaw >= 1 && pageSizeRaw <= 100
        ? pageSizeRaw
        : 20;
    const search = sp.get("search")?.trim().slice(0, 100) || undefined;
    const vehicleIdParam = sp.get("vehicleId")?.trim();
    if (vehicleIdParam && !isValidUuid(vehicleIdParam)) {
      throw new ValidationError("Invalid vehicleId filter.");
    }
    const maintenanceRequestIdParam = sp.get("maintenanceRequestId")?.trim();
    if (maintenanceRequestIdParam && !isValidUuid(maintenanceRequestIdParam)) {
      throw new ValidationError("Invalid maintenanceRequestId filter.");
    }
    const submittedByIdParam = sp.get("submittedById")?.trim();
    if (submittedByIdParam && !isValidUuid(submittedByIdParam)) {
      throw new ValidationError("Invalid submittedById filter.");
    }

    const statusParam = sp.get("status")?.toUpperCase();
    const verificationStatusParam = sp.get("verificationStatus")?.toUpperCase();
    const fromParam = sp.get("from")?.trim() || "";
    const toParam = sp.get("to")?.trim() || "";

    let from: Date | undefined;
    let to: Date | undefined;
    if (fromParam) {
      from = new Date(fromParam);
      if (isNaN(from.getTime())) {
        throw new ValidationError("Invalid from date.");
      }
    }
    if (toParam) {
      to = new Date(toParam);
      if (isNaN(to.getTime())) {
        throw new ValidationError("Invalid to date.");
      }
    }
    if (from && to && from > to) {
      throw new ValidationError("Start date cannot be after end date.");
    }

    const data = await getMaintenanceCostReports(organizationId, page, pageSize, {
      search,
      vehicleId: vehicleIdParam || undefined,
      status: STATUSES.find((s) => s === statusParam) || undefined,
      verificationStatus:
        VERIFICATION_STATUSES.find((s) => s === verificationStatusParam) ||
        undefined,
      submittedById: submittedByIdParam || undefined,
      from,
      to,
    });

    return jsonSuccess(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { organizationId, actor } = await resolveContext();

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Expected object");
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Malformed JSON body.", code: "BAD_REQUEST" },
        { status: 400 },
      );
    }

    const maintenanceRequestId = body.maintenanceRequestId as string | undefined;
    if (!maintenanceRequestId || !isValidUuid(maintenanceRequestId)) {
      throw new ValidationError(
        "maintenanceRequestId is required and must be a valid UUID.",
      );
    }

    const vehicleId = body.vehicleId as string | undefined;
    if (!vehicleId || !isValidUuid(vehicleId)) {
      throw new ValidationError(
        "vehicleId is required and must be a valid UUID.",
      );
    }

    const maintenanceRecordId = body.maintenanceRecordId
      ? String(body.maintenanceRecordId)
      : undefined;
    if (maintenanceRecordId && !isValidUuid(maintenanceRecordId)) {
      throw new ValidationError("Invalid maintenanceRecordId.");
    }

    const actualCost = Number(body.actualCost);
    if (!Number.isFinite(actualCost) || actualCost < 0) {
      throw new ValidationError("actualCost must be a non-negative number.");
    }

    const partsCost = body.partsCost !== undefined && body.partsCost !== null
      ? Number(body.partsCost)
      : undefined;
    if (partsCost !== undefined && (!Number.isFinite(partsCost) || partsCost < 0)) {
      throw new ValidationError("partsCost must be a non-negative number.");
    }

    const labourCost = body.labourCost !== undefined && body.labourCost !== null
      ? Number(body.labourCost)
      : undefined;
    if (labourCost !== undefined && (!Number.isFinite(labourCost) || labourCost < 0)) {
      throw new ValidationError("labourCost must be a non-negative number.");
    }

    const otherCharges = body.otherCharges !== undefined && body.otherCharges !== null
      ? Number(body.otherCharges)
      : undefined;
    if (otherCharges !== undefined && (!Number.isFinite(otherCharges) || otherCharges < 0)) {
      throw new ValidationError("otherCharges must be a non-negative number.");
    }

    const serviceProvider = body.serviceProvider
      ? String(body.serviceProvider).trim()
      : null;

    const serviceDate = body.serviceDate
      ? new Date(String(body.serviceDate))
      : new Date();
    if (isNaN(serviceDate.getTime())) {
      throw new ValidationError("Invalid serviceDate.");
    }

    const odometer = body.odometer ? Number(body.odometer) : null;
    if (odometer !== null && (!Number.isFinite(odometer) || odometer < 0)) {
      throw new ValidationError("odometer must be a non-negative number.");
    }

    const description = body.description
      ? String(body.description).trim()
      : null;

    const result = await createMaintenanceCostReport(organizationId, actor, {
      maintenanceRequestId,
      vehicleId,
      maintenanceRecordId,
      actualCost,
      partsCost,
      labourCost,
      otherCharges,
      serviceProvider,
      serviceDate,
      odometer,
      description,
    });

    return jsonSuccess(
      {
        costReport: result.report,
      },
      "Maintenance cost report submitted.",
      201,
    );
  } catch (err) {
    return jsonError(err);
  }
}
