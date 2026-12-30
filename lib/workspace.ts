import "server-only";

import { prisma } from "@/lib/prisma";
import {
  hasGpsReportsAuthority,
  hasOperationalGpsAuthority,
  PERMISSIONS,
  type AuthorizationContext,
} from "@/lib/rbac";
import { evaluateApproverEligibility } from "@/lib/workflow";
import { canAccessApprovalsInbox } from "@/lib/navigation";
import type { DashboardNavItem } from "@/components/dashboard/dashboard-sidebar";

export interface WorkspaceRequestSummary {
  totalInScope: number;
  pendingCount: number;
  approvedAwaitingDispatchCount: number;
  departmentScope: "ALL" | string[];
  recentRequests: Array<{
    id: string;
    purpose: string;
    origin: string;
    destination: string;
    status: string;
    requestedStart: Date;
    departmentName: string;
  }>;
  canReview: boolean;
  canCreate: boolean;
}

export interface WorkspaceTripSummary {
  scheduledCount: number;
  inProgressCount: number;
  completedCount: number;
  departmentScope: "ALL" | string[];
  canDispatch: boolean;
}

export interface WorkspaceVehicleSummary {
  totalVehicles: number;
  activeVehicles: number;
  availableVehicles: number;
  maintenanceVehicles: number;
  restrictedByDepartmentScope: boolean;
}

export interface WorkspaceDriverSummary {
  totalDrivers: number;
  activeDrivers: number;
  restrictedByDepartmentScope: boolean;
}

export interface WorkspaceMaintenanceSummary {
  totalRecords: number;
  scheduledRecords: number;
  activeSchedules: number;
  restrictedByDepartmentScope: boolean;
}

export interface WorkspaceAdminSummary {
  canManageDepartments: boolean;
  activeDepartmentsCount: number;
  canManageUsers: boolean;
  totalOrganizationUsersCount: number;
  pendingInvitationsCount: number;
  canManageRoles: boolean;
  customRolesCount: number;
  canAssignRoles: boolean;
  activeRoleAssignmentsCount: number;
  canUpdateSettings: boolean;
}

export interface WorkspaceApprovalSummary {
  pendingApprovalsCount: number;
}

export interface CustomWorkspaceData {
  organizationName: string;
  roleLabel: string;
  hasAnyModuleAccess: boolean;
  effectivePermissionCount: number;
  activeAssignments: Array<{
    id: string;
    roleName: string;
    scopeLabel: string;
    permissionCount: number;
  }>;
  navigation: DashboardNavItem[];
  requestsSummary: WorkspaceRequestSummary | null;
  tripsSummary: WorkspaceTripSummary | null;
  vehiclesSummary: WorkspaceVehicleSummary | null;
  driversSummary: WorkspaceDriverSummary | null;
  maintenanceSummary: WorkspaceMaintenanceSummary | null;
  adminSummary: WorkspaceAdminSummary | null;
  approvalsSummary: WorkspaceApprovalSummary | null;
  canExecuteDriverTrips: boolean;
}

function getCombinedDepartmentScope(
  authContext: AuthorizationContext,
  permissionCodes: string[],
): "ALL" | string[] {
  const deptIds = new Set<string>();
  for (const code of permissionCodes) {
    const scope = authContext.getAuthorizedDepartmentIds(code);
    if (scope === "ALL") {
      return "ALL";
    }
    for (const id of scope) {
      deptIds.add(id);
    }
  }
  return Array.from(deptIds);
}

export function formatWorkspaceRoleLabel(
  authContext: AuthorizationContext,
): string {
  if (authContext.assignments.length === 0) {
    return "No Active Roles";
  }
  const uniqueNames = Array.from(
    new Set(authContext.assignments.map((a) => a.roleName)),
  );
  if (uniqueNames.length === 1) {
    return uniqueNames[0];
  }
  return `${uniqueNames[0]} +${uniqueNames.length - 1}`;
}

/**
 * Builds the unified permission-driven sidebar navigation for custom-role and
 * mixed-role organization users. Never uses hardcoded role names or templates.
 */
