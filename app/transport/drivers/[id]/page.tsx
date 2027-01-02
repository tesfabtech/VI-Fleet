import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DriverStatus, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  resendDriverInvitation,
  resendDriverVerificationEmail,
  updateDriverAccountStatus,
  updateDriverPreferredVehicle,
  removeDriverPreferredVehicle,
  updateDriverStatus,
} from "../management-actions";
import { DriverUnavailabilityCard } from "@/components/transport/driver-unavailability-card";
import { getCurrentTimestamp } from "@/lib/date-format";
import { formatAddisDateTimeLocalInput } from "@/lib/request-schedule";
import "../../transport-detail-pages.css";

type DriverDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    message?: string;
    error?: string;
    detail?: string;
  }>;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MESSAGES: Record<string, string> = {
  "profile-updated": "Driver profile has been updated successfully.",
  "status-updated": "Driver operational status has been updated.",
  "account-status-updated": "Driver user account status has been updated.",
  "invitation-resent": "Password setup invitation has been resent.",
  "verification-resent": "Verification email has been resent.",
  "preferred-vehicle-updated":
    "Preferred vehicle has been assigned successfully.",
  "preferred-vehicle-removed":
    "Preferred vehicle has been removed successfully.",
};

const ERRORS: Record<string, string> = {
  "driver-not-found": "Driver could not be found.",
  "account-not-found": "Associated user account was not found.",
  "invalid-status": "Selected driver status is invalid.",
  "invalid-user-status": "Selected account status is invalid.",
  "setup-incomplete":
    "The driver must complete password setup and verify their email before their account can be activated.",
  "license-exists":
    "That license number is already registered to another driver in your organization.",
  "missing-fields": "First name, last name, and license number are required.",
  "invalid-length": "One or more fields exceed the allowed character limit.",
  "invalid-expiry": "Enter a valid license expiry date.",
  throttled: "Please wait at least 2 minutes before resending another email.",
  "invitation-send-failed":
    "The invitation email could not be sent. Check your mail configuration.",
  "verification-send-failed":
    "The verification email could not be sent. Check your mail configuration.",
  "update-failed": "An error occurred while updating the driver profile.",
  "organization-unavailable": "Your organization is currently unavailable.",
  "invalid-vehicle-id": "The selected vehicle is invalid.",
  "vehicle-not-found": "The selected vehicle was not found in your organization.",
  "vehicle-not-active":
    "Only active vehicles can be assigned as a preferred vehicle.",
  "conflict-active-trips":
    "Cannot change driver status while the driver has scheduled or in-progress trips. Reassign or cancel those trips first.",
};

