import "server-only";

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type {
  GPSDevice,
  GPSDeviceAuditAction,
  GPSDeviceStatus,
  GPSSourceRecoveryPolicy,
  GPSSourceType,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/driver-trip/types";
import { lockVehicleRows } from "@/lib/trips/scheduling-service";
import {
  computeDeviceFreshness,
  lockOrInitVehicleTrackingStateInTx,
} from "./failover-service";
import { GPS_CONFIG } from "./validation";
import { publishVehicleTrackingUpdate } from "./realtime-hub";

const PERSISTENT_SOURCE_TYPES: readonly GPSSourceType[] = [
  "HARDWARE",
  "OEM",
  "SIMULATOR",
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DeviceActor {
  userId: string | null;
  actorLabel: string;
  organizationId: string;
}

export interface SafeGPSDeviceDTO {
  id: string;
  organizationId: string;
  vehicleId: string | null;
  vehicleRegistrationNumber: string | null;
  deviceIdentifier: string;
  deviceModel: string | null;
  sourceType: GPSSourceType;
  status: GPSDeviceStatus;
  connectionStatus: string;
  effectiveConnectionStatus: string;
  isPrimary: boolean;
  priority: number;
  autoFailoverEnabled: boolean;
  recoveryPolicy: GPSSourceRecoveryPolicy;
  staleThresholdSeconds: number;
  authTokenPrefix: string | null;
  hasToken: boolean;
  installedAt: string | null;
  lastSeenAt: string | null;
  lastLocationAt: string | null;
  lastDisconnectedAt: string | null;
  lastLatitude: number | null;
  lastLongitude: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export function generateDeviceToken(): {
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const secret = randomBytes(32).toString("base64url");
  const rawToken = `vf_gps_${secret}`;
  const tokenHash = hashDeviceToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 14);
  return { rawToken, tokenHash, tokenPrefix };
}

export function hashDeviceToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function constantTimeHashEquals(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length) return false;
  return timingSafeEqual(Buffer.from(aHex, "hex"), Buffer.from(bHex, "hex"));
}

function toSafeDeviceDTO(
  device: GPSDevice & { vehicle?: { registrationNumber: string } | null },
  now: Date = new Date(),
): SafeGPSDeviceDTO {
  return {
    id: device.id,
    organizationId: device.organizationId,
    vehicleId: device.vehicleId,
    vehicleRegistrationNumber: device.vehicle?.registrationNumber ?? null,
    deviceIdentifier: device.deviceIdentifier,
    deviceModel: device.deviceModel,
    sourceType: device.sourceType,
    status: device.status,
    connectionStatus: device.connectionStatus,
    effectiveConnectionStatus: computeDeviceFreshness(device, now),
    isPrimary: device.isPrimary,
    priority: device.priority,
    autoFailoverEnabled: device.autoFailoverEnabled,
    recoveryPolicy: device.recoveryPolicy,
    staleThresholdSeconds: device.staleThresholdSeconds,
    authTokenPrefix: device.authTokenPrefix,
    hasToken: Boolean(device.authTokenHash),
    installedAt: device.installedAt?.toISOString() ?? null,
    lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
    lastLocationAt: device.lastLocationAt?.toISOString() ?? null,
    lastDisconnectedAt: device.lastDisconnectedAt?.toISOString() ?? null,
    lastLatitude: device.lastLatitude !== null ? Number(device.lastLatitude) : null,
    lastLongitude: device.lastLongitude !== null ? Number(device.lastLongitude) : null,
    notes: device.notes,
    createdAt: device.createdAt.toISOString(),
    updatedAt: device.updatedAt.toISOString(),
  };
}

export async function recordDeviceAuditEvent(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    gpsDeviceId?: string | null;
    vehicleId?: string | null;
    actorId: string | null;
    actorLabel: string;
    action: GPSDeviceAuditAction;
    reason?: string | null;
    metadata?: Prisma.InputJsonValue;
  },
) {
  return tx.gPSDeviceAuditEvent.create({
    data: {
      id: randomUUID(),
      organizationId: params.organizationId,
      gpsDeviceId: params.gpsDeviceId ?? null,
      vehicleId: params.vehicleId ?? null,
      actorId: params.actorId,
      actorLabel: params.actorLabel.slice(0, 150),
      action: params.action,
      reason: params.reason?.trim() || null,
      ...(params.metadata !== undefined ? { metadata: params.metadata } : {}),
    },
  });
}

