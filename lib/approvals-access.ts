import type { DashboardNavItem } from "@/components/dashboard/dashboard-sidebar";
import { isCustomRoleDashboardUser, resolveUserDashboardPath } from "@/lib/dashboard";
import {
  buildOrganizationNavigation,
  buildTransportNavigation,
  canAccessApprovalsInbox,
  formatOrganizationRoleLabel,
  formatTransportRoleLabel,
} from "@/lib/navigation";
import { prisma } from "@/lib/prisma";
import type { AuthorizationContext } from "@/lib/rbac";
import { buildCustomRoleNavigation, formatWorkspaceRoleLabel } from "@/lib/workspace";

/**
 * Returns true if the user holds an active role configured as a stage approver
 * on a non-deleted ACTIVE workflow's PUBLISHED version.
 */
export async function hasActiveWorkflowApproverDuties(
  authContext: AuthorizationContext | null,
): Promise<boolean> {
  if (
    !authContext ||
    authContext.isSystemAdministrator ||
    !authContext.organizationId
  ) {
    return false;
  }

  const activeRoleIds = authContext.assignments.map((a) => a.roleId);
  if (activeRoleIds.length === 0) return false;

  const [approverCount, finalResponsibleCount] = await Promise.all([
    prisma.approvalStageApprover.count({
      where: {
        organizationId: authContext.organizationId,
        approverType: "ROLE",
        roleId: { in: activeRoleIds },
        stage: {
          deletedAt: null,
          version: {
            status: "PUBLISHED",
            workflow: {
              deletedAt: null,
              status: "ACTIVE",
            },
          },
        },
      },
    }),
    prisma.approvalWorkflowVersion.count({
      where: {
        organizationId: authContext.organizationId,
        status: "PUBLISHED",
        finalResponsibleRoleId: { in: activeRoleIds },
        workflow: {
          deletedAt: null,
          status: "ACTIVE",
          category: { in: ["FUEL_REQUEST", "MAINTENANCE_REQUEST"] },
        },
      },
    }),
  ]);

  return approverCount > 0 || finalResponsibleCount > 0;
}

/**
 * Authoritative DB-backed check for whether a user may access `/approvals`,
 * `/approvals/[id]`, or invoke workflow approval Server Actions.
 */
export async function checkUserApprovalsAccess(
  authContext: AuthorizationContext | null,
): Promise<boolean> {
  if (
    !authContext ||
    authContext.isSystemAdministrator ||
    !authContext.organizationId
  ) {
    return false;
  }

  if (canAccessApprovalsInbox(authContext)) {
    return true;
  }

  if (!isCustomRoleDashboardUser(authContext)) {
    return false;
  }

  const hasDuties = await hasActiveWorkflowApproverDuties(authContext);
  return canAccessApprovalsInbox(authContext, { hasApproverDuties: hasDuties });
}

export type ApprovalsShellConfig = {
  brand: string;
  roleLabel: string;
  homeHref: string;
  navigation: DashboardNavItem[];
  subtitle?: string;
};

/**
 * Resolves the user's normal dashboard shell for `/approvals` routes so the
 * Approvals Inbox renders inside the caller's standard navigation sidebar
 * without nested or synthetic "Back to Dashboard" shells.
 */
export async function resolveApprovalsShellConfig(
  authContext: AuthorizationContext,
): Promise<ApprovalsShellConfig | null> {
  const allowed = await checkUserApprovalsAccess(authContext);
  if (!allowed) return null;

  if (isCustomRoleDashboardUser(authContext)) {
    return {
      brand: "Workspace",
      roleLabel: formatWorkspaceRoleLabel(authContext),
      homeHref: "/workspace",
      subtitle: authContext.organizationName ?? "Custom Role Workspace",
      navigation: buildCustomRoleNavigation(authContext, {
        hasApproverDuties: true,
      }),
    };
  }

  const dashboardPath = resolveUserDashboardPath(authContext);
  if (dashboardPath === "/organization") {
    return {
      brand: "Organization",
      roleLabel: formatOrganizationRoleLabel(authContext),
      homeHref: "/organization",
      navigation: buildOrganizationNavigation(authContext, {
        hasApproverDuties: true,
      }),
    };
  }

  if (dashboardPath === "/transport") {
    return {
      brand: "Transport",
      roleLabel: formatTransportRoleLabel(authContext),
      homeHref: "/transport",
      navigation: buildTransportNavigation(authContext, {
        hasApproverDuties: true,
      }),
    };
  }

  return null;
}
