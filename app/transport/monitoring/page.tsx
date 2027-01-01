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
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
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

  // Navigation items for transport section
  const navItems = [
    {
      label: "Fleet Monitoring",
      href: "/transport/monitoring",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      label: "Vehicles",
      href: "/transport/vehicles",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
        </svg>
      ),
    },
    {
      label: "Drivers",
      href: "/transport/drivers",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      label: "Trips",
      href: "/transport/trips",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        </svg>
      ),
    },
  ];

  return (
    <main className="monitoring-page-container">
      <div>
        {/* Master Page Navigation */}
        <MasterPageNavigation
          items={navItems}
          title="Fleet Monitoring"
          description="Real-time fleet monitoring with comprehensive vehicle status, operational metrics, and emergency alerts"
          organizationName={authContext.organizationName ?? undefined}
          actionButton={{
            label: "View All Vehicles",
            href: "/transport/vehicles",
            icon: (
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
              </svg>
            ),
          }}
        />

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
