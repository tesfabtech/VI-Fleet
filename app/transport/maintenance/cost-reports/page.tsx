import { requireAuthorizationContext } from "@/lib/rbac";
import { getCostAnalytics, type CostPeriod } from "@/lib/maintenance/cost-analytics";
import { PremiumKPICard } from "@/components/maintenance/cost-reports/premium-kpi-card";
import { ExpenditureTrendChart } from "@/components/maintenance/cost-reports/expenditure-trend-chart";
import { CostDistributionDonut } from "@/components/maintenance/cost-reports/cost-distribution-donut";
import { CategoryCostDonut } from "@/components/maintenance/cost-reports/category-cost-donut";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import "@/app/transport/chart-panels-light.css";
import "@/styles/master-table.css";
import Link from "next/link";
import "./cost-reports.css";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function formatCurrency(amount: number, currency: string = "ETB"): string {
  return `${currency} ${amount.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function calculateChange(current: number, previous: number | undefined): { value: number; isPositive: boolean } | undefined {
  if (!previous || previous === 0) return undefined;
  const change = ((current - previous) / previous) * 100;
  return {
    value: Math.abs(change),
    isPositive: change >= 0,
  };
}

export default async function MaintenanceCostReportsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) {
    return (
      <main className="cost-reports-page">
        <div className="cost-reports-header">
          <h1 className="cost-reports-title">Maintenance Cost Reports</h1>
          <p className="cost-reports-description">
            Organization context is required to view cost reports.
          </p>
        </div>
      </main>
    );
  }

  const { organizationId } = context;
  const currency = "ETB"; // TODO: Get from organization settings

  // Parse period
  const periodInput = value(params.period).toUpperCase();
  const period: CostPeriod = ["MONTHLY", "QUARTERLY", "YEARLY", "CUSTOM"].includes(periodInput)
    ? (periodInput as CostPeriod)
    : "YEARLY";

  // Parse custom dates
  let customFrom: Date | undefined;
  let customTo: Date | undefined;
  if (period === "CUSTOM") {
    const fromStr = value(params.from);
    const toStr = value(params.to);
    if (fromStr) {
      const parsed = new Date(fromStr);
      if (!isNaN(parsed.getTime())) customFrom = parsed;
    }
    if (toStr) {
      const parsed = new Date(toStr);
      if (!isNaN(parsed.getTime())) customTo = parsed;
    }
  }

  // Fetch analytics
  const analytics = await getCostAnalytics(organizationId, period, customFrom, customTo, true);

  // Calculate period display
  const getPeriodDisplay = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();

    switch (period) {
      case "MONTHLY": {
        const monthName = now.toLocaleDateString('en', { month: 'long', year: 'numeric' });
        return `Showing verified costs for ${monthName}`;
      }
      case "QUARTERLY": {
        const quarter = Math.floor(month / 3) + 1;
        return `Showing verified costs for Q${quarter} ${year}`;
      }
      case "YEARLY":
        return `Showing verified costs for ${year}`;
      case "CUSTOM":
        if (customFrom && customTo) {
          return `Showing verified costs from ${formatDate(customFrom)} to ${formatDate(customTo)}`;
        }
        return `Showing verified costs for ${year}`;
    }
  };

  const { kpis, previousPeriod, monthlyTrend: rawMonthlyTrend, typeDistribution, categoryDistribution: rawCategoryDistribution, vehicleRankings, financialSummary } = analytics;

  // Transform monthlyTrend to match component interface
  const monthlyTrend = rawMonthlyTrend.map(item => ({
    month: item.month,
    monthName: item.month, // Use month as monthName (format: YYYY-MM)
    totalCost: item.total,
    preventiveCost: item.preventive,
    correctiveCost: item.corrective,
  }));

  // Transform categoryDistribution to include percentage
  const totalCategoryCost = rawCategoryDistribution.reduce((sum, item) => sum + item.cost, 0);
  const categoryDistribution = rawCategoryDistribution.map(item => ({
    category: item.category,
    cost: item.cost,
    count: item.count,
    percentage: totalCategoryCost > 0 ? (item.cost / totalCategoryCost) * 100 : 0,
  }));

  // Calculate KPI changes
  const totalChange = calculateChange(kpis.totalVerified, previousPeriod?.totalVerified);
  const preventiveChange = calculateChange(kpis.preventiveCost, previousPeriod?.preventiveCost);
  const correctiveChange = calculateChange(kpis.correctiveCost, previousPeriod?.correctiveCost);

  // Navigation items
  const navigationItems = [
    {
      label: 'Maintenance Dashboard',
      href: '/transport/maintenance',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      label: 'Maintenance Requests',
      href: '/transport/maintenance/requests',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      label: 'Cost Reports',
      href: '/transport/maintenance/cost-reports',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
        </svg>
      ),
    },
  ];

  return (
    <main className="space-y-6 p-4 sm:p-6">
      {/* Master Navigation */}
      <MasterPageNavigation
        items={navigationItems}
        eyebrow="Vehicle Maintenance"
        title="Maintenance Cost Reports"
        description="Monitor maintenance expenditure, analyze preventive and corrective costs, and track verified maintenance spending across your fleet."
      />

      {/* Reporting Period Selector */}
      <section className="cost-report-period-panel">
        <div className="cost-report-period-header">
          <div>
            <h2 className="cost-report-period-title">Reporting Period</h2>
            <p className="cost-report-period-description">{getPeriodDisplay()}</p>
          </div>
        </div>
        
        <div className="cost-report-period-buttons">
          <Link 
            href="/transport/maintenance/cost-reports?period=MONTHLY"
            className={`cost-report-period-btn ${period === 'MONTHLY' ? 'cost-report-period-btn-active' : ''}`}
          >
            Last 30 Days
          </Link>
          <Link 
            href="/transport/maintenance/cost-reports?period=QUARTERLY"
            className={`cost-report-period-btn ${period === 'QUARTERLY' ? 'cost-report-period-btn-active' : ''}`}
          >
            Last 90 Days
          </Link>
          <Link 
            href="/transport/maintenance/cost-reports?period=YEARLY"
            className={`cost-report-period-btn ${period === 'YEARLY' ? 'cost-report-period-btn-active' : ''}`}
          >
            Last 12 Months
          </Link>
          <Link 
            href="/transport/maintenance/cost-reports?period=CUSTOM"
            className={`cost-report-period-btn ${period === 'CUSTOM' ? 'cost-report-period-btn-active' : ''}`}
          >
            All Time
          </Link>
        </div>
      </section>

      {/* KPI Cards */}
      <div className="fuel-kpi-grid">
        <PremiumKPICard
          label="Preventive Cost"
          value={formatCurrency(kpis.preventiveCost, currency)}
          note={`${kpis.preventivePercent.toFixed(1)}% of total`}
          icon={
            <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
            </svg>
          }
          change={preventiveChange}
        />
        <PremiumKPICard
          label="Corrective Cost"
          value={formatCurrency(kpis.correctiveCost, currency)}
          note={`${kpis.correctivePercent.toFixed(1)}% of total`}
          icon={
            <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          }
          change={correctiveChange}
        />
        <PremiumKPICard
          label="Total Cost"
          value={formatCurrency(kpis.totalVerified, currency)}
          note="Total verified expenditure"
          icon={
            <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="1" x2="12" y2="23" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          }
          change={totalChange}
        />
        <PremiumKPICard
          label="Verified Records"
          value={kpis.verifiedCount.toString()}
          note="Maintenance records"
          icon={
            <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          }
        />
      </div>

      {/* Chart Section */}
      <div className="premium-charts-section">
        {/* Row 1: Trend and Distribution */}
        <div className="premium-charts-row">
          <div className="chart-panel-navy">
            <h3 className="chart-title-navy">Maintenance Expenditure Trend</h3>
            <p className="chart-subtitle-navy">Track monthly verified preventive and corrective maintenance expenditure</p>
            <ExpenditureTrendChart data={monthlyTrend} currency={currency} />
          </div>
          <div className="chart-panel-navy">
            <h3 className="chart-title-navy">Maintenance Cost Distribution</h3>
            <p className="chart-subtitle-navy">Preventive vs Corrective breakdown</p>
            <CostDistributionDonut
              preventiveCost={kpis.preventiveCost}
              correctiveCost={kpis.correctiveCost}
              currency={currency}
            />
          </div>
        </div>

        {/* Row 2: Category Distribution and Summary */}
        <div className="premium-charts-row">
          <div className="chart-panel-navy">
            <h3 className="chart-title-navy">Cost by Vehicle Category</h3>
            <p className="chart-subtitle-navy">Distribution across vehicle types</p>
            <CategoryCostDonut data={categoryDistribution} currency={currency} />
          </div>
          <div className="chart-panel-navy">
            <h3 className="chart-title-navy">Maintenance Financial Summary</h3>
            <div className="financial-summary">
              <div className="summary-item">
                <span className="summary-label">Total Preventive</span>
                <span className="summary-value">{formatCurrency(financialSummary.totalPreventive, currency)}</span>
              </div>
              <div className="summary-item">
                <span className="summary-label">Total Corrective</span>
                <span className="summary-value">{formatCurrency(financialSummary.totalCorrective, currency)}</span>
              </div>
              <div className="summary-item">
                <span className="summary-label">Total Verified</span>
                <span className="summary-value">{formatCurrency(financialSummary.totalVerified, currency)}</span>
              </div>
              <div className="summary-item">
                <span className="summary-label">Average Cost</span>
                <span className="summary-value">{formatCurrency(financialSummary.averageCost, currency)}</span>
              </div>
              <div className="summary-item">
                <span className="summary-label">Record Count</span>
                <span className="summary-value">{financialSummary.recordCount}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Vehicle Rankings Table */}
      {vehicleRankings.length > 0 && (
        <div className="premium-table-card">
          <div className="premium-table-header">
            <h3 className="premium-table-title">Vehicle Maintenance Cost Analysis</h3>
          </div>
          <div className="premium-table-container">
            <table className="premium-table">
              <thead>
                <tr>
                  <th>Vehicle</th>
                  <th>Category</th>
                  <th>Preventive</th>
                  <th>Corrective</th>
                  <th>Total Verified</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {vehicleRankings.map((vehicle) => (
                  <tr key={vehicle.vehicleId}>
                    <td className="font-semibold">{vehicle.registration}</td>
                    <td>{vehicle.category}</td>
                    <td>{formatCurrency(vehicle.preventiveCost, currency)}</td>
                    <td>{formatCurrency(vehicle.correctiveCost, currency)}</td>
                    <td className="font-semibold">{formatCurrency(vehicle.totalCost, currency)}</td>
                    <td>
                      <Link href={`/transport/vehicles/${vehicle.vehicleId}`}>
                        <button className="premium-view-button">
                          👁️ View
                        </button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Empty State */}
      {kpis.verifiedCount === 0 && (
        <div className="premium-empty">
          <div className="premium-empty-icon">📋</div>
          <h3 className="premium-empty-title">No Verified Cost Records</h3>
          <p className="premium-empty-description">
            There are no verified maintenance cost records for the selected period. Cost records must be submitted and verified by a manager before they appear in this report.
          </p>
        </div>
      )}
    </main>
  );
}
