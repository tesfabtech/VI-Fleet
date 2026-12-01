import type { ReactNode } from "react";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";
import { requireDepartmentUserContext } from "@/lib/department-auth";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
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

  const canCreate = Boolean(
    authContext?.hasPermission(PERMISSIONS.REQUESTS_CREATE, {
      organizationId: ctx.organizationId,
      departmentId: ctx.departmentId,
    }),
  );

  const navigation = [
    { label: "Overview", href: "/department" },
    { label: "Transport Requests", href: "/department/requests" },
    ...(canCreate
      ? [{ label: "New Request", href: "/department/requests/new" }]
      : []),
    { label: "Approvals Inbox", href: "/approvals" },
    { label: "Recycle Bin", href: "/department/requests/recycle-bin" },
  ];

  const roleLabel = authContext?.assignments[0]?.roleName
    ? `${ctx.departmentName} • ${authContext.assignments[0].roleName}`
    : `${ctx.departmentName} • Department User`;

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
