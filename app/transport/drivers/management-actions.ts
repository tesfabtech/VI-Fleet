"use server";

import { createHash, randomBytes } from "node:crypto";
import { DriverStatus, DriverUnavailabilityType, UserStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  getAppUrl,
  sendEmailVerificationEmail,
  sendTransportManagerInvitationEmail,
} from "@/lib/gmail-email";
import {
  archiveDriver,
  DriverArchivalBlockedError,
} from "@/lib/drivers/archival-service";
import { formatAddisDateTime } from "@/lib/date-format";
import { prisma } from "@/lib/prisma";
import {
  acquireOrganizationRbacLock,
  assertOrganizationContinuityAfterMutation,
  createPendingRoleAssignment,
  getAuthorizationContext,
  LockoutProtectionError,
  PERMISSIONS,
} from "@/lib/rbac";
import { parseAddisDateTime } from "@/lib/request-schedule";
import {
  findActiveOrScheduledTripsForDriver,
  findConflictingTripsForWindow,
  formatConflictingTripSummary,
  lockDriverRows,
} from "@/lib/trips/scheduling-service";

const BASE_PATH = "/transport/drivers";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COOLDOWN_MS = 2 * 60 * 1000; // 2-minute resend throttle

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeText(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function resolveReturnPath(fd: FormData, fallback: string = BASE_PATH): string {
  const returnTo = normalizeText(fd.get("returnTo"));
  if (returnTo.startsWith(BASE_PATH)) {
    return returnTo;
  }
  return fallback;
}

function respond(
  path: string,
  param: "message" | "error",
  code: string,
  detail?: string,
): never {
  if (param === "message") {
    revalidatePath(BASE_PATH);
    revalidatePath(path);
  }
  const qs = new URLSearchParams({ [param]: code });
  if (detail) {
    qs.set("detail", detail.slice(0, 350));
  }
  redirect(`${path}?${qs.toString()}`);
}

async function requireTransportManager(
  path: string = BASE_PATH,
  requiredPermission: string = PERMISSIONS.DRIVERS_UPDATE,
) {
  const authContext = await getAuthorizationContext();
  if (!authContext || !authContext.organizationId) {
    redirect("/login");
  }

  if (
    !authContext.isSystemAdministrator &&
    !authContext.hasPermission(requiredPermission, {
      organizationId: authContext.organizationId,
    })
  ) {
    respond(path, "error", "forbidden");
  }

  const organization = await prisma.organization.findFirst({
    where: {
      id: authContext.organizationId,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
    },
  });

  if (!organization) {
    respond(path, "error", "organization-unavailable");
  }

  return {
    managerId: authContext.userId,
    organizationId: authContext.organizationId,
    orgName: organization.name,
    authContext,
  };
}

export async function updateDriverProfile(formData: FormData): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);
  const { organizationId } = await requireTransportManager(path);

  if (!UUID_RE.test(driverId)) {
    respond(path, "error", "invalid-id");
  }

  const firstName = normalizeText(formData.get("firstName"));
  const middleName = normalizeText(formData.get("middleName"));
  const lastName = normalizeText(formData.get("lastName"));
  const phone = normalizeText(formData.get("phone"));
  const licenseNumber = normalizeText(formData.get("licenseNumber"));
  const expiryInput = normalizeText(formData.get("licenseExpiryDate"));
  const notes = normalizeText(formData.get("notes"));

  if (!firstName || !lastName || !licenseNumber) {
    respond(path, "error", "missing-fields");
  }

  if (
    firstName.length > 100 ||
    middleName.length > 150 ||
    lastName.length > 100 ||
    phone.length > 30 ||
    licenseNumber.length > 100 ||
    notes.length > 2000
  ) {
    respond(path, "error", "invalid-length");
  }

  let licenseExpiryDate: Date | null = null;
  if (expiryInput) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryInput)) {
      respond(path, "error", "invalid-expiry");
    }

    const parsedDate = new Date(`${expiryInput}T00:00:00.000Z`);
    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== expiryInput
    ) {
      respond(path, "error", "invalid-expiry");
    }

    licenseExpiryDate = parsedDate;
  }

  const driver = await prisma.driver.findFirst({
    where: {
      id: driverId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      userId: true,
    },
  });

  if (!driver) {
    respond(path, "error", "driver-not-found");
  }

  // Validate license number uniqueness within this organization (excluding this driver)
  const duplicateLicense = await prisma.driver.findFirst({
    where: {
      organizationId,
      deletedAt: null,
      id: { not: driverId },
      licenseNumber: {
        equals: licenseNumber,
        mode: "insensitive",
      },
    },
    select: { id: true },
  });

  if (duplicateLicense) {
    respond(path, "error", "license-exists");
  }

  let newPreferredVehicleId: string | null | undefined = undefined;
  if (formData.has("preferredVehicleId")) {
    const preferredInput = normalizeText(formData.get("preferredVehicleId"));
    if (!preferredInput || preferredInput === "none") {
      newPreferredVehicleId = null;
    } else if (UUID_RE.test(preferredInput)) {
      const vehicle = await prisma.vehicle.findFirst({
        where: {
          id: preferredInput,
          organizationId,
          deletedAt: null,
        },
        select: { id: true, status: true },
      });

      if (!vehicle) {
        respond(path, "error", "vehicle-not-found");
      }

      if (vehicle.status !== "ACTIVE") {
        respond(path, "error", "vehicle-not-active");
      }

      newPreferredVehicleId = vehicle.id;
    } else {
      respond(path, "error", "invalid-vehicle-id");
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.driver.update({
        where: { id: driver.id },
        data: {
          firstName,
          lastName,
          phone: phone || null,
          licenseNumber,
          licenseExpiryDate,
          notes: notes || null,
          ...(newPreferredVehicleId !== undefined
            ? { preferredVehicleId: newPreferredVehicleId }
            : {}),
        },
      });

      if (driver.userId) {
        await tx.user.update({
          where: { id: driver.userId },
          data: {
            firstName,
            middleName: middleName || null,
            lastName,
            phone: phone || null,
          },
        });
      }
    });
  } catch (error) {
    console.error("Failed to update driver profile:", error);
    respond(path, "error", "update-failed");
  }

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  revalidatePath(`${BASE_PATH}/${driverId}/edit`);
  redirect(`${BASE_PATH}/${driverId}?message=profile-updated`);
}

