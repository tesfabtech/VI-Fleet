import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext } from "@/lib/rbac";
import { isCustomRoleDashboardUser, resolveUserDashboardPath } from "@/lib/dashboard";
import {
  buildCustomRoleNavigation,
  formatWorkspaceRoleLabel,
} from "@/lib/workspace";
import ManagementDashboardShell from "@/components/dashboard/management-dashboard-shell";

export default async function ApprovalsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const authContext = await getAuthorizationContext();
  if (!authContext || !authContext.organizationId) {
    notFound();
  }

  const userName = authContext.userName || "User";

  if (isCustomRoleDashboardUser(authContext)) {
    return (
      <ManagementDashboardShell
        brand="Workspace"
        roleLabel={formatWorkspaceRoleLabel(authContext)}
        userName={userName}
        navigation={buildCustomRoleNavigation(authContext, {
          hasApproverDuties: true,
        })}
        homeHref="/workspace"
        subtitle={authContext.organizationName ?? "Custom Role Workspace"}
      >
        {children}
      </ManagementDashboardShell>
    );
  }

  const user = await prisma.user.findFirst({
    where: {
      id: authContext.userId,
      status: "ACTIVE",
      deletedAt: null,
      organization: { deletedAt: null, status: "ACTIVE" },
    },
    select: {
      department: { select: { name: true } },
    },
  });

  const homeHref = resolveUserDashboardPath(authContext);

  let brand = "Approvals";
  let roleLabel = authContext.assignments[0]?.roleName || "Approver";

  if (
    authContext.legacyRole === "ORGANIZATION_ADMINISTRATOR" ||
    authContext.legacyRole === "VICE_ORGANIZATION_ADMINISTRATOR"
  ) {
    brand = "Organization";
    if (!authContext.assignments[0]?.roleName) {
      roleLabel = "Organization Administrator";
    }
  } else if (authContext.legacyRole === "DEPARTMENT_USER") {
    brand = "Department";
    if (!authContext.assignments[0]?.roleName) {
      roleLabel = `${user?.department?.name ?? "Department"} • Approver`;
    }
  } else if (
    authContext.legacyRole === "TRANSPORT_MANAGER" ||
    authContext.legacyRole === "VICE_TRANSPORT_MANAGER"
  ) {
    brand = "Transport";
    if (!authContext.assignments[0]?.roleName) {
      roleLabel = "Transport Manager";
    }
  }

  const navigation = [
    { label: "Approvals Inbox", href: "/approvals" },
    { label: "Back to Dashboard", href: homeHref },
  ];

  return (
    <ManagementDashboardShell
      brand={brand}
      roleLabel={roleLabel}
      userName={userName}
      navigation={navigation}
      homeHref="/approvals"
    >
      {children}
    </ManagementDashboardShell>
  );
}
