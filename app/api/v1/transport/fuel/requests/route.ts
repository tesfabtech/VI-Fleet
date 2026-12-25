import { NextRequest, NextResponse } from "next/server";
import type { FuelRequestStatus, FuelRequestType } from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  createFuelRequest,
  getFuelRequests,
  getFuelRequestById,
  approveFuelRequest,
  rejectFuelRequest,
  cancelFuelRequest,
} from "@/lib/fuel/request-service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

const STATUSES: readonly FuelRequestStatus[] = [
  "PENDING",
  "CHANGES_REQUESTED",
  "APPROVED",
  "PURCHASED",
  "REJECTED",
  "FULFILLED",
  "CANCELLED",
];
const TYPES: readonly FuelRequestType[] = ["TRIP_BASED", "DAILY_OPERATION"];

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
    const driverIdParam = sp.get("driverId")?.trim();
    if (driverIdParam && !isValidUuid(driverIdParam)) {
      throw new ValidationError("Invalid driverId filter.");
    }
    const tripIdParam = sp.get("tripId")?.trim();
    if (tripIdParam && !isValidUuid(tripIdParam)) {
      throw new ValidationError("Invalid tripId filter.");
    }

    const statusParam = sp.get("status")?.toUpperCase();
    const typeParam = sp.get("requestType")?.toUpperCase();
    const fuelTypeParam = sp.get("fuelType")?.toUpperCase();
    const requestedByIdParam = sp.get("requestedById")?.trim();
    if (requestedByIdParam && !isValidUuid(requestedByIdParam)) {
      throw new ValidationError("Invalid requestedById filter.");
    }
    const completionStatusParam = sp.get("completionStatus")?.toUpperCase();
    if (
      completionStatusParam &&
      completionStatusParam !== "AWAITING_COMPLETION" &&
      completionStatusParam !== "COMPLETED"
    ) {
      throw new ValidationError("Invalid completionStatus filter.");
    }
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

    const data = await getFuelRequests(organizationId, page, pageSize, {
      search,
      vehicleId: vehicleIdParam || undefined,
      driverId: driverIdParam || undefined,
      tripId: tripIdParam || undefined,
      status: STATUSES.find((s) => s === statusParam) || undefined,
      requestType: TYPES.find((t) => t === typeParam) || undefined,
      fuelType: fuelTypeParam || undefined,
      requestedById: requestedByIdParam || undefined,
      completionStatus:
        completionStatusParam === "AWAITING_COMPLETION" ||
        completionStatusParam === "COMPLETED"
          ? completionStatusParam
          : undefined,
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
      throw new ValidationError("vehicleId is required and must be a valid UUID.");
    }

    const requestType = (body.requestType as string) || "DAILY_OPERATION";
    if (!TYPES.includes(requestType as FuelRequestType)) {
      throw new ValidationError(
        `Invalid requestType. Must be one of: ${TYPES.join(", ")}.`,
      );
    }

    const fuelType = (body.fuelType as string) || "PETROL";
    if (fuelType !== "PETROL" && fuelType !== "DIESEL") {
      throw new ValidationError("fuelType must be PETROL or DIESEL.");
    }

    const estimatedLiters = Number(body.estimatedLiters);
    if (!Number.isFinite(estimatedLiters) || estimatedLiters <= 0) {
      throw new ValidationError("estimatedLiters must be a positive number.");
    }

    const estimatedUnitPrice = body.estimatedUnitPrice
      ? Number(body.estimatedUnitPrice)
      : null;
    if (
      estimatedUnitPrice !== null &&
      (!Number.isFinite(estimatedUnitPrice) || estimatedUnitPrice < 0)
    ) {
      throw new ValidationError(
        "estimatedUnitPrice must be a non-negative number.",
      );
    }

    const estimatedTotalCost = Number(body.estimatedTotalCost);
    if (!Number.isFinite(estimatedTotalCost) || estimatedTotalCost < 0) {
      throw new ValidationError(
        "estimatedTotalCost must be a non-negative number.",
      );
    }

    const purpose = String(body.purpose || "").trim();
    if (!purpose) {
      throw new ValidationError("purpose is required.");
    }

    const requestedDate = body.requestedDate
      ? new Date(String(body.requestedDate))
      : new Date();
    if (isNaN(requestedDate.getTime())) {
      throw new ValidationError("Invalid requestedDate.");
    }

    const driverId = body.driverId ? String(body.driverId) : undefined;
    if (driverId && !isValidUuid(driverId)) {
      throw new ValidationError("Invalid driverId.");
    }

    const tripId = body.tripId ? String(body.tripId) : undefined;
    if (tripId && !isValidUuid(tripId)) {
      throw new ValidationError("Invalid tripId.");
    }

    const idempotencyKey = body.idempotencyKey
      ? String(body.idempotencyKey)
      : undefined;

    const result = await createFuelRequest(organizationId, actor, {
      vehicleId,
      driverId,
      tripId,
      requestType: requestType as FuelRequestType,
      fuelType,
      estimatedLiters,
      estimatedUnitPrice,
      estimatedTotalCost,
      purpose,
      requestedDate,
      idempotencyKey,
    });

    return jsonSuccess(
      {
        fuelRequest: result.request,
        deduplicated: result.deduplicated,
      },
      result.deduplicated
        ? "Existing fuel request returned (idempotent)."
        : "Fuel request created.",
      result.deduplicated ? 200 : 201,
    );
  } catch (err) {
    return jsonError(err);
  }
}
