import type { DashboardNavItem } from "@/components/dashboard/dashboard-sidebar";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  BUILT_IN_ROLES,
  hasGpsReportsAuthority,
  hasOperationalGpsAuthority,
  PERMISSIONS,
  type AuthorizationContext,
} from "@/lib/rbac";

/**
 * Shared pure navigation and Approvals Inbox authorization rules.
 * Used across dashboard layouts, /approvals layout & pages, and custom role workspaces.
 */

export function canAccessApprovalsInbox(
  authContext: AuthorizationContext | null,
  options?: { hasApproverDuties?: boolean },
): boolean {
  if (
    !authContext ||
    authContext.isSystemAdministrator ||
    !authContext.organizationId
  ) {
    return false;
  }

  const canApproveOrReject =
    authContext.hasPermission(PERMISSIONS.REQUESTS_APPROVE) ||
    authContext.hasPermission(PERMISSIONS.REQUESTS_REJECT);

  if (isCustomRoleDashboardUser(authContext)) {
    return canApproveOrReject || Boolean(options?.hasApproverDuties);
  }

  // Pure built-in Department Users and Drivers do not hold REQUESTS_APPROVE /
  // REQUESTS_REJECT permissions and must not access the Approvals Inbox.
  return canApproveOrReject;
}

export function buildDepartmentNavigation(): DashboardNavItem[] {
  return [
    { label: "Overview", href: "/department" },
    { label: "Transport Requests", href: "/department/requests" },
  ];
}

export interface VerificationReportsNavOptions {
  hasApproverDuties?: boolean;
  hasVerificationReportRecipientDuties?: boolean;
}

/**
 * Pure active-RBAC check for built-in organization administrator roles
 * matching Task 4.4 F1 page authorization semantics. Never trusts `legacyRole`.
 */
export function hasActiveBuiltInOrgAdminAssignment(
  authContext: AuthorizationContext,
): boolean {
  return authContext.assignments.some(
    (a) =>
      a.roleType === "BUILT_IN" &&
      (a.roleSlug === BUILT_IN_ROLES.ORG_ADMIN ||
        a.roleSlug === BUILT_IN_ROLES.VICE_ORG_ADMIN) &&
      a.scope.type === "ORGANIZATION",
  );
}

/**
 * Determines whether the Verification Reports link should be visible in navigation.
 * Does NOT grant domain-wide Fuel/Maintenance access; the listing and detail
 * pages enforce strict report-level authorization independently.
 */
export function canAccessVerificationReportsNav(
  authContext: AuthorizationContext,
  options?: VerificationReportsNavOptions,
): boolean {
  if (authContext.isSystemAdministrator) return true;
  if (hasActiveBuiltInOrgAdminAssignment(authContext)) return true;
  if (authContext.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW)) {
    return true;
  }
  if (authContext.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW)) {
    return true;
  }
  return Boolean(options?.hasVerificationReportRecipientDuties);
}

export function buildOrganizationNavigation(
  authContext: AuthorizationContext,
  options?: VerificationReportsNavOptions,
): DashboardNavItem[] {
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
  const canViewApprovals = canAccessApprovalsInbox(authContext, options);
  const canViewReports = hasGpsReportsAuthority(authContext);
  const canViewVerificationReports = canAccessVerificationReportsNav(
    authContext,
    options,
  );

  return [
    { label: "Overview", href: "/organization" },
    ...(canViewRequests
      ? [{ label: "Transport Requests", href: "/organization/requests" }]
      : []),
    ...(canManageDepartments
      ? [{ label: "Departments", href: "/organization/departments" }]
      : []),
    ...(canManageUsers
      ? [
          { label: "Department Users", href: "/organization/department-users" },
          {
            label: "Registration Links",
            href: "/organization/department-users/registration-links",
          },
          {
            label: "Transport Managers",
            href: "/organization/transport-managers",
          },
        ]
      : []),
    ...(canManageRoles
      ? [{ label: "Roles & Permissions", href: "/organization/roles" }]
      : []),
    ...(canAssignRoles
      ? [{ label: "User Access Management", href: "/organization/assignments" }]
      : []),
    ...(canManageWorkflows
      ? [{ label: "Approval Workflows", href: "/organization/workflows" }]
      : []),
    ...(canViewApprovals
      ? [{ label: "Approvals Inbox", href: "/approvals" }]
      : []),
    ...(canViewArchive
      ? [{ label: "Archive", href: "/organization/archive" }]
      : []),
    { label: "Fleet" },
    ...(canViewVerificationReports
      ? [
          {
            label: "Verification Reports",
            href: "/transport/verification-reports",
          },
        ]
      : []),
    ...(canViewReports
      ? [{ label: "Trip History", href: "/transport/trip-history" }]
      : []),
    ...(canViewReports
      ? [{ label: "Reports", href: "/organization/reports" }]
      : [{ label: "Reports" }]),
    ...(canManageSettings
      ? [{ label: "Settings", href: "/organization/settings" }]
      : []),
  ];
}