/**
 * Authenticates a persistent GPS device via Bearer token.
 * Rejects inactive, deleted, revoked, unbound, or cross-org-invalid devices.
 */
export async function authenticatePersistentGpsDevice(rawToken: string) {
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length < 16 || trimmed.length > 256) {
    return null;
  }

  const computedHash = hashDeviceToken(trimmed);
  const device = await prisma.gPSDevice.findFirst({
    where: {
      authTokenHash: computedHash,
      deletedAt: null,
    },
    include: {
      organization: {
        select: { id: true, status: true, deletedAt: true },
      },
      vehicle: {
        select: { id: true, organizationId: true, deletedAt: true },
      },
    },
  });

  if (!device || !device.authTokenHash) return null;
  if (!constantTimeHashEquals(device.authTokenHash, computedHash)) return null;
  if (device.status !== "ACTIVE") return null;
  if (device.sourceType === "SMARTPHONE") return null;
  if (
    device.organization.deletedAt !== null ||
    device.organization.status !== "ACTIVE"
  ) {
    return null;
  }
  if (!device.vehicleId || !device.vehicle || device.vehicle.deletedAt !== null) {
    return null;
  }
  if (device.vehicle.organizationId !== device.organizationId) {
    return null;
  }

  return device;
}

export async function listOrganizationGpsDevices(
  organizationId: string,
  options?: { vehicleId?: string },
): Promise<SafeGPSDeviceDTO[]> {
  const devices = await prisma.gPSDevice.findMany({
    where: {
      organizationId,
      deletedAt: null,
      ...(options?.vehicleId ? { vehicleId: options.vehicleId } : {}),
    },
    include: {
      vehicle: { select: { registrationNumber: true } },
    },
    orderBy: [{ isPrimary: "desc" }, { priority: "asc" }, { createdAt: "desc" }],
  });

  const now = new Date();
  return devices.map((d) => toSafeDeviceDTO(d, now));
}

export interface RegisterGpsDeviceInput {
  deviceIdentifier: string;
  deviceModel?: string | null;
  sourceType: GPSSourceType;
  vehicleId?: string | null;
  status?: GPSDeviceStatus;
  isPrimary?: boolean;
  priority?: number;
  autoFailoverEnabled?: boolean;
  recoveryPolicy?: GPSSourceRecoveryPolicy;
  staleThresholdSeconds?: number;
  notes?: string | null;
}

