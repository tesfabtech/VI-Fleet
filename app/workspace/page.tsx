import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import { formatAddisDateTime } from "@/lib/department-auth";
import { loadCustomWorkspaceData } from "@/lib/workspace";

export default async function CustomWorkspaceDashboardPage() {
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

  const data = await loadCustomWorkspaceData(authContext);

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              {data.organizationName} • Unified Workspace
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Welcome, {authContext.userName}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Your workspace modules, navigation, and summaries are dynamically derived from your active organization permissions and scopes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
              {data.effectivePermissionCount} active permission
              {data.effectivePermissionCount === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        {/* Active Role Assignment Pills */}
        {data.activeAssignments.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {data.activeAssignments.map((a) => (
              <span
                key={a.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs font-medium text-blue-900"
              >
                <span className="font-semibold">{a.roleName}</span>
                <span className="text-blue-400">•</span>
                <span className="text-blue-700">{a.scopeLabel}</span>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Empty Permissions State */}
      {!data.hasAnyModuleAccess ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.8"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
              />
            </svg>
          </div>
          <h3 className="mt-4 text-lg font-semibold text-slate-900">
            No accessible modules currently assigned
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Your account does not currently have any active module permissions. Contact your organization administrator to review your role assignments or granted permissions.
          </p>
        </section>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.requestsSummary && (
              <Link
                href={
                  data.requestsSummary.canReview
                    ? "/organization/requests"
                    : data.requestsSummary.canCreate
                      ? "/department/requests/new"
                      : "/workspace"
                }
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    Transportation Requests
                  </p>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {data.requestsSummary.departmentScope === "ALL"
                      ? "Org-wide"
                      : "Dept-scoped"}
                  </span>
                </div>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {data.requestsSummary.totalInScope}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {data.requestsSummary.pendingCount} pending •{" "}
                  {data.requestsSummary.approvedAwaitingDispatchCount} awaiting dispatch
                </p>
              </Link>
            )}

            {data.approvalsSummary && (
              <Link
                href="/approvals"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-amber-300"
              >
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Approvals Inbox
                </p>
                <p className="mt-2 text-3xl font-bold text-amber-600">
                  {data.approvalsSummary.pendingApprovalsCount}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Workflow stages awaiting your decision →
                </p>
              </Link>
            )}

            {data.tripsSummary && (
              <Link
                href="/transport/trips"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    Trips &amp; Dispatch
                  </p>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {data.tripsSummary.departmentScope === "ALL"
                      ? "Org-wide"
                      : "Dept-scoped"}
                  </span>
                </div>
                <p className="mt-2 text-3xl font-bold text-blue-600">
                  {data.tripsSummary.scheduledCount + data.tripsSummary.inProgressCount}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {data.tripsSummary.scheduledCount} scheduled •{" "}
                  {data.tripsSummary.inProgressCount} in progress •{" "}
                  {data.tripsSummary.completedCount} completed
                </p>
              </Link>
            )}

            {data.vehiclesSummary && (
              <Link
                href="/transport/vehicles"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300"
              >
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Fleet Vehicles
                </p>
                {data.vehiclesSummary.restrictedByDepartmentScope ? (
                  <p className="mt-2 text-xs text-amber-700">
                    Restricted: organization-wide vehicle scope required to view fleet pool.
                  </p>
                ) : (
                  <>
                    <p className="mt-2 text-3xl font-bold text-emerald-600">
                      {data.vehiclesSummary.activeVehicles}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {data.vehiclesSummary.availableVehicles} available •{" "}
                      {data.vehiclesSummary.maintenanceVehicles} in maintenance
                    </p>
                  </>
                )}
              </Link>
            )}

            {data.driversSummary && (
              <Link
                href="/transport/drivers"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-400"
              >
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Drivers
                </p>
                {data.driversSummary.restrictedByDepartmentScope ? (
                  <p className="mt-2 text-xs text-amber-700">
                    Restricted: organization-wide driver scope required.
                  </p>
                ) : (
                  <>
                    <p className="mt-2 text-3xl font-bold text-slate-900">
                      {data.driversSummary.activeDrivers}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Active of {data.driversSummary.totalDrivers} total drivers →
                    </p>
                  </>
                )}
              </Link>
            )}

            {data.maintenanceSummary && (
              <Link
                href="/transport/maintenance"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300"
              >
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Maintenance
                </p>
                {data.maintenanceSummary.restrictedByDepartmentScope ? (
                  <p className="mt-2 text-xs text-amber-700">
                    Restricted: organization-wide maintenance scope required.
                  </p>
                ) : (
                  <>
                    <p className="mt-2 text-3xl font-bold text-indigo-600">
                      {data.maintenanceSummary.scheduledRecords}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Scheduled • {data.maintenanceSummary.activeSchedules} active schedules
                    </p>
                  </>
                )}
              </Link>
            )}

            {data.canExecuteDriverTrips && (
              <Link
                href="/driver"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300"
              >
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Driver Execution
                </p>
                <p className="mt-2 text-lg font-bold text-slate-900">
                  My Assigned Trips
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Open driver trip portal →
                </p>
              </Link>
            )}
          </section>

          {/* Recent Scoped Transportation Requests */}
          {data.requestsSummary && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Recent Transportation Requests
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Showing requests strictly within your authorized organization/department scope.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {data.requestsSummary.canCreate && (
                    <Link
                      href="/department/requests/new"
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      + New Request
                    </Link>
                  )}
                  {data.requestsSummary.canReview && (
                    <Link
                      href="/organization/requests"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      View All Requests →
                    </Link>
                  )}
                </div>
              </div>

              {data.requestsSummary.recentRequests.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">
                  No transportation requests found within your authorized scope.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead>
                      <tr className="text-xs font-semibold uppercase text-slate-500">
                        <th className="py-2.5 pr-4">Purpose &amp; Route</th>
                        <th className="px-4 py-2.5">Department</th>
                        <th className="px-4 py-2.5">Departure (EAT)</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.requestsSummary.recentRequests.map((req) => (
                        <tr key={req.id} className="hover:bg-slate-50">
                          <td className="py-3 pr-4">
                            {data.requestsSummary?.canReview ? (
                              <Link
                                href={`/organization/requests/${req.id}`}
                                className="font-semibold text-slate-900 hover:text-blue-600"
                              >
                                {req.purpose}
                              </Link>
                            ) : (
                              <span className="font-semibold text-slate-900">
                                {req.purpose}
                              </span>
                            )}
                            <p className="text-xs text-slate-500">
                              {req.origin} → {req.destination}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {req.departmentName}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {formatAddisDateTime(req.requestedStart)}
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                              {req.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Organization Administration Tools (Only Authorized Modules) */}
          {data.adminSummary && (
            <section className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Organization Administration
                </h3>
                <p className="mt-0.5 text-sm text-slate-500">
                  Administrative modules enabled by your effective permissions.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.adminSummary.canManageDepartments && (
                  <Link
                    href="/organization/departments"
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      Departments
                    </p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {data.adminSummary.activeDepartmentsCount}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Active departments in scope →
                    </p>
                  </Link>
                )}

                {data.adminSummary.canManageUsers && (
                  <Link
                    href="/organization/department-users"
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      Organization Users
                    </p>
                    <p className="mt-1 text-2xl font-bold text-blue-600">
                      {data.adminSummary.totalOrganizationUsersCount}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {data.adminSummary.pendingInvitationsCount} pending setup invitations →
                    </p>
                  </Link>
                )}

                {data.adminSummary.canManageRoles && (
                  <Link
                    href="/organization/roles"
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      Roles &amp; Workflows
                    </p>
                    <p className="mt-1 text-2xl font-bold text-indigo-600">
                      {data.adminSummary.customRolesCount}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Custom roles configured →
                    </p>
                  </Link>
                )}

                {data.adminSummary.canAssignRoles && (
                  <Link
                    href="/organization/assignments"
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      User Access Management
                    </p>
                    <p className="mt-1 text-2xl font-bold text-emerald-600">
                      {data.adminSummary.activeRoleAssignmentsCount}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Active role grants →
                    </p>
                  </Link>
                )}

                {data.adminSummary.canUpdateSettings && (
                  <Link
                    href="/organization/settings"
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      Organization Settings
                    </p>
                    <p className="mt-2 text-xs text-slate-500">
                      Update organization profile, theme, and security settings →
                    </p>
                  </Link>
                )}
              </div>
            </section>
          )}

          {authContext.hasPermission(PERMISSIONS.ORG_VIEW) &&
            !data.requestsSummary &&
            !data.tripsSummary &&
            !data.vehiclesSummary &&
            !data.driversSummary &&
            !data.maintenanceSummary &&
            !data.adminSummary &&
            !data.approvalsSummary &&
            !data.canExecuteDriverTrips && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-base font-semibold text-slate-900">
                  Organization Overview Access
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  You have view-only access to basic organization information for{" "}
                  <strong>{data.organizationName}</strong>. Contact your administrator if you need access to operational modules.
                </p>
              </section>
            )}
        </>
      )}
    </div>
  );
}
