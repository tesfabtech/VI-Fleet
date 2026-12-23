import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import "dotenv/config";

import { prisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/driver-trip/types";
import {
  buildSafePushMessage,
  isValidExpoPushToken,
  maskExpoPushToken,
  normalizePushPlatform,
  resolveSafeMobileRoute,
} from "./push-validation";
import {
  deactivatePushDevice,
  deactivatePushDevicesForMobileSession,
  listUserPushDeviceSummary,
  registerPushDevice,
} from "./push-registration-service";
import {
  MAX_PUSH_ATTEMPTS,
  dispatchPushForAlerts,
  dispatchPushForAlertsSafely,
  processPendingPushRetries,
  processPushReceipts,
  reconcileUndispatchedAlerts,
} from "./push-dispatch-service";

function makeAuthContext(params: {
  userId: string;
  organizationId: string;
  mobileSessionId?: string | null;
}): AuthContext {
  return {
    userId: params.userId,
    userName: "Test Driver",
    userEmail: "driver@example.test",
    role: "DRIVER",
    organizationId: params.organizationId,
    organizationName: "Test Org",
    driver: null,
    permissions: new Set<string>(),
    rbacContext: null,
    mobileSessionId: params.mobileSessionId ?? null,
  };
}

function makeFakeResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("push validation accepts valid Expo tokens, masks logs, and builds minimal safe payloads", () => {
  const tripId = randomUUID();
  const alertId = randomUUID();
  const validToken = "ExponentPushToken[abcdefghijklmnop12345678]";

  assert.equal(isValidExpoPushToken(validToken), true);
  assert.equal(isValidExpoPushToken("ExpoPushToken[xyz_123-abc456]"), true);
  assert.equal(isValidExpoPushToken("fcm-raw-token"), false);
  assert.equal(isValidExpoPushToken("ExponentPushToken[bad]"), false);
  assert.equal(isValidExpoPushToken(""), false);

  assert.equal(maskExpoPushToken(validToken).includes("abcdefghijklmnop"), false);
  assert.equal(maskExpoPushToken(validToken).endsWith("5678]"), true);

  assert.equal(normalizePushPlatform("android"), "ANDROID");
  assert.equal(normalizePushPlatform("iOS"), "IOS");
  assert.equal(normalizePushPlatform("web"), null);

  assert.equal(
    resolveSafeMobileRoute({ alertType: "TRIP_ASSIGNED_TO_DRIVER", tripId }),
    `/trips/${tripId}`,
  );
  assert.equal(
    resolveSafeMobileRoute({
      alertType: "TRIP_ASSIGNED_TO_DRIVER",
      entityType: "TRIP",
      entityId: tripId,
    }),
    `/trips/${tripId}`,
  );
  assert.equal(
    resolveSafeMobileRoute({
      alertType: "MANAGER_MESSAGE",
      entityType: "TRIP",
      entityId: "not-a-uuid",
    }),
    "/notifications",
  );

  const msg = buildSafePushMessage(validToken, {
    id: alertId,
    alertType: "TRIP_ASSIGNED_TO_DRIVER",
    title: "New Trip Assignment: " + "X".repeat(200),
    message: "Please report to Gate B. " + "Y".repeat(300),
    tripId,
  });

  assert.equal(msg.to, validToken);
  assert.ok(msg.title.length <= 120);
  assert.ok(msg.body.length <= 180);
  assert.equal(msg.priority, "high");
  assert.equal(msg.sound, "default");
  assert.equal(msg.channelId, "vifleet-driver-alerts");
  assert.deepEqual(msg.data, {
    notificationId: alertId,
    alertType: "TRIP_ASSIGNED_TO_DRIVER",
    entityType: "TRIP",
    entityId: tripId,
    route: `/trips/${tripId}`,
  });
});

test("push registration, ownership transfer, org isolation, dispatch, receipts, deactivation, and retry (Postgres + mocked Expo)", async () => {
  const runId = randomUUID().slice(0, 8);
  const orgAId = randomUUID();
  const orgBId = randomUUID();
  const userAId = randomUUID();
  const userA2Id = randomUUID();
  const userBId = randomUUID();
  const sessionAId = randomUUID();
  const tripAId = randomUUID();

  const tokenA1 = `ExponentPushToken[testA1_${runId}_12345678]`;
  const tokenA2 = `ExponentPushToken[testA2_${runId}_87654321]`;
  const tokenB1 = `ExponentPushToken[testB1_${runId}_abcdefgh]`;

  try {
    // Seed 2 isolated organizations, 3 users, 1 mobile session.
    await prisma.organization.createMany({
      data: [
        { id: orgAId, name: `Push Test Org A ${runId}`, code: `PA-${runId}`.slice(0, 20), status: "ACTIVE" },
        { id: orgBId, name: `Push Test Org B ${runId}`, code: `PB-${runId}`.slice(0, 20), status: "ACTIVE" },
      ],
    });
    await prisma.user.createMany({
      data: [
        {
          id: userAId,
          organizationId: orgAId,
          firstName: "Driver",
          lastName: "A1",
          email: `push-a1-${runId}@example.test`,
          passwordHash: "hash",
          role: "DRIVER",
          status: "ACTIVE",
        },
        {
          id: userA2Id,
          organizationId: orgAId,
          firstName: "Driver",
          lastName: "A2",
          email: `push-a2-${runId}@example.test`,
          passwordHash: "hash",
          role: "DRIVER",
          status: "ACTIVE",
        },
        {
          id: userBId,
          organizationId: orgBId,
          firstName: "Driver",
          lastName: "B1",
          email: `push-b1-${runId}@example.test`,
          passwordHash: "hash",
          role: "DRIVER",
          status: "ACTIVE",
        },
      ],
    });
    await prisma.mobileAuthSession.create({
      data: {
        id: sessionAId,
        organizationId: orgAId,
        userId: userAId,
        platform: "android",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const ctxA1 = makeAuthContext({ userId: userAId, organizationId: orgAId, mobileSessionId: sessionAId });
    const ctxA2 = makeAuthContext({ userId: userA2Id, organizationId: orgAId });
    const ctxB1 = makeAuthContext({ userId: userBId, organizationId: orgBId });

    // 1. Register token & verify duplicate registration stays idempotent (1 row).
    const reg1 = await registerPushDevice(ctxA1, {
      expoPushToken: tokenA1,
      platform: "ANDROID",
      deviceName: "Pixel Test",
      appVersion: "1.0.0",
    });
    const reg1Dup = await registerPushDevice(ctxA1, {
      expoPushToken: tokenA1,
      platform: "ANDROID",
      deviceName: "Pixel Test Updated",
      appVersion: "1.0.1",
    });
    assert.equal(reg1.id, reg1Dup.id);
    assert.equal(reg1Dup.appVersion, "1.0.1");

    // 2. Multiple devices for same user.
    const reg2 = await registerPushDevice(ctxA1, {
      expoPushToken: tokenA2,
      platform: "IOS",
      deviceName: "iPhone Test",
      appVersion: "1.0.0",
    });
    const summaryA1 = await listUserPushDeviceSummary(ctxA1);
    assert.equal(summaryA1.activeCount, 2);

    // 3. Reject invalid token format.
    await assert.rejects(
      () => registerPushDevice(ctxA1, { expoPushToken: "invalid-token", platform: "ANDROID" }),
      /Invalid Expo push token/,
    );

    // 4. Cross-user / cross-org deactivation MUST NOT deactivate another user's token.
    const crossUserDeact = await deactivatePushDevice(ctxA2, { expoPushToken: tokenA1 });
    assert.equal(crossUserDeact.deactivatedCount, 0);
    const crossOrgDeact = await deactivatePushDevice(ctxB1, { expoPushToken: tokenA1 });
    assert.equal(crossOrgDeact.deactivatedCount, 0);
    assert.equal((await listUserPushDeviceSummary(ctxA1)).activeCount, 2);

    // 5. Register Org B token and verify alert in Org A NEVER delivers to Org B.
    await registerPushDevice(ctxB1, { expoPushToken: tokenB1, platform: "ANDROID" });

    const alertA = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "TRIP_ASSIGNED_TO_DRIVER",
        severity: "INFO",
        title: "New Trip Assignment",
        message: "Assigned to HQ → Airport.",
        entityType: "TRIP",
        entityId: tripAId,
        status: "OPEN",
        occurredAt: new Date(),
      },
    });

    // 6. Partial delivery failure: tokenA1 accepted, tokenA2 reports DeviceNotRegistered!
    const sentPayloads: Array<{ to: string; data: { route: string } }> = [];
    const dispatch1 = await dispatchPushForAlerts([alertA.id], {
      clientOptions: {
        fetchImpl: async (_url, init) => {
          const msgs = JSON.parse(String(init?.body)) as Array<{ to: string; data: { route: string } }>;
          sentPayloads.push(...msgs);
          return makeFakeResponse({
            data: msgs.map((m) =>
              m.to === tokenA2
                ? {
                    status: "error",
                    message: "Token is no longer registered.",
                    details: { error: "DeviceNotRegistered" },
                  }
                : { status: "ok", id: `ticket-${runId}-a1` },
            ),
          });
        },
      },
    });

    assert.equal(dispatch1.deliveriesQueued, 2);
    assert.equal(dispatch1.ticketsAccepted, 1);
    assert.equal(dispatch1.failedPermanent, 1);
    assert.equal(dispatch1.tokensDeactivated, 1);
    assert.equal(sentPayloads.some((p) => p.to === tokenB1), false);
    assert.equal(sentPayloads[0].data.route, `/trips/${tripAId}`);

    // Duplicate dispatch call does NOT queue or send duplicate pushes.
    const dupDispatch = await dispatchPushForAlerts([alertA.id], {
      clientOptions: {
        fetchImpl: async () => {
          throw new Error("Should not send duplicate push!");
        },
      },
    });
    assert.equal(dupDispatch.deliveriesQueued, 0);

    // tokenA2 should now be deactivated.
    const reg2Db = await prisma.pushDeviceRegistration.findUnique({ where: { id: reg2.id } });
    assert.equal(reg2Db?.isActive, false);
    assert.equal(reg2Db?.deactivationReason, "DEVICE_NOT_REGISTERED");

    // 7. Receipt processing marks ticket DELIVERED.
    const twoMinutesLater = new Date(Date.now() + 120_000);
    const receiptRes = await processPushReceipts({
      now: twoMinutesLater,
      clientOptions: {
        fetchImpl: async () =>
          makeFakeResponse({
            data: {
              [`ticket-${runId}-a1`]: { status: "ok" },
            },
          }),
      },
    });
    assert.equal(receiptRes.delivered, 1);
    const deliveredRow = await prisma.pushDelivery.findUnique({
      where: { alertId_registrationId: { alertId: alertA.id, registrationId: reg1.id } },
    });
    assert.equal(deliveredRow?.status, "DELIVERED");
    assert.ok(deliveredRow?.deliveredAt);

    // 8. Expo unavailable MUST NOT throw in safe wrapper; DB alert remains saved & delivery is retryable.
    const alertRetry = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "COMPLETION_CLARIFICATION_REQUESTED",
        severity: "WARNING",
        title: "Clarification Requested",
        message: "Please clarify ending odometer.",
        entityType: "TRIP",
        entityId: tripAId,
        status: "OPEN",
        occurredAt: new Date(),
      },
    });

    const failedSafe = await dispatchPushForAlertsSafely([alertRetry.id], {
      clientOptions: {
        fetchImpl: async () => {
          throw new Error("Expo Push Service unreachable");
        },
      },
    });
    assert.equal(failedSafe?.failedRetryable, 1);
    assert.ok(await prisma.alert.findUnique({ where: { id: alertRetry.id } }));

    // Retry succeeds after nextRetryAt passes.
    const retryTime = new Date(Date.now() + 60_000);
    const retryRes = await processPendingPushRetries({
      now: retryTime,
      clientOptions: {
        fetchImpl: async () =>
          makeFakeResponse({
            data: [{ status: "ok", id: `ticket-${runId}-retry` }],
          }),
      },
    });
    assert.equal(retryRes.ticketsAccepted, 1);

    // Receipt reports DeviceNotRegistered -> deactivates tokenA1 permanently!
    const receiptFail = await processPushReceipts({
      now: new Date(retryTime.getTime() + 120_000),
      clientOptions: {
        fetchImpl: async () =>
          makeFakeResponse({
            data: {
              [`ticket-${runId}-retry`]: {
                status: "error",
                message: "Device unregistered",
                details: { error: "DeviceNotRegistered" },
              },
            },
          }),
      },
    });
    assert.equal(receiptFail.tokensDeactivated, 1);
    assert.equal((await listUserPushDeviceSummary(ctxA1)).activeCount, 0);

    // 9. Shared device account switch: userA2 registers tokenA1 -> ownership transfers atomically.
    await registerPushDevice(ctxA2, { expoPushToken: tokenA1, platform: "ANDROID" });
    assert.equal((await listUserPushDeviceSummary(ctxA1)).activeCount, 0);
    assert.equal((await listUserPushDeviceSummary(ctxA2)).activeCount, 1);

    // 10. Mobile session revocation deactivates linked registrations.
    await registerPushDevice(ctxA1, { expoPushToken: tokenA1, platform: "ANDROID" });
    const deactivatedByLogout = await deactivatePushDevicesForMobileSession(sessionAId, "LOGOUT");
    assert.equal(deactivatedByLogout, 1);
    assert.equal((await listUserPushDeviceSummary(ctxA1)).activeCount, 0);

    // 11. Max retry exhaustion stops infinite retries.
    await registerPushDevice(ctxA1, { expoPushToken: tokenA1, platform: "ANDROID" });
    const alertExhaust = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "TRIP_CANCELLED",
        severity: "CRITICAL",
        title: "Trip Cancelled",
        message: "Trip cancelled by manager.",
        entityType: "TRIP",
        entityId: tripAId,
        status: "OPEN",
        occurredAt: new Date(),
      },
    });
    const exhaustedDelivery = await prisma.pushDelivery.create({
      data: {
        organizationId: orgAId,
        alertId: alertExhaust.id,
        registrationId: reg1.id,
        recipientUserId: userAId,
        status: "FAILED_RETRYABLE",
        attemptCount: MAX_PUSH_ATTEMPTS - 1,
        nextRetryAt: new Date(Date.now() - 1000),
      },
    });
    await processPendingPushRetries({
      clientOptions: {
        fetchImpl: async () => {
          throw new Error("Persistent outage");
        },
      },
    });
    const afterExhaust = await prisma.pushDelivery.findUnique({ where: { id: exhaustedDelivery.id } });
    assert.equal(afterExhaust?.status, "FAILED_PERMANENT");
    assert.equal(afterExhaust?.attemptCount, MAX_PUSH_ATTEMPTS);
    assert.equal(afterExhaust?.nextRetryAt, null);

    // 12. Crash recovery: committed unread Alert with NO PushDelivery row is
    //     discovered and dispatched by `reconcileUndispatchedAlerts()`.
    //     Older/read/deleted/cross-org alerts are strictly excluded.
    const crashedAlert = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "TRIP_ASSIGNED_TO_DRIVER",
        severity: "INFO",
        title: "Recovered Assignment",
        message: "Server crashed before inline dispatch.",
        entityType: "TRIP",
        entityId: tripAId,
        status: "OPEN",
        occurredAt: new Date(Date.now() - 30_000),
        createdAt: new Date(Date.now() - 30_000),
      },
    });
    const readAlert = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "TRIP_ASSIGNED_TO_DRIVER",
        severity: "INFO",
        title: "Already Read",
        message: "Should not be pushed.",
        readAt: new Date(),
        status: "OPEN",
        occurredAt: new Date(Date.now() - 30_000),
        createdAt: new Date(Date.now() - 30_000),
      },
    });
    const staleAlert = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "TRIP_ASSIGNED_TO_DRIVER",
        severity: "INFO",
        title: "Old Historical Alert",
        message: "Outside 24h recovery window.",
        status: "OPEN",
        occurredAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
        createdAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
      },
    });

    // Run TWO concurrent reconciliation workers against the same crashed Alert.
    const workerSends: string[] = [];
    const concurrentClient = {
      fetchImpl: async (_url: string | URL | Request, init?: RequestInit) => {
        const msgs = JSON.parse(String(init?.body)) as Array<{
          to: string;
          data: { notificationId: string };
        }>;
        for (const m of msgs) {
          workerSends.push(`${m.data.notificationId}:${m.to}`);
        }
        await new Promise((r) => setTimeout(r, 40));
        return makeFakeResponse({
          data: msgs.map((m, idx) => ({
            status: "ok" as const,
            id: `ticket-${runId}-rec-${idx}-${workerSends.length}-${m.data.notificationId.slice(0, 6)}`,
          })),
        });
      },
    };

    const [rec1, rec2] = await Promise.all([
      reconcileUndispatchedAlerts({ clientOptions: concurrentClient }),
      reconcileUndispatchedAlerts({ clientOptions: concurrentClient }),
    ]);

    // Exactly ONE worker should have sent crashedAlert to tokenA1 (never tokenB1, never read/stale).
    const crashedSends = workerSends.filter((s) => s.startsWith(`${crashedAlert.id}:`));
    assert.deepEqual(crashedSends, [`${crashedAlert.id}:${tokenA1}`]);
    assert.equal(workerSends.some((s) => s.startsWith(`${readAlert.id}:`)), false);
    assert.equal(workerSends.some((s) => s.startsWith(`${staleAlert.id}:`)), false);
    assert.equal(workerSends.some((s) => s.endsWith(`:${tokenB1}`)), false);
    assert.equal(rec1.ticketsAccepted + rec2.ticketsAccepted, 1);

    const crashedDeliveries = await prisma.pushDelivery.findMany({
      where: { alertId: crashedAlert.id },
    });
    assert.equal(crashedDeliveries.length, 1);
    assert.equal(crashedDeliveries[0].status, "TICKET_ACCEPTED");

    // Subsequent reconcile run does NOT re-queue crashedAlert (or exhausted alert).
    const rec3 = await reconcileUndispatchedAlerts({
      clientOptions: {
        fetchImpl: async () => {
          throw new Error("Should not send already-tracked alert!");
        },
      },
    });
    assert.equal(rec3.deliveriesQueued, 0);
    assert.equal(rec3.ticketsAccepted, 0);

    // 13. Lease expiration recovery: worker crashed mid-send leaving FAILED_RETRYABLE
    //     with expired nextRetryAt -> next retry picks it up and succeeds.
    const leaseAlert = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "TRIP_CANCELLED",
        severity: "WARNING",
        title: "Lease Recovery Test",
        message: "Previous worker crashed after claim.",
        status: "OPEN",
        occurredAt: new Date(),
      },
    });
    const leasedDelivery = await prisma.pushDelivery.create({
      data: {
        organizationId: orgAId,
        alertId: leaseAlert.id,
        registrationId: reg1.id,
        recipientUserId: userAId,
        status: "FAILED_RETRYABLE",
        attemptCount: 1,
        nextRetryAt: new Date(Date.now() - 5_000), // expired lease
      },
    });
    const leaseRetry = await processPendingPushRetries({
      clientOptions: {
        fetchImpl: async () =>
          makeFakeResponse({
            data: [{ status: "ok", id: `ticket-${runId}-lease` }],
          }),
      },
    });
    assert.equal(leaseRetry.ticketsAccepted, 1);
    const recoveredLease = await prisma.pushDelivery.findUnique({
      where: { id: leasedDelivery.id },
    });
    assert.equal(recoveredLease?.status, "TICKET_ACCEPTED");
    assert.equal(recoveredLease?.attemptCount, 2);

    // 14. Exhausted expired lease: final attempt crashed mid-send leaving
    //     FAILED_RETRYABLE with attemptCount = MAX_PUSH_ATTEMPTS -> closed as FAILED_PERMANENT.
    const stuckAlert = await prisma.alert.create({
      data: {
        organizationId: orgAId,
        recipientUserId: userAId,
        alertType: "TRIP_CANCELLED",
        severity: "WARNING",
        title: "Exhausted Lease Test",
        message: "Final worker attempt crashed after claim.",
        status: "OPEN",
        occurredAt: new Date(),
      },
    });
    const stuckDelivery = await prisma.pushDelivery.create({
      data: {
        organizationId: orgAId,
        alertId: stuckAlert.id,
        registrationId: reg1.id,
        recipientUserId: userAId,
        status: "FAILED_RETRYABLE",
        attemptCount: MAX_PUSH_ATTEMPTS,
        nextRetryAt: new Date(Date.now() - 5_000),
      },
    });
    const closeRes = await processPendingPushRetries({
      clientOptions: {
        fetchImpl: async () => {
          throw new Error("Should not send exhausted lease!");
        },
      },
    });
    assert.equal(closeRes.failedPermanent, 1);
    const closedRow = await prisma.pushDelivery.findUnique({
      where: { id: stuckDelivery.id },
    });
    assert.equal(closedRow?.status, "FAILED_PERMANENT");
    assert.equal(closedRow?.expoErrorCode, "LEASE_EXPIRED_MAX_ATTEMPTS");
    assert.equal(closedRow?.nextRetryAt, null);
  } finally {
    await prisma.pushDelivery.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.pushDeviceRegistration.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.alert.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.mobileAuthSession.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.user.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgAId, orgBId] } } });
  }
});
