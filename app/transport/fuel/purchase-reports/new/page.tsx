import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getFuelRequests } from "@/lib/fuel/request-service";
import FuelPurchaseReportForm from "./fuel-purchase-report-form";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

export default async function NewFuelPurchaseReportPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) notFound();

  const { organizationId, isSystemAdministrator } = context;
  const canCreate =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_CREATE, {
      organizationId,
    });
  if (!canCreate) notFound();

  const result = await getFuelRequests(organizationId, 1, 100, {
    completionStatus: "COMPLETED",
  });
  const fuelRequests = result.fuelRequests
    .filter((request) => !request.hasPurchaseReport)
    .map((request) => ({
      id: request.id,
      vehicleId: request.vehicleId,
      vehicleRegistration: request.vehicleRegistration,
      estimatedLiters: request.estimatedLiters.toString(),
      estimatedTotalCost: request.estimatedTotalCost.toString(),
    }));

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />
      <header>
        <Link
          href="/transport/fuel/purchase-reports"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Purchase Reports
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Submit Fuel Purchase Report
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Record the actual fuel purchase after refueling. Actual values are
          compared against the original estimate.
        </p>
      </header>

      {value(params.error) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{value(params.error)}</p>
        </div>
      )}

      {fuelRequests.length === 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            No completed fuel requests available for a purchase report.
          </p>
        </div>
      ) : (
        <FuelPurchaseReportForm
          fuelRequests={fuelRequests}
          initialFuelRequestId={value(params.fuelRequestId)}
        />
      )}
    </main>
  );
}
