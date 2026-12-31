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
  canAccessVerificationReportsNav,
  formatTransportRoleLabel,
} from "@/lib/navigation";
import { userHasAssignedVerificationReport } from "@/lib/evidence/verification-report-queries";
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

  const needsRecipientLookup =
    Boolean(authContext.organizationId) &&
    (!hasTransportAccess || !canAccessVerificationReportsNav(authContext));
  const hasVerificationReportRecipientDuties =
    needsRecipientLookup && authContext.organizationId
      ? await userHasAssignedVerificationReport(
          authContext.organizationId,
          authContext.userId,
        )
      : false;

  if (!hasTransportAccess && !hasVerificationReportRecipientDuties) {
    notFound();
  }

  const userName = authContext.userName || session.user.name?.trim() || "User";

  if (isCustomRoleDashboardUser(authContext)) {
    return (
      <ManagementDashboardShell
        brand="Workspace"
        roleLabel={formatWorkspaceRoleLabel(authContext)}
        userName={userName}
        navigation={buildCustomRoleNavigation(authContext, {
          hasVerificationReportRecipientDuties,
        })}
        homeHref="/workspace"
        subtitle={authContext.organizationName ?? "Custom Role Workspace"}
      >
        {children}
      </ManagementDashboardShell>
    );
  }

  const navigation = buildTransportNavigation(authContext, {
    hasVerificationReportRecipientDuties,
  });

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
