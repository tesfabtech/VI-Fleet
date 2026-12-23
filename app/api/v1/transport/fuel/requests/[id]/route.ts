import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  getFuelRequestById,
  approveFuelRequest,
  rejectFuelRequest,
  cancelFuelRequest,
  confirmFuelRequestPurchase,
} from "@/lib/fuel/request-service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

async function resolveContext(req: NextRequest) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId) {
    throw new Error("Operation requires an active organization membership.");
  }
  const { searchParams } = new URL(req.url);
  const organizationId = context.organizationId;
  const actor = {
    userId: context.userId,
    actorLabel: context.userName || context.userEmail || "User",
  };
  return { organizationId, actor };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { organizationId } = await resolveContext(req);
    const { id } = await params;

    if (!isValidUuid(id)) {
      throw new ValidationError("Invalid fuel request ID.");
    }

    const request = await getFuelRequestById(organizationId, id);
    return jsonSuccess({ fuelRequest: request });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { organizationId, actor } = await resolveContext(req);
    const { id } = await params;

    if (!isValidUuid(id)) {
      throw new ValidationError("Invalid fuel request ID.");
    }

    const sp = new URL(req.url).searchParams;
    const action = sp.get("action");

    if (action === "approve") {
      const result = await approveFuelRequest(organizationId, actor, {
        requestId: id,
      });
      return jsonSuccess({ fuelRequest: result }, "Fuel request approved.");
    }

    if (action === "reject") {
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
      const reason = String(body.reason || "").trim();
      if (!reason || reason.length < 3) {
        throw new ValidationError(
          "A rejection reason (at least 3 characters) is required.",
        );
      }
      const result = await rejectFuelRequest(organizationId, actor, {
        requestId: id,
        reason,
      });
      return jsonSuccess({ fuelRequest: result }, "Fuel request rejected.");
    }

    if (action === "cancel") {
      const result = await cancelFuelRequest(organizationId, actor, id);
      return jsonSuccess({ fuelRequest: result }, "Fuel request cancelled.");
    }

    if (action === "confirm_purchase") {
      const result = await confirmFuelRequestPurchase(organizationId, actor, id);
      return jsonSuccess({ fuelRequest: result }, "Purchase confirmed.");
    }

    throw new ValidationError(
      "Invalid action. Must be one of: approve, reject, cancel, confirm_purchase.",
    );
  } catch (err) {
    return jsonError(err);
  }
}
