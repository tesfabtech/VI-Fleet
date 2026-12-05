import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { hasActiveWorkflowApproverDuties } from "@/lib/approvals-access";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  buildCustomRoleNavigation,
  formatWorkspaceRoleLabel,
} from "@/lib/workspace";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const authContext = await getAuthorizationContext();
  if (!authContext) {
    notFound();
  }

  if (authContext.isSystemAdministrator) {
    redirect("/admin");
  }

  if (!authContext.organizationId || !isCustomRoleDashboardUser(authContext)) {
    notFound();
  }

  const hasApproverDuties = await hasActiveWorkflowApproverDuties(authContext);

  const navigation = buildCustomRoleNavigation(authContext, {
    hasApproverDuties,
  });

  return (
    <ManagementDashboardShell
      brand="Workspace"
      roleLabel={formatWorkspaceRoleLabel(authContext)}
      userName={authContext.userName || session.user.name?.trim() || "User"}
      navigation={navigation}
      homeHref="/workspace"
      subtitle={authContext.organizationName ?? "Custom Role Workspace"}
    >
      {children}
    </ManagementDashboardShell>
  );
}
