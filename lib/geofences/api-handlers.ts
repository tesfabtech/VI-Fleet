import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { NotFoundError, ValidationError } from "@/lib/driver-trip/types";
import {
  resolveOperationalGpsContext,
  type OperationalGpsAccessContext,
} from "@/lib/gps/access";
import {
  createGeofence,
  getOrganizationGeofenceById,
  hardDeleteGeofence,
  listOrganizationGeofenceEvents,
  listOrganizationGeofences,
  listOrganizationVehiclesForGeofenceSelector,
  softDeleteGeofence,
  updateGeofence,
} from "@/lib/geofences/service";
import type {
  GeofenceAlertSeverityValue,
  GeofenceEventTypeValue,
  GeofencePurposeValue,
  GeofenceRestrictionRuleValue,
  GeofenceStatusValue,
  GeofenceVehicleScopeValue,
} from "@/lib/geofences/types";
import { PERMISSIONS, type OperationalGpsPermission } from "@/lib/rbac";

export type OperationalGpsContextResolver = (
  requiredPermission: OperationalGpsPermission,
) => Promise<OperationalGpsAccessContext | null>;

function forbiddenResponse() {
  return NextResponse.json(
    { ok: false, error: "Forbidden", code: "FORBIDDEN" },
    { status: 403 },
  );
}

async function parseJsonBody(
  req: NextRequest,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Expected object");
    }
    return { ok: true, body: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Malformed JSON body.", code: "BAD_REQUEST" },
        { status: 400 },
      ),
    };
  }
}

export async function handleGeofencesGet(
  req: NextRequest,
  resolveContext: OperationalGpsContextResolver = resolveOperationalGpsContext,
) {
  try {
    const context = await resolveContext(PERMISSIONS.GPS_VIEW);
    if (!context) return forbiddenResponse();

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

export async function handleGeofencesPost(
  req: NextRequest,
  resolveContext: OperationalGpsContextResolver = resolveOperationalGpsContext,
) {
  try {
    const context = await resolveContext(PERMISSIONS.GPS_MANAGE);
    if (!context) return forbiddenResponse();

    const parsedBody = await parseJsonBody(req);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body;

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
      restrictionRule: body.restrictionRule as
        | GeofenceRestrictionRuleValue
        | null
        | undefined,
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

export async function handleGeofenceDetailGet(
  _req: NextRequest,
  geofenceId: string,
  resolveContext: OperationalGpsContextResolver = resolveOperationalGpsContext,
) {
  try {
    const gpsAccess = await resolveContext(PERMISSIONS.GPS_VIEW);
    if (!gpsAccess) return forbiddenResponse();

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

export async function handleGeofencePatch(
  req: NextRequest,
  geofenceId: string,
  resolveContext: OperationalGpsContextResolver = resolveOperationalGpsContext,
) {
  try {
    const gpsAccess = await resolveContext(PERMISSIONS.GPS_MANAGE);
    if (!gpsAccess) return forbiddenResponse();

    const parsedBody = await parseJsonBody(req);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body;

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

export async function handleGeofenceDelete(
  req: NextRequest,
  geofenceId: string,
  resolveContext: OperationalGpsContextResolver = resolveOperationalGpsContext,
) {
  try {
    const gpsAccess = await resolveContext(PERMISSIONS.GPS_MANAGE);
    if (!gpsAccess) return forbiddenResponse();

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

export async function handleGeofenceEventsGet(
  req: NextRequest,
  resolveContext: OperationalGpsContextResolver = resolveOperationalGpsContext,
) {
  try {
    const context = await resolveContext(PERMISSIONS.GPS_VIEW);
    if (!context) return forbiddenResponse();

    const sp = req.nextUrl.searchParams;
    const pageRaw = sp.get("page");
    const pageSizeRaw = sp.get("pageSize");
    const eventTypeRaw = sp.get("eventType");
    const violationTypeRaw = sp.get("violationType");

    const result = await listOrganizationGeofenceEvents(context.organizationId, {
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      geofenceId: sp.get("geofenceId") ?? undefined,
      vehicleId: sp.get("vehicleId") ?? undefined,
      eventType: (eventTypeRaw as GeofenceEventTypeValue | "ALL" | null) ?? undefined,
      violationType:
        (violationTypeRaw as
          | GeofenceRestrictionRuleValue
          | "VIOLATIONS_ONLY"
          | "ALL"
          | null) ?? undefined,
      page: pageRaw ? Number(pageRaw) : undefined,
      pageSize: pageSizeRaw ? Number(pageSizeRaw) : undefined,
    });

    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}
