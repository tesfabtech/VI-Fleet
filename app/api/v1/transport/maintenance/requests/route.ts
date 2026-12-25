import { NextRequest, NextResponse } from "next/server";
import type { MaintenanceRequestStatus, MaintenanceType, MaintenanceUrgency } from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  createMaintenanceRequest,
  decideMaintenanceRequest,
  completeMaintenanceRequest,
  cancelMaintenanceRequest,
  getMaintenanceRequests,
  getMaintenanceRequestById,
} from "@/lib/maintenance/request-service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

const STATUSES: readonly MaintenanceRequestStatus[] = [
  "PENDING",
  "CHANGES_REQUESTED",
  "APPROVED",
  "REJECTED",
  "COMPLETED",
  "CANCELLED",
];
const TYPES: readonly MaintenanceType[] = [
  "PREVENTIVE",
  "CORRECTIVE",
  "INSPECTION",
  "OTHER",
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
    const requestedByIdParam = sp.get("requestedById")?.trim();
    if (requestedByIdParam && !isValidUuid(requestedByIdParam)) {
      throw new ValidationError("Invalid requestedById filter.");
    }

    const statusParam = sp.get("status")?.toUpperCase();
    const typeParam = sp.get("maintenanceType")?.toUpperCase();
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

    const data = await getMaintenanceRequests(organizationId, page, pageSize, {
      search,
      vehicleId: vehicleIdParam || undefined,
      status: STATUSES.find((s) => s === statusParam) || undefined,
      maintenanceType: TYPES.find((t) => t === typeParam) || undefined,
      requestedById: requestedByIdParam || undefined,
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

    const vehicleId = body.vehicleId as string | undefined;
    if (!vehicleId || !isValidUuid(vehicleId)) {
      throw new ValidationError(
        "vehicleId is required and must be a valid UUID.",
      );
    }

    const maintenanceType = (body.maintenanceType as string) || "CORRECTIVE";
    if (!TYPES.includes(maintenanceType as MaintenanceType)) {
      throw new ValidationError(
        `Invalid maintenanceType. Must be one of: ${TYPES.join(", ")}.`,
      );
    }

    const title = String(body.title || "").trim();
    if (!title) {
      throw new ValidationError("title is required.");
    }

    const description = body.description
      ? String(body.description).trim()
      : null;

    const estimatedCost = body.estimatedCost
      ? Number(body.estimatedCost)
      : null;
    if (estimatedCost !== null && (!Number.isFinite(estimatedCost) || estimatedCost < 0)) {
      throw new ValidationError("estimatedCost must be a non-negative number.");
    }

    const requestedDate = body.requestedDate
      ? new Date(String(body.requestedDate))
      : new Date();
    if (isNaN(requestedDate.getTime())) {
      throw new ValidationError("Invalid requestedDate.");
    }

    const preferredServiceDate = body.preferredServiceDate
      ? new Date(String(body.preferredServiceDate))
      : null;
    if (preferredServiceDate && isNaN(preferredServiceDate.getTime())) {
      throw new ValidationError("Invalid preferredServiceDate.");
    }

    const linkedScheduleId = body.linkedScheduleId
      ? String(body.linkedScheduleId)
      : undefined;
    if (linkedScheduleId && !isValidUuid(linkedScheduleId)) {
      throw new ValidationError("Invalid linkedScheduleId.");
    }

    const linkedRecordId = body.linkedRecordId
      ? String(body.linkedRecordId)
      : undefined;
    if (linkedRecordId && !isValidUuid(linkedRecordId)) {
      throw new ValidationError("Invalid linkedRecordId.");
    }

    const issueCategory = body.issueCategory
      ? String(body.issueCategory).trim()
      : undefined;
    if (issueCategory && issueCategory.length > 100) {
      throw new ValidationError("issueCategory must not exceed 100 characters.");
    }

    const urgency = body.urgency
      ? String(body.urgency).toUpperCase()
      : "MEDIUM";
    const validUrgencies = ["LOW", "MEDIUM", "HIGH", "URGENT"];
    if (!validUrgencies.includes(urgency)) {
      throw new ValidationError("urgency must be one of: LOW, MEDIUM, HIGH, URGENT.");
    }

    const odometer = body.odometer !== undefined && body.odometer !== null
      ? Number(body.odometer)
      : null;
    if (odometer !== null && (!Number.isFinite(odometer) || odometer < 0)) {
      throw new ValidationError("odometer must be a non-negative number.");
    }

    const beneficiaryId = body.beneficiaryId
      ? String(body.beneficiaryId)
      : undefined;
    if (beneficiaryId && !isValidUuid(beneficiaryId)) {
      throw new ValidationError("Invalid beneficiaryId.");
    }

    const idempotencyKey = body.idempotencyKey
      ? String(body.idempotencyKey)
      : undefined;

    const result = await createMaintenanceRequest(organizationId, actor, {
      vehicleId,
      maintenanceType: maintenanceType as MaintenanceType,
      title,
      description,
      estimatedCost,
      requestedDate,
      preferredServiceDate,
      linkedScheduleId,
      linkedRecordId,
      idempotencyKey,
      issueCategory,
      urgency: urgency as MaintenanceUrgency,
      odometer,
      beneficiaryId,
    });

    return jsonSuccess(
      {
        maintenanceRequest: result.request,
        deduplicated: result.deduplicated,
      },
      result.deduplicated
        ? "Existing maintenance request returned (idempotent)."
        : "Maintenance request created.",
      result.deduplicated ? 200 : 201,
    );
  } catch (err) {
    return jsonError(err);
  }
}
