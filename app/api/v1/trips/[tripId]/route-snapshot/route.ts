import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import { getRouteSnapshotForTrip } from "@/lib/locations/location-service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ tripId: string }> },
) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      return jsonError(
        new Error("Operation requires an active organization membership."),
        403,
      );
    }

    const { tripId } = await params;
    if (!isValidUuid(tripId)) {
      throw new ValidationError("Invalid trip ID.");
    }

    const snapshot = await getRouteSnapshotForTrip({
      tripId,
      organizationId: context.organizationId,
    });

    if (!snapshot) {
      return jsonSuccess(null, "No route snapshot found for this trip.");
    }

    return jsonSuccess(snapshot, "Route snapshot retrieved successfully.");
  } catch (err) {
    return jsonError(err);
  }
}
