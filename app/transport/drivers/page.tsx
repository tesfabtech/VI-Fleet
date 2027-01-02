import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import { MasterDriverTable } from "@/components/drivers/master-driver-table";
import "@/styles/master-table.css";
import "@/styles/kpi-cards-master.css";
import "@/app/transport/drivers/drivers-page.css";

type DriversPageProps = {
  searchParams: Promise<{
    created?: string;
    invitation?: string;
    error?: string;
    detail?: string;
    message?: string;
  }>;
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

function getNotice(searchParams: {
  created?: string;
  invitation?: string;
  error?: string;
  detail?: string;
  message?: string;
}) {
  if (searchParams.created === "1") {
    return {
      type: "success" as const,
      message:
        "The driver account was created and the invitation email was sent.",
    };
  }

  if (searchParams.invitation === "failed") {
    return {
      type: "error" as const,
      message:
        "The driver was created, but the invitation email could not be confirmed. Check your email configuration and arrange a safe way to resend the invitation.",
    };
  }

  const messages: Record<string, string> = {
    "profile-updated": "Driver profile was successfully updated.",
    "status-updated": "Driver operational status was updated.",
    "account-status-updated": "Driver user account status was updated.",
    "invitation-resent": "Password setup invitation email was resent.",
    "verification-resent": "Email verification link was resent.",
    "preferred-vehicle-updated":
      "Driver preferred vehicle was successfully updated.",
    "preferred-vehicle-removed": "Driver preferred vehicle was removed.",
  };

  if (searchParams.message && messages[searchParams.message]) {
    return {
      type: "success" as const,
      message: messages[searchParams.message],
    };
  }

  const errorMessages: Record<string, string> = {
    "email-exists":
      "That email address is already associated with an account or pending invitation.",
    "license-exists":
      "That license number is already registered in your organization.",
    "missing-fields": "Complete all required fields and try again.",
    "invalid-length": "One or more fields exceed the allowed length.",
    "invalid-email": "Enter a valid email address.",
    "invalid-expiry": "Enter a valid license expiry date.",
    "organization-unavailable":
      "Your organization is unavailable. Contact your administrator.",
    "create-failed": "The driver could not be created. Please try again.",
    "driver-not-found": "Driver not found.",
    "account-not-found": "Linked user account not found.",
    "setup-incomplete":
      "The driver must complete password setup and verify their email before their account can be activated.",
    throttled: "Please wait at least 2 minutes before resending another email.",
    "invitation-send-failed": "Could not send the invitation email.",
    "verification-send-failed": "Could not send the verification email.",
    "invalid-vehicle-id": "The selected vehicle is invalid.",
    "vehicle-not-found": "Vehicle not found in your organization.",
    "vehicle-not-active":
      "Only active vehicles can be assigned as a preferred vehicle.",
    "conflict-active-trips":
      "Cannot change driver status while the driver has scheduled or in-progress trips.",
  };

  if (searchParams.error && errorMessages[searchParams.error]) {
    return {
      type: "error" as const,
      message: searchParams.detail || errorMessages[searchParams.error],
    };
  }

  return null;
}

export default async function DriversPage({
  searchParams,
}: DriversPageProps) {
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

  const canCreate =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_CREATE, { organizationId });
  const canUpdate =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_UPDATE, { organizationId });
  const params = await searchParams;
  const notice = getNotice(params);

  // Fetch all drivers - filtering handled client-side
  const [totalOrgDrivers, activeCount, inactiveCount, suspendedCount, drivers] =
    await Promise.all([
      prisma.driver.count({
        where: { organizationId, deletedAt: null },
      }),
      prisma.driver.count({
        where: { organizationId, status: "ACTIVE", deletedAt: null },
      }),
      prisma.driver.count({
        where: { organizationId, status: "INACTIVE", deletedAt: null },
      }),
      prisma.driver.count({
        where: { organizationId, status: "SUSPENDED", deletedAt: null },
      }),
      prisma.driver.findMany({
        where: { organizationId, deletedAt: null },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          licenseNumber: true,
          licenseExpiryDate: true,
          status: true,
          createdAt: true,
          preferredVehicle: {
            select: {
              id: true,
              registrationNumber: true,
              make: true,
              model: true,
            },
          },
          user: {
            select: {
              id: true,
              middleName: true,
              email: true,
              pendingEmail: true,
              status: true,
              passwordHash: true,
            },
          },
        },
        orderBy: [{ createdAt: "desc" }],
      }),
    ]);

  // Navigation items for transport section
  const navItems = [
    {
      label: "Fleet Monitoring",
      href: "/transport/monitoring",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      label: "Vehicles",
      href: "/transport/vehicles",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
        </svg>
      ),
    },
    {
      label: "Drivers",
      href: "/transport/drivers",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      label: "Trips",
      href: "/transport/trips",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        </svg>
      ),
    },
  ];

  return (
    <main className="space-y-6 p-4 sm:p-6">
      {/* Master Page Navigation */}
      <MasterPageNavigation
        items={navItems}
        title="Driver Management"
        description="Manage driver profiles, licenses, operational statuses, and account invitations"
        organizationName={authContext.organizationName ?? undefined}
        actionButton={canCreate ? {
          label: "Add Driver",
          href: "/transport/drivers/new",
          icon: (
            <svg fill="none" viewBox="0 0 20 20" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 4V16M4 10H16" />
            </svg>
          ),
        } : undefined}
      />

      <div className="drivers-page-wrapper">
        <div className="drivers-page-container">
          {/* Notice Banner */}
          {notice && (
            <div
              role="status"
              className={`drivers-notice ${
                notice.type === "success"
                  ? "drivers-notice-success"
                  : "drivers-notice-error"
              }`}
            >
              {notice.message}
            </div>
          )}

          {/* KPI Cards */}
          <div className="stats">
            <div className="kpi">
              <small>Total Drivers</small>
              <b>{totalOrgDrivers}</b>
              <em>All registered</em>
              <i>
                <span className="icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" fill="currentColor"/>
                  </svg>
                </span>
              </i>
            </div>

            <div className="kpi">
              <small>Active</small>
              <b>{activeCount}</b>
              <em>Ready now</em>
              <i>
                <span className="icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" fill="currentColor"/>
                  </svg>
                </span>
              </i>
            </div>

            <div className="kpi">
              <small>Inactive</small>
              <b>{inactiveCount}</b>
              <em>Off duty</em>
              <i>
                <span className="icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" fill="currentColor"/>
                    <path d="M7 11h10v2H7z" fill="currentColor"/>
                  </svg>
                </span>
              </i>
            </div>

            <div className="kpi">
              <small>Suspended</small>
              <b>{suspendedCount}</b>
              <em>Under review</em>
              <i>
                <span className="icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9C4.63 15.55 4 13.85 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1C19.37 8.45 20 10.15 20 12c0 4.42-3.58 8-8 8z" fill="currentColor"/>
                  </svg>
                </span>
              </i>
            </div>
          </div>

          {/* Master Driver Table with Filters */}
          <MasterDriverTable
            drivers={drivers}
            canCreate={canCreate}
            canEdit={canUpdate}
          />
        </div>
      </div>
    </main>
  );
}
