import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { processPendingReportDistributions } from "@/lib/evidence/report-distribution-service";

export const dynamic = "force-dynamic";

function constantTimeSecretMatch(provided: string, expected: string): boolean {
  const hashA = createHash("sha256").update(provided).digest();
  const hashB = createHash("sha256").update(expected).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Scheduled in-app verification report distribution & retry endpoint.
 * Protected by `CRON_SECRET` (>= 16 chars) using constant-time comparison,
 * matching `/api/internal/maintenance/preventive-due` and `push-dispatch`.
 */
export async function POST(req: NextRequest) {
  try {
    const configuredSecret = process.env.CRON_SECRET?.trim() ?? "";
    if (configuredSecret.length < 16) {
      return NextResponse.json(
        {
          ok: false,
          error: "Report distribution cron secret is not configured.",
          code: "SERVICE_UNAVAILABLE",
        },
        { status: 503 },
      );
    }

    const authHeader = req.headers.get("authorization");
    const bearer =
      authHeader && authHeader.toLowerCase().startsWith("bearer ")
        ? authHeader.slice(7).trim()
        : "";
    const cronHeader = req.headers.get("x-cron-secret")?.trim() ?? "";
    const provided = bearer || cronHeader;

    if (!provided || !constantTimeSecretMatch(provided, configuredSecret)) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized", code: "UNAUTHORIZED" },
        { status: 401 },
      );
    }

    const result = await processPendingReportDistributions();
    return jsonSuccess(result, "Verification report distributions processed.");
  } catch (err) {
    return jsonError(err);
  }
}
