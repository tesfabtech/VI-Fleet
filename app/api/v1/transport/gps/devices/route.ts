import { NextRequest, NextResponse } from "next/server";
import type {
  GPSDeviceStatus,
  GPSSourceRecoveryPolicy,
  GPSSourceType,
} from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import {
  listOrganizationGpsDevices,
  registerGpsDevice,
} from "@/lib/gps/device-service";
import { listGpsDeviceAuditEvents } from "@/lib/gps/query-service";
import { PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const ALLOWED_SOURCE_TYPES: readonly GPSSourceType[] = [
  "HARDWARE",
  "OEM",
  "SIMULATOR",
];
const ALLOWED_STATUSES: readonly GPSDeviceStatus[] = ["ACTIVE", "INACTIVE", "OFFLINE"];
const ALLOWED_POLICIES: readonly GPSSourceRecoveryPolicy[] = [
  "MANUAL",
  "AUTO_AFTER_HEALTHY",
];

export async function GET(req: NextRequest) {
  try {
    const context = await resolveOperationalGpsContext(PERMISSIONS.GPS_VIEW);
    if (!context) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const vehicleId = req.nextUrl.searchParams.get("vehicleId") ?? undefined;
    const includeAudits = req.nextUrl.searchParams.get("includeAudits") === "1";

    const [devices, audits] = await Promise.all([
      listOrganizationGpsDevices(context.organizationId, { vehicleId }),
      includeAudits
        ? listGpsDeviceAuditEvents(context.organizationId, { vehicleId, limit: 30 })
        : Promise.resolve([]),
    ]);

    return jsonSuccess({ devices, audits });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const context = await resolveOperationalGpsContext(PERMISSIONS.GPS_MANAGE);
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

    const deviceIdentifier =
      typeof body.deviceIdentifier === "string" ? body.deviceIdentifier : "";
    const sourceType = body.sourceType as GPSSourceType;
    if (!ALLOWED_SOURCE_TYPES.includes(sourceType)) {
      throw new ValidationError(
        "sourceType must be HARDWARE, OEM, or SIMULATOR for persistent GPS devices.",
      );
    }

    const status =
      body.status !== undefined ? (body.status as GPSDeviceStatus) : undefined;
    if (status !== undefined && !ALLOWED_STATUSES.includes(status)) {
      throw new ValidationError("Invalid GPS device status.");
    }

    const recoveryPolicy =
      body.recoveryPolicy !== undefined
        ? (body.recoveryPolicy as GPSSourceRecoveryPolicy)
        : undefined;
    if (recoveryPolicy !== undefined && !ALLOWED_POLICIES.includes(recoveryPolicy)) {
      throw new ValidationError("Invalid recoveryPolicy.");
    }

    const priority =
      body.priority !== undefined ? Number(body.priority) : undefined;
    const staleThresholdSeconds =
      body.staleThresholdSeconds !== undefined
        ? Number(body.staleThresholdSeconds)
        : undefined;

    const result = await registerGpsDevice(
      {
        deviceIdentifier,
        deviceModel:
          typeof body.deviceModel === "string" ? body.deviceModel : null,
        sourceType,
        vehicleId:
          typeof body.vehicleId === "string" && body.vehicleId.trim()
            ? body.vehicleId.trim()
            : null,
        status,
        isPrimary: typeof body.isPrimary === "boolean" ? body.isPrimary : false,
        priority,
        autoFailoverEnabled:
          typeof body.autoFailoverEnabled === "boolean"
            ? body.autoFailoverEnabled
            : true,
        recoveryPolicy,
        staleThresholdSeconds,
        notes: typeof body.notes === "string" ? body.notes : null,
      },
      {
        userId: context.userId,
        actorLabel: context.userName,
        organizationId: context.organizationId,
      },
    );

    return jsonSuccess(result, "GPS device registered successfully.", 201);
  } catch (err) {
    return jsonError(err);
  }
}