export function buildCustomRoleNavigation(
  authContext: AuthorizationContext,
  options?: {
    pendingApprovalsCount?: number;
    hasApproverDuties?: boolean;
    hasVerificationReportRecipientDuties?: boolean;
  },
): DashboardNavItem[] {
  const items: DashboardNavItem[] = [
    { label: "Overview", href: "/workspace", group: "Workspace" },
  ];

  const canViewRequests = authContext.hasPermission(PERMISSIONS.REQUESTS_VIEW);
  const canCreateRequests = authContext.hasPermission(PERMISSIONS.REQUESTS_CREATE);
  const canCancelRequests = authContext.hasPermission(PERMISSIONS.REQUESTS_CANCEL);
  const hasApprovalsAccess = canAccessApprovalsInbox(authContext, {
    hasApproverDuties:
      Boolean(options?.hasApproverDuties) ||
      (options?.pendingApprovalsCount ?? 0) > 0,
  });

  if (canViewRequests) {
    items.push({
      label: "Request Reviews",
      href: "/organization/requests",
      group: "Requests & Approvals",
    });
  }

  if (canViewRequests && (canCreateRequests || canCancelRequests)) {
    items.push({
      label: "Department Requests",
      href: "/department/requests",
      group: "Requests & Approvals",
    });
  }

  if (hasApprovalsAccess) {
    items.push({
      label: "Approvals Inbox",
      href: "/approvals",
      group: "Requests & Approvals",
    });
  }

  const canViewTrips =
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_CANCEL);
  const canViewVehicles = authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW);
  const canViewDrivers = authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW);
  const canViewMaintenance = authContext.hasPermission(
    PERMISSIONS.MAINTENANCE_VIEW,
  );
  const canExecuteTrips = authContext.hasPermission(PERMISSIONS.TRIPS_EXECUTE);
  const canViewLiveTracking = hasOperationalGpsAuthority(
    authContext,
    PERMISSIONS.GPS_VIEW,
  );
  const canViewGpsReports = hasGpsReportsAuthority(authContext);

  if (canViewLiveTracking) {
    items.push(
      {
        label: "Live Tracking",
        href: "/transport/tracking",
        group: "Fleet & Operations",
      },
      {
        label: "Geofencing",
        href: "/transport/geofencing",
        group: "Fleet & Operations",
      },
    );
  }
  if (canViewTrips) {
    items.push({
      label: "Trips & Dispatch",
      href: "/transport/trips",
      group: "Fleet & Operations",
    });
  }

  if (canViewVehicles) {
    items.push({
      label: "Vehicles",
      href: "/transport/vehicles",
      group: "Fleet & Operations",
    });
  }

  if (canViewDrivers) {
    items.push({
      label: "Drivers",
      href: "/transport/drivers",
      group: "Fleet & Operations",
    });
  }

  if (canViewMaintenance) {
    items.push({
      label: "Maintenance",
      href: "/transport/maintenance",
      group: "Fleet & Operations",
    });
  }
  if (canViewGpsReports) {
    items.push(
      {
        label: "Trip History",
        href: "/transport/trip-history",
        group: "Fleet & Operations",
      },
      {
        label: "Tracking Reports",
        href: "/organization/reports",
        group: "Fleet & Operations",
      },
    );
  }

  if (options?.hasVerificationReportRecipientDuties) {
    items.push({
      label: "Verification Reports",
      href: "/transport/verification-reports",
      group: "Fleet & Operations",
    });
  }

  if (canExecuteTrips) {
    items.push({
      label: "Driver Trips",
      href: "/driver",
      group: "Fleet & Operations",
    });
  }

  const orgCtx = authContext.organizationId
    ? { organizationId: authContext.organizationId }
    : undefined;
  const canManageDepartments = authContext.hasPermission(
    PERMISSIONS.ORG_DEPARTMENTS_MANAGE,
  );
  const canManageUsers = authContext.hasPermission(
    PERMISSIONS.ORG_USERS_MANAGE,
    orgCtx,
  );
  const canManageRoles = authContext.hasPermission(
    PERMISSIONS.ORG_ROLES_MANAGE,
    orgCtx,
  );
  const canAssignRoles = authContext.hasPermission(
    PERMISSIONS.ORG_ROLES_ASSIGN,
    orgCtx,
  );
  const canUpdateOrg = authContext.hasPermission(
    PERMISSIONS.ORG_UPDATE,
    orgCtx,
  );

  if (canManageDepartments) {
    items.push({
      label: "Departments",
      href: "/organization/departments",
      group: "Organization Management",
    });
  }

  if (canManageUsers) {
    items.push({
      label: "Department Users",
      href: "/organization/department-users",
      group: "Organization Management",
    });
    items.push({
      label: "Transport Managers",
      href: "/organization/transport-managers",
      group: "Organization Management",
    });
  }

  if (canManageRoles) {
    items.push({
      label: "Roles & Permissions",
      href: "/organization/roles",
      group: "Organization Management",
    });
    items.push({
      label: "Approval Workflows",
      href: "/organization/workflows",
      group: "Organization Management",
    });
  }

  const canViewArchive = authContext.hasPermission(
    PERMISSIONS.ORG_ARCHIVE_VIEW,
    orgCtx,
  );

  if (canAssignRoles) {
    items.push({
      label: "User Access Management",
      href: "/organization/assignments",
      group: "Organization Management",
    });
  }

  if (canViewArchive) {
    items.push({
      label: "Archive",
      href: "/organization/archive",
      group: "Organization Management",
    });
  }

  if (canUpdateOrg) {
    items.push({
      label: "Settings",
      href: "/organization/settings",
      group: "Organization Management",
    });
  }

  return items;
}

