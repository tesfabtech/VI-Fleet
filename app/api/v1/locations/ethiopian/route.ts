import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { requireAuthorizationContext } from "@/lib/rbac";
import { listEthiopianLocations } from "@/lib/locations/location-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      return jsonError(
        new Error("Operation requires an active organization membership."),
        403,
      );
    }

    const sp = req.nextUrl.searchParams;
    const region = sp.get("region")?.trim() || undefined;
    const zone = sp.get("zone")?.trim() || undefined;
    const locationType = sp.get("locationType")?.trim() || undefined;
    const activeOnly = sp.get("activeOnly") !== "false";
    const limitRaw = Number(sp.get("limit") || "100");
    const limit =
      Number.isSafeInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 200
        ? limitRaw
        : 100;

    const locations = await listEthiopianLocations({
      organizationId: context.organizationId,
      region,
      zone,
      locationType,
      activeOnly,
      limit,
    });

    return jsonSuccess(locations, "Ethiopian locations retrieved successfully.");
  } catch (err) {
    return jsonError(err);
  }
}
