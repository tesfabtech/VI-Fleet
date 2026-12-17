import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import {
  createGeofence,
  listOrganizationGeofences,
  listOrganizationVehiclesForGeofenceSelector,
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

export async function GET(req: NextRequest) {
  try {
    const context = await resolveOperationalGpsContext(PERMISSIONS.GPS_VIEW);
    if (!context) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const sp = req.nextUrl.searchParams;
    const statusParam = sp.get("status");
    const purposeParam = sp.get("purpose");
    const search = sp.get("search") ?? undefined;
    const includeVehicles = sp.get("includeVehicles") === "1";

    const status =
      statusParam === "ACTIVE" || statusParam === "INACTIVE" || statusParam === "ALL"
        ? statusParam
        : undefined;
    const purpose =
      purposeParam === "OPERATIONAL" ||
      purposeParam === "RESTRICTED" ||
      purposeParam === "ALL"
        ? purposeParam
        : undefined;

    const [geofences, vehicles] = await Promise.all([
      listOrganizationGeofences(context.organizationId, {
        status,
        purpose,
        search,
      }),
      includeVehicles
        ? listOrganizationVehiclesForGeofenceSelector(context.organizationId)
        : Promise.resolve(undefined),
    ]);

    return jsonSuccess({
      organizationId: context.organizationId,
      geofences,
      ...(vehicles !== undefined ? { vehicles } : {}),
    });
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

    if (typeof body.name !== "string") {
      throw new ValidationError("Geofence name is required.");
    }

    const created = await createGeofence(context.organizationId, context.userId, {
      name: body.name,
      description:
        body.description === undefined || body.description === null
          ? null
          : String(body.description),
      geometry: body.geometry,
      status: body.status as GeofenceStatusValue | undefined,
      purpose: body.purpose as GeofencePurposeValue,
      restrictionRule: body.restrictionRule as GeofenceRestrictionRuleValue | null | undefined,
      vehicleScope: body.vehicleScope as GeofenceVehicleScopeValue | undefined,
      assignedVehicleIds: body.assignedVehicleIds as string[] | undefined,
      alertOnEntry: body.alertOnEntry as boolean | undefined,
      alertOnExit: body.alertOnExit as boolean | undefined,
      violationAlertEnabled: body.violationAlertEnabled as boolean | undefined,
      violationAlertSeverity: body.violationAlertSeverity as
        | GeofenceAlertSeverityValue
        | undefined,
    });

    return jsonSuccess({ geofence: created }, "Geofence created.", 201);
  } catch (err) {
    return jsonError(err);
  }
}