export async function registerGpsDeviceInTx(
  tx: Prisma.TransactionClient,
  input: RegisterGpsDeviceInput,
  actor: DeviceActor,
): Promise<{ device: SafeGPSDeviceDTO; rawToken: string }> {
  const deviceIdentifier = input.deviceIdentifier.trim();
  if (!deviceIdentifier || deviceIdentifier.length > 150) {
    throw new ValidationError("Device identifier must be 1–150 characters.");
  }

  if (!PERSISTENT_SOURCE_TYPES.includes(input.sourceType)) {
    throw new ValidationError(
      "Persistent GPS devices must have sourceType HARDWARE, OEM, or SIMULATOR.",
    );
  }

  const staleThresholdSeconds =
    input.staleThresholdSeconds ?? GPS_CONFIG.DEFAULT_STALE_THRESHOLD_SECONDS;
  if (
    !Number.isInteger(staleThresholdSeconds) ||
    staleThresholdSeconds < GPS_CONFIG.MIN_STALE_THRESHOLD_SECONDS ||
    staleThresholdSeconds > GPS_CONFIG.MAX_STALE_THRESHOLD_SECONDS
  ) {
    throw new ValidationError(
      `staleThresholdSeconds must be an integer between ${GPS_CONFIG.MIN_STALE_THRESHOLD_SECONDS} and ${GPS_CONFIG.MAX_STALE_THRESHOLD_SECONDS}.`,
    );
  }

  const priority = input.priority ?? 100;
  if (!Number.isInteger(priority) || priority < 1 || priority > 1000) {
    throw new ValidationError("priority must be an integer between 1 and 1000.");
  }

  const vehicleId = input.vehicleId?.trim() || null;
  if (vehicleId && !UUID_RE.test(vehicleId)) {
    throw new ValidationError("Invalid vehicleId.");
  }

  const desiredStatus: GPSDeviceStatus = input.status ?? "ACTIVE";
  const wantPrimary = Boolean(input.isPrimary);

  if (vehicleId && desiredStatus !== "ACTIVE") {
    throw new ValidationError("Only ACTIVE GPS devices can be assigned to a vehicle.");
  }
  if (wantPrimary && !vehicleId) {
    throw new ValidationError("An unbound GPS device cannot be designated as primary.");
  }
  if (wantPrimary && desiredStatus !== "ACTIVE") {
    throw new ValidationError("Only an ACTIVE GPS device can be designated as primary.");
  }

  const { rawToken, tokenHash, tokenPrefix } = generateDeviceToken();

  const duplicate = await tx.gPSDevice.findFirst({
    where: {
      organizationId: actor.organizationId,
      deletedAt: null,
      deviceIdentifier: { equals: deviceIdentifier, mode: "insensitive" },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError(
      `A GPS device with identifier "${deviceIdentifier}" already exists in your organization.`,
    );
  }

  if (vehicleId) {
    await lockVehicleRows(tx, actor.organizationId, [vehicleId]);
    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: vehicleId,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!vehicle) {
      throw new NotFoundError("Target vehicle not found in your organization.");
    }

    if (wantPrimary) {
      await tx.gPSDevice.updateMany({
        where: {
          organizationId: actor.organizationId,
          vehicleId,
          isPrimary: true,
          deletedAt: null,
        },
        data: { isPrimary: false },
      });
    }
  }

  const device = await tx.gPSDevice.create({
    data: {
      id: randomUUID(),
      organizationId: actor.organizationId,
      vehicleId,
      deviceIdentifier,
      deviceModel: input.deviceModel?.trim().slice(0, 100) || null,
      sourceType: input.sourceType,
      status: desiredStatus,
      isPrimary: wantPrimary,
      priority,
      autoFailoverEnabled: input.autoFailoverEnabled ?? true,
      recoveryPolicy: input.recoveryPolicy ?? "MANUAL",
      staleThresholdSeconds,
      authTokenHash: tokenHash,
      authTokenPrefix: tokenPrefix,
      installedAt: vehicleId ? new Date() : null,
      notes: input.notes?.trim() || null,
    },
    include: {
      vehicle: { select: { registrationNumber: true } },
    },
  });

  await recordDeviceAuditEvent(tx, {
    organizationId: actor.organizationId,
    gpsDeviceId: device.id,
    vehicleId,
    actorId: actor.userId,
    actorLabel: actor.actorLabel,
    action: "DEVICE_REGISTERED",
    metadata: {
      deviceIdentifier,
      sourceType: input.sourceType,
      isPrimary: wantPrimary,
      vehicleId,
    },
  });

  if (vehicleId && wantPrimary) {
    const state = await lockOrInitVehicleTrackingStateInTx(
      tx,
      actor.organizationId,
      vehicleId,
    );
    if (!state.manualOverrideDeviceId) {
      await tx.vehicleTrackingState.update({
        where: { id: state.id },
        data: {
          activeGpsDeviceId: device.id,
          activeSourceType: device.sourceType,
          isFallbackActive: false,
          primaryRecoveredPending: false,
        },
      });
    }
    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: device.id,
      vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: "PRIMARY_CHANGED",
      reason: "Designated primary upon registration",
    });
  }

  return { device: toSafeDeviceDTO(device), rawToken };
}

