import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext, requirePermission, PERMISSIONS } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  buildCustomRoleNavigation,
  formatWorkspaceRoleLabel,
} from "@/lib/workspace";
import {
  buildOrganizationNavigation,
  canAccessVerificationReportsNav,
  formatOrganizationRoleLabel,
} from "@/lib/navigation";
import { userHasAssignedVerificationReport } from "@/lib/evidence/verification-report-queries";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";

export default async function OrganizationLayout({
  children,
}: LayoutProps<"/organization">) {
  const session = await auth();

  // 1. Must be signed in
  if (!session?.user?.id) {
    redirect("/login");
  }

  // 2. Centralized RBAC authorization
  const currentContext = await getAuthorizationContext();
  if (!currentContext || currentContext.isSystemAdministrator || !currentContext.organizationId) {
    notFound();
  }

  const displayName =
    currentContext.userName || session.user.name?.trim() || "Administrator";

  // Custom-role and mixed-role users keep their unified permission-driven sidebar
  if (isCustomRoleDashboardUser(currentContext)) {
    const hasOrgAreaAccess =
      currentContext.hasPermission(PERMISSIONS.ORG_VIEW) ||
      currentContext.hasPermission(PERMISSIONS.ORG_UPDATE) ||
      currentContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE) ||
      currentContext.hasPermission(PERMISSIONS.ORG_ROLES_ASSIGN) ||
      currentContext.hasPermission(PERMISSIONS.ORG_USERS_MANAGE) ||
      currentContext.hasPermission(PERMISSIONS.ORG_DEPARTMENTS_MANAGE) ||
      currentContext.hasPermission(PERMISSIONS.REQUESTS_VIEW) ||
      currentContext.hasPermission(PERMISSIONS.ORG_ARCHIVE_VIEW) ||
      currentContext.hasPermission(PERMISSIONS.GPS_REPORTS_VIEW);

    if (!hasOrgAreaAccess) {
      notFound();
    }

    return (
      <ManagementDashboardShell
        brand="Workspace"
        roleLabel={formatWorkspaceRoleLabel(currentContext)}
        userName={displayName}
        navigation={buildCustomRoleNavigation(currentContext)}
        homeHref="/workspace"
        subtitle={currentContext.organizationName ?? "Custom Role Workspace"}
      >
        {children}
      </ManagementDashboardShell>
    );
  }

  let authContext;
  try {
    authContext = await requirePermission(PERMISSIONS.ORG_VIEW);
  } catch {
    notFound();
  }

  const hasVerificationReportRecipientDuties =
    authContext.organizationId &&
    !canAccessVerificationReportsNav(authContext)
      ? await userHasAssignedVerificationReport(
          authContext.organizationId,
          authContext.userId,
        )
      : false;

  const visibleNavigation = buildOrganizationNavigation(authContext, {
    hasVerificationReportRecipientDuties,
  });

  const roleLabel = formatOrganizationRoleLabel(authContext);

  return (
    <ManagementDashboardShell
      brand="Organization"
      roleLabel={roleLabel}
      userName={displayName}
      navigation={visibleNavigation}
      homeHref="/organization"
    >
      {children}
    </ManagementDashboardShell>
  );
}
