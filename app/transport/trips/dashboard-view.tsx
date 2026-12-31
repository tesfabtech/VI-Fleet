import Link from "next/link";
import type { AuthorizationContext } from "@/lib/rbac";
import { getTripsDashboardData } from "@/lib/trips/dashboard-data";
import { TripsKPICards } from "@/components/trips/trips-kpi-cards";
import { TripsWeekChart } from "@/components/trips/trips-week-chart";
import { FleetStatusDonut } from "@/components/trips/fleet-status-donut";
import { ScheduledTripsTable } from "@/components/trips/scheduled-trips-table";

type DashboardViewProps = {
  authContext: AuthorizationContext;
};

export async function DashboardView({ authContext }: DashboardViewProps) {
  // Fetch dashboard data
  const dashboardData = await getTripsDashboardData(authContext);

  return (
    <div className="trips-page-container">
      <div className="space-y-6">
      {/* KPI Cards */}
      <TripsKPICards
        readyToSchedule={dashboardData.kpis.readyToSchedule}
        scheduled={dashboardData.kpis.scheduled}
        inProgress={dashboardData.kpis.inProgress}
        interruptions={dashboardData.kpis.interruptions}
        completed={dashboardData.kpis.completed}
      />

      {/* Analytics Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Trips this week */}
        <TripsWeekChart data={dashboardData.weeklyTrips} />

        {/* Fleet status */}
        <FleetStatusDonut
          available={dashboardData.fleetStatus.available}
          assigned={dashboardData.fleetStatus.assigned}
          maintenance={dashboardData.fleetStatus.maintenance}
        />
      </div>

      {/* Extra spacing before table */}
      <div style={{ height: "16px" }} />

      {/* Scheduled Trips Table */}
      <ScheduledTripsTable trips={dashboardData.scheduledTrips} />
    </div>
    </div>
  );
}
