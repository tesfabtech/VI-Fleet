import "../fuel-pages.css";
import "@/styles/master-table.css";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getFuelPrices } from "@/lib/fuel/price-service";
import { prisma } from "@/lib/prisma";
import { DashboardView, ChartsView } from "./dashboard-view";
import { FuelConsumptionConfigPanel } from "@/components/fuel/fuel-consumption-config-panel";
import { MasterFuelPriceTable } from "@/components/fuel/master-fuel-price-table";
import type { PricePeriod } from "@/lib/fuel/price-analytics-data";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

export default async function FuelPricesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) {
    notFound();
  }

  const { organizationId, isSystemAdministrator } = context;

  // Get period for price trends
  const periodInput = value(params.period);
  const period: PricePeriod = ['30_DAYS', '3_MONTHS', '6_MONTHS', '12_MONTHS', 'ALL'].includes(periodInput)
    ? (periodInput as PricePeriod)
    : '3_MONTHS';

  let prices: Awaited<ReturnType<typeof getFuelPrices>> = {
    prices: [],
    total: 0,
  };
  let fetchError: string | null = null;

  try {
    const hasViewPermission = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PRICE_VIEW, { organizationId });
    if (hasViewPermission) {
      prices = await getFuelPrices(organizationId, {
        fuelType: null,
        isCurrent: null,
      });
    } else {
      fetchError = "You do not have permission to view fuel prices.";
    }
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Failed to load fuel prices.";
  }

  const canManage = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, { organizationId });

  const canConfigure =
    canManage ||
    context.hasPermission(PERMISSIONS.ORG_UPDATE, { organizationId });

  const fuelConfiguration = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      smallVehicleConsumptionLPer100Km: true,
      largeVehicleConsumptionLPer100Km: true,
      fuelReservePercent: true,
      updatedAt: true,
      fuelSettingsUpdatedBy: {
        select: { firstName: true, lastName: true, email: true },
      },
    },
  });

  const fuelConfigUpdatedBy = fuelConfiguration?.fuelSettingsUpdatedBy
    ? [
        fuelConfiguration.fuelSettingsUpdatedBy.firstName,
        fuelConfiguration.fuelSettingsUpdatedBy.lastName,
      ]
        .filter(Boolean)
        .join(" ") ||
      fuelConfiguration.fuelSettingsUpdatedBy.email ||
      "Authorized administrator"
    : null;

  // Get current prices for display
  const currentPrices = prices.prices.filter((p) => p.isCurrent);

  // Resolve organization currency for display fallback
  const organizationCurrency = "ETB";

  const navigationItems = [
    {
      label: 'Fuel Requests',
      href: '/transport/fuel/requests',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
      ),
    },
    {
      label: 'Purchase Reports',
      href: '/transport/fuel/purchase-reports',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      label: 'Fuel Prices',
      href: '/transport/fuel/prices',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
  ];

  return (
    <main className="space-y-6 p-4 sm:p-6 fuel-prices-page-main">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <MasterPageNavigation
        items={navigationItems}
        eyebrow="Fuel Management"
        title="Fuel Prices"
        description="Monitor fuel prices, understand market movements and manage your organization's fuel consumption settings"
        actionButton={canManage ? {
          label: "Add Price",
          href: "/transport/fuel/prices/new",
          icon: (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          ),
        } : undefined}
      />

      {fetchError && (
        <div className="fuel-error-message">
          {fetchError}
        </div>
      )}

      {value(params.success) === "fuel-config-updated" && (
        <div className="fuel-success-message">
          Fuel consumption configuration saved successfully.
        </div>
      )}
      {value(params.error) && (
        <div className="fuel-error-message">
          {value(params.error)}
        </div>
      )}

      {/* Premium Price Panels (Petrol & Diesel) */}
      <div className="fuel-section-spacing">
        <DashboardView authContext={context} period={period} />
      </div>

      {/* Fuel Consumption Configuration */}
      <div className="fuel-section-spacing">
        <FuelConsumptionConfigPanel
          config={{
            smallVehicleConsumptionLPer100Km: fuelConfiguration?.smallVehicleConsumptionLPer100Km
              ? Number(fuelConfiguration.smallVehicleConsumptionLPer100Km)
              : null,
            largeVehicleConsumptionLPer100Km: fuelConfiguration?.largeVehicleConsumptionLPer100Km
              ? Number(fuelConfiguration.largeVehicleConsumptionLPer100Km)
              : null,
            fuelReservePercent: fuelConfiguration?.fuelReservePercent
              ? Number(fuelConfiguration.fuelReservePercent)
              : null,
            updatedAt: fuelConfiguration?.updatedAt ?? null,
            updatedByName: fuelConfigUpdatedBy,
          }}
          canEdit={canConfigure}
          organizationId={organizationId}
        />
      </div>

      {/* Comparison Charts and Recent Movements */}
      <div className="fuel-section-spacing">
        <ChartsView authContext={context} />
      </div>

      {/* Price History Table */}
      <div className="fuel-section-spacing-large">
        <MasterFuelPriceTable 
          prices={prices.prices.map(p => ({
            id: p.id,
            fuelType: p.fuelType,
            pricePerLiter: Number(p.pricePerLiter),
            currency: organizationCurrency,
            source: p.source,
            isCurrent: p.isCurrent,
            effectiveFrom: p.effectiveFrom,
            createdAt: p.createdAt,
          }))}
          canManage={canManage}
        />
      </div>
    </main>
  );
}