export async function registerGpsDevice(
  input: RegisterGpsDeviceInput,
  actor: DeviceActor,
): Promise<{ device: SafeGPSDeviceDTO; rawToken: string }> {
  const created = await prisma.$transaction((tx) =>
    registerGpsDeviceInTx(tx, input, actor),
  );

  if (created.device.vehicleId) {
    await publishVehicleTrackingUpdate({
      organizationId: actor.organizationId,
      vehicleId: created.device.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return created;
}

export async function bindGpsDeviceToVehicleInTx(
  tx: Prisma.TransactionClient,
  deviceId: string,
  vehicleId: string,
  options: { setPrimary?: boolean },
  actor: DeviceActor,
): Promise<SafeGPSDeviceDTO> {
  if (!UUID_RE.test(deviceId) || !UUID_RE.test(vehicleId)) {
    throw new ValidationError("Invalid device or vehicle ID.");
  }

  const existing = await tx.gPSDevice.findFirst({
    where: {
      id: deviceId,
      organizationId: actor.organizationId,
      deletedAt: null,
    },
  });
  if (!existing) {
    throw new NotFoundError("GPS device not found in your organization.");
  }
  if (existing.vehicleId && existing.vehicleId !== vehicleId) {
    throw new ConflictError(
      "Device is already bound to another vehicle. Unbind it first before reassigning.",
    );
  }
  if (existing.status !== "ACTIVE") {
    throw new ValidationError("Only ACTIVE GPS devices can be assigned to a vehicle.");
  }

  await lockVehicleRows(tx, actor.organizationId, [vehicleId]);
  const vehicle = await tx.vehicle.findFirst({
    where: {
      id: vehicleId,
      organizationId: actor.organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (!vehicle) {
    throw new NotFoundError("Target vehicle not found in your organization.");
  }

  const wantPrimary = Boolean(options.setPrimary);

  if (wantPrimary) {
    await tx.gPSDevice.updateMany({
      where: {
        organizationId: actor.organizationId,
        vehicleId,
        isPrimary: true,
        deletedAt: null,
        id: { not: deviceId },
      },
      data: { isPrimary: false },
    });
  }

  const dev = await tx.gPSDevice.update({
    where: { id: deviceId },
    data: {
      vehicleId,
      installedAt: existing.installedAt ?? new Date(),
      ...(wantPrimary ? { isPrimary: true } : {}),
    },
    include: {
      vehicle: { select: { registrationNumber: true } },
    },
  });

  await recordDeviceAuditEvent(tx, {
    organizationId: actor.organizationId,
    gpsDeviceId: dev.id,
    vehicleId,
    actorId: actor.userId,
    actorLabel: actor.actorLabel,
    action: "DEVICE_BOUND",
    metadata: { setPrimary: wantPrimary },
  });

  if (wantPrimary) {
    const state = await lockOrInitVehicleTrackingStateInTx(
      tx,
      actor.organizationId,
      vehicleId,
    );
    if (!state.manualOverrideDeviceId) {
      await tx.vehicleTrackingState.update({
        where: { id: state.id },
        data: {
          activeGpsDeviceId: dev.id,
          activeSourceType: dev.sourceType,
          isFallbackActive: false,
          primaryRecoveredPending: false,
        },
      });
    }
    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: dev.id,
      vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: "PRIMARY_CHANGED",
    });
  }

  return toSafeDeviceDTO(dev);
}

export async function bindGpsDeviceToVehicle(
  deviceId: string,
  vehicleId: string,
  options: { setPrimary?: boolean },
  actor: DeviceActor,
): Promise<SafeGPSDeviceDTO> {
  const bound = await prisma.$transaction((tx) =>
    bindGpsDeviceToVehicleInTx(tx, deviceId, vehicleId, options, actor),
  );

  await publishVehicleTrackingUpdate({
    organizationId: actor.organizationId,
    vehicleId,
    updatedAt: new Date().toISOString(),
  });

  return bound;
}

export async function unbindGpsDeviceFromVehicleInTx(
  tx: Prisma.TransactionClient,
  deviceId: string,
  reason: string | null,
  actor: DeviceActor,
): Promise<{ device: SafeGPSDeviceDTO; affectedVehicleId: string | null }> {
  if (!UUID_RE.test(deviceId)) {
    throw new ValidationError("Invalid device ID.");
  }

  const existing = await tx.gPSDevice.findFirst({
    where: {
      id: deviceId,
      organizationId: actor.organizationId,
      deletedAt: null,
    },
  });
  if (!existing) {
    throw new NotFoundError("GPS device not found in your organization.");
  }
  if (!existing.vehicleId) {
    return { device: toSafeDeviceDTO(existing), affectedVehicleId: null };
  }

  const affectedVehicleId = existing.vehicleId;
  await lockVehicleRows(tx, actor.organizationId, [affectedVehicleId]);
  const state = await lockOrInitVehicleTrackingStateInTx(
    tx,
    actor.organizationId,
    affectedVehicleId,
  );

  if (
    state.activeGpsDeviceId === existing.id ||
    state.manualOverrideDeviceId === existing.id
  ) {
    await tx.vehicleTrackingState.update({
      where: { id: state.id },
      data: {
        ...(state.activeGpsDeviceId === existing.id
          ? {
              activeGpsDeviceId: null,
              activeSourceType: null,
              isFallbackActive: false,
            }
          : {}),
        ...(state.manualOverrideDeviceId === existing.id
          ? {
              manualOverrideDeviceId: null,
              manualOverrideById: null,
              manualOverrideAt: null,
              manualOverrideReason: null,
            }
          : {}),
      },
    });
  }

  const dev = await tx.gPSDevice.update({
    where: { id: existing.id },
    data: {
      vehicleId: null,
      isPrimary: false,
    },
  });

  await recordDeviceAuditEvent(tx, {
    organizationId: actor.organizationId,
    gpsDeviceId: dev.id,
    vehicleId: affectedVehicleId,
    actorId: actor.userId,
    actorLabel: actor.actorLabel,
    action: "DEVICE_UNBOUND",
    reason,
  });

  return { device: toSafeDeviceDTO(dev), affectedVehicleId };
}

export async function unbindGpsDeviceFromVehicle(
  deviceId: string,
  reason: string | null,
  actor: DeviceActor,
): Promise<SafeGPSDeviceDTO> {
  const { device, affectedVehicleId } = await prisma.$transaction((tx) =>
    unbindGpsDeviceFromVehicleInTx(tx, deviceId, reason, actor),
  );

  if (affectedVehicleId) {
    await publishVehicleTrackingUpdate({
      organizationId: actor.organizationId,
      vehicleId: affectedVehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return device;
}

export async function setPrimaryGpsDevice(
  deviceId: string,
  actor: DeviceActor,
): Promise<SafeGPSDeviceDTO> {
  if (!UUID_RE.test(deviceId)) {
    throw new ValidationError("Invalid device ID.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const device = await tx.gPSDevice.findFirst({
      where: {
        id: deviceId,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
    });
    if (!device) {
      throw new NotFoundError("GPS device not found in your organization.");
    }
    if (!device.vehicleId) {
      throw new ValidationError("Unbound devices cannot be set as primary.");
    }
    if (device.status !== "ACTIVE") {
      throw new ValidationError("Only ACTIVE devices can be designated primary.");
    }

    await lockVehicleRows(tx, actor.organizationId, [device.vehicleId]);
    const state = await lockOrInitVehicleTrackingStateInTx(
      tx,
      actor.organizationId,
      device.vehicleId,
    );

    await tx.gPSDevice.updateMany({
      where: {
        organizationId: actor.organizationId,
        vehicleId: device.vehicleId,
        isPrimary: true,
        deletedAt: null,
        id: { not: device.id },
      },
      data: { isPrimary: false },
    });

    const dev = await tx.gPSDevice.update({
      where: { id: device.id },
      data: { isPrimary: true },
      include: { vehicle: { select: { registrationNumber: true } } },
    });

    if (!state.manualOverrideDeviceId) {
      await tx.vehicleTrackingState.update({
        where: { id: state.id },
        data: {
          activeGpsDeviceId: dev.id,
          activeSourceType: dev.sourceType,
          isFallbackActive: false,
          primaryRecoveredPending: false,
        },
      });
    }

    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: dev.id,
      vehicleId: device.vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: "PRIMARY_CHANGED",
    });

    return dev;
  });

  if (updated.vehicleId) {
    await publishVehicleTrackingUpdate({
      organizationId: actor.organizationId,
      vehicleId: updated.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return toSafeDeviceDTO(updated);
}

export async function updateGpsDeviceConfig(
  deviceId: string,
  input: {
    status?: GPSDeviceStatus;
    priority?: number;
    autoFailoverEnabled?: boolean;
    recoveryPolicy?: GPSSourceRecoveryPolicy;
    staleThresholdSeconds?: number;
    notes?: string | null;
  },
  actor: DeviceActor,
): Promise<SafeGPSDeviceDTO> {
  if (!UUID_RE.test(deviceId)) {
    throw new ValidationError("Invalid device ID.");
  }

  if (
    input.staleThresholdSeconds !== undefined &&
    (!Number.isInteger(input.staleThresholdSeconds) ||
      input.staleThresholdSeconds < GPS_CONFIG.MIN_STALE_THRESHOLD_SECONDS ||
      input.staleThresholdSeconds > GPS_CONFIG.MAX_STALE_THRESHOLD_SECONDS)
  ) {
    throw new ValidationError("Invalid staleThresholdSeconds.");
  }
  if (
    input.priority !== undefined &&
    (!Number.isInteger(input.priority) || input.priority < 1 || input.priority > 1000)
  ) {
    throw new ValidationError("Invalid priority (1–1000).");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.gPSDevice.findFirst({
      where: {
        id: deviceId,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundError("GPS device not found.");
    }

    if (existing.vehicleId) {
      await lockVehicleRows(tx, actor.organizationId, [existing.vehicleId]);
      await lockOrInitVehicleTrackingStateInTx(
        tx,
        actor.organizationId,
        existing.vehicleId,
      );
    }

    const deactivating =
      input.status === "INACTIVE" && existing.status !== "INACTIVE";
    const activating = input.status === "ACTIVE" && existing.status !== "ACTIVE";

    const dev = await tx.gPSDevice.update({
      where: { id: existing.id },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(deactivating ? { isPrimary: false } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.autoFailoverEnabled !== undefined
          ? { autoFailoverEnabled: input.autoFailoverEnabled }
          : {}),
        ...(input.recoveryPolicy !== undefined
          ? { recoveryPolicy: input.recoveryPolicy }
          : {}),
        ...(input.staleThresholdSeconds !== undefined
          ? { staleThresholdSeconds: input.staleThresholdSeconds }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      },
      include: { vehicle: { select: { registrationNumber: true } } },
    });

    if (deactivating && existing.vehicleId) {
      await tx.vehicleTrackingState.updateMany({
        where: {
          organizationId: actor.organizationId,
          vehicleId: existing.vehicleId,
          OR: [
            { activeGpsDeviceId: existing.id },
            { manualOverrideDeviceId: existing.id },
          ],
        },
        data: {
          activeGpsDeviceId: null,
          activeSourceType: null,
          manualOverrideDeviceId: null,
          manualOverrideById: null,
          manualOverrideAt: null,
          manualOverrideReason: null,
        },
      });
    }

    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: dev.id,
      vehicleId: dev.vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: deactivating
        ? "DEVICE_DEACTIVATED"
        : activating
          ? "DEVICE_ACTIVATED"
          : "CONFIG_UPDATED",
      metadata: {
        status: dev.status,
        priority: dev.priority,
        autoFailoverEnabled: dev.autoFailoverEnabled,
        recoveryPolicy: dev.recoveryPolicy,
        staleThresholdSeconds: dev.staleThresholdSeconds,
      },
    });

    return dev;
  });

  if (updated.vehicleId) {
    await publishVehicleTrackingUpdate({
      organizationId: actor.organizationId,
      vehicleId: updated.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return toSafeDeviceDTO(updated);
}

export async function rotateGpsDeviceToken(
  deviceId: string,
  actor: DeviceActor,
): Promise<{ device: SafeGPSDeviceDTO; rawToken: string }> {
  if (!UUID_RE.test(deviceId)) {
    throw new ValidationError("Invalid device ID.");
  }

  const { rawToken, tokenHash, tokenPrefix } = generateDeviceToken();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.gPSDevice.findFirst({
      where: {
        id: deviceId,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundError("GPS device not found.");
    }

    const dev = await tx.gPSDevice.update({
      where: { id: existing.id },
      data: {
        authTokenHash: tokenHash,
        authTokenPrefix: tokenPrefix,
      },
      include: { vehicle: { select: { registrationNumber: true } } },
    });

    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: dev.id,
      vehicleId: dev.vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: "TOKEN_ROTATED",
      metadata: { tokenPrefix },
    });

    return dev;
  });

  return { device: toSafeDeviceDTO(updated), rawToken };
}

export async function setManualSourceOverride(
  vehicleId: string,
  deviceId: string,
  reason: string,
  actor: DeviceActor,
) {
  if (!UUID_RE.test(vehicleId) || !UUID_RE.test(deviceId)) {
    throw new ValidationError("Invalid vehicle or device ID.");
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new ValidationError("Override reason (at least 3 characters) is required.");
  }

  const state = await prisma.$transaction(async (tx) => {
    await lockVehicleRows(tx, actor.organizationId, [vehicleId]);
    const trackingState = await lockOrInitVehicleTrackingStateInTx(
      tx,
      actor.organizationId,
      vehicleId,
    );

    const device = await tx.gPSDevice.findFirst({
      where: {
        id: deviceId,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
    });
    if (!device) {
      throw new NotFoundError("GPS device not found in your organization.");
    }
    if (device.vehicleId !== vehicleId) {
      throw new ForbiddenError(
        "Manual override denied: device is not bound to this vehicle.",
      );
    }
    if (device.status !== "ACTIVE") {
      throw new ValidationError("Cannot override to an inactive GPS device.");
    }

    const now = new Date();
    const next = await tx.vehicleTrackingState.update({
      where: { id: trackingState.id },
      data: {
        manualOverrideDeviceId: device.id,
        manualOverrideById: actor.userId,
        manualOverrideAt: now,
        manualOverrideReason: cleanReason.slice(0, 500),
        activeGpsDeviceId: device.id,
        activeSourceType: device.sourceType,
        isFallbackActive: !device.isPrimary,
        primaryRecoveredPending: false,
      },
    });

    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: device.id,
      vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: "MANUAL_OVERRIDE_SET",
      reason: cleanReason,
    });

    return next;
  });

  await publishVehicleTrackingUpdate({
    organizationId: actor.organizationId,
    vehicleId,
    updatedAt: new Date().toISOString(),
  });

  return state;
}

export async function clearManualSourceOverride(
  vehicleId: string,
  reason: string | null,
  actor: DeviceActor,
) {
  if (!UUID_RE.test(vehicleId)) {
    throw new ValidationError("Invalid vehicle ID.");
  }

  const state = await prisma.$transaction(async (tx) => {
    await lockVehicleRows(tx, actor.organizationId, [vehicleId]);
    const trackingState = await lockOrInitVehicleTrackingStateInTx(
      tx,
      actor.organizationId,
      vehicleId,
    );

    const primaryDevice = await tx.gPSDevice.findFirst({
      where: {
        organizationId: actor.organizationId,
        vehicleId,
        isPrimary: true,
        status: "ACTIVE",
        deletedAt: null,
      },
    });

    const next = await tx.vehicleTrackingState.update({
      where: { id: trackingState.id },
      data: {
        manualOverrideDeviceId: null,
        manualOverrideById: null,
        manualOverrideAt: null,
        manualOverrideReason: null,
        ...(primaryDevice
          ? {
              activeGpsDeviceId: primaryDevice.id,
              activeSourceType: primaryDevice.sourceType,
              isFallbackActive: false,
              primaryRecoveredPending: false,
            }
          : {}),
      },
    });

    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: trackingState.manualOverrideDeviceId,
      vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: "MANUAL_OVERRIDE_CLEARED",
      reason,
    });

    return next;
  });

  await publishVehicleTrackingUpdate({
    organizationId: actor.organizationId,
    vehicleId,
    updatedAt: new Date().toISOString(),
  });

  return state;
}

export async function approvePrimaryRecovery(
  vehicleId: string,
  actor: DeviceActor,
) {
  if (!UUID_RE.test(vehicleId)) {
    throw new ValidationError("Invalid vehicle ID.");
  }

  const state = await prisma.$transaction(async (tx) => {
    await lockVehicleRows(tx, actor.organizationId, [vehicleId]);
    const trackingState = await lockOrInitVehicleTrackingStateInTx(
      tx,
      actor.organizationId,
      vehicleId,
    );

    const primary = await tx.gPSDevice.findFirst({
      where: {
        organizationId: actor.organizationId,
        vehicleId,
        isPrimary: true,
        status: "ACTIVE",
        deletedAt: null,
      },
    });

    if (!primary) {
      throw new NotFoundError("No active primary GPS device found for this vehicle.");
    }

    const next = await tx.vehicleTrackingState.update({
      where: { id: trackingState.id },
      data: {
        activeGpsDeviceId: primary.id,
        activeSourceType: primary.sourceType,
        isFallbackActive: false,
        primaryRecoveredPending: false,
        manualOverrideDeviceId: null,
        manualOverrideById: null,
        manualOverrideAt: null,
        manualOverrideReason: null,
      },
    });

    await recordDeviceAuditEvent(tx, {
      organizationId: actor.organizationId,
      gpsDeviceId: primary.id,
      vehicleId,
      actorId: actor.userId,
      actorLabel: actor.actorLabel,
      action: "PRIMARY_RECOVERED",
      reason: "Primary authority restored manually by authorized manager",
    });

    return next;
  });

  await publishVehicleTrackingUpdate({
    organizationId: actor.organizationId,
    vehicleId,
    updatedAt: new Date().toISOString(),
  });

  return state;
}