export function buildTransportNavigation(
  authContext: AuthorizationContext,
  options?: VerificationReportsNavOptions,
): DashboardNavItem[] {
  const canViewApprovals = canAccessApprovalsInbox(authContext, options);
  const canViewTrips =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH);
  const canViewVehicles =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW);
  const canViewDrivers =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW);
  const canViewMaintenance =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.MAINTENANCE_VIEW);
  const canViewFuel =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.FUEL_MANAGE) ||
    authContext.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW) ||
    authContext.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW) ||
    authContext.hasPermission(PERMISSIONS.FUEL_PRICE_VIEW);
  const canViewLiveTracking = hasOperationalGpsAuthority(
    authContext,
    PERMISSIONS.GPS_VIEW,
  );
  const canViewReports = hasGpsReportsAuthority(authContext);
  const canViewVerificationReports = canAccessVerificationReportsNav(
    authContext,
    options,
  );
  const canViewMonitoring = canViewLiveTracking; // Same permission as live tracking

  const canViewMaintenanceRequests =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_VIEW);
  const canViewMaintenanceCostReports =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW);
  const canViewFuelRequests =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW);
  const canViewFuelPurchaseReports =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW);
  const canViewFuelPrices =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.FUEL_PRICE_VIEW);

  return [
    { label: "Overview", href: "/transport" },
    ...(canViewApprovals
      ? [{ label: "Approvals Inbox", href: "/approvals" }]
      : []),
    ...(canViewLiveTracking
      ? [
          { label: "Live Tracking", href: "/transport/tracking" },
          { label: "Geofencing", href: "/transport/geofencing" },
          { label: "Fleet Monitoring", href: "/transport/monitoring" },
        ]
      : []),
    ...(canViewTrips ? [{ label: "Trips", href: "/transport/trips" }] : []),
    ...(canViewVehicles
      ? [{ label: "Vehicles", href: "/transport/vehicles" }]
      : []),
    ...(canViewDrivers
      ? [{ label: "Drivers", href: "/transport/drivers" }]
      : []),
    ...(canViewFuel
      ? [
          {
            label: "Fuel Requests",
            href: "/transport/fuel/requests",
            group: "Fuel Management",
          },
          {
            label: "Fuel Purchase Reports",
            href: "/transport/fuel/purchase-reports",
            group: "Fuel Management",
          },
          {
            label: "Fuel Prices",
            href: "/transport/fuel/prices",
            group: "Fuel Management",
          },
        ]
      : []),
    ...(canViewMaintenance || canViewMaintenanceRequests || canViewMaintenanceCostReports
      ? [
          {
            label: "Maintenance Dashboard",
            href: "/transport/maintenance",
            group: "MAINTENANCE",
          },
          ...(canViewMaintenanceRequests
            ? [
                {
                  label: "Maintenance Requests",
                  href: "/transport/maintenance/requests",
                  group: "MAINTENANCE",
                },
              ]
            : []),
          ...(canViewMaintenanceCostReports
            ? [
                {
                  label: "Maintenance Cost Reports",
                  href: "/transport/maintenance/cost-reports",
                  group: "MAINTENANCE",
                },
              ]
            : []),
        ]
      : []),
    ...(canViewVerificationReports
      ? [
          {
            label: "Verification Reports",
            href: "/transport/verification-reports",
          },
        ]
      : []),
    ...(canViewReports
      ? [
          { label: "Trip History", href: "/transport/trip-history" },
          { label: "Reports", href: "/organization/reports" },
        ]
      : [{ label: "Reports" }]),
  ];
}

export function formatOrganizationRoleLabel(
  authContext: AuthorizationContext,
): string {
  return (
    authContext.assignments[0]?.roleName ||
    (authContext.legacyRole === "VICE_ORGANIZATION_ADMINISTRATOR"
      ? "Vice Organization Administrator"
      : "Organization Administrator")
  );
}

export function formatTransportRoleLabel(
  authContext: AuthorizationContext,
): string {
  if (authContext.isSystemAdministrator) {
    return "System Administrator";
  }
  return (
    authContext.assignments[0]?.roleName ||
    (authContext.legacyRole === "VICE_TRANSPORT_MANAGER"
      ? "Vice Transport Manager"
      : "Transport Manager")
  );
}

export function formatDepartmentRoleLabel(
  authContext: AuthorizationContext | null,
  departmentName?: string | null,
): string {
  const roleName = authContext?.assignments[0]?.roleName || "Department User";
  return departmentName ? `${departmentName} • ${roleName}` : roleName;
}
