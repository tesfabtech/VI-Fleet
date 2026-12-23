import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  EXPO_MAX_RECEIPT_CHUNK,
  EXPO_MAX_SEND_CHUNK,
  fetchExpoPushReceiptsChunk,
  isPermanentExpoErrorCode,
  sendExpoPushMessagesChunk,
  type ExpoPushClientOptions,
} from "./expo-push-client";
import {
  buildSafePushMessage,
  maskExpoPushToken,
  type ExpoPushMessagePayload,
} from "./push-validation";

export const MAX_PUSH_ATTEMPTS = 5;
const BASE_RETRY_SECONDS = 30;
const CLAIM_LEASE_MS = 2 * 60_000;
const RECONCILE_LOOKBACK_MS = 24 * 60 * 60 * 1000;
const RECONCILE_MIN_AGE_MS = 15_000;
const RECEIPT_MIN_AGE_MS = 60_000;
const RECEIPT_EXPIRY_AGE_MS = 24 * 60 * 60 * 1000;

function computeNextRetryDate(attemptCount: number, now: Date): Date {
  const exponent = Math.max(0, attemptCount - 1);
  const seconds = Math.min(BASE_RETRY_SECONDS * 2 ** exponent, 3600);
  return new Date(now.getTime() + seconds * 1000);
}

function truncateError(raw: unknown): string {
  const message =
    raw instanceof Error ? raw.message : typeof raw === "string" ? raw : "Push delivery failed.";
  return message.trim().slice(0, 500) || "Push delivery failed.";
}

export interface DispatchBatchSummary {
  alertsEvaluated: number;
  deliveriesQueued: number;
  ticketsAccepted: number;
  failedRetryable: number;
  failedPermanent: number;
  tokensDeactivated: number;
}

export interface ReceiptCheckSummary {
  checked: number;
  delivered: number;
  failedRetryable: number;
  failedPermanent: number;
  expired: number;
  tokensDeactivated: number;
}

interface PendingDeliveryRow {
  id: string;
  attemptCount: number;
  registrationId: string;
  expoPushToken: string;
  message: ExpoPushMessagePayload;
}

async function claimDeliveriesForSend(params: {
  now: Date;
  limit: number;
  alertIds?: readonly string[];
}): Promise<PendingDeliveryRow[]> {
  const leaseUntil = new Date(params.now.getTime() + CLAIM_LEASE_MS);
  const alertFilter =
    params.alertIds && params.alertIds.length > 0
      ? Prisma.sql`AND d.alert_id IN (${Prisma.join(params.alertIds.map((id) => Prisma.sql`${id}::uuid`))})`
      : Prisma.empty;

  const claimed = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        attempt_count: number;
        registration_id: string;
        expo_push_token: string;
        alert_id: string;
        alert_type: string;
        title: string;
        message: string;
        entity_type: string | null;
        entity_id: string | null;
        trip_id: string | null;
      }>
    >(Prisma.sql`
      WITH candidates AS (
        SELECT d.id
        FROM push_deliveries d
        INNER JOIN push_device_registrations r ON r.id = d.registration_id
        INNER JOIN alerts a ON a.id = d.alert_id
        WHERE d.attempt_count < ${MAX_PUSH_ATTEMPTS}
          AND (
            (d.status = 'PENDING' AND (d.next_retry_at IS NULL OR d.next_retry_at <= ${params.now}))
            OR (d.status = 'FAILED_RETRYABLE' AND (d.next_retry_at IS NULL OR d.next_retry_at <= ${params.now}))
          )
          AND r.is_active = true
          AND a.deleted_at IS NULL
          AND a.recipient_user_id IS NOT NULL
          AND a.recipient_user_id = d.recipient_user_id
          AND r.organization_id = a.organization_id
          AND r.user_id = a.recipient_user_id
          ${alertFilter}
        ORDER BY d.created_at ASC
        LIMIT ${params.limit}
        FOR UPDATE OF d SKIP LOCKED
      )
      UPDATE push_deliveries d
      SET status = 'FAILED_RETRYABLE',
          attempt_count = d.attempt_count + 1,
          next_retry_at = ${leaseUntil},
          updated_at = ${params.now}
      FROM candidates c
      INNER JOIN push_deliveries d2 ON d2.id = c.id
      INNER JOIN push_device_registrations r ON r.id = d2.registration_id
      INNER JOIN alerts a ON a.id = d2.alert_id
      WHERE d.id = c.id
      RETURNING
        d.id,
        d.attempt_count,
        d.registration_id,
        r.expo_push_token,
        a.id AS alert_id,
        a.alert_type,
        a.title,
        a.message,
        a.entity_type,
        a.entity_id,
        a.trip_id
    `);

    return rows;
  });

  return claimed.map((row) => ({
    id: row.id,
    attemptCount: row.attempt_count,
    registrationId: row.registration_id,
    expoPushToken: row.expo_push_token,
    message: buildSafePushMessage(row.expo_push_token, {
      id: row.alert_id,
      alertType: row.alert_type,
      title: row.title,
      message: row.message,
      entityType: row.entity_type,
      entityId: row.entity_id,
      tripId: row.trip_id,
    }),
  }));
}

