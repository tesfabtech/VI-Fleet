import "server-only";

import { randomUUID } from "node:crypto";
import type {
  GPSConnectionStatus,
  GPSDevice,
  GPSSourceType,
  Prisma,
  VehicleTrackingState,
  VehicleTrackingStatus,
} from "@prisma/client";
import { GPS_CONFIG } from "./validation";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Computes effective device connection status dynamically at read time so stale
 * detection does not depend on a background daemon.
 */
export function computeDeviceFreshness(
  device: Pick<
    GPSDevice,
    | "status"
    | "connectionStatus"
    | "lastLocationAt"
    | "lastSeenAt"
    | "lastDisconnectedAt"
    | "staleThresholdSeconds"
  >,
  now: Date = new Date(),
): GPSConnectionStatus {
  if (device.status === "INACTIVE") {
    return "DISCONNECTED";
  }

  const lastUpdate = device.lastLocationAt ?? device.lastSeenAt;

  if (
    device.lastDisconnectedAt &&
    (!lastUpdate || device.lastDisconnectedAt.getTime() >= lastUpdate.getTime())
  ) {
    return "DISCONNECTED";
  }

  if (!lastUpdate) {
    return device.connectionStatus === "DISCONNECTED" ? "DISCONNECTED" : "UNKNOWN";
  }

  const ageMs = now.getTime() - lastUpdate.getTime();
  const thresholdMs =
    (device.staleThresholdSeconds || GPS_CONFIG.DEFAULT_STALE_THRESHOLD_SECONDS) *
    1000;

  if (ageMs > thresholdMs) {
    return "STALE";
  }

  return "ONLINE";
}

/**
 * Computes effective vehicle tracking status at read time.
 */
export function computeVehicleTrackingStatus(params: {
  state: Pick<
    VehicleTrackingState,
    "trackingStatus" | "lastRecordedAt" | "lastReceivedAt" | "latitude" | "longitude"
  > | null;
  activeDevice?: Pick<
    GPSDevice,
    | "status"
    | "connectionStatus"
    | "lastLocationAt"
    | "lastSeenAt"
    | "lastDisconnectedAt"
    | "staleThresholdSeconds"
  > | null;
  now?: Date;
}): { trackingStatus: VehicleTrackingStatus; isStale: boolean } {
  const now = params.now ?? new Date();
  const state = params.state;

  if (!state || state.latitude === null || state.longitude === null) {
    return { trackingStatus: "UNTRACKED", isStale: false };
  }

  if (params.activeDevice) {
    const devStatus = computeDeviceFreshness(params.activeDevice, now);
    if (devStatus === "DISCONNECTED") {
      return { trackingStatus: "DISCONNECTED", isStale: true };
    }
    if (devStatus === "STALE") {
      return { trackingStatus: "STALE", isStale: true };
    }
    if (devStatus === "ONLINE") {
      return { trackingStatus: "LIVE", isStale: false };
    }
  }

  const refTime = state.lastReceivedAt ?? state.lastRecordedAt;
  if (!refTime) {
    return { trackingStatus: "UNTRACKED", isStale: false };
  }

  const ageMs = now.getTime() - refTime.getTime();
  if (ageMs > GPS_CONFIG.DEFAULT_STALE_THRESHOLD_SECONDS * 1000) {
    return { trackingStatus: "STALE", isStale: true };
  }

  return { trackingStatus: "LIVE", isStale: false };
}

/**
 * Ensures a 1:1 VehicleTrackingState row exists and acquires a row lock (`FOR UPDATE`).
 * Must be called AFTER `lockVehicleRows` in the global lock order.
 */
export async function lockOrInitVehicleTrackingStateInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleId: string,
): Promise<VehicleTrackingState> {
  if (!UUID_RE.test(organizationId) || !UUID_RE.test(vehicleId)) {
    throw new Error("Invalid UUID for vehicle tracking state lock.");
  }

  await tx.$executeRaw`
    INSERT INTO "vehicle_tracking_states" ("id", "organization_id", "vehicle_id", "updated_at")
    VALUES (${randomUUID()}::uuid, ${organizationId}::uuid, ${vehicleId}::uuid, NOW())
    ON CONFLICT ("vehicle_id") DO NOTHING
  `;

  await tx.$executeRaw`
    SELECT "id" FROM "vehicle_tracking_states"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "vehicle_id" = ${vehicleId}::uuid
    FOR UPDATE
  `;

  return tx.vehicleTrackingState.findUniqueOrThrow({
    where: { vehicleId },
  });
}

