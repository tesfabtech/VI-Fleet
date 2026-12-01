import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  buildCustomRoleNavigation,
  formatWorkspaceRoleLabel,
} from "@/lib/workspace";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";

export default async function TransportLayout({
  children,
}: LayoutProps<"/transport">) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const authContext = await getAuthorizationContext();
  if (!authContext) {
    notFound();
  }

  const hasTransportAccess =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH) ||
    authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW) ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.MAINTENANCE_VIEW) ||
    authContext.hasPermission(PERMISSIONS.FUEL_MANAGE);

  if (!hasTransportAccess) {
    notFound();
  }

  const userName = authContext.userName || session.user.name?.trim() || "User";

  if (isCustomRoleDashboardUser(authContext)) {
    return (
      <ManagementDashboardShell
        brand="Workspace"
        roleLabel={formatWorkspaceRoleLabel(authContext)}
        userName={userName}
        navigation={buildCustomRoleNavigation(authContext)}
        homeHref="/workspace"
        subtitle={authContext.organizationName ?? "Custom Role Workspace"}
      >
        {children}
      </ManagementDashboardShell>
    );
  }

  const canViewTrips =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH);
  const canViewVehicles =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW);
  const canViewDrivers =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW);
  const canViewMaintenance =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.MAINTENANCE_VIEW);
  const canViewFuel =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.FUEL_MANAGE);

  const navigation = [
    { label: "Overview", href: "/transport" },
    { label: "Approvals Inbox", href: "/approvals" },
    ...(canViewTrips ? [{ label: "Trips", href: "/transport/trips" }] : []),
    ...(canViewVehicles
      ? [{ label: "Vehicles", href: "/transport/vehicles" }]
      : []),
    ...(canViewDrivers
      ? [{ label: "Drivers", href: "/transport/drivers" }]
      : []),
    ...(canViewMaintenance
      ? [{ label: "Maintenance", href: "/transport/maintenance" }]
      : []),
    ...(canViewFuel ? [{ label: "Fuel Records" }] : []),
    { label: "Reports" },
  ];

  const roleLabel = authContext.isSystemAdministrator
    ? "System Administrator"
    : authContext.assignments[0]?.roleName ||
    (authContext.legacyRole === "VICE_TRANSPORT_MANAGER"
      ? "Vice Transport Manager"
      : "Transport Manager");

  return (
    <ManagementDashboardShell
      brand="Transport"
      roleLabel={roleLabel}
      userName={userName}
      navigation={navigation}
      homeHref="/transport"
    >
      {children}
    </ManagementDashboardShell>
  );
}
