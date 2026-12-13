import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveGpsReportsContext } from "@/lib/gps/access";
import { getOrganizationTripTrackingReports } from "@/lib/gps/query-service";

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

    const sp = req.nextUrl.searchParams;
    const limitRaw = Number(sp.get("limit") ?? 25);
    const offsetRaw = Number(sp.get("offset") ?? 0);
    const search = sp.get("search") ?? undefined;

    const limit =
      Number.isInteger(limitRaw) && limitRaw > 0 && limitRaw <= 100
        ? limitRaw
        : 25;
    const offset =
      Number.isInteger(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0;

    const report = await getOrganizationTripTrackingReports(
      context.organizationId,
      { limit, offset, search },
    );

    return jsonSuccess({
      organizationId: context.organizationId,
      organizationName: context.organizationName,
      ...report,
    });
  } catch (err) {
    return jsonError(err);
  }
}
