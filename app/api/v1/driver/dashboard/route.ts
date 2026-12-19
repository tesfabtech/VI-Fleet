import { NextRequest, NextResponse } from "next/server";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { getDriverDashboardData } from "@/lib/driver-trip/driver-trip-query-service";
import { ServiceError } from "@/lib/driver-trip/types";
import { NO_STORE_HEADERS } from "@/lib/mobile-auth/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);
    const dashboard = await getDriverDashboardData(authContext);
    return NextResponse.json(
      { ok: true, data: dashboard },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    if (err instanceof ServiceError) {
      return NextResponse.json(
        {
          ok: false,
          error: err.message,
          code: err.code,
          ...(err.details ? { details: err.details } : {}),
        },
        { status: err.statusCode, headers: NO_STORE_HEADERS },
      );
    }

    console.error("Unhandled driver dashboard API error:", err);
    return NextResponse.json(
      {
        ok: false,
        error: "Unable to load driver dashboard.",
        code: "INTERNAL_SERVER_ERROR",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
