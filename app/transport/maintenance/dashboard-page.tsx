import { getMaintenanceAnalytics, type MaintenancePeriod } from "@/lib/maintenance/analytics-data";
import { MaintenanceKPICards } from "@/components/maintenance/maintenance-kpi-cards";
import { PeriodSelector } from "@/components/maintenance/period-selector";
import { CostBreakdownChart } from "@/components/maintenance/cost-breakdown-chart";
import { TopVehiclesChart } from "@/components/maintenance/top-vehicles-chart";
import { AttentionCard } from "@/components/maintenance/attention-card";
import { MaintenanceRecordsTable } from "@/components/maintenance/maintenance-records-table";
import "@/app/transport/chart-panels-light.css";
import type { AuthorizationContext } from "@/lib/rbac";

type DashboardPageProps = {
  authContext: AuthorizationContext;
  period: MaintenancePeriod;
  customFrom?: Date;
  customTo?: Date;
};

export async function DashboardPage({ authContext, period, customFrom, customTo }: DashboardPageProps) {
  const organizationId = authContext.organizationId!;

  // Fetch analytics data
  const analytics = await getMaintenanceAnalytics(organizationId, period, customFrom, customTo);
  
  // Get organization currency (default to ETB)
  const currency = "ETB";

  // Ensure KPI data structure is correct (remove any verifiedSpend if it exists)
  const kpisData = {
    totalRecords: analytics?.kpis?.totalRecords ?? 0,
    scheduled: analytics?.kpis?.scheduled ?? 0,
    upcoming: analytics?.kpis?.upcoming ?? 0,
    overdue: analytics?.kpis?.overdue ?? 0,
  };

  // Calculate total verified spend
  const totalVerifiedSpend = (analytics?.byType ?? []).reduce((sum, item) => sum + item.spend, 0);

  // Format period display
  const getPeriodDisplay = () => {
    const now = new Date();
    switch (period) {
      case "MONTHLY":
        return `Showing 1 Jan ${now.getFullYear()} to ${now.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}`;
      case "QUARTERLY": {
        const quarter = Math.floor(now.getMonth() / 3) + 1;
        const quarterStart = new Date(now.getFullYear(), (quarter - 1) * 3, 1);
        return `Showing ${quarterStart.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })} to ${now.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}`;
      }
      case "YEARLY":
        return `Showing 1 Jan ${now.getFullYear()} to ${now.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}`;
      case "CUSTOM":
        if (customFrom && customTo) {
          return `Showing ${customFrom.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })} to ${customTo.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}`;
        }
        return `Showing year to date`;
    }
  };

  // Sample records for table (in real implementation, fetch from database with pagination)
  const sampleRecords = [
    {
      id: "1",
      reference: "MR-2024-001",
      vehicleRegistration: "AA 31002",
      maintenanceType: "PREVENTIVE",
      description: "Regular service and oil change",
      scheduledDate: new Date("2024-12-20"),
      status: "COMPLETED",
      verifiedCost: 15000,
    },
    {
      id: "2",
      reference: "MR-2024-002",
      vehicleRegistration: "AA 32001",
      maintenanceType: "CORRECTIVE",
      description: "Brake system repair",
      scheduledDate: new Date("2024-12-18"),
      status: "IN_PROGRESS",
      verifiedCost: null,
    },
  ];

  return (
    <div className="chart-enhanced-page-bg" style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '24px',
      minHeight: '100vh',
      padding: '20px',
    }}>
      {/* Period display and selector */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '20px',
      }}>
        <div style={{
          fontSize: '14px',
          color: 'var(--muted)',
        }}>
          {getPeriodDisplay()}
        </div>
        <PeriodSelector />
      </div>

      {/* KPI Cards */}
      <MaintenanceKPICards data={kpisData} currency={currency} />

      {/* Chart Section - 2 columns */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: '20px',
      }}>
        {/* Cost Breakdown */}
        <div className="chart-panel-navy">
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: '16px',
          }}>
            <h3 className="chart-title-navy">
              Maintenance cost breakdown
            </h3>
            <span style={{
              fontSize: '13px',
              color: '#8398b5',
            }}>
              {currency}
            </span>
          </div>
          <CostBreakdownChart data={analytics?.byType ?? []} currency={currency} total={totalVerifiedSpend} />
        </div>

        {/* Top 5 Vehicles */}
        <div className="chart-panel-navy">
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: '16px',
          }}>
            <h3 className="chart-title-navy">
              Top 5 vehicles by maintenance cost
            </h3>
            <span style={{
              fontSize: '13px',
              color: '#8398b5',
            }}>
              {currency}
            </span>
          </div>
          <TopVehiclesChart data={analytics?.topVehicles ?? []} currency={currency} />
        </div>
      </div>

      {/* Attention Card */}
      <div style={{
        backgroundColor: 'var(--card)',
        border: '1px solid var(--border)',
        borderRadius: '12px',
        padding: '20px',
        boxShadow: '0 1px 3px rgba(10, 20, 45, 0.08)',
      }}>
        <h3 style={{
          fontSize: '15px',
          fontWeight: 650,
          color: 'var(--text)',
          marginBottom: '16px',
        }}>
          Maintenance needs attention
        </h3>
        <AttentionCard data={analytics?.attention ?? {
          overdue: { count: 0, items: [] },
          approaching: { count: 0, items: [] },
          pendingPreventive: { count: 0, items: [] },
          correctiveToVerify: { count: 0, items: [] },
        }} currency={currency} />
      </div>

      {/* Recent Records Table */}
      <div style={{
        backgroundColor: 'var(--card)',
        border: '1px solid var(--border)',
        borderRadius: '12px',
        padding: '28px',
        boxShadow: '0 1px 3px rgba(10, 20, 45, 0.08)',
      }}>
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{
            fontSize: '15px',
            fontWeight: 650,
            color: 'var(--text)',
            marginBottom: '8px',
          }}>
            Recent maintenance records
          </h3>
          <p style={{
            fontSize: '13px',
            color: 'var(--muted)',
          }}>
            Review recent preventive and corrective maintenance activities across your fleet.
          </p>
        </div>
        <MaintenanceRecordsTable records={sampleRecords} currency={currency} />
      </div>
    </div>
  );
}
