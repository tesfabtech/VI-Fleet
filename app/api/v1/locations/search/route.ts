import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import { searchLocations } from "@/lib/locations/location-service";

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
    const query = sp.get("q") ?? "";
    const limitRaw = Number(sp.get("limit") || "20");
    const limit =
      Number.isSafeInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 50
        ? limitRaw
        : 20;
    const includeExternal = sp.get("includeExternal") === "true";
    const locationType = sp.get("locationType")?.trim() || undefined;
    const activeOnly = sp.get("activeOnly") !== "false";
    const countryCode = sp.get("countryCode")?.trim().toUpperCase() || undefined;

    const result = await searchLocations({
      query,
      organizationId: context.organizationId,
      limit,
      includeExternal,
      locationType,
      activeOnly,
      countryCode,
    });

    return jsonSuccess(result, "Locations retrieved successfully.");
  } catch (err) {
    return jsonError(err);
  }
}
