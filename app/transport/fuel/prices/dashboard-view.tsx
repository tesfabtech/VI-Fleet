import type { AuthorizationContext } from "@/lib/rbac";
import {
  getCurrentPriceData,
  getPriceHistoryData,
  getComparisonData,
  getRecentPriceMovements,
  type PricePeriod,
} from "@/lib/fuel/price-analytics-data";
import { PremiumPricePanels } from "@/components/fuel/premium-price-panels";
import { FuelPriceTrendsChart } from "@/components/fuel/fuel-price-trends-chart";
import { PricePeriodSelector } from "@/components/fuel/price-period-selector";
import { PetrolDieselComparisonChart } from "@/components/fuel/petrol-diesel-comparison-chart";
import { RecentPriceMovements } from "@/components/fuel/recent-price-movements";
import { PERMISSIONS } from "@/lib/rbac";

type DashboardViewProps = {
  authContext: AuthorizationContext;
  period: PricePeriod;
};

export async function DashboardView({ authContext, period }: DashboardViewProps) {
  const organizationId = authContext.organizationId!;

  // Fetch all dashboard data in parallel
  const [petrolData, dieselData] = await Promise.all([
    getCurrentPriceData(organizationId, "PETROL"),
    getCurrentPriceData(organizationId, "DIESEL"),
  ]);

  const canManage = authContext.isSystemAdministrator || 
    authContext.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, { organizationId });

  return (
    <>
      {/* Premium Price Panels */}
      <PremiumPricePanels
        petrolData={petrolData}
        dieselData={dieselData}
        canManage={canManage}
      />
    </>
  );
}

export async function ChartsView({ authContext }: { authContext: AuthorizationContext }) {
  const organizationId = authContext.organizationId!;

  // Fetch chart data and current prices
  const [comparisonData, petrolData, dieselData] = await Promise.all([
    getComparisonData(organizationId),
    getCurrentPriceData(organizationId, "PETROL"),
    getCurrentPriceData(organizationId, "DIESEL"),
  ]);

  // Transform to component format
  const petrolFormatted = petrolData ? {
    fuelType: "PETROL" as const,
    currentPrice: petrolData.currentPrice,
    effectiveDate: petrolData.effectiveDate,
    priceMovement: petrolData.priceMovement,
    previousPrice: petrolData.previousPrice,
  } : null;

  const dieselFormatted = dieselData ? {
    fuelType: "DIESEL" as const,
    currentPrice: dieselData.currentPrice,
    effectiveDate: dieselData.effectiveDate,
    priceMovement: dieselData.priceMovement,
    previousPrice: dieselData.previousPrice,
  } : null;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
      <PetrolDieselComparisonChart data={comparisonData} />
      <RecentPriceMovements petrolData={petrolFormatted} dieselData={dieselFormatted} />
    </div>
  );
}
