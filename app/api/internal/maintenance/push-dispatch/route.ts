import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import {
  processPendingPushRetries,
  processPushReceipts,
  reconcileUndispatchedAlerts,
} from "@/lib/notifications/push-dispatch-service";

export const dynamic = "force-dynamic";

function constantTimeSecretMatch(provided: string, expected: string): boolean {
  const hashA = createHash("sha256").update(provided).digest();
  const hashB = createHash("sha256").update(expected).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Scheduled maintenance endpoint for retrying transient push failures and
 * processing Expo push receipts (marks `DELIVERED` and deactivates
 * `DeviceNotRegistered` tokens).
 *
 * Protected by `CRON_SECRET` (>= 16 chars) via `Authorization: Bearer <secret>`
 * or `x-cron-secret: <secret>`, matching `/api/internal/maintenance/gps-retention`.
 */
export async function POST(req: NextRequest) {
  try {
    const configuredSecret = process.env.CRON_SECRET?.trim() ?? "";
    if (configuredSecret.length < 16) {
      return NextResponse.json(
        {
          ok: false,
          error: "Push dispatch maintenance secret is not configured.",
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

    // Run each stage independently so a transient failure in one stage never
    // prevents retries or receipt checks from executing.
    // 1. Reconcile recent unread Alerts committed without PushDelivery rows.
    // 2. Retry any due PENDING / FAILED_RETRYABLE deliveries & close exhausted leases.
    // 3. Process Expo push receipts for accepted tickets.
    const runStage = async <T>(
      label: string,
      fn: () => Promise<T>,
    ): Promise<
      ({ ok: true } & T) | { ok: false; error: string }
    > => {
      try {
        const result = await fn();
        return { ok: true, ...result };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : `${label} stage failed.`;
        console.error(`[push-maintenance] ${label} failed:`, message);
        return { ok: false, error: message.slice(0, 300) };
      }
    };

    const reconciled = await runStage("reconcile", () =>
      reconcileUndispatchedAlerts(),
    );
    const retries = await runStage("retries", () =>
      processPendingPushRetries(),
    );
    const receipts = await runStage("receipts", () => processPushReceipts());

    const allOk = reconciled.ok && retries.ok && receipts.ok;
    return jsonSuccess(
      { reconciled, retries, receipts },
      allOk
        ? "Push notification maintenance completed."
        : "Push notification maintenance completed with partial errors.",
      allOk ? 200 : 207,
    );
  } catch (err) {
    return jsonError(err);
  }
}
