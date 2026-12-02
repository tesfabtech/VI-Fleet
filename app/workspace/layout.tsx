import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext } from "@/lib/rbac";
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

  const activeRoleIds = authContext.assignments.map((a) => a.roleId);
  const approverAssignmentsCount =
    authContext.effectivePermissions.size > 0 || activeRoleIds.length > 0
      ? await prisma.approvalStageApprover.count({
          where: {
            organizationId: authContext.organizationId,
            OR: [
              { approverType: "USER", userId: authContext.userId },
              ...(activeRoleIds.length > 0
                ? [{ approverType: "ROLE" as const, roleId: { in: activeRoleIds } }]
                : []),
            ],
          },
        })
      : 0;

  const navigation = buildCustomRoleNavigation(authContext, {
    hasApproverDuties: approverAssignmentsCount > 0,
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
