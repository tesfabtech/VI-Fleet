import { NextRequest, NextResponse } from "next/server";
import type {
  GPSSourceType,
  VehicleMovementStatus,
  VehicleTrackingStatus,
} from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import { getLiveFleetSnapshot } from "@/lib/gps/query-service";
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
    const search = sp.get("search") ?? undefined;
    const trackingStatus =
      (sp.get("trackingStatus") as VehicleTrackingStatus | "ALL" | null) ??
      undefined;
    const movement =
      ((sp.get("movement") ?? sp.get("movementStatus")) as
        | VehicleMovementStatus
        | "ALL"
        | null) ?? undefined;
    const sourceType =
      (sp.get("sourceType") as GPSSourceType | "ALL" | null) ?? undefined;
    const activeTripParam = sp.get("activeTrip");
    const activeTrip =
      activeTripParam === "ACTIVE" || activeTripParam === "NONE" || activeTripParam === "ALL"
        ? activeTripParam
        : sp.get("activeTripOnly") === "1"
          ? "ACTIVE"
          : undefined;

    // Intentionally excludes any department filter: vehicles are organization-wide pool assets.
    const vehicles = await getLiveFleetSnapshot(context.organizationId, {
      search,
      trackingStatus,
      movement,
      sourceType,
      activeTrip,
    });

    return jsonSuccess({
      organizationId: context.organizationId,
      organizationName: context.organizationName,
      generatedAt: new Date().toISOString(),
      vehicles,
    });
  } catch (err) {
    return jsonError(err);
  }
}
