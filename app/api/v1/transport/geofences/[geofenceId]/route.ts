import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { NotFoundError } from "@/lib/driver-trip/types";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import {
  getOrganizationGeofenceById,
  hardDeleteGeofence,
  softDeleteGeofence,
  updateGeofence,
} from "@/lib/geofences/service";
import type {
  GeofenceAlertSeverityValue,
  GeofencePurposeValue,
  GeofenceRestrictionRuleValue,
  GeofenceStatusValue,
  GeofenceVehicleScopeValue,
} from "@/lib/geofences/types";
import { PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ geofenceId: string }> },
) {
  try {
    const gpsAccess = await resolveOperationalGpsContext(PERMISSIONS.GPS_VIEW);
    if (!gpsAccess) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const { geofenceId } = await context.params;
    const geofence = await getOrganizationGeofenceById(
      gpsAccess.organizationId,
      geofenceId,
    );

    if (!geofence) {
      throw new NotFoundError("Geofence not found.");
    }

    return jsonSuccess({ geofence });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ geofenceId: string }> },
) {
  try {
    const gpsAccess = await resolveOperationalGpsContext(PERMISSIONS.GPS_MANAGE);
    if (!gpsAccess) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const { geofenceId } = await context.params;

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

    const updated = await updateGeofence(gpsAccess.organizationId, geofenceId, {
      ...(body.name !== undefined ? { name: body.name as string } : {}),
      ...(body.description !== undefined
        ? {
            description:
              body.description === null ? null : String(body.description),
          }
        : {}),
      ...(body.geometry !== undefined ? { geometry: body.geometry } : {}),
      ...(body.status !== undefined
        ? { status: body.status as GeofenceStatusValue }
        : {}),
      ...(body.purpose !== undefined
        ? { purpose: body.purpose as GeofencePurposeValue }
        : {}),
      ...(body.restrictionRule !== undefined
        ? {
            restrictionRule:
              body.restrictionRule as GeofenceRestrictionRuleValue | null,
          }
        : {}),
      ...(body.vehicleScope !== undefined
        ? { vehicleScope: body.vehicleScope as GeofenceVehicleScopeValue }
        : {}),
      ...(body.assignedVehicleIds !== undefined
        ? { assignedVehicleIds: body.assignedVehicleIds as string[] }
        : {}),
      ...(body.alertOnEntry !== undefined
        ? { alertOnEntry: body.alertOnEntry as boolean }
        : {}),
      ...(body.alertOnExit !== undefined
        ? { alertOnExit: body.alertOnExit as boolean }
        : {}),
      ...(body.violationAlertEnabled !== undefined
        ? { violationAlertEnabled: body.violationAlertEnabled as boolean }
        : {}),
      ...(body.violationAlertSeverity !== undefined
        ? {
            violationAlertSeverity:
              body.violationAlertSeverity as GeofenceAlertSeverityValue,
          }
        : {}),
    });

    return jsonSuccess({ geofence: updated }, "Geofence updated.");
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ geofenceId: string }> },
) {
  try {
    const gpsAccess = await resolveOperationalGpsContext(PERMISSIONS.GPS_MANAGE);
    if (!gpsAccess) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const { geofenceId } = await context.params;
    const mode = req.nextUrl.searchParams.get("mode");

    if (mode === "hard") {
      const deleted = await hardDeleteGeofence(gpsAccess.organizationId, geofenceId);
      return jsonSuccess(deleted, "Geofence permanently deleted.");
    }

    const archived = await softDeleteGeofence(gpsAccess.organizationId, geofenceId);
    return jsonSuccess(archived, "Geofence archived. Event history preserved.");
  } catch (err) {
    return jsonError(err);
  }
}