async function sendPreparedDeliveries(
  items: readonly PendingDeliveryRow[],
  now: Date,
  clientOptions?: ExpoPushClientOptions,
): Promise<Omit<DispatchBatchSummary, "alertsEvaluated" | "deliveriesQueued">> {
  let ticketsAccepted = 0;
  let failedRetryable = 0;
  let failedPermanent = 0;
  let tokensDeactivated = 0;

  for (let offset = 0; offset < items.length; offset += EXPO_MAX_SEND_CHUNK) {
    const chunk = items.slice(offset, offset + EXPO_MAX_SEND_CHUNK);
    const messages = chunk.map((item) => item.message);

    let tickets;
    try {
      tickets = await sendExpoPushMessagesChunk(messages, clientOptions);
    } catch (err) {
      const errorMsg = truncateError(err);
      for (const item of chunk) {
        // `attemptCount` was already incremented atomically by `claimDeliveriesForSend`.
        const exhausted = item.attemptCount >= MAX_PUSH_ATTEMPTS;
        await prisma.pushDelivery.update({
          where: { id: item.id },
          data: {
            status: exhausted ? "FAILED_PERMANENT" : "FAILED_RETRYABLE",
            lastError: errorMsg,
            expoErrorCode: "NETWORK_ERROR",
            nextRetryAt: exhausted ? null : computeNextRetryDate(item.attemptCount, now),
          },
        });
        if (exhausted) {
          failedPermanent += 1;
        } else {
          failedRetryable += 1;
        }
      }
      continue;
    }

    for (let i = 0; i < chunk.length; i++) {
      const item = chunk[i];
      const ticket = tickets[i];

      if (!ticket || typeof ticket !== "object") {
        const exhausted = item.attemptCount >= MAX_PUSH_ATTEMPTS;
        await prisma.pushDelivery.update({
          where: { id: item.id },
          data: {
            status: exhausted ? "FAILED_PERMANENT" : "FAILED_RETRYABLE",
            lastError: "Missing push ticket in Expo response.",
            expoErrorCode: "MISSING_TICKET",
            nextRetryAt: exhausted ? null : computeNextRetryDate(item.attemptCount, now),
          },
        });
        if (exhausted) failedPermanent += 1;
        else failedRetryable += 1;
        continue;
      }

      if (ticket.status === "ok" && typeof ticket.id === "string" && ticket.id.trim()) {
        await prisma.pushDelivery.update({
          where: { id: item.id },
          data: {
            status: "TICKET_ACCEPTED",
            expoTicketId: ticket.id.trim(),
            expoErrorCode: null,
            lastError: null,
            sentAt: now,
            nextRetryAt: null,
          },
        });
        ticketsAccepted += 1;
        continue;
      }

      const errorCode = ticket.details?.error ?? "UNKNOWN_ERROR";
      const errorMsg = truncateError(
        ticket.message ?? `Expo push ticket rejected (${errorCode}).`,
      );
      const isPermanent =
        isPermanentExpoErrorCode(errorCode) || item.attemptCount >= MAX_PUSH_ATTEMPTS;

      if (errorCode === "DeviceNotRegistered") {
        const deactivated = await prisma.pushDeviceRegistration.updateMany({
          where: { id: item.registrationId, isActive: true },
          data: {
            isActive: false,
            deactivatedAt: now,
            deactivationReason: "DEVICE_NOT_REGISTERED",
            lastError: errorMsg,
          },
        });
        tokensDeactivated += deactivated.count;
        console.info(
          `[push] Deactivated unregistered token ${maskExpoPushToken(item.expoPushToken)}`,
        );
      }

      await prisma.pushDelivery.update({
        where: { id: item.id },
        data: {
          status: isPermanent ? "FAILED_PERMANENT" : "FAILED_RETRYABLE",
          expoErrorCode: errorCode.slice(0, 100),
          lastError: errorMsg,
          nextRetryAt: isPermanent ? null : computeNextRetryDate(item.attemptCount, now),
        },
      });

      if (isPermanent) {
        failedPermanent += 1;
      } else {
        failedRetryable += 1;
      }
    }
  }

  return {
    ticketsAccepted,
    failedRetryable,
    failedPermanent,
    tokensDeactivated,
  };
}

