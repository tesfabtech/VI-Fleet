import type { AuthorizationContext } from "@/lib/rbac";
import {
  getFuelAnalyticsKPIs,
  getMonthlyExpenditureData,
  getTripFuelData,
  getFuelTypeComparison,
  type FuelAnalyticsPeriod,
} from "@/lib/fuel/analytics-data";
import { FuelAnalyticsKPICards } from "@/components/fuel/fuel-analytics-kpi-cards";
import { MonthlyExpenditureChart } from "@/components/fuel/monthly-expenditure-chart";
import { TripFuelExpenditure } from "@/components/fuel/trip-fuel-expenditure";
import { FuelTypeComparisonChart } from "@/components/fuel/fuel-type-comparison";
import { FuelIllustration } from "@/components/fuel/fuel-illustration";

type AnalyticsViewProps = {
  authContext: AuthorizationContext;
  period: FuelAnalyticsPeriod;
};

export async function AnalyticsView({ authContext, period }: AnalyticsViewProps) {
  // Fetch analytics data in parallel (removed completion and daily usage)
  const [
    kpis,
    monthlyData,
    tripData,
    fuelTypeData,
  ] = await Promise.all([
    getFuelAnalyticsKPIs(authContext, period),
    getMonthlyExpenditureData(authContext, period),
    getTripFuelData(authContext, period),
    getFuelTypeComparison(authContext, period),
  ]);

  // Get currency from organization (default to ETB for now)
  const currency = "ETB";

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* KPI Cards */}
      <FuelAnalyticsKPICards kpis={kpis} currency={currency} />

      {/* Main Analytics - Side by Side with Navy Panels */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))',
          gap: '24px',
        }}
      >
        <MonthlyExpenditureChart data={monthlyData} currency={currency} />
        <FuelTypeComparisonChart data={fuelTypeData} currency={currency} />
      </div>

      {/* Trip Fuel Expenditure - Navy Panel */}
      <TripFuelExpenditure data={tripData} currency={currency} />
    </div>
  );
}
