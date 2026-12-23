import "server-only";

import { prisma } from "@/lib/prisma";
import {
  ValidationError,
  type AuthContext,
} from "@/lib/driver-trip/types";
import {
  MAX_APP_VERSION_LENGTH,
  MAX_DEVICE_NAME_LENGTH,
  isValidExpoPushToken,
  normalizePushPlatform,
  sanitizeOptionalDeviceField,
} from "./push-validation";

export interface RegisterPushDeviceInput {
  expoPushToken: unknown;
  platform: unknown;
  deviceName?: unknown;
  appVersion?: unknown;
}

export interface SafePushRegistrationSummary {
  id: string;
  platform: "ANDROID" | "IOS";
  deviceName: string | null;
  appVersion: string | null;
  isActive: boolean;
  lastRegisteredAt: string;
}

export async function registerPushDevice(
  authContext: AuthContext,
  input: RegisterPushDeviceInput,
): Promise<SafePushRegistrationSummary> {
  if (!isValidExpoPushToken(input.expoPushToken)) {
    throw new ValidationError("Invalid Expo push token format.");
  }
  const expoPushToken = input.expoPushToken.trim();

  const platform = normalizePushPlatform(input.platform);
  if (!platform) {
    throw new ValidationError("Push device platform must be ANDROID or IOS.");
  }

  const deviceName = sanitizeOptionalDeviceField(
    input.deviceName,
    MAX_DEVICE_NAME_LENGTH,
  );
  const appVersion = sanitizeOptionalDeviceField(
    input.appVersion,
    MAX_APP_VERSION_LENGTH,
  );
  const now = new Date();

  // Atomically upsert by globally unique expoPushToken so if a shared device
  // switches accounts (even if prior logout missed deactivation), ownership
  // transfers cleanly to the authenticated user & organization.
  const record = await prisma.$transaction(async (tx) => {
    const existing = await tx.pushDeviceRegistration.findUnique({
      where: { expoPushToken },
      select: { id: true, userId: true, organizationId: true },
    });

    if (existing) {
      return tx.pushDeviceRegistration.update({
        where: { id: existing.id },
        data: {
          organizationId: authContext.organizationId,
          userId: authContext.userId,
          mobileSessionId: authContext.mobileSessionId ?? null,
          platform,
          deviceName,
          appVersion,
          isActive: true,
          lastRegisteredAt: now,
          deactivatedAt: null,
          deactivationReason: null,
          lastError: null,
        },
        select: {
          id: true,
          platform: true,
          deviceName: true,
          appVersion: true,
          isActive: true,
          lastRegisteredAt: true,
        },
      });
    }

    return tx.pushDeviceRegistration.create({
      data: {
        organizationId: authContext.organizationId,
        userId: authContext.userId,
        mobileSessionId: authContext.mobileSessionId ?? null,
        expoPushToken,
        platform,
        deviceName,
        appVersion,
        isActive: true,
        lastRegisteredAt: now,
      },
      select: {
        id: true,
        platform: true,
        deviceName: true,
        appVersion: true,
        isActive: true,
        lastRegisteredAt: true,
      },
    });
  });

  return {
    id: record.id,
    platform: record.platform,
    deviceName: record.deviceName,
    appVersion: record.appVersion,
    isActive: record.isActive,
    lastRegisteredAt: record.lastRegisteredAt.toISOString(),
  };
}

export async function deactivatePushDevice(
  authContext: AuthContext,
  input: {
    expoPushToken?: unknown;
    reason?: string;
  },
): Promise<{ deactivatedCount: number }> {
  const now = new Date();
  const reason = (input.reason?.trim() || "USER_LOGOUT").slice(0, 100);

  if (input.expoPushToken !== undefined && input.expoPushToken !== null) {
    if (!isValidExpoPushToken(input.expoPushToken)) {
      throw new ValidationError("Invalid Expo push token format.");
    }
    const token = input.expoPushToken.trim();
    // Strictly scoped to authenticated user & organization — never leaks or
    // modifies another user's token registration.
    const res = await prisma.pushDeviceRegistration.updateMany({
      where: {
        organizationId: authContext.organizationId,
        userId: authContext.userId,
        expoPushToken: token,
        isActive: true,
      },
      data: {
        isActive: false,
        deactivatedAt: now,
        deactivationReason: reason,
      },
    });
    return { deactivatedCount: res.count };
  }

  if (authContext.mobileSessionId) {
    const res = await prisma.pushDeviceRegistration.updateMany({
      where: {
        organizationId: authContext.organizationId,
        userId: authContext.userId,
        mobileSessionId: authContext.mobileSessionId,
        isActive: true,
      },
      data: {
        isActive: false,
        deactivatedAt: now,
        deactivationReason: reason,
      },
    });
    return { deactivatedCount: res.count };
  }

  throw new ValidationError(
    "Provide an expoPushToken or call from an active mobile session.",
  );
}

export async function deactivatePushDevicesForMobileSession(
  mobileSessionId: string,
  reason = "SESSION_REVOKED",
  now: Date = new Date(),
): Promise<number> {
  const res = await prisma.pushDeviceRegistration.updateMany({
    where: {
      mobileSessionId,
      isActive: true,
    },
    data: {
      isActive: false,
      deactivatedAt: now,
      deactivationReason: reason.slice(0, 100),
    },
  });
  return res.count;
}

export async function listUserPushDeviceSummary(authContext: AuthContext): Promise<{
  activeCount: number;
  registrations: SafePushRegistrationSummary[];
}> {
  const rows = await prisma.pushDeviceRegistration.findMany({
    where: {
      organizationId: authContext.organizationId,
      userId: authContext.userId,
      isActive: true,
    },
    orderBy: { lastRegisteredAt: "desc" },
    take: 20,
    select: {
      id: true,
      platform: true,
      deviceName: true,
      appVersion: true,
      isActive: true,
      lastRegisteredAt: true,
    },
  });

  return {
    activeCount: rows.length,
    registrations: rows.map((row) => ({
      id: row.id,
      platform: row.platform,
      deviceName: row.deviceName,
      appVersion: row.appVersion,
      isActive: row.isActive,
      lastRegisteredAt: row.lastRegisteredAt.toISOString(),
    })),
  };
}
