import { NextRequest, NextResponse } from "next/server";
import type { GPSDeviceStatus, GPSSourceRecoveryPolicy } from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import {
  bindGpsDeviceToVehicle,
  rotateGpsDeviceToken,
  setPrimaryGpsDevice,
  unbindGpsDeviceFromVehicle,
  updateGpsDeviceConfig,
} from "@/lib/gps/device-service";
import { PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES: readonly GPSDeviceStatus[] = ["ACTIVE", "INACTIVE", "OFFLINE"];
const ALLOWED_POLICIES: readonly GPSSourceRecoveryPolicy[] = [
  "MANUAL",
  "AUTO_AFTER_HEALTHY",
];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ deviceId: string }> },
) {
  try {
    const gpsAccess = await resolveOperationalGpsContext(PERMISSIONS.GPS_MANAGE);
    if (!gpsAccess) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const { deviceId } = await context.params;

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
      userId: gpsAccess.userId,
      actorLabel: gpsAccess.userName,
      organizationId: gpsAccess.organizationId,
    };

    const action = typeof body.action === "string" ? body.action : "updateConfig";

    if (action === "bind") {
      const vehicleId = typeof body.vehicleId === "string" ? body.vehicleId : "";
      const device = await bindGpsDeviceToVehicle(
        deviceId,
        vehicleId,
        { setPrimary: body.setPrimary === true },
        actor,
      );
      return jsonSuccess({ device }, "GPS device bound to vehicle.");
    }

    if (action === "unbind") {
      const reason = typeof body.reason === "string" ? body.reason : null;
      const device = await unbindGpsDeviceFromVehicle(deviceId, reason, actor);
      return jsonSuccess({ device }, "GPS device unbound from vehicle.");
    }

    if (action === "setPrimary") {
      const device = await setPrimaryGpsDevice(deviceId, actor);
      return jsonSuccess({ device }, "Primary GPS source updated.");
    }

    if (action === "rotateToken") {
      const result = await rotateGpsDeviceToken(deviceId, actor);
      return jsonSuccess(
        result,
        "GPS device token rotated. Copy the new token now — it will not be shown again.",
      );
    }

    if (action === "updateConfig") {
      const status =
        body.status !== undefined ? (body.status as GPSDeviceStatus) : undefined;
      if (status !== undefined && !ALLOWED_STATUSES.includes(status)) {
        throw new ValidationError("Invalid status value.");
      }
      const recoveryPolicy =
        body.recoveryPolicy !== undefined
          ? (body.recoveryPolicy as GPSSourceRecoveryPolicy)
          : undefined;
      if (recoveryPolicy !== undefined && !ALLOWED_POLICIES.includes(recoveryPolicy)) {
        throw new ValidationError("Invalid recoveryPolicy value.");
      }

      const device = await updateGpsDeviceConfig(
        deviceId,
        {
          status,
          priority:
            body.priority !== undefined ? Number(body.priority) : undefined,
          autoFailoverEnabled:
            typeof body.autoFailoverEnabled === "boolean"
              ? body.autoFailoverEnabled
              : undefined,
          recoveryPolicy,
          staleThresholdSeconds:
            body.staleThresholdSeconds !== undefined
              ? Number(body.staleThresholdSeconds)
              : undefined,
          notes:
            body.notes !== undefined
              ? typeof body.notes === "string"
                ? body.notes
                : null
              : undefined,
        },
        actor,
      );
      return jsonSuccess({ device }, "GPS device configuration updated.");
    }

    throw new ValidationError(`Unsupported device action '${action}'.`);
  } catch (err) {
    return jsonError(err);
  }
}