export async function updateDriverStatus(formData: FormData): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);
  const { organizationId } = await requireTransportManager(path);

  if (!UUID_RE.test(driverId)) {
    respond(path, "error", "invalid-id");
  }

  const status = normalizeText(formData.get("status")) as DriverStatus;
  if (![DriverStatus.ACTIVE, DriverStatus.INACTIVE, DriverStatus.SUSPENDED].includes(status)) {
    respond(path, "error", "invalid-status");
  }

  const outcome = await prisma.$transaction(async (tx) => {
    await lockDriverRows(tx, organizationId, [driverId]);

    const driver = await tx.driver.findFirst({
      where: {
        id: driverId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, firstName: true, lastName: true },
    });

    if (!driver) {
      return { ok: false as const, code: "driver-not-found" };
    }

    if (status !== DriverStatus.ACTIVE) {
      const activeTrips = await findActiveOrScheduledTripsForDriver(
        tx,
        organizationId,
        driver.id,
      );
      if (activeTrips.length > 0) {
        return {
          ok: false as const,
          code: "conflict-active-trips",
          detail: `Cannot mark ${driver.firstName} ${driver.lastName} as ${status} while assigned to ${activeTrips.length} active/scheduled trip(s): ${formatConflictingTripSummary(activeTrips)}. Reassign or cancel those trips first.`,
        };
      }
    }

    await tx.driver.update({
      where: { id: driver.id },
      data: { status },
    });

    return { ok: true as const };
  });

  if (!outcome.ok) {
    respond(path, "error", outcome.code, outcome.detail);
  }

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  revalidatePath("/transport/trips");
  respond(path, "message", "status-updated");
}

