import type { ReactNode } from "react";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";
import { requireDepartmentUserContext } from "@/lib/department-auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  buildDepartmentNavigation,
  formatDepartmentRoleLabel,
} from "@/lib/navigation";
import {
  buildCustomRoleNavigation,
  formatWorkspaceRoleLabel,
} from "@/lib/workspace";

export default async function DepartmentLayout({
  children,
}: {
  children: ReactNode;
}) {
  const ctx = await requireDepartmentUserContext();
  const authContext = await getAuthorizationContext();

  if (authContext && isCustomRoleDashboardUser(authContext)) {
    return (
      <ManagementDashboardShell
        brand="Workspace"
        roleLabel={formatWorkspaceRoleLabel(authContext)}
        userName={ctx.userName}
        navigation={buildCustomRoleNavigation(authContext)}
        homeHref="/workspace"
        subtitle={ctx.organizationName}
      >
        {children}
      </ManagementDashboardShell>
    );
  }

  const navigation = buildDepartmentNavigation();

  const roleLabel = formatDepartmentRoleLabel(authContext ?? null, ctx.departmentName);

  return (
    <ManagementDashboardShell
      brand="Department"
      roleLabel={roleLabel}
      userName={ctx.userName}
      navigation={navigation}
      homeHref="/department"
    >
      {children}
    </ManagementDashboardShell>
  );
}
