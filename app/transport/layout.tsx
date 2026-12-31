import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  getAuthorizationContext,
  hasGpsReportsAuthority,
  hasOperationalGpsAuthority,
  PERMISSIONS,
} from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  buildCustomRoleNavigation,
  formatWorkspaceRoleLabel,
} from "@/lib/workspace";
import {
  buildTransportNavigation,
  formatTransportRoleLabel,
} from "@/lib/navigation";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";
import "./transport-sidebar.css";
import "./transport-profile-dropdown.css";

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
    authContext.hasPermission(PERMISSIONS.FUEL_MANAGE) ||
    hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_VIEW) ||
    hasGpsReportsAuthority(authContext);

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

  const navigation = buildTransportNavigation(authContext);

  const roleLabel = formatTransportRoleLabel(authContext);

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
