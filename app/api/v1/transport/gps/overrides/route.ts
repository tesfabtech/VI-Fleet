import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import {
  approvePrimaryRecovery,
  clearManualSourceOverride,
  setManualSourceOverride,
} from "@/lib/gps/device-service";
import { PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const context = await resolveOperationalGpsContext(PERMISSIONS.GPS_OVERRIDE);
    if (!context) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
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

    const actor = {
      userId: context.userId,
      actorLabel: context.userName,
      organizationId: context.organizationId,
    };

    const action = typeof body.action === "string" ? body.action : "setOverride";
    const vehicleId = typeof body.vehicleId === "string" ? body.vehicleId : "";

    if (action === "approveRecovery") {
      const state = await approvePrimaryRecovery(vehicleId, actor);
      return jsonSuccess(
        { state },
        "Primary GPS source recovery approved.",
      );
    }

    if (action === "setOverride") {
      const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
      const reason = typeof body.reason === "string" ? body.reason : "";
      if (!deviceId) {
        throw new ValidationError("deviceId is required.");
      }
      const state = await setManualSourceOverride(
        vehicleId,
        deviceId,
        reason,
        actor,
      );
      return jsonSuccess(
        { state },
        "Manual GPS source override applied.",
      );
    }

    throw new ValidationError(`Unsupported override action '${action}'.`);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const context = await resolveOperationalGpsContext(PERMISSIONS.GPS_OVERRIDE);
    if (!context) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const vehicleId = req.nextUrl.searchParams.get("vehicleId") ?? "";
    const reason = req.nextUrl.searchParams.get("reason");

    const state = await clearManualSourceOverride(vehicleId, reason, {
      userId: context.userId,
      actorLabel: context.userName,
      organizationId: context.organizationId,
    });

    return jsonSuccess({ state }, "Manual GPS source override cleared.");
  } catch (err) {
    return jsonError(err);
  }
}