function formatDate(date: Date | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDateTime(date: Date | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

function getDriverStatusBadge(status: DriverStatus) {
  switch (status) {
    case DriverStatus.ACTIVE:
      return {
        label: "Active",
        cls: "bg-green-100 text-green-800 border-green-200",
      };
    case DriverStatus.SUSPENDED:
      return {
        label: "Suspended",
        cls: "bg-red-100 text-red-800 border-red-200",
      };
    default:
      return {
        label: "Inactive",
        cls: "bg-gray-100 text-gray-700 border-gray-200",
      };
  }
}

function getLicenseValidity(expiryDate: Date | null) {
  if (!expiryDate) {
    return {
      status: "UNSPECIFIED" as const,
      label: "No expiry date",
      cls: "bg-gray-100 text-gray-600 border-gray-200",
    };
  }

  const now = new Date();
  const expiry = new Date(expiryDate);
  const diffDays = Math.ceil(
    (expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diffDays < 0) {
    return {
      status: "EXPIRED" as const,
      label: "Expired",
      cls: "bg-red-100 text-red-800 border-red-200",
    };
  }

  if (diffDays <= 30) {
    return {
      status: "EXPIRING_SOON" as const,
      label: `Expiring soon (${diffDays}d)`,
      cls: "bg-amber-100 text-amber-800 border-amber-200",
    };
  }

  return {
    status: "VALID" as const,
    label: "Valid",
    cls: "bg-green-100 text-green-800 border-green-200",
  };
}

function getAccountStage(u: {
  status: UserStatus;
  passwordHash: string | null;
  email: string | null;
  pendingEmail: string | null;
} | null) {
  if (!u) {
    return {
      stage: "NO_ACCOUNT" as const,
      label: "No account",
      cls: "bg-gray-100 text-gray-700 border-gray-200",
      step: 0,
    };
  }

  if (!u.passwordHash) {
    return {
      stage: "PASSWORD" as const,
      label: "Pending password setup",
      cls: "bg-amber-100 text-amber-800 border-amber-200",
      step: 1,
    };
  }

  if (u.pendingEmail || !u.email) {
    return {
      stage: "VERIFY" as const,
      label: "Pending email verification",
      cls: "bg-blue-100 text-blue-800 border-blue-200",
      step: 2,
    };
  }

  if (u.status === UserStatus.ACTIVE) {
    return {
      stage: "ACTIVE" as const,
      label: "Active",
      cls: "bg-green-100 text-green-800 border-green-200",
      step: 3,
    };
  }

  if (u.status === UserStatus.SUSPENDED) {
    return {
      stage: "SUSPENDED" as const,
      label: "Suspended",
      cls: "bg-red-100 text-red-800 border-red-200",
      step: 3,
    };
  }

  return {
    stage: "INACTIVE" as const,
    label: "Inactive",
    cls: "bg-gray-100 text-gray-700 border-gray-200",
    step: 3,
  };
}

export default async function DriverDetailPage({
  params,
  searchParams,
}: DriverDetailPageProps) {
  const authContext = await getAuthorizationContext();
  if (!authContext) {
    redirect("/login");
  }
  if (!authContext.organizationId) {
    notFound();
  }

  const organizationId = authContext.organizationId;
  if (
    !authContext.isSystemAdministrator &&
    !authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW, { organizationId })
  ) {
    notFound();
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    notFound();
  }

  const query = await searchParams;
  const canUpdate =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_UPDATE, { organizationId });

  const [driver, activeVehicles] = await Promise.all([
    prisma.driver.findFirst({
      where: {
        id,
        organizationId,
        deletedAt: null,
      },
      include: {
        preferredVehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
            year: true,
            vehicleType: true,
            status: true,
            availability: true,
          },
        },
        user: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
            pendingEmail: true,
            phone: true,
            status: true,
            passwordHash: true,
            createdAt: true,
            receivedInvitations: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                createdAt: true,
                expiresAt: true,
                consumedAt: true,
                revokedAt: true,
              },
            },
            emailVerificationTokens: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                createdAt: true,
                expiresAt: true,
              },
            },
          },
        },
        trips: {
          where: { deletedAt: null },
          orderBy: { scheduledStart: "desc" },
          take: 10,
          select: {
            id: true,
            scheduledStart: true,
            scheduledEnd: true,
            actualStart: true,
            actualEnd: true,
            status: true,
            vehicle: {
              select: {
                registrationNumber: true,
                make: true,
                model: true,
                vehicleType: true,
              },
            },
            transportationRequest: {
              select: {
                purpose: true,
                origin: true,
                destination: true,
                passengerCount: true,
              },
            },
          },
        },
        unavailabilities: {
          orderBy: { startAt: "desc" },
          take: 25,
          select: {
            id: true,
            type: true,
            startAt: true,
            endAt: true,
            reason: true,
            createdAt: true,
            deletedAt: true,
            createdBy: {
              select: { firstName: true, lastName: true, email: true },
            },
          },
        },
      },
    }),
    prisma.vehicle.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: {
        id: true,
        registrationNumber: true,
        make: true,
        model: true,
        vehicleType: true,
      },
      orderBy: {
        registrationNumber: "asc",
      },
    }),
  ]);

  if (!driver) {
    notFound();
  }

  const driverStatus = getDriverStatusBadge(driver.status);
  const licenseValidity = getLicenseValidity(driver.licenseExpiryDate);
  const accountStage = getAccountStage(driver.user);
  const returnTo = `/transport/drivers/${driver.id}`;

  const displayName = [
    driver.firstName,
    driver.user?.middleName,
    driver.lastName,
  ]
    .filter(Boolean)
    .join(" ");

  const latestInvitation = driver.user?.receivedInvitations[0];
  const isInvitationExpired =
    latestInvitation &&
    !latestInvitation.consumedAt &&
    !latestInvitation.revokedAt &&
    latestInvitation.expiresAt < new Date();

  return (
    <main className="min-h-screen p-4 pb-12 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Success/Error Messages */}
        {query.message && MESSAGES[query.message] && (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-800/40">
              <svg className="h-5 w-5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
              {MESSAGES[query.message]}
            </p>
          </div>
        )}

        {query.error && ERRORS[query.error] && (
          <div className="flex items-center gap-3 rounded-xl border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800/40">
              <svg className="h-5 w-5 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-red-900 dark:text-red-100">
              {query.detail || ERRORS[query.error]}
            </p>
          </div>
        )}

        {/* Header Card */}
        <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30 lg:p-8">
          {/* Back Navigation */}
          <Link
            href="/transport/drivers"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40 cursor-pointer"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Back to Drivers
          </Link>

          <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            {/* Left: Driver Info */}
            <div className="flex-1">
              <div className="flex items-start gap-4">
                {/* Driver Icon */}
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-slate-100/60 dark:bg-slate-800/60">
                  <svg className="h-10 w-10 text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>

                <div className="min-w-0 flex-1">
                  <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {displayName}
                  </h1>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                    Registered on {formatDate(driver.createdAt)}
                  </p>

                  {/* Status Badges */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${driverStatus.cls}`}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      Driver: {driverStatus.label}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${accountStage.cls}`}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      Account: {accountStage.label}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Action Button */}
            {canUpdate && (
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/transport/drivers/${driver.id}/edit`}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 hover:brightness-110 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/30 cursor-pointer"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Edit Profile
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Top Details Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {/* Contact & Personal Info */}
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Personal & Contact</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Driver identification and contact details</p>
            </div>
            <dl className="space-y-4">
              <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Full name
                </dt>
                <dd className="text-base font-bold text-slate-900 dark:text-slate-50">{displayName}</dd>
              </div>
              <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Email address
                </dt>
                <dd className="text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2 flex-nowrap">
                  {driver.user?.email ? (
                    <>
                      <span className="truncate">{driver.user.email}</span>
                      <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                        Verified
                      </span>
                    </>
                  ) : driver.user?.pendingEmail ? (
                    <>
                      <span className="truncate">{driver.user.pendingEmail}</span>
                      <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                        Unverified
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">No email registered</span>
                  )}
                </dd>
              </div>
              <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Phone number
                </dt>
                <dd className="text-sm font-bold font-mono text-slate-900 dark:text-slate-50">
                  {driver.phone || driver.user?.phone || "—"}
                </dd>
              </div>
            </dl>
          </section>

          {/* Driver's License Info */}
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Driver's License</h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">License details and validity status</p>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${licenseValidity.cls}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {licenseValidity.label}
              </span>
            </div>
            <dl className="space-y-4">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  License number
                </dt>
                <dd className="font-mono text-base font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800/80 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600">
                  {driver.licenseNumber}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Expiry date
                </dt>
                <dd className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatDate(driver.licenseExpiryDate)}
                </dd>
              </div>
              
              {/* Separate Compliance Status Section */}
              <div className="rounded-lg bg-slate-100 dark:bg-slate-800/80 px-3 py-3 mt-4 border border-slate-300 dark:border-slate-600">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-2">
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Compliance status
                </dt>
                <dd className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 font-medium">
                  {licenseValidity.status === "VALID" &&
                    "✓ License is current and authorized for trip assignments."}
                  {licenseValidity.status === "EXPIRING_SOON" &&
                    "⚠ License is nearing expiration. Arrange renewal promptly."}
                  {licenseValidity.status === "EXPIRED" &&
                    "✗ License is expired. The driver should not be assigned to active trips."}
                  {licenseValidity.status === "UNSPECIFIED" &&
                    "! No expiry date on file. Please update the driver's license record."}
                </dd>
              </div>
            </dl>
          </section>

          {/* Operational Status Control */}
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Operational Status</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Controls whether this driver is eligible for trip assignments</p>
            </div>

            {canUpdate ? (
              <form action={updateDriverStatus} className="space-y-4">
                <input type="hidden" name="driverId" value={driver.id} />
                <input type="hidden" name="returnTo" value={returnTo} />

                <div>
                  <label
                    htmlFor="status"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                  >
                    Driver operational state
                  </label>
                  <div className="relative">
                    <select
                      id="status"
                      name="status"
                      defaultValue={driver.status}
                      className="block w-full rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-3 pr-10 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all cursor-pointer appearance-none"
                    >
                      <option value="ACTIVE">ACTIVE (Available for trips)</option>
                      <option value="INACTIVE">INACTIVE (Temporarily off-duty / on leave)</option>
                      <option value="SUSPENDED">SUSPENDED (Disqualified from driving)</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                      <svg className="h-5 w-5 text-slate-900 dark:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 dark:shadow-blue-500/30 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
                >
                  Update operational status
                </button>
              </form>
            ) : (
              <div className="rounded-lg bg-slate-100 dark:bg-slate-800/60 px-3 py-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Current operational status: <strong className="text-slate-900 dark:text-slate-100">{driver.status}</strong> (read-only view).
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Account & Onboarding Management Section */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Onboarding Stage & System Account Control */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Account onboarding & system access
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Login account lifecycle and access control</p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${accountStage.cls}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {accountStage.label}
            </span>
          </div>

          <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-4 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-3">
              Account activation lifecycle:
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${accountStage.step >= 1
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-slate-300 dark:bg-slate-600 text-slate-700 dark:text-slate-300"
                  }`}
              >
                1
              </span>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Invited</span>
              <span className="text-slate-400 dark:text-slate-500">→</span>
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${driver.user?.passwordHash
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-slate-300 dark:bg-slate-600 text-slate-700 dark:text-slate-300"
                  }`}
              >
                2
              </span>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Password set</span>
              <span className="text-slate-400 dark:text-slate-500">→</span>
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${driver.user?.email && !driver.user?.pendingEmail
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-slate-300 dark:bg-slate-600 text-slate-700 dark:text-slate-300"
                  }`}
              >
                3
              </span>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Email verified</span>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {accountStage.stage === "PASSWORD" ? (
              <div className="rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-600 px-4 py-3">
                <p className="text-sm text-slate-800 dark:text-slate-200">
                  The driver has not set up their password yet. If they did not
                  receive or misplaced their setup link, you can resend an
                  invitation email.
                </p>
                {canUpdate && (
                  <form action={resendDriverInvitation} className="mt-3">
                    <input type="hidden" name="driverId" value={driver.id} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-4 py-2.5 text-sm font-bold text-white shadow-lg transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
                    >
                      Resend password setup invitation
                    </button>
                  </form>
                )}
              </div>
            ) : accountStage.stage === "VERIFY" ? (
              <div className="rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-600 px-4 py-3">
                <p className="text-sm text-slate-800 dark:text-slate-200">
                  Password has been created, but email verification is pending.
                  You can resend a verification link to{" "}
                  <strong>{driver.user?.pendingEmail}</strong>.
                </p>
                {canUpdate && (
                  <form action={resendDriverVerificationEmail} className="mt-3">
                    <input type="hidden" name="driverId" value={driver.id} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-4 py-2.5 text-sm font-bold text-white shadow-lg transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
                    >
                      Resend verification email
                    </button>
                  </form>
                )}
              </div>
            ) : accountStage.stage === "NO_ACCOUNT" ? (
              <p className="text-sm text-slate-600 dark:text-slate-400 px-2">
                No system login account is currently linked to this driver
                record.
              </p>
            ) : (
              <div>
                <p className="text-sm text-slate-700 dark:text-slate-300 px-2 mb-4">
                  Onboarding complete. {canUpdate ? "You can modify login privileges for this account below:" : "Login account is managed by authorized staff."}
                </p>
                {canUpdate && (
                  <form
                    action={updateDriverAccountStatus}
                    className="space-y-3"
                  >
                    <input type="hidden" name="driverId" value={driver.id} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                        Account login status
                      </label>
                      <div className="relative">
                        <select
                          name="userStatus"
                          defaultValue={driver.user?.status}
                          className="block w-full rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-3 pr-10 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all cursor-pointer appearance-none"
                        >
                          <option value="ACTIVE">ACTIVE (Can log in)</option>
                          <option value="INACTIVE">
                            INACTIVE (Login disabled)
                          </option>
                          <option value="SUSPENDED">
                            SUSPENDED (Account locked)
                          </option>
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                          <svg className="h-5 w-5 text-slate-900 dark:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                          </svg>
                        </div>
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 dark:shadow-blue-500/30 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
                    >
                      Save account status
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Invitation & Security Audit Card */}
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Invitation Monitoring</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Account activation attempts and invitation tokens</p>
          </div>

          <dl className="space-y-4">
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Latest invitation sent
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {latestInvitation
                  ? formatDateTime(latestInvitation.createdAt)
                  : "No invitation records on file"}
              </dd>
            </div>
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Invitation validity
              </dt>
              <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {latestInvitation ? (
                  latestInvitation.consumedAt ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      Consumed on {formatDateTime(latestInvitation.consumedAt)}
                    </span>
                  ) : latestInvitation.revokedAt ? (
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      Revoked (superseded by newer link)
                    </span>
                  ) : isInvitationExpired ? (
                    <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      Expired on {formatDateTime(latestInvitation.expiresAt)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      Pending (expires{" "}
                      {formatDateTime(latestInvitation.expiresAt)})
                    </span>
                  )
                ) : (
                  "—"
                )}
              </dd>
            </div>
            {driver.notes && (
              <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Manager notes
                </dt>
                <dd className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap mt-1">
                  {driver.notes}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      {/* Preferred Vehicle Section */}
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Preferred Vehicle
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Recommended vehicle for future trip assignments
            </p>
          </div>
          {driver.preferredVehicle ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/30 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              Assigned
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              No preferred vehicle
            </span>
          )}
        </div>

        {/* Current Assignment Details */}
        <div className="mt-4">
          {driver.preferredVehicle ? (
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 p-4 shadow-md dark:shadow-lg dark:shadow-black/20">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/transport/vehicles/${driver.preferredVehicle.id}`}
                      className="font-mono text-base font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline"
                    >
                      {driver.preferredVehicle.registrationNumber}
                    </Link>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${driver.preferredVehicle.status === "ACTIVE"
                        ? "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300"
                        : "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300"
                        }`}
                    >
                      {driver.preferredVehicle.status}
                    </span>
                    <span className="inline-flex rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      {driver.preferredVehicle.availability}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                    {[
                      driver.preferredVehicle.year,
                      driver.preferredVehicle.make,
                      driver.preferredVehicle.model,
                      driver.preferredVehicle.vehicleType,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/transport/vehicles/${driver.preferredVehicle.id}`}
                    className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-[#475569] px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#475569]/70 hover:text-white/80 hover:shadow-sm"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    View vehicle
                  </Link>

                  {canUpdate && (
                    <form action={removeDriverPreferredVehicle}>
                      <input type="hidden" name="driverId" value={driver.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <button
                        type="submit"
                        className="inline-flex h-[42px] items-center justify-center rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 px-4 py-2.5 text-sm font-semibold text-red-700 dark:text-red-400 shadow-md transition-all duration-200 cursor-pointer hover:bg-red-50/70 dark:hover:bg-red-900/10 hover:text-red-700/80 dark:hover:text-red-400/80 hover:shadow-sm"
                      >
                        Remove preference
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {driver.preferredVehicle.status !== "ACTIVE" && (
                <p className="mt-3 text-xs text-amber-800 dark:text-amber-300 font-medium">
                  Note: This vehicle is currently {driver.preferredVehicle.status}. You may change the preferred vehicle to an active vehicle below.
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/50 dark:bg-slate-800/30 p-6 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No preferred vehicle currently assigned
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-600 dark:text-slate-400">
                A preferred vehicle serves as a recommendation for future trip assignments. You can assign any active vehicle from your organization&apos;s fleet.
              </p>
            </div>
          )}
        </div>

        {/* Change / Assign Form */}
        {canUpdate && (
          <div className="mt-6 border-t border-slate-200 dark:border-slate-700 pt-6">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            {driver.preferredVehicle ? "Change preferred vehicle" : "Assign preferred vehicle"}
          </h3>

          <form action={updateDriverPreferredVehicle} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="driverId" value={driver.id} />
            <input type="hidden" name="returnTo" value={returnTo} />

            <div className="flex-1">
              <label
                htmlFor="vehicleId"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Select active vehicle
              </label>
              <div className="relative">
                <select
                  id="vehicleId"
                  name="vehicleId"
                  required
                  defaultValue=""
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 pr-10 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all cursor-pointer appearance-none"
                >
                  <option value="" disabled>
                    {activeVehicles.length === 0
                      ? "No active vehicles available"
                      : "Choose an active vehicle..."}
                  </option>
                  {activeVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registrationNumber} — {[v.make, v.model].filter(Boolean).join(" ")} ({v.vehicleType || "Vehicle"})
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg className="h-5 w-5 text-slate-900 dark:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={activeVehicles.length === 0}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:from-blue-600/75 disabled:hover:to-teal-600/75 dark:disabled:hover:from-blue-500/75 dark:disabled:hover:to-teal-500/75 disabled:hover:text-white disabled:hover:shadow-lg"
            >
              {driver.preferredVehicle ? "Update preference" : "Assign preference"}
            </button>
          </form>
        </div>
        )}
      </section>

      {/* Leave & Unavailability Management Section */}
      {(() => {
        const nowMs = getCurrentTimestamp().getTime();
        return (
          <DriverUnavailabilityCard
            driverId={driver.id}
            canUpdate={canUpdate}
            referenceNowMs={nowMs}
            defaultStartLocal={formatAddisDateTimeLocalInput(nowMs + 3600_000)}
            defaultEndLocal={formatAddisDateTimeLocalInput(nowMs + 86_400_000)}
            items={driver.unavailabilities.map((u) => ({
          id: u.id,
          type: u.type,
          startAt: u.startAt.toISOString(),
          endAt: u.endAt.toISOString(),
          reason: u.reason,
          createdAt: u.createdAt.toISOString(),
          deletedAt: u.deletedAt ? u.deletedAt.toISOString() : null,
          createdByName: u.createdBy
            ? [u.createdBy.firstName, u.createdBy.lastName]
                .filter(Boolean)
                .join(" ")
                .trim() ||
              u.createdBy.email ||
              null
            : null,
        }))}
          />
        );
      })()}

      {/* Recent Trips Section */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="border-b border-slate-200 dark:border-slate-700 px-8 py-6">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Recent Trip Assignments ({driver.trips.length})
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Review recent trips driven or scheduled for this driver
          </p>
        </div>

        {driver.trips.length === 0 ? (
          <div className="px-8 py-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No trips have been assigned to this driver yet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700 text-left text-sm">
              <thead className="bg-[#c7dcdd]/50 dark:bg-slate-700/80 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                <tr>
                  <th className="px-8 py-4">Purpose / Route</th>
                  <th className="px-8 py-4">Vehicle</th>
                  <th className="px-8 py-4">Scheduled start</th>
                  <th className="px-8 py-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {driver.trips.map((trip) => (
                  <tr key={trip.id} className="bg-slate-50/50 dark:bg-slate-800/40 hover:bg-blue-50/50 dark:hover:bg-slate-700/60 transition-all duration-200">
                    <td className="px-8 py-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {trip.transportationRequest?.purpose || "Trip assignment"}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {trip.transportationRequest?.origin} →{" "}
                        {trip.transportationRequest?.destination} (
                        {trip.transportationRequest?.passengerCount}{" "}
                        passengers)
                      </p>
                    </td>
                    <td className="px-8 py-4">
                      <p className="font-mono text-sm font-bold text-blue-700 dark:text-blue-400">
                        {trip.vehicle?.registrationNumber || "Unassigned"}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {[trip.vehicle?.make, trip.vehicle?.model]
                          .filter(Boolean)
                          .join(" ")}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-8 py-4 text-sm text-slate-700 dark:text-slate-300">
                      {formatDateTime(trip.scheduledStart)}
                    </td>
                    <td className="whitespace-nowrap px-8 py-4">
                      <span className="inline-flex rounded-full bg-slate-100 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {trip.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </div>
    </main>
  );
}

