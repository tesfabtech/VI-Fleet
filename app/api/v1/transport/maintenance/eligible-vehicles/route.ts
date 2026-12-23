import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import {
  getEligiblePreventiveVehicleCount,
  getEligiblePreventiveVehicles,
} from "@/lib/maintenance/schedule-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = new URL(req.url).searchParams;
    const includeList = sp.get("include") === "list";

    // We need the organizationId from the auth context.
    // The service functions call requireAuthorizationContext internally.
    // We'll call them without organizationId since they resolve it from context.
    // But we need organizationId for the count query... Actually, the service
    // functions resolve organizationId from the auth context themselves.
    // However, we can't call them without knowing organizationId.
    // Let me refactor: the service functions need organizationId as a parameter.
    // But they also call requireAuthorizationContext which gets it from context.
    // So we need to pass organizationId from the context.

    // Actually, looking at the service functions, they take organizationId as
    // a parameter and also call requireAuthorizationContext. So we need to
    // get the context first, then pass organizationId.

    // Let me import requireAuthorizationContext directly
    const { requireAuthorizationContext } = await import("@/lib/rbac");
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      return jsonError(
        { error: "Operation requires an active organization membership." },
        400,
      );
    }

    const count = await getEligiblePreventiveVehicleCount(
      context.organizationId,
    );

    let vehicles: any[] = [];
    if (includeList) {
      vehicles = await getEligiblePreventiveVehicles(context.organizationId);
    }

    return jsonSuccess({
      eligibleCount: count,
      vehicles: includeList ? vehicles : [],
    });
  } catch (err) {
    return jsonError(err);
  }
}
