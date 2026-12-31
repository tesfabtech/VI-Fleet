import "./monitoring-page.css";
import "../chart-panels-light.css";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { getFleetStates, listEvents, getUtilizationSummaryAction } from "./actions";
import { ModernFleetOverview } from "@/components/monitoring/modern-fleet-overview";
import { ModernVehicleTable } from "@/components/monitoring/modern-vehicle-table";
import { EmergencyAlertsCard } from "@/components/monitoring/emergency-alerts-card";
import { ModernUtilizationSection } from "@/components/monitoring/modern-utilization-section";
import { ModernPageHeader } from "@/components/monitoring/modern-page-header";
import "@/components/monitoring/two-card-layout.css";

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
      <main className="monitoring-error-wrapper">
        <div className="monitoring-error-card">
          <div className="monitoring-error-icon">
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="monitoring-error-title">Unable to Load Fleet Data</h2>
          <p className="monitoring-error-message">{fleetStatesResult.error}</p>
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
    <main className="monitoring-page-container">
      <div>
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

        {/* Two-card layout for Emergency Alerts and Utilization */}
        <div className="two-card-layout-wrapper">
          {/* Emergency Alerts - Left card (55%) */}
          <EmergencyAlertsCard events={activeEvents.events} />

          {/* Fleet Utilization - Right card (45%) */}
          <ModernUtilizationSection utilization={utilization} />
        </div>
      </div>
    </main>
  );
}