export async function updateDriverAccountStatus(formData: FormData): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);
  const { organizationId } = await requireTransportManager(path);

  if (!UUID_RE.test(driverId)) {
    respond(path, "error", "invalid-id");
  }

  const userStatus = normalizeText(formData.get("userStatus")) as UserStatus;
  if (![UserStatus.ACTIVE, UserStatus.INACTIVE, UserStatus.SUSPENDED].includes(userStatus)) {
    respond(path, "error", "invalid-user-status");
  }

  const outcome = await prisma.$transaction(async (tx) => {
    await lockDriverRows(tx, organizationId, [driverId]);

    const driver = await tx.driver.findFirst({
      where: {
        id: driverId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        userId: true,
        user: {
          select: {
            id: true,
            email: true,
            pendingEmail: true,
            passwordHash: true,
          },
        },
      },
    });

    if (!driver || !driver.user) {
      return { ok: false as const, code: "account-not-found" };
    }

    if (userStatus === UserStatus.ACTIVE) {
      if (
        !driver.user.passwordHash ||
        !driver.user.email ||
        driver.user.pendingEmail
      ) {
        return { ok: false as const, code: "setup-incomplete" };
      }
    } else {
      const activeTrips = await findActiveOrScheduledTripsForDriver(
        tx,
        organizationId,
        driver.id,
      );
      if (activeTrips.length > 0) {
        return {
          ok: false as const,
          code: "conflict-active-trips",
          detail: `Cannot set ${driver.firstName} ${driver.lastName}'s account to ${userStatus} while assigned to ${activeTrips.length} active/scheduled trip(s): ${formatConflictingTripSummary(activeTrips)}. Reassign or cancel those trips first.`,
        };
      }
    }

    const isDeactivating =
      userStatus === UserStatus.INACTIVE || userStatus === UserStatus.SUSPENDED;

    if (isDeactivating) {
      await acquireOrganizationRbacLock(tx, organizationId);
    }

    await tx.user.update({
      where: { id: driver.user.id },
      data: { status: userStatus },
    });

    if (isDeactivating) {
      await assertOrganizationContinuityAfterMutation(tx, organizationId);
    }

    return { ok: true as const };
  }).catch((err: unknown) => {
    if (err instanceof LockoutProtectionError) {
      return {
        ok: false as const,
        code:
          err.guard === "ADMIN_LOCKOUT"
            ? "last-admin-protected"
            : "last-dispatcher-protected",
        detail: err.message,
      };
    }
    throw err;
  });

  if (!outcome.ok) {
    respond(path, "error", outcome.code, outcome.detail);
  }

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  revalidatePath("/transport/trips");
  respond(path, "message", "account-status-updated");
}

export async function archiveDriverAction(formData: FormData): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);

  if (!UUID_RE.test(driverId)) {
    respond(BASE_PATH, "error", "driver-not-found");
  }

  try {
    await archiveDriver(driverId);
  } catch (err) {
    if (err instanceof DriverArchivalBlockedError) {
      respond(path, "error", "archive-blocked", err.message);
    }
    const message =
      err instanceof Error ? err.message : "Could not archive driver.";
    respond(path, "error", "archive-failed", message);
  }

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  revalidatePath("/transport/trips");
  respond(BASE_PATH, "message", "driver-archived");
}

