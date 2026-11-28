import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { requirePermission, PERMISSIONS } from "@/lib/rbac";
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
  let authContext;
  try {
    authContext = await requirePermission(PERMISSIONS.ORG_VIEW);
  } catch {
    notFound();
  }

  const displayName =
    authContext.userName || session.user.name?.trim() || "Administrator";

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
