import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { getFleetStates, listEvents, getUtilizationSummaryAction } from "./actions";
import { ModernFleetOverview } from "@/components/monitoring/modern-fleet-overview";
import { ModernVehicleTable } from "@/components/monitoring/modern-vehicle-table";
import { RecentActivityTimeline } from "@/components/monitoring/recent-activity-timeline";
import { ModernUtilizationSection } from "@/components/monitoring/modern-utilization-section";
import { ModernPageHeader } from "@/components/monitoring/modern-page-header";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function MonitoringDashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const authContext = await getAuthorizationContext();
  if (!authContext || !authContext.organizationId) notFound();

  // Check GPS viewing permission
  if (!authContext.hasPermission("gps:view")) {
    notFound();
  }

  // Fetch monitoring data
  const [fleetStatesResult, activeEventsResult, utilizationResult] = await Promise.all([
    getFleetStates({ includeInactive: true }),
    listEvents({ statuses: ["ACTIVE"], limit: 20, offset: 0 }),
    getUtilizationSummaryAction({}),
  ]);

  if (!fleetStatesResult.success) {
    return (
      <main className="p-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-100">
            <svg className="h-7 w-7 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-rose-900">Unable to Load Fleet Data</h2>
          <p className="mt-2 text-sm text-rose-700">{fleetStatesResult.error}</p>
        </div>
      </main>
    );
  }

  const fleetStates = fleetStatesResult.data;
  const activeEvents = activeEventsResult.success ? activeEventsResult.data : { events: [], pagination: { total: 0, offset: 0, limit: 0 } };
  const utilization = utilizationResult.success ? utilizationResult.data : null;

  // Calculate summary statistics
  const totalVehicles = fleetStates.length;
  const activeVehicles = fleetStates.filter(v => v.state === "ACTIVE").length;
  const idleVehicles = fleetStates.filter(v => v.state === "IDLE").length;
  const offlineVehicles = fleetStates.filter(v => v.state === "OFFLINE").length;
  const inactiveVehicles = fleetStates.filter(v => v.state === "INACTIVE").length;
  const openAlerts = activeEvents.pagination.total;

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/30 p-4 pb-12 md:p-6 lg:p-8">
      <div className="mx-auto max-w-[1600px] space-y-6">
        {/* Modern Page Header */}
        <ModernPageHeader organizationName={authContext.organizationName ?? "Organization"} />

        {/* Beautiful Fleet Overview Cards */}
        <ModernFleetOverview
          totalVehicles={totalVehicles}
          activeVehicles={activeVehicles}
          idleVehicles={idleVehicles}
          offlineVehicles={offlineVehicles}
          inactiveVehicles={inactiveVehicles}
          openAlerts={openAlerts}
        />

        {/* Main Vehicle Operational Status Table */}
        <ModernVehicleTable vehicles={fleetStates} />

        {/* Two-column layout for Activity and Utilization */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Recent Monitoring Activity - Takes 2 columns */}
          <div className="lg:col-span-2">
            <RecentActivityTimeline events={activeEvents.events} totalEvents={activeEvents.pagination.total} />
          </div>

          {/* Fleet Utilization Overview - Takes 1 column */}
          <div className="lg:col-span-1">
            <ModernUtilizationSection utilization={utilization} />
          </div>
        </div>
      </div>
    </main>
  );
}
