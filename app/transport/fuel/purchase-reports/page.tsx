import "@/styles/master-table.css";
import "@/app/transport/fuel/fuel-pages.css";
import "@/app/transport/chart-panels-light.css";
import Link from "next/link";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getFuelRequests } from "@/lib/fuel/request-service";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import { MasterPurchaseReportTable } from "@/components/fuel/master-purchase-report-table";
import { AnalyticsView } from "./analytics-view";
import type { FuelAnalyticsPeriod } from "@/lib/fuel/analytics-data";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

/**
 * Returns the purchase date for display.
 * PURCHASED/FULFILLED records carry purchaseActionAt; FULFILLED legacy records
 * may not have it, in which case we fall back to updatedAt as an approximation.
 */
function getPurchaseDate(request: {
  purchaseActionAt: Date | null;
  updatedAt: Date;
  status: string;
}): Date | null {
  if (request.purchaseActionAt) return request.purchaseActionAt;
  // Legacy FULFILLED records – use updatedAt as a conservative fallback
  if (request.status === "FULFILLED") return request.updatedAt;
  return null;
}

export default async function FuelPurchaseReportsPage({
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
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">Fuel Purchase Reports</h1>
        <p className="text-sm text-slate-600">Organization context is required.</p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;
  const hasViewPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW, { organizationId });

  // Get period from query params
  const periodInput = value(params.period) as FuelAnalyticsPeriod;
  const period: FuelAnalyticsPeriod = ["THIS_MONTH", "LAST_MONTH", "LAST_3_MONTHS", "THIS_YEAR"].includes(periodInput)
    ? periodInput
    : "THIS_MONTH";

  // Fetch ALL PURCHASED records (master table handles client-side pagination)
  let allRecords: Awaited<ReturnType<typeof getFuelRequests>>['fuelRequests'] = [];
  let fetchError: string | null = null;

  if (hasViewPermission) {
    try {
      // Fetch large batch to get all records
      const result = await getFuelRequests(organizationId, 1, 1000, {
        purchasedCompletedOnly: true,
      });
      allRecords = result.fuelRequests;
    } catch (error) {
      fetchError =
        error instanceof Error ? error.message : "Failed to load fuel purchase records.";
    }
  } else {
    fetchError = "You do not have permission to view fuel requests.";
  }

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
    <main className="space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <MasterPageNavigation
        items={navigationItems}
        eyebrow="Fuel Management"
        title="Purchase Reports"
        description="Track and analyze completed fuel purchases with detailed cost breakdown and consumption metrics"
        decorativeIcon={(
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        )}
      />

      {/* Analytics Dashboard */}
      <AnalyticsView authContext={context} period={period} />

      {fetchError && (
        <div style={{
          padding: '14px 18px',
          backgroundColor: '#fee2e2',
          border: '1px solid #fca5a5',
          borderRadius: '8px',
          fontSize: '13px',
          color: '#991b1b',
        }}>
          {fetchError}
        </div>
      )}

      {/* Master Purchase Report Table */}
      <div style={{ marginTop: '56px' }}>
        <MasterPurchaseReportTable
          records={allRecords.map((request) => ({
            id: request.id,
            driverName: request.driverName,
            requestedByName: request.requestedByName,
            vehicleRegistration: request.vehicleRegistration,
            fuelType: request.fuelType,
            estimatedLiters: request.estimatedLiters.toString(),
            estimatedTotalCost: request.estimatedTotalCost.toString(),
            purchaseDate: getPurchaseDate({
              purchaseActionAt: request.purchaseActionAt,
              updatedAt: request.updatedAt,
              status: request.status,
            }),
          }))}
          totalRecords={allRecords.length}
        />
      </div>
    </main>
  );
}