export async function resendDriverInvitation(formData: FormData): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);
  const { managerId, organizationId, orgName } = await requireTransportManager(path);

  if (!UUID_RE.test(driverId)) {
    respond(path, "error", "invalid-id");
  }

  const driver = await prisma.driver.findFirst({
    where: {
      id: driverId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      firstName: true,
      user: {
        select: {
          id: true,
          email: true,
          pendingEmail: true,
          passwordHash: true,
          receivedInvitations: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
        },
      },
    },
  });

  if (!driver?.user) {
    respond(path, "error", "account-not-found");
  }

  const recipientEmail = driver.user.email ?? driver.user.pendingEmail;
  if (!recipientEmail) {
    respond(path, "error", "missing-email");
  }

  if (driver.user.passwordHash) {
    respond(path, "error", "password-already-set");
  }

  const now = new Date();
  const lastInvitation = driver.user.receivedInvitations[0];
  if (
    lastInvitation &&
    now.getTime() - lastInvitation.createdAt.getTime() < COOLDOWN_MS
  ) {
    respond(path, "error", "throttled");
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.organizationInvitation.updateMany({
        where: {
          userId: driver.user!.id,
          consumedAt: null,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      await tx.organizationInvitation.create({
        data: {
          userId: driver.user!.id,
          createdById: managerId,
          tokenHash,
          expiresAt,
        },
      });

      await createPendingRoleAssignment(tx, {
        organizationId,
        userId: driver.user!.id,
        roleSlug: "driver",
        departmentId: null,
        assignedById: managerId,
      });
    });

    const invitationUrl = getAppUrl(
      `/setup-password?token=${encodeURIComponent(rawToken)}`,
    );

    await sendTransportManagerInvitationEmail({
      to: recipientEmail,
      organizationName: orgName,
      roleLabel: "Driver",
      invitationUrl,
    });
  } catch (error) {
    console.error("Failed to resend driver invitation:", error);
    respond(path, "error", "invitation-send-failed");
  }

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  respond(path, "message", "invitation-resent");
}

export async function resendDriverVerificationEmail(
  formData: FormData,
): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);
  const { organizationId } = await requireTransportManager(path);

  if (!UUID_RE.test(driverId)) {
    respond(path, "error", "invalid-id");
  }

  const driver = await prisma.driver.findFirst({
    where: {
      id: driverId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      firstName: true,
      user: {
        select: {
          id: true,
          pendingEmail: true,
          passwordHash: true,
          emailVerificationTokens: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
        },
      },
    },
  });

  if (!driver?.user) {
    respond(path, "error", "account-not-found");
  }

  if (!driver.user.pendingEmail) {
    respond(path, "error", "already-verified");
  }

  if (!driver.user.passwordHash) {
    respond(path, "error", "password-not-set");
  }

  const now = new Date();
  const lastToken = driver.user.emailVerificationTokens[0];
  if (lastToken && now.getTime() - lastToken.createdAt.getTime() < COOLDOWN_MS) {
    respond(path, "error", "throttled");
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.deleteMany({
        where: { userId: driver.user!.id },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: driver.user!.id,
          tokenHash,
          expiresAt,
        },
      });
    });

    const verificationUrl = getAppUrl(
      `/verify-email?token=${encodeURIComponent(rawToken)}`,
    );

    await sendEmailVerificationEmail({
      to: driver.user.pendingEmail,
      name: driver.firstName,
      verificationUrl,
    });
  } catch (error) {
    console.error("Failed to resend driver verification email:", error);
    respond(path, "error", "verification-send-failed");
  }

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  respond(path, "message", "verification-resent");
}

