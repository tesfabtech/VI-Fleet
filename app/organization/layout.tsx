import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext, requirePermission, PERMISSIONS } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  buildCustomRoleNavigation,
  formatWorkspaceRoleLabel,
} from "@/lib/workspace";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";

const navigation = [
  { label: "Overview", href: "/organization" },
  { label: "Transport Requests", href: "/organization/requests" },
  { label: "Departments", href: "/organization/departments" },
  { label: "Department Users", href: "/organization/department-users" },
  {
    label: "Registration Links",
    href: "/organization/department-users/registration-links",
  },
  { label: "Transport Managers", href: "/organization/transport-managers" },
  { label: "Roles & Permissions", href: "/organization/roles" },
  { label: "Role Assignments", href: "/organization/assignments" },
  { label: "Approval Workflows", href: "/organization/workflows" },
  { label: "Approvals Inbox", href: "/approvals" },
  { label: "Archive", href: "/organization/archive" },
  { label: "Fleet" },
  { label: "Reports" },
  { label: "Settings", href: "/organization/settings" },
];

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
      currentContext.hasPermission(PERMISSIONS.ORG_ARCHIVE_VIEW);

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

  const canViewRequests = authContext.hasPermission(PERMISSIONS.REQUESTS_VIEW);
  const canManageDepartments = authContext.hasPermission(
    PERMISSIONS.ORG_DEPARTMENTS_MANAGE,
  );
  const canManageUsers = authContext.hasPermission(
    PERMISSIONS.ORG_USERS_MANAGE,
  );
  const canManageRoles = authContext.hasPermission(
    PERMISSIONS.ORG_ROLES_MANAGE,
  );
  const canAssignRoles = authContext.hasPermission(
    PERMISSIONS.ORG_ROLES_ASSIGN,
  );
  const canManageWorkflows = authContext.hasPermission(
    PERMISSIONS.ORG_ROLES_MANAGE,
  );
  const canViewArchive = authContext.hasPermission(
    PERMISSIONS.ORG_ARCHIVE_VIEW,
  );
  const canManageSettings = authContext.hasPermission(PERMISSIONS.ORG_UPDATE);

  const visibleNavigation = navigation.filter((item) => {
    if (item.href === "/organization/requests") {
      return canViewRequests;
    }
    if (item.href === "/organization/departments") {
      return canManageDepartments;
    }
    if (
      item.href === "/organization/department-users" ||
      item.href === "/organization/department-users/registration-links" ||
      item.href === "/organization/transport-managers"
    ) {
      return canManageUsers;
    }
    if (item.href === "/organization/roles") {
      return canManageRoles;
    }
    if (item.href === "/organization/assignments") {
      return canAssignRoles;
    }
    if (item.href === "/organization/workflows") {
      return canManageWorkflows;
    }
    if (item.href === "/organization/archive") {
      return canViewArchive;
    }
    if (item.href === "/organization/settings") {
      return canManageSettings;
    }
    return true;
  });

  const roleLabel =
    authContext.assignments[0]?.roleName ||
    (authContext.legacyRole === "VICE_ORGANIZATION_ADMINISTRATOR"
      ? "Vice Organization Administrator"
      : "Organization Administrator");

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
