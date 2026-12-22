import { NextRequest, NextResponse } from "next/server";
import type { FuelType } from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  getCurrentFuelPrices,
  getFuelPrices,
  createFuelPrice,
  updateFuelPrice,
  getLatestFuelPrice,
} from "@/lib/fuel/price-service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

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
    const fuelTypeParam = sp.get("fuelType")?.toUpperCase();
    const isCurrentParam = sp.get("isCurrent");

    if (sp.get("current") === "true") {
      // Return current prices for both fuel types
      const prices = await getCurrentFuelPrices(organizationId);
      return jsonSuccess(prices);
    }

    const data = await getFuelPrices(organizationId, {
      fuelType: fuelTypeParam as FuelType | undefined,
      isCurrent:
        isCurrentParam !== null ? isCurrentParam === "true" : undefined,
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

    const fuelType = String(body.fuelType || "").toUpperCase();
    if (fuelType !== "PETROL" && fuelType !== "DIESEL") {
      throw new ValidationError("fuelType must be PETROL or DIESEL.");
    }

    const pricePerLiter = Number(body.pricePerLiter);
    if (!Number.isFinite(pricePerLiter) || pricePerLiter <= 0) {
      throw new ValidationError("pricePerLiter must be a positive number.");
    }

    const source = body.source !== undefined ? String(body.source).trim() : undefined;
    if (source !== undefined && !source) {
      throw new ValidationError("source must not be empty.");
    }

    const sourceRegion = body.sourceRegion
      ? String(body.sourceRegion).trim()
      : null;
    const sourceCountry = body.sourceCountry
      ? String(body.sourceCountry).trim()
      : null;
    const notes = body.notes !== undefined ? String(body.notes).trim() : null;

    const effectiveFrom = body.effectiveFrom
      ? new Date(String(body.effectiveFrom))
      : new Date();
    if (isNaN(effectiveFrom.getTime())) {
      throw new ValidationError("Invalid effectiveFrom.");
    }

    const effectiveTo = body.effectiveTo
      ? new Date(String(body.effectiveTo))
      : null;
    if (effectiveTo && isNaN(effectiveTo.getTime())) {
      throw new ValidationError("Invalid effectiveTo.");
    }

    const isCurrent = body.isCurrent === true;

    const created = await createFuelPrice(organizationId, actor, {
      fuelType,
      pricePerLiter,
      source,
      sourceRegion,
      sourceCountry,
      notes,
      effectiveFrom,
      effectiveTo,
      isCurrent,
    });

    return jsonSuccess(
      { fuelPrice: created },
      "Fuel price created.",
      201,
    );
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { organizationId, actor } = await resolveContext();

    const sp = req.nextUrl.searchParams;
    const priceId = sp.get("priceId");
    if (!priceId || !isValidUuid(priceId)) {
      return NextResponse.json(
        { ok: false, error: "priceId is required and must be a valid UUID.", code: "BAD_REQUEST" },
        { status: 400 },
      );
    }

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

    const pricePerLiter = body.pricePerLiter !== undefined && body.pricePerLiter !== null
      ? Number(body.pricePerLiter)
      : undefined;
    if (pricePerLiter !== undefined && (!Number.isFinite(pricePerLiter) || pricePerLiter <= 0)) {
      throw new ValidationError("pricePerLiter must be a positive number.");
    }

    const source = body.source !== undefined
      ? String(body.source).trim()
      : undefined;
    if (source !== undefined && !source) {
      throw new ValidationError("source must not be empty.");
    }

    const sourceRegion = body.sourceRegion !== undefined
      ? String(body.sourceRegion).trim()
      : undefined;
    const sourceCountry = body.sourceCountry !== undefined
      ? String(body.sourceCountry).trim()
      : undefined;
    const notes = body.notes !== undefined ? String(body.notes).trim() : null;

    const effectiveFrom = body.effectiveFrom !== undefined
      ? new Date(String(body.effectiveFrom))
      : undefined;
    if (effectiveFrom !== undefined && isNaN(effectiveFrom.getTime())) {
      throw new ValidationError("Invalid effectiveFrom.");
    }

    const effectiveTo = body.effectiveTo !== undefined
      ? body.effectiveTo === null || body.effectiveTo === undefined || body.effectiveTo === ""
        ? null
        : new Date(String(body.effectiveTo))
      : undefined;
    if (effectiveTo !== null && effectiveTo !== undefined && isNaN(effectiveTo.getTime())) {
      throw new ValidationError("Invalid effectiveTo.");
    }

    const isCurrent = body.isCurrent !== undefined ? body.isCurrent === true : undefined;

    const updated = await updateFuelPrice(organizationId, actor, priceId, {
      pricePerLiter,
      source,
      sourceRegion,
      sourceCountry,
      notes,
      effectiveFrom,
      effectiveTo,
      isCurrent,
    });

    return jsonSuccess(
      { fuelPrice: updated },
      "Fuel price updated.",
      200,
    );
  } catch (err) {
    return jsonError(err);
  }
}
