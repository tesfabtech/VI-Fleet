import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { resolveUserDashboardPath } from "@/lib/dashboard";
import { resolveApprovalsShellConfig } from "@/lib/approvals-access";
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
  if (!authContext) {
    notFound();
  }

  if (authContext.isSystemAdministrator) {
    redirect("/admin");
  }

  if (!authContext.organizationId) {
    notFound();
  }

  const shell = await resolveApprovalsShellConfig(authContext);
  if (!shell) {
    redirect(resolveUserDashboardPath(authContext));
  }

  const userName = authContext.userName || session.user.name?.trim() || "User";

  return (
    <ManagementDashboardShell
      brand={shell.brand}
      roleLabel={shell.roleLabel}
      userName={userName}
      navigation={shell.navigation}
      homeHref={shell.homeHref}
      subtitle={shell.subtitle}
    >
      {children}
    </ManagementDashboardShell>
  );
}