export async function updateDriverPreferredVehicle(
  formData: FormData,
): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);
  const { organizationId } = await requireTransportManager(path);

  if (!UUID_RE.test(driverId)) {
    respond(path, "error", "invalid-id");
  }

  const actionType = normalizeText(formData.get("action"));
  const vehicleIdInput = normalizeText(formData.get("vehicleId"));

  const driver = await prisma.driver.findFirst({
    where: {
      id: driverId,
      organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!driver) {
    respond(path, "error", "driver-not-found");
  }

  // Handle Removal
  if (
    actionType === "remove" ||
    vehicleIdInput === "" ||
    vehicleIdInput === "none"
  ) {
    await prisma.driver.update({
      where: { id: driver.id },
      data: { preferredVehicleId: null },
    });

    revalidatePath(BASE_PATH);
    revalidatePath(`${BASE_PATH}/${driverId}`);
    revalidatePath(`${BASE_PATH}/${driverId}/edit`);
    respond(path, "message", "preferred-vehicle-removed");
  }

  // Handle Assignment / Update
  if (!UUID_RE.test(vehicleIdInput)) {
    respond(path, "error", "invalid-vehicle-id");
  }

  const vehicle = await prisma.vehicle.findFirst({
    where: {
      id: vehicleIdInput,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      status: true,
    },
  });

  if (!vehicle) {
    respond(path, "error", "vehicle-not-found");
  }

  if (vehicle.status !== "ACTIVE") {
    respond(path, "error", "vehicle-not-active");
  }

  await prisma.driver.update({
    where: { id: driver.id },
    data: {
      preferredVehicleId: vehicle.id,
    },
  });

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  revalidatePath(`${BASE_PATH}/${driverId}/edit`);
  respond(path, "message", "preferred-vehicle-updated");
}

export async function removeDriverPreferredVehicle(
  formData: FormData,
): Promise<void> {
  const driverId = normalizeText(formData.get("driverId"));
  const defaultPath = driverId ? `${BASE_PATH}/${driverId}` : BASE_PATH;
  const path = resolveReturnPath(formData, defaultPath);
  const { organizationId } = await requireTransportManager(path);

  if (!UUID_RE.test(driverId)) {
    respond(path, "error", "invalid-id");
  }

  const driver = await prisma.driver.findFirst({
    where: {
      id: driverId,
      organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!driver) {
    respond(path, "error", "driver-not-found");
  }

  await prisma.driver.update({
    where: { id: driver.id },
    data: {
      preferredVehicleId: null,
    },
  });

  revalidatePath(BASE_PATH);
  revalidatePath(`${BASE_PATH}/${driverId}`);
  revalidatePath(`${BASE_PATH}/${driverId}/edit`);
  respond(path, "message", "preferred-vehicle-removed");
}

export type DriverUnavailabilityActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
};

async function requireDriverManagementApiContext() {
  const authContext = await getAuthorizationContext();
  if (!authContext || !authContext.organizationId) {
    return {
      ok: false as const,
      error: "Your session has expired. Please sign in again.",
    };
  }

  if (
    !authContext.isSystemAdministrator &&
    !authContext.hasPermission(PERMISSIONS.DRIVERS_UPDATE, {
      organizationId: authContext.organizationId,
    })
  ) {
    return {
      ok: false as const,
      error: "You are not authorized to manage driver leave or unavailability.",
    };
  }

  const organization = await prisma.organization.findFirst({
    where: {
      id: authContext.organizationId,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!organization) {
    return {
      ok: false as const,
      error: "Your organization is currently unavailable.",
    };
  }

  return {
    ok: true as const,
    organizationId: authContext.organizationId,
    userId: authContext.userId,
  };
}

export async function createDriverUnavailability(
  _prev: DriverUnavailabilityActionState,
  formData: FormData,
): Promise<DriverUnavailabilityActionState> {
  try {
    const authRes = await requireDriverManagementApiContext();
    if (!authRes.ok) return { error: authRes.error };

    const driverId = normalizeText(formData.get("driverId"));
    const rawType = normalizeText(formData.get("type"));
    const startAt = parseAddisDateTime(normalizeText(formData.get("startAt")));
    const endAt = parseAddisDateTime(normalizeText(formData.get("endAt")));
    const reason = normalizeText(formData.get("reason")).slice(0, 500);

    if (!UUID_RE.test(driverId)) {
      return { error: "Invalid driver ID." };
    }
    if (
      ![
        DriverUnavailabilityType.LEAVE,
        DriverUnavailabilityType.SUSPENSION,
        DriverUnavailabilityType.OTHER,
      ].includes(rawType as DriverUnavailabilityType)
    ) {
      return { error: "Please select a valid unavailability type." };
    }
    if (!startAt || !endAt) {
      return {
        error: "Please provide valid start and end dates/times in Addis Ababa time.",
      };
    }
    if (endAt.getTime() <= startAt.getTime()) {
      return { error: "End date/time must be later than start date/time." };
    }
    if (reason.length < 3) {
      return { error: "Please provide a clear reason (at least 3 characters)." };
    }

    const type = rawType as DriverUnavailabilityType;

    const outcome = await prisma.$transaction(async (tx) => {
      await lockDriverRows(tx, authRes.organizationId, [driverId]);

      const driver = await tx.driver.findFirst({
        where: {
          id: driverId,
          organizationId: authRes.organizationId,
          deletedAt: null,
        },
        select: { id: true, firstName: true, lastName: true },
      });

      if (!driver) {
        return {
          ok: false as const,
          error: "Driver not found in your organization.",
        };
      }

      const conflictingTrips = await findConflictingTripsForWindow(tx, {
        organizationId: authRes.organizationId,
        driverId: driver.id,
        windowStart: startAt,
        windowEnd: endAt,
        useTurnaroundBuffer: false,
      });

      if (conflictingTrips.length > 0) {
        return {
          ok: false as const,
          error: `Cannot schedule ${type.toLowerCase()} for ${driver.firstName} ${driver.lastName}: conflicts with existing trip(s): ${formatConflictingTripSummary(conflictingTrips)}. Resolve or reassign those trips first.`,
        };
      }

      const overlappingLeave = await tx.driverUnavailability.findFirst({
        where: {
          organizationId: authRes.organizationId,
          driverId: driver.id,
          deletedAt: null,
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
        select: {
          id: true,
          type: true,
          startAt: true,
          endAt: true,
          reason: true,
        },
      });

      if (overlappingLeave) {
        return {
          ok: false as const,
          error: `Overlaps existing ${overlappingLeave.type} record (${formatAddisDateTime(overlappingLeave.startAt)} – ${formatAddisDateTime(overlappingLeave.endAt)}: "${overlappingLeave.reason}"). Cancel the overlapping entry or adjust the dates.`,
        };
      }

      await tx.driverUnavailability.create({
        data: {
          organizationId: authRes.organizationId,
          driverId: driver.id,
          startAt,
          endAt,
          type,
          reason,
          createdById: authRes.userId,
        },
      });

      return { ok: true as const };
    });

    if (!outcome.ok) return { error: outcome.error };

    revalidatePath(BASE_PATH);
    revalidatePath(`${BASE_PATH}/${driverId}`);
    revalidatePath("/transport/trips");
    return {
      ok: true,
      message: "Driver unavailability period recorded.",
    };
  } catch (err) {
    console.error("createDriverUnavailability failed:", err);
    return {
      error: "Failed to record unavailability period. Please try again.",
    };
  }
}

export async function cancelDriverUnavailability(
  _prev: DriverUnavailabilityActionState,
  formData: FormData,
): Promise<DriverUnavailabilityActionState> {
  try {
    const authRes = await requireDriverManagementApiContext();
    if (!authRes.ok) return { error: authRes.error };

    const unavailabilityId = normalizeText(formData.get("unavailabilityId"));
    const driverId = normalizeText(formData.get("driverId"));

    if (!UUID_RE.test(unavailabilityId) || !UUID_RE.test(driverId)) {
      return { error: "Invalid unavailability or driver ID." };
    }

    const updated = await prisma.driverUnavailability.updateMany({
      where: {
        id: unavailabilityId,
        driverId,
        organizationId: authRes.organizationId,
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
      },
    });

    if (updated.count === 0) {
      return {
        error: "Unavailability record was not found or was already cancelled.",
      };
    }

    revalidatePath(BASE_PATH);
    revalidatePath(`${BASE_PATH}/${driverId}`);
    revalidatePath("/transport/trips");
    return {
      ok: true,
      message: "Unavailability period cancelled (historical record preserved).",
    };
  } catch (err) {
    console.error("cancelDriverUnavailability failed:", err);
    return { error: "Failed to cancel unavailability period." };
  }
}