/**
 * Loads permission-driven and scope-isolated summary widgets for the unified
 * custom-role workspace.
 */
export async function loadCustomWorkspaceData(
  authContext: AuthorizationContext,
): Promise<CustomWorkspaceData> {
  const organizationId = authContext.organizationId!;
  const organizationName = authContext.organizationName ?? "Organization";

  // Load department names for any department-scoped assignments
  const deptIdsInAssignments = Array.from(
    new Set(
      authContext.assignments
        .map((a) => (a.scope.type === "DEPARTMENT" ? a.scope.departmentId : null))
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const deptNamesMap = new Map<string, string>();
  if (deptIdsInAssignments.length > 0) {
    const depts = await prisma.department.findMany({
      where: {
        organizationId,
        id: { in: deptIdsInAssignments },
      },
      select: { id: true, name: true },
    });
    for (const d of depts) {
      deptNamesMap.set(d.id, d.name);
    }
  }

  const activeAssignments = authContext.assignments.map((a) => ({
    id: a.id,
    roleName: a.roleName,
    scopeLabel:
      a.scope.type === "ORGANIZATION"
        ? "Organization-wide"
        : `Dept: ${deptNamesMap.get(a.scope.departmentId) ?? "Scoped"}`,
    permissionCount: a.permissions.size,
  }));

  // 1. Requests summary
  const canViewRequests = authContext.hasPermission(PERMISSIONS.REQUESTS_VIEW);
  const canCreateRequests = authContext.hasPermission(PERMISSIONS.REQUESTS_CREATE);
  const canApproveOrRejectRequests =
    authContext.hasPermission(PERMISSIONS.REQUESTS_APPROVE) ||
    authContext.hasPermission(PERMISSIONS.REQUESTS_REJECT);

  let requestsSummary: WorkspaceRequestSummary | null = null;
  if (canViewRequests || canCreateRequests || canApproveOrRejectRequests) {
    const reqScope = getCombinedDepartmentScope(authContext, [
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.REQUESTS_CREATE,
      PERMISSIONS.REQUESTS_APPROVE,
      PERMISSIONS.REQUESTS_REJECT,
    ]);

    if (reqScope === "ALL" || reqScope.length > 0) {
      const reqWhere = {
        organizationId,
        deletedAt: null,
        ...(Array.isArray(reqScope) ? { departmentId: { in: reqScope } } : {}),
      };

      const [
        totalInScope,
        pendingCount,
        approvedAwaitingDispatchCount,
        recentRequests,
      ] = await Promise.all([
        prisma.transportationRequest.count({ where: reqWhere }),
        prisma.transportationRequest.count({
          where: { ...reqWhere, status: "PENDING" },
        }),
        prisma.transportationRequest.count({
          where: { ...reqWhere, status: "APPROVED", trip: { is: null } },
        }),
        prisma.transportationRequest.findMany({
          where: reqWhere,
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            purpose: true,
            origin: true,
            destination: true,
            status: true,
            requestedStart: true,
            department: { select: { name: true } },
          },
        }),
      ]);

      requestsSummary = {
        totalInScope,
        pendingCount,
        approvedAwaitingDispatchCount,
        departmentScope: reqScope,
        recentRequests: recentRequests.map((r) => ({
          id: r.id,
          purpose: r.purpose,
          origin: r.origin,
          destination: r.destination,
          status: r.status,
          requestedStart: r.requestedStart,
          departmentName: r.department.name,
        })),
        canReview: canViewRequests,
        canCreate: canCreateRequests,
      };
    }
  }

  // 2. Trips summary (department-scoped via transportationRequest.departmentId)
  const canViewTrips =
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH);
  let tripsSummary: WorkspaceTripSummary | null = null;
  if (canViewTrips) {
    const tripScope = getCombinedDepartmentScope(authContext, [
      PERMISSIONS.TRIPS_VIEW,
      PERMISSIONS.TRIPS_DISPATCH,
    ]);

    if (tripScope === "ALL" || tripScope.length > 0) {
      const tripWhere = {
        organizationId,
        deletedAt: null,
        ...(Array.isArray(tripScope)
          ? { transportationRequest: { departmentId: { in: tripScope } } }
          : {}),
      };

      const [scheduledCount, inProgressCount, completedCount] =
        await Promise.all([
          prisma.trip.count({ where: { ...tripWhere, status: "SCHEDULED" } }),
          prisma.trip.count({ where: { ...tripWhere, status: "IN_PROGRESS" } }),
          prisma.trip.count({ where: { ...tripWhere, status: "COMPLETED" } }),
        ]);

      tripsSummary = {
        scheduledCount,
        inProgressCount,
        completedCount,
        departmentScope: tripScope,
        canDispatch: authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH),
      };
    }
  }

  // 3. Vehicles summary (organization pool; requires organization-wide scope to expose fleet pool)
  let vehiclesSummary: WorkspaceVehicleSummary | null = null;
  if (authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW)) {
    const scope = authContext.getAuthorizedDepartmentIds(
      PERMISSIONS.VEHICLES_VIEW,
    );
    if (scope === "ALL") {
      const [totalVehicles, activeVehicles, availableVehicles, maintenanceVehicles] =
        await Promise.all([
          prisma.vehicle.count({ where: { organizationId, deletedAt: null } }),
          prisma.vehicle.count({
            where: { organizationId, status: "ACTIVE", deletedAt: null },
          }),
          prisma.vehicle.count({
            where: {
              organizationId,
              status: "ACTIVE",
              availability: "AVAILABLE",
              deletedAt: null,
            },
          }),
          prisma.vehicle.count({
            where: { organizationId, status: "MAINTENANCE", deletedAt: null },
          }),
        ]);
      vehiclesSummary = {
        totalVehicles,
        activeVehicles,
        availableVehicles,
        maintenanceVehicles,
        restrictedByDepartmentScope: false,
      };
    } else {
      vehiclesSummary = {
        totalVehicles: 0,
        activeVehicles: 0,
        availableVehicles: 0,
        maintenanceVehicles: 0,
        restrictedByDepartmentScope: true,
      };
    }
  }

  // 4. Drivers summary
  let driversSummary: WorkspaceDriverSummary | null = null;
  if (authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW)) {
    const scope = authContext.getAuthorizedDepartmentIds(
      PERMISSIONS.DRIVERS_VIEW,
    );
    if (scope === "ALL") {
      const [totalDrivers, activeDrivers] = await Promise.all([
        prisma.driver.count({ where: { organizationId, deletedAt: null } }),
        prisma.driver.count({
          where: { organizationId, status: "ACTIVE", deletedAt: null },
        }),
      ]);
      driversSummary = {
        totalDrivers,
        activeDrivers,
        restrictedByDepartmentScope: false,
      };
    } else {
      driversSummary = {
        totalDrivers: 0,
        activeDrivers: 0,
        restrictedByDepartmentScope: true,
      };
    }
  }

  // 5. Maintenance summary
  let maintenanceSummary: WorkspaceMaintenanceSummary | null = null;
  if (authContext.hasPermission(PERMISSIONS.MAINTENANCE_VIEW)) {
    const scope = authContext.getAuthorizedDepartmentIds(
      PERMISSIONS.MAINTENANCE_VIEW,
    );
    if (scope === "ALL") {
      const [totalRecords, scheduledRecords, activeSchedules] =
        await Promise.all([
          prisma.maintenanceRecord.count({
            where: { organizationId, deletedAt: null },
          }),
          prisma.maintenanceRecord.count({
            where: { organizationId, status: "SCHEDULED", deletedAt: null },
          }),
          prisma.maintenanceSchedule.count({
            where: { organizationId, status: "SCHEDULED", deletedAt: null },
          }),
        ]);
      maintenanceSummary = {
        totalRecords,
        scheduledRecords,
        activeSchedules,
        restrictedByDepartmentScope: false,
      };
    } else {
      maintenanceSummary = {
        totalRecords: 0,
        scheduledRecords: 0,
        activeSchedules: 0,
        restrictedByDepartmentScope: true,
      };
    }
  }

  // 6. Organization Admin summary (requires organization-wide scope for org-level counts)
  const canManageDepartments = authContext.hasPermission(
    PERMISSIONS.ORG_DEPARTMENTS_MANAGE,
  );
  const canManageUsers = authContext.hasPermission(PERMISSIONS.ORG_USERS_MANAGE, {
    organizationId,
  });
  const canManageRoles = authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
    organizationId,
  });
  const canAssignRoles = authContext.hasPermission(PERMISSIONS.ORG_ROLES_ASSIGN, {
    organizationId,
  });
  const canUpdateSettings = authContext.hasPermission(PERMISSIONS.ORG_UPDATE, {
    organizationId,
  });

  let adminSummary: WorkspaceAdminSummary | null = null;
  if (
    canManageDepartments ||
    canManageUsers ||
    canManageRoles ||
    canAssignRoles ||
    canUpdateSettings
  ) {
    const deptScope = authContext.getAuthorizedDepartmentIds(
      PERMISSIONS.ORG_DEPARTMENTS_MANAGE,
    );
    const [
      activeDepartmentsCount,
      totalOrganizationUsersCount,
      pendingInvitationsCount,
      customRolesCount,
      activeRoleAssignmentsCount,
    ] = await Promise.all([
      canManageDepartments
        ? prisma.department.count({
            where: {
              organizationId,
              status: "ACTIVE",
              deletedAt: null,
              ...(Array.isArray(deptScope) ? { id: { in: deptScope } } : {}),
            },
          })
        : Promise.resolve(0),
      canManageUsers
        ? prisma.user.count({
            where: {
              organizationId,
              deletedAt: null,
              role: { not: "SYSTEM_ADMINISTRATOR" },
            },
          })
        : Promise.resolve(0),
      canManageUsers
        ? prisma.user.count({
            where: {
              organizationId,
              deletedAt: null,
              status: "INACTIVE",
              passwordHash: null,
              role: { not: "SYSTEM_ADMINISTRATOR" },
            },
          })
        : Promise.resolve(0),
      canManageRoles
        ? prisma.organizationRole.count({
            where: {
              organizationId,
              roleType: "CUSTOM",
              deletedAt: null,
            },
          })
        : Promise.resolve(0),
      canAssignRoles
        ? prisma.userRoleAssignment.count({
            where: {
              organizationId,
              status: "ACTIVE",
            },
          })
        : Promise.resolve(0),
    ]);

    adminSummary = {
      canManageDepartments,
      activeDepartmentsCount,
      canManageUsers,
      totalOrganizationUsersCount,
      pendingInvitationsCount,
      canManageRoles,
      customRolesCount,
      canAssignRoles,
      activeRoleAssignmentsCount,
      canUpdateSettings,
    };
  }

  // 7. Approvals Inbox count (only when user holds approval permissions or has active stage eligibility)
  let approvalsSummary: WorkspaceApprovalSummary | null = null;
  let pendingApprovalsCount = 0;
  let hasApproverDuties = false;

  if (authContext.effectivePermissions.size > 0 || authContext.assignments.length > 0) {
    const inProgressInstances = await prisma.approvalWorkflowInstance.findMany({
      where: {
        organizationId,
        status: "IN_PROGRESS",
        requesterId: { not: authContext.userId },
      },
      select: {
        id: true,
        requesterId: true,
        departmentId: true,
        stageInstances: {
          where: { status: "IN_PROGRESS" },
          select: {
            stageId: true,
            decisions: {
              select: { approverId: true },
            },
          },
        },
      },
    });

    for (const inst of inProgressInstances) {
      const activeStage = inst.stageInstances[0];
      if (!activeStage) continue;
      if (activeStage.decisions.some((d) => d.approverId === authContext.userId)) {
        continue;
      }
      const eligibility = await evaluateApproverEligibility({
        organizationId,
        stageId: activeStage.stageId,
        userId: authContext.userId,
        requesterId: inst.requesterId,
        departmentId: inst.departmentId,
      });
      if (eligibility.eligible) {
        pendingApprovalsCount++;
        hasApproverDuties = true;
      }
    }

    if (
      canAccessApprovalsInbox(authContext, { hasApproverDuties })
    ) {
      approvalsSummary = { pendingApprovalsCount };
    }
  }

  const navigation = buildCustomRoleNavigation(authContext, {
    pendingApprovalsCount,
    hasApproverDuties,
  });

  const hasAnyModuleAccess =
    authContext.effectivePermissions.size > 0 &&
    (navigation.length > 1 || authContext.hasPermission(PERMISSIONS.ORG_VIEW));

  return {
    organizationName,
    roleLabel: formatWorkspaceRoleLabel(authContext),
    hasAnyModuleAccess,
    effectivePermissionCount: authContext.effectivePermissions.size,
    activeAssignments,
    navigation,
    requestsSummary,
    tripsSummary,
    vehiclesSummary,
    driversSummary,
    maintenanceSummary,
    adminSummary,
    approvalsSummary,
    canExecuteDriverTrips: authContext.hasPermission(PERMISSIONS.TRIPS_EXECUTE),
  };
}
