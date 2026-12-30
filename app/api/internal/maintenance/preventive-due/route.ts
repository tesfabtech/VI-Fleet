import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { processPreventiveDueSchedulesForOrganization } from "@/lib/maintenance/preventive-due-processor";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function constantTimeSecretMatch(provided: string, expected: string): boolean {
  const hashA = createHash("sha256").update(provided).digest();
  const hashB = createHash("sha256").update(expected).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Scheduled preventive maintenance due-occurrence processor endpoint.
 *
 * Protected by `CRON_SECRET` (>= 16 chars) via `Authorization: Bearer <secret>`
 * or `x-cron-secret: <secret>`, matching `/api/internal/maintenance/push-dispatch`
 * and `/api/internal/maintenance/event-detection`.
 */
export async function POST(req: NextRequest) {
  try {
    const configuredSecret = process.env.CRON_SECRET?.trim() ?? "";
    if (configuredSecret.length < 16) {
      return NextResponse.json(
        {
          ok: false,
          error: "Preventive maintenance cron secret is not configured.",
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

    const organizations = await prisma.organization.findMany({
      where: { status: "ACTIVE", deletedAt: null },
      select: { id: true, name: true },
    });

    const organizationResults = [];
    for (const org of organizations) {
      try {
        const result = await processPreventiveDueSchedulesForOrganization(
          org.id,
        );
        organizationResults.push({
          organizationId: org.id,
          organizationName: org.name,
          ...result,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unknown processing error.";
        console.error(
          `[preventive-due-cron] Failed for organization ${org.id}:`,
          message,
        );
        organizationResults.push({
          organizationId: org.id,
          organizationName: org.name,
          schedulesEvaluated: 0,
          occurrencesCreated: 0,
          occurrencesExisting: 0,
          notificationsSent: 0,
          missingAuthorizerAlerts: 0,
          driverIssueAlerts: 0,
          skippedInactiveVehicles: 0,
          errors: 1,
          error: message.slice(0, 300),
        });
      }
    }

    const summary = {
      totalOrganizations: organizations.length,
      totalOccurrencesCreated: organizationResults.reduce(
        (s, r) => s + r.occurrencesCreated,
        0,
      ),
      totalOccurrencesExisting: organizationResults.reduce(
        (s, r) => s + r.occurrencesExisting,
        0,
      ),
      totalNotificationsSent: organizationResults.reduce(
        (s, r) => s + r.notificationsSent,
        0,
      ),
      totalErrors: organizationResults.reduce((s, r) => s + r.errors, 0),
      organizationResults,
    };

    return jsonSuccess(
      summary,
      summary.totalErrors === 0
        ? "Preventive maintenance due processing completed."
        : "Preventive maintenance due processing completed with partial errors.",
      summary.totalErrors === 0 ? 200 : 207,
    );
  } catch (err) {
    return jsonError(err);
  }
}