/**
 * Enqueues and immediately attempts Expo push delivery for existing database
 * `Alert` records. Idempotent per `(alertId, registrationId)`. Never duplicates
 * `Alert` rows.
 *
 * Delivery semantics: **at-least-once** (not exactly-once). Because the Expo
 * Push API does not accept client idempotency keys on `/push/send`, a worker
 * crash or network timeout after Expo accepts a message—before PostgreSQL is
 * updated to `TICKET_ACCEPTED`—will cause the row to be retried after the
 * 2-minute claim lease expires.
 */
export async function dispatchPushForAlerts(
  alertIds: readonly string[],
  options?: {
    clientOptions?: ExpoPushClientOptions;
    now?: Date;
  },
): Promise<DispatchBatchSummary> {
  const uniqueAlertIds = Array.from(new Set(alertIds.filter(Boolean)));
  if (uniqueAlertIds.length === 0) {
    return {
      alertsEvaluated: 0,
      deliveriesQueued: 0,
      ticketsAccepted: 0,
      failedRetryable: 0,
      failedPermanent: 0,
      tokensDeactivated: 0,
    };
  }

  const now = options?.now ?? new Date();

  const alerts = await prisma.alert.findMany({
    where: {
      id: { in: uniqueAlertIds },
      deletedAt: null,
      recipientUserId: { not: null },
    },
    select: {
      id: true,
      organizationId: true,
      recipientUserId: true,
      tripId: true,
      alertType: true,
      title: true,
      message: true,
      entityType: true,
      entityId: true,
    },
  });

  if (alerts.length === 0) {
    return {
      alertsEvaluated: 0,
      deliveriesQueued: 0,
      ticketsAccepted: 0,
      failedRetryable: 0,
      failedPermanent: 0,
      tokensDeactivated: 0,
    };
  }

  const recipientUserIds = Array.from(
    new Set(
      alerts
        .map((a) => a.recipientUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const organizationIds = Array.from(new Set(alerts.map((a) => a.organizationId)));

  const registrations = await prisma.pushDeviceRegistration.findMany({
    where: {
      organizationId: { in: organizationIds },
      userId: { in: recipientUserIds },
      isActive: true,
    },
    select: {
      id: true,
      organizationId: true,
      userId: true,
      expoPushToken: true,
    },
  });

  if (registrations.length === 0) {
    return {
      alertsEvaluated: alerts.length,
      deliveriesQueued: 0,
      ticketsAccepted: 0,
      failedRetryable: 0,
      failedPermanent: 0,
      tokensDeactivated: 0,
    };
  }

  const regsByOrgAndUser = new Map<string, typeof registrations>();
  for (const reg of registrations) {
    const key = `${reg.organizationId}:${reg.userId}`;
    const list = regsByOrgAndUser.get(key) ?? [];
    list.push(reg);
    regsByOrgAndUser.set(key, list);
  }

  const deliveriesToCreate: Array<{
    organizationId: string;
    alertId: string;
    registrationId: string;
    recipientUserId: string;
  }> = [];

  for (const alert of alerts) {
    if (!alert.recipientUserId) continue;
    const key = `${alert.organizationId}:${alert.recipientUserId}`;
    const matched = regsByOrgAndUser.get(key);
    if (!matched) continue;
    for (const reg of matched) {
      deliveriesToCreate.push({
        organizationId: alert.organizationId,
        alertId: alert.id,
        registrationId: reg.id,
        recipientUserId: alert.recipientUserId,
      });
    }
  }

  if (deliveriesToCreate.length === 0) {
    return {
      alertsEvaluated: alerts.length,
      deliveriesQueued: 0,
      ticketsAccepted: 0,
      failedRetryable: 0,
      failedPermanent: 0,
      tokensDeactivated: 0,
    };
  }

  const createRes = await prisma.pushDelivery.createMany({
    data: deliveriesToCreate,
    skipDuplicates: true,
  });

  // Atomically claim only unleased PENDING/due deliveries with matching
  // (organizationId, recipientUserId) so concurrent workers never double-send.
  const prepared = await claimDeliveriesForSend({
    now,
    limit: 500,
    alertIds: alerts.map((a) => a.id),
  });

  const sentSummary = await sendPreparedDeliveries(
    prepared,
    now,
    options?.clientOptions,
  );

  return {
    alertsEvaluated: alerts.length,
    deliveriesQueued: createRes.count,
    ...sentSummary,
  };
}

/**
 * Discovers recent unread `Alert` records that committed without corresponding
 * `PushDelivery` rows (e.g., server crash or restart between transaction commit
 * and post-transaction dispatch), creates idempotent `PushDelivery` rows via the
 * `[alertId, registrationId]` unique constraint, and dispatches them safely
 * using the atomic `FOR UPDATE SKIP LOCKED` claim lease.
 */
export async function reconcileUndispatchedAlerts(options?: {
  limit?: number;
  lookbackMs?: number;
  minAgeMs?: number;
  clientOptions?: ExpoPushClientOptions;
  now?: Date;
}): Promise<DispatchBatchSummary> {
  const now = options?.now ?? new Date();
  const limit = Math.min(Math.max(options?.limit ?? 200, 1), 500);
  const lookbackMs = Math.max(options?.lookbackMs ?? RECONCILE_LOOKBACK_MS, 60_000);
  const minAgeMs = Math.max(options?.minAgeMs ?? RECONCILE_MIN_AGE_MS, 0);

  const windowStart = new Date(now.getTime() - lookbackMs);
  const createdBefore = new Date(now.getTime() - minAgeMs);

  const missingAlerts = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT a.id
    FROM alerts a
    WHERE a.deleted_at IS NULL
      AND a.read_at IS NULL
      AND a.recipient_user_id IS NOT NULL
      AND a.occurred_at >= ${windowStart}
      AND a.created_at <= ${createdBefore}
      AND EXISTS (
        SELECT 1
        FROM push_device_registrations r
        WHERE r.organization_id = a.organization_id
          AND r.user_id = a.recipient_user_id
          AND r.is_active = true
          AND NOT EXISTS (
            SELECT 1
            FROM push_deliveries d
            WHERE d.alert_id = a.id
              AND d.registration_id = r.id
          )
      )
    ORDER BY a.occurred_at ASC
    LIMIT ${limit}
  `);

  if (missingAlerts.length === 0) {
    return {
      alertsEvaluated: 0,
      deliveriesQueued: 0,
      ticketsAccepted: 0,
      failedRetryable: 0,
      failedPermanent: 0,
      tokensDeactivated: 0,
    };
  }

  return dispatchPushForAlerts(
    missingAlerts.map((row) => row.id),
    {
      clientOptions: options?.clientOptions,
      now,
    },
  );
}

/**
 * Best-effort wrapper called after an `Alert` transaction commits so push
 * outages or Expo errors NEVER break notification creation.
 */
export async function dispatchPushForAlertsSafely(
  alertIds: readonly string[],
  options?: {
    clientOptions?: ExpoPushClientOptions;
    now?: Date;
  },
): Promise<DispatchBatchSummary | null> {
  if (alertIds.length === 0) return null;
  try {
    return await dispatchPushForAlerts(alertIds, options);
  } catch (err) {
    console.error("[push] Failed to dispatch push notifications:", truncateError(err));
    return null;
  }
}

/**
 * Retries `PENDING` and due `FAILED_RETRYABLE` deliveries (invoked by the
 * internal scheduled maintenance endpoint).
 */
export async function processPendingPushRetries(options?: {
  limit?: number;
  clientOptions?: ExpoPushClientOptions;
  now?: Date;
}): Promise<DispatchBatchSummary> {
  const now = options?.now ?? new Date();
  const limit = Math.min(Math.max(options?.limit ?? 200, 1), 500);

  // Permanently close orphaned PENDING/FAILED_RETRYABLE rows whose registration
  // was deactivated or whose alert was soft-deleted.
  const orphaned = await prisma.pushDelivery.updateMany({
    where: {
      status: { in: ["PENDING", "FAILED_RETRYABLE"] },
      OR: [
        { registration: { isActive: false } },
        { alert: { deletedAt: { not: null } } },
      ],
    },
    data: {
      status: "FAILED_PERMANENT",
      lastError: "Device registration inactive or alert deleted.",
      nextRetryAt: null,
    },
  });

  // Permanently close exhausted rows whose final worker attempt crashed while
  // holding the lease (`attempt_count >= MAX_PUSH_ATTEMPTS`) so they do not
  // remain stuck in FAILED_RETRYABLE indefinitely.
  const exhaustedLeases = await prisma.pushDelivery.updateMany({
    where: {
      status: "FAILED_RETRYABLE",
      attemptCount: { gte: MAX_PUSH_ATTEMPTS },
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    data: {
      status: "FAILED_PERMANENT",
      expoErrorCode: "LEASE_EXPIRED_MAX_ATTEMPTS",
      lastError: "Maximum push delivery attempts reached after worker lease expired.",
      nextRetryAt: null,
    },
  });

  const prepared = await claimDeliveriesForSend({ now, limit });
  const sent = await sendPreparedDeliveries(prepared, now, options?.clientOptions);

  return {
    alertsEvaluated: prepared.length + orphaned.count + exhaustedLeases.count,
    deliveriesQueued: 0,
    ticketsAccepted: sent.ticketsAccepted,
    failedRetryable: sent.failedRetryable,
    failedPermanent:
      sent.failedPermanent + orphaned.count + exhaustedLeases.count,
    tokensDeactivated: sent.tokensDeactivated,
  };
}

/**
 * Checks Expo Push Receipts for `TICKET_ACCEPTED` deliveries older than 60s.
 * Marks `DELIVERED` on success, deactivates `DeviceNotRegistered` tokens, and
 * marks expired (>24h) unreceipted tickets permanently finished.
 */
export async function processPushReceipts(options?: {
  limit?: number;
  clientOptions?: ExpoPushClientOptions;
  now?: Date;
}): Promise<ReceiptCheckSummary> {
  const now = options?.now ?? new Date();
  const limit = Math.min(Math.max(options?.limit ?? 300, 1), 900);
  const minSentAt = new Date(now.getTime() - RECEIPT_MIN_AGE_MS);
  const expiryCutoff = new Date(now.getTime() - RECEIPT_EXPIRY_AGE_MS);

  const acceptedRows = await prisma.pushDelivery.findMany({
    where: {
      status: "TICKET_ACCEPTED",
      expoTicketId: { not: null },
      sentAt: { lte: minSentAt },
    },
    orderBy: { sentAt: "asc" },
    take: limit,
    select: {
      id: true,
      expoTicketId: true,
      attemptCount: true,
      sentAt: true,
      registration: {
        select: {
          id: true,
          expoPushToken: true,
        },
      },
    },
  });

  let checked = 0;
  let delivered = 0;
  let failedRetryable = 0;
  let failedPermanent = 0;
  let expired = 0;
  let tokensDeactivated = 0;

  const activeTicketRows: typeof acceptedRows = [];
  for (const row of acceptedRows) {
    if (row.sentAt && row.sentAt <= expiryCutoff) {
      await prisma.pushDelivery.update({
        where: { id: row.id },
        data: {
          status: "FAILED_PERMANENT",
          expoErrorCode: "RECEIPT_EXPIRED",
          lastError: "Expo push receipt window (24h) expired without confirmation.",
          receiptCheckedAt: now,
        },
      });
      expired += 1;
      failedPermanent += 1;
      continue;
    }
    activeTicketRows.push(row);
  }

  for (
    let offset = 0;
    offset < activeTicketRows.length;
    offset += EXPO_MAX_RECEIPT_CHUNK
  ) {
    const chunk = activeTicketRows.slice(offset, offset + EXPO_MAX_RECEIPT_CHUNK);
    const ticketIds = chunk
      .map((r) => r.expoTicketId)
      .filter((id): id is string => Boolean(id));

    let receipts: Record<string, { status: "ok" | "error"; message?: string; details?: { error?: string } }>;
    try {
      receipts = await fetchExpoPushReceiptsChunk(
        ticketIds,
        options?.clientOptions,
      );
    } catch (err) {
      console.error("[push] Receipt check failed:", truncateError(err));
      break;
    }

    for (const row of chunk) {
      if (!row.expoTicketId) continue;
      const receipt = receipts[row.expoTicketId];
      if (!receipt) {
        // Receipt not ready yet; will be retried on the next run until 24h expiry.
        continue;
      }

      checked += 1;

      if (receipt.status === "ok") {
        await prisma.pushDelivery.update({
          where: { id: row.id },
          data: {
            status: "DELIVERED",
            deliveredAt: now,
            receiptCheckedAt: now,
            expoErrorCode: null,
            lastError: null,
          },
        });
        delivered += 1;
        continue;
      }

      const errorCode = receipt.details?.error ?? "UNKNOWN_RECEIPT_ERROR";
      const errorMsg = truncateError(
        receipt.message ?? `Expo push receipt reported error (${errorCode}).`,
      );
      const isPermanent =
        isPermanentExpoErrorCode(errorCode) || row.attemptCount >= MAX_PUSH_ATTEMPTS;

      if (errorCode === "DeviceNotRegistered") {
        const deactivated = await prisma.pushDeviceRegistration.updateMany({
          where: { id: row.registration.id, isActive: true },
          data: {
            isActive: false,
            deactivatedAt: now,
            deactivationReason: "DEVICE_NOT_REGISTERED",
            lastError: errorMsg,
          },
        });
        tokensDeactivated += deactivated.count;
        console.info(
          `[push] Receipt deactivated unregistered token ${maskExpoPushToken(row.registration.expoPushToken)}`,
        );
      }

      await prisma.pushDelivery.update({
        where: { id: row.id },
        data: {
          status: isPermanent ? "FAILED_PERMANENT" : "FAILED_RETRYABLE",
          expoErrorCode: errorCode.slice(0, 100),
          lastError: errorMsg,
          receiptCheckedAt: now,
          nextRetryAt: isPermanent
            ? null
            : computeNextRetryDate(row.attemptCount + 1, now),
        },
      });

      if (isPermanent) failedPermanent += 1;
      else failedRetryable += 1;
    }
  }

  return {
    checked,
    delivered,
    failedRetryable,
    failedPermanent,
    expired,
    tokensDeactivated,
  };
}

/**
 * Convenience helper to trigger push delivery for recently created unread alerts
 * matching specific `(organizationId, tripId/alertType, recipientUserIds)` after
 * a transaction that used `createMany({ skipDuplicates: true })`.
 */
export async function dispatchRecentAlertsForTrip(params: {
  organizationId: string;
  tripId: string;
  alertTypes: readonly string[];
  since: Date;
}): Promise<void> {
  try {
    const recentAlerts = await prisma.alert.findMany({
      where: {
        organizationId: params.organizationId,
        tripId: params.tripId,
        alertType: { in: [...params.alertTypes] },
        recipientUserId: { not: null },
        deletedAt: null,
        createdAt: { gte: params.since },
      },
      select: { id: true },
    });
    if (recentAlerts.length > 0) {
      await dispatchPushForAlertsSafely(recentAlerts.map((a) => a.id));
    }
  } catch (err) {
    console.error("[push] Failed to look up recent trip alerts:", truncateError(err));
  }
}