export interface AuthorityEvaluationResult {
  authorizedToControlOfficialState: boolean;
  nextActiveGpsDeviceId: string | null;
  nextActiveSourceType: GPSSourceType | null;
  nextIsFallbackActive: boolean;
  nextPrimaryRecoveredPending: boolean;
  failoverTriggeredFromDeviceId: string | null;
  primaryRecovered: boolean;
}

/**
 * Evaluates whether an incoming GPS update is authorized to update official
 * `VehicleTrackingState` according to primary/backup, manual override, failover,
 * and recovery policies.
 *
 * CRITICAL SMARTPHONE RULE:
 * Smartphone GPS is strictly trip-scoped and supplementary. It MUST NEVER
 * automatically become the official primary/backup source on `VehicleTrackingState`.
 */
export async function evaluateSourceAuthorityInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    vehicleId: string;
    state: VehicleTrackingState;
    incomingSourceType: GPSSourceType;
    incomingGpsDeviceId: string | null;
    incomingRecordedAt: Date;
    now: Date;
  },
): Promise<AuthorityEvaluationResult> {
  const {
    organizationId,
    vehicleId,
    state,
    incomingSourceType,
    incomingGpsDeviceId,
    incomingRecordedAt,
    now,
  } = params;

  // Smartphone sources never control official VehicleTrackingState automatically.
  if (incomingSourceType === "SMARTPHONE" || !incomingGpsDeviceId) {
    return {
      authorizedToControlOfficialState: false,
      nextActiveGpsDeviceId: state.activeGpsDeviceId,
      nextActiveSourceType: state.activeSourceType,
      nextIsFallbackActive: state.isFallbackActive,
      nextPrimaryRecoveredPending: state.primaryRecoveredPending,
      failoverTriggeredFromDeviceId: null,
      primaryRecovered: false,
    };
  }

  const boundDevices = await tx.gPSDevice.findMany({
    where: {
      organizationId,
      vehicleId,
      deletedAt: null,
    },
    orderBy: [{ isPrimary: "desc" }, { priority: "asc" }, { createdAt: "asc" }],
  });

  const incomingDevice = boundDevices.find((d) => d.id === incomingGpsDeviceId);
  if (!incomingDevice || incomingDevice.status !== "ACTIVE") {
    return {
      authorizedToControlOfficialState: false,
      nextActiveGpsDeviceId: state.activeGpsDeviceId,
      nextActiveSourceType: state.activeSourceType,
      nextIsFallbackActive: state.isFallbackActive,
      nextPrimaryRecoveredPending: state.primaryRecoveredPending,
      failoverTriggeredFromDeviceId: null,
      primaryRecovered: false,
    };
  }

  // 1. Active manual override takes absolute precedence while valid
  if (state.manualOverrideDeviceId) {
    const overrideDev = boundDevices.find(
      (d) => d.id === state.manualOverrideDeviceId && d.status === "ACTIVE",
    );
    if (overrideDev) {
      return {
        authorizedToControlOfficialState: incomingDevice.id === overrideDev.id,
        nextActiveGpsDeviceId: overrideDev.id,
        nextActiveSourceType: overrideDev.sourceType,
        nextIsFallbackActive: !overrideDev.isPrimary,
        nextPrimaryRecoveredPending: state.primaryRecoveredPending,
        failoverTriggeredFromDeviceId: null,
        primaryRecovered: false,
      };
    }
  }

  const primaryDevice =
    boundDevices.find((d) => d.isPrimary && d.status === "ACTIVE") ?? null;
  const currentActiveDevice = state.activeGpsDeviceId
    ? boundDevices.find((d) => d.id === state.activeGpsDeviceId) ?? null
    : null;

  // 2. Initial authority assignment when no active device is currently controlling state
  if (!currentActiveDevice || currentActiveDevice.status !== "ACTIVE") {
    if (primaryDevice && incomingDevice.id !== primaryDevice.id) {
      // Only let a non-primary take initial control if primary is stale/disconnected & failover allowed
      const primaryFreshness = computeDeviceFreshness(primaryDevice, now);
      const primaryUnhealthy =
        primaryFreshness === "STALE" || primaryFreshness === "DISCONNECTED";
      const incomingFresh =
        now.getTime() - incomingRecordedAt.getTime() <=
        incomingDevice.staleThresholdSeconds * 1000;

      if (
        !(
          primaryUnhealthy &&
          primaryDevice.autoFailoverEnabled &&
          incomingDevice.autoFailoverEnabled &&
          incomingFresh
        )
      ) {
        return {
          authorizedToControlOfficialState: false,
          nextActiveGpsDeviceId: primaryDevice.id,
          nextActiveSourceType: primaryDevice.sourceType,
          nextIsFallbackActive: false,
          nextPrimaryRecoveredPending: false,
          failoverTriggeredFromDeviceId: null,
          primaryRecovered: false,
        };
      }
    }

    // Either incoming is primary, or no primary exists, or failover from unhealthy primary
    const isFallback = primaryDevice ? incomingDevice.id !== primaryDevice.id : false;
    return {
      authorizedToControlOfficialState: true,
      nextActiveGpsDeviceId: incomingDevice.id,
      nextActiveSourceType: incomingDevice.sourceType,
      nextIsFallbackActive: isFallback,
      nextPrimaryRecoveredPending: false,
      failoverTriggeredFromDeviceId:
        isFallback && primaryDevice ? primaryDevice.id : null,
      primaryRecovered: false,
    };
  }

  // 3. Incoming is the currently active device
  if (incomingDevice.id === currentActiveDevice.id) {
    return {
      authorizedToControlOfficialState: true,
      nextActiveGpsDeviceId: incomingDevice.id,
      nextActiveSourceType: incomingDevice.sourceType,
      nextIsFallbackActive: primaryDevice ? incomingDevice.id !== primaryDevice.id : false,
      nextPrimaryRecoveredPending: state.primaryRecoveredPending,
      failoverTriggeredFromDeviceId: null,
      primaryRecovered: false,
    };
  }

  // 4. Primary returns while a fallback backup is currently active
  if (primaryDevice && incomingDevice.id === primaryDevice.id && state.isFallbackActive) {
    const nextHealthyCount = incomingDevice.consecutiveHealthyPings + 1;

    await tx.gPSDevice.update({
      where: { id: incomingDevice.id },
      data: { consecutiveHealthyPings: nextHealthyCount },
    });

    if (
      incomingDevice.recoveryPolicy === "AUTO_AFTER_HEALTHY" &&
      nextHealthyCount >= GPS_CONFIG.HEALTHY_PINGS_FOR_RECOVERY
    ) {
      await tx.gPSDeviceAuditEvent.create({
        data: {
          id: randomUUID(),
          organizationId,
          gpsDeviceId: incomingDevice.id,
          vehicleId,
          actorId: null,
          actorLabel: "System Recovery Policy",
          action: "PRIMARY_RECOVERED",
          reason: `Primary source auto-recovered after ${nextHealthyCount} consecutive healthy pings.`,
          metadata: {
            previousActiveDeviceId: currentActiveDevice.id,
            consecutiveHealthyPings: nextHealthyCount,
          },
        },
      });

      return {
        authorizedToControlOfficialState: true,
        nextActiveGpsDeviceId: incomingDevice.id,
        nextActiveSourceType: incomingDevice.sourceType,
        nextIsFallbackActive: false,
        nextPrimaryRecoveredPending: false,
        failoverTriggeredFromDeviceId: null,
        primaryRecovered: true,
      };
    }

    // Default MANUAL policy: do NOT silently reclaim authority.
    if (!state.primaryRecoveredPending) {
      await tx.alert.create({
        data: {
          organizationId,
          vehicleId,
          alertType: "GPS_PRIMARY_RECOVERED_PENDING",
          severity: "INFO",
          title: `Primary GPS recovered (${incomingDevice.deviceIdentifier})`,
          message: `Primary GPS source ${incomingDevice.deviceIdentifier} is reporting again while fallback ${currentActiveDevice.deviceIdentifier} holds control. Review and restore primary authority if ready.`,
          entityType: "GPS_DEVICE",
          entityId: incomingDevice.id,
          idempotencyKey: `gps-primary-rec:${vehicleId}:${incomingDevice.id}:${Math.floor(now.getTime() / 60_000)}`,
          status: "OPEN",
          occurredAt: now,
        },
      });
    }

    return {
      authorizedToControlOfficialState: false,
      nextActiveGpsDeviceId: currentActiveDevice.id,
      nextActiveSourceType: currentActiveDevice.sourceType,
      nextIsFallbackActive: true,
      nextPrimaryRecoveredPending: true,
      failoverTriggeredFromDeviceId: null,
      primaryRecovered: false,
    };
  }

  // 5. Secondary/backup device reporting while another device holds active control
  const activeFreshness = computeDeviceFreshness(currentActiveDevice, now);
  const activeUnhealthy =
    activeFreshness === "STALE" || activeFreshness === "DISCONNECTED";

  const incomingFresh =
    now.getTime() - incomingRecordedAt.getTime() <=
    incomingDevice.staleThresholdSeconds * 1000;

  if (
    activeUnhealthy &&
    currentActiveDevice.autoFailoverEnabled &&
    incomingDevice.autoFailoverEnabled &&
    incomingFresh
  ) {
    // Also ensure incoming is the highest-priority fresh eligible backup if multiple exist
    await tx.gPSDeviceAuditEvent.create({
      data: {
        id: randomUUID(),
        organizationId,
        gpsDeviceId: incomingDevice.id,
        vehicleId,
        actorId: null,
        actorLabel: "System Failover",
        action: "AUTO_FAILOVER",
        reason: `Automatic failover from ${currentActiveDevice.deviceIdentifier} (${activeFreshness}) to ${incomingDevice.deviceIdentifier}.`,
        metadata: {
          fromDeviceId: currentActiveDevice.id,
          fromStatus: activeFreshness,
          toDeviceId: incomingDevice.id,
          toSourceType: incomingDevice.sourceType,
        },
      },
    });

    await tx.alert.create({
      data: {
        organizationId,
        vehicleId,
        alertType: "GPS_AUTO_FAILOVER",
        severity: "WARNING",
        title: `GPS Failover Activated (${incomingDevice.deviceIdentifier})`,
        message: `Official tracking failed over from ${currentActiveDevice.deviceIdentifier} (${activeFreshness}) to backup ${incomingDevice.deviceIdentifier}.`,
        entityType: "GPS_DEVICE",
        entityId: incomingDevice.id,
        idempotencyKey: `gps-failover:${vehicleId}:${incomingDevice.id}:${Math.floor(now.getTime() / 60_000)}`,
        status: "OPEN",
        occurredAt: now,
      },
    });

    return {
      authorizedToControlOfficialState: true,
      nextActiveGpsDeviceId: incomingDevice.id,
      nextActiveSourceType: incomingDevice.sourceType,
      nextIsFallbackActive: true,
      nextPrimaryRecoveredPending: false,
      failoverTriggeredFromDeviceId: currentActiveDevice.id,
      primaryRecovered: false,
    };
  }

  // Healthy primary (or healthy active backup) remains authoritative; secondary retains own history only.
  return {
    authorizedToControlOfficialState: false,
    nextActiveGpsDeviceId: state.activeGpsDeviceId,
    nextActiveSourceType: state.activeSourceType,
    nextIsFallbackActive: state.isFallbackActive,
    nextPrimaryRecoveredPending: state.primaryRecoveredPending,
    failoverTriggeredFromDeviceId: null,
    primaryRecovered: false,
  };
}
