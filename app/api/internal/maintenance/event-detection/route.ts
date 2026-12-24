import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { detectEventsForOrganization } from "@/lib/monitoring/event-detection";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function constantTimeSecretMatch(provided: string, expected: string): boolean {
  const hashA = createHash("sha256").update(provided).digest();
  const hashB = createHash("sha256").update(expected).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Scheduled vehicle monitoring event detection endpoint.
 * 
 * Triggered by external cron service (e.g., Vercel Cron, GitHub Actions, cron job).
 * Runs event detection (prolonged idle, inactivity, GPS offline) for all active organizations.
 * 
 * Authentication: Requires CRON_SECRET in Authorization header or X-Cron-Secret header.
 * 
 * Example cron schedule: Every 5 minutes
 * Example curl:
 *   curl -X POST https://your-domain/api/internal/maintenance/event-detection \
 *     -H "Authorization: Bearer YOUR_CRON_SECRET"
 */
export async function POST(req: NextRequest) {
  try {
    // === Authentication ===
    const configuredSecret = process.env.CRON_SECRET?.trim() ?? "";
    if (configuredSecret.length < 16) {
      return NextResponse.json(
        {
          ok: false,
          error: "Event detection cron secret is not configured.",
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

    // === Load Active Organizations ===
    const organizations = await prisma.organization.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
      },
      select: { id: true, name: true },
    });

    // === Run Event Detection for Each Organization ===
    const results = await Promise.all(
      organizations.map(async (org) => {
        try {
          const result = await detectEventsForOrganization(org.id, {
            batchSize: 100,
            maxBatches: 50,
          });
          return {
            organizationId: org.id,
            organizationName: org.name,
            ...result,
          };
        } catch (err) {
          console.error(
            `Event detection failed for organization ${org.id}:`,
            err,
          );
          return {
            organizationId: org.id,
            organizationName: org.name,
            vehiclesProcessed: 0,
            eventsCreated: 0,
            eventsResolved: 0,
            eventsUpdated: 0,
            errors: 1,
            durationMs: 0,
            error: err instanceof Error ? err.message : "Unknown error",
          };
        }
      }),
    );

    // === Summary ===
    const summary = {
      totalOrganizations: organizations.length,
      totalVehiclesProcessed: results.reduce(
        (sum, r) => sum + r.vehiclesProcessed,
        0,
      ),
      totalEventsCreated: results.reduce((sum, r) => sum + r.eventsCreated, 0),
      totalEventsResolved: results.reduce(
        (sum, r) => sum + r.eventsResolved,
        0,
      ),
      totalErrors: results.reduce((sum, r) => sum + r.errors, 0),
      totalDurationMs: results.reduce((sum, r) => sum + r.durationMs, 0),
      organizationResults: results,
    };

    return jsonSuccess(
      summary,
      "Vehicle monitoring event detection completed.",
    );
  } catch (err) {
    return jsonError(err);
  }
}
