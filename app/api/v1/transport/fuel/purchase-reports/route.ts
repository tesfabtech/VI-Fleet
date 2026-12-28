import { NextRequest, NextResponse } from "next/server";
import type { PurchaseReportStatus, VerificationStatus } from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  createFuelPurchaseReport,
  verifyFuelPurchaseReport,
  getFuelPurchaseReports,
  getFuelPurchaseReportById,
} from "@/lib/fuel/purchase-report-service";
import { uploadEvidence, listEvidenceForEntity } from "@/lib/evidence/service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

const STATUSES: readonly PurchaseReportStatus[] = [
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
    const fuelRequestIdParam = sp.get("fuelRequestId")?.trim();
    if (fuelRequestIdParam && !isValidUuid(fuelRequestIdParam)) {
      throw new ValidationError("Invalid fuelRequestId filter.");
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

    const data = await getFuelPurchaseReports(organizationId, page, pageSize, {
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

    const fuelRequestId = body.fuelRequestId as string | undefined;
    if (!fuelRequestId || !isValidUuid(fuelRequestId)) {
      throw new ValidationError(
        "fuelRequestId is required and must be a valid UUID.",
      );
    }

    const vehicleId = body.vehicleId as string | undefined;
    if (!vehicleId || !isValidUuid(vehicleId)) {
      throw new ValidationError(
        "vehicleId is required and must be a valid UUID.",
      );
    }

    const fuelRecordId = body.fuelRecordId
      ? String(body.fuelRecordId)
      : undefined;
    if (fuelRecordId && !isValidUuid(fuelRecordId)) {
      throw new ValidationError("Invalid fuelRecordId.");
    }

    const actualLiters = Number(body.actualLiters);
    if (!Number.isFinite(actualLiters) || actualLiters <= 0) {
      throw new ValidationError("actualLiters must be a positive number.");
    }

    const actualUnitPrice = Number(body.actualUnitPrice);
    if (!Number.isFinite(actualUnitPrice) || actualUnitPrice < 0) {
      throw new ValidationError("actualUnitPrice must be a non-negative number.");
    }

    const actualTotalCost = Number(body.actualTotalCost);
    if (!Number.isFinite(actualTotalCost) || actualTotalCost < 0) {
      throw new ValidationError("actualTotalCost must be a non-negative number.");
    }

    const actualOdometer = body.actualOdometer
      ? Number(body.actualOdometer)
      : null;
    if (actualOdometer !== null && (!Number.isFinite(actualOdometer) || actualOdometer < 0)) {
      throw new ValidationError("actualOdometer must be a non-negative number.");
    }

    const transactionDate = body.transactionDate
      ? new Date(String(body.transactionDate))
      : new Date();
    if (isNaN(transactionDate.getTime())) {
      throw new ValidationError("Invalid transactionDate.");
    }

    const stationProvider = body.stationProvider
      ? String(body.stationProvider).trim()
      : null;
    const receiptNumber = body.receiptNumber
      ? String(body.receiptNumber).trim()
      : null;
    const paymentReference = body.paymentReference
      ? String(body.paymentReference).trim()
      : null;

    const result = await createFuelPurchaseReport(organizationId, actor, {
      fuelRequestId,
      vehicleId,
      fuelRecordId,
      actualLiters,
      actualUnitPrice,
      actualTotalCost,
      actualOdometer,
      transactionDate,
      stationProvider,
      receiptNumber,
      paymentReference,
    });

    return jsonSuccess(
      {
        purchaseReport: result.report,
      },
      "Fuel purchase report submitted.",
      201,
    );
  } catch (err) {
    return jsonError(err);
  }
}
