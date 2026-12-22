import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveGpsReportsContext } from "@/lib/gps/access";
import { listHistoricalTripsForVehicle } from "@/lib/gps/history-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const context = await resolveGpsReportsContext();
    if (!context) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const vehicleId = req.nextUrl.searchParams.get("vehicleId") ?? "";
    const limitRaw = req.nextUrl.searchParams.get("limit");
    const limit = limitRaw ? Number(limitRaw) : undefined;

    const trips = await listHistoricalTripsForVehicle(
      context.organizationId,
      vehicleId,
      { limit: Number.isFinite(limit) ? limit : undefined },
    );

    return jsonSuccess({ vehicleId, trips });
  } catch (err) {
    return jsonError(err);
  }
}
