import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import { listOrganizationGeofenceEvents } from "@/lib/geofences/service";
import type {
  GeofenceEventTypeValue,
  GeofenceRestrictionRuleValue,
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
