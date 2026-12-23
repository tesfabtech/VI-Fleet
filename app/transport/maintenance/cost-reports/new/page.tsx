import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { formatCurrencyAmount } from "@/components/energy/energy-badges";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

export default async function NewMaintenanceCostReportPage({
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

  const canCreate =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_CREATE, {
      organizationId,
    });
  if (!canCreate) {
    notFound();
  }

  const maintenanceRequestIdParam = value(params.maintenanceRequestId).trim();
  const initialMaintenanceRequestId = isValidUuid(maintenanceRequestIdParam)
    ? maintenanceRequestIdParam
    : "";

  // Fetch approved/completed maintenance requests for the dropdown
  let maintenanceRequests: Array<{
    id: string;
    vehicleRegistration: string;
    title: string;
    estimatedCost: string;
    status: string;
    requestedById: string;
  }> = [];
  let requestsError: string | null = null;

  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests?status=APPROVED`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = await res.json();
      maintenanceRequests = (data.requests || []).filter(
        (r: any) => r.organizationId === organizationId,
      );
      // Also include COMPLETED requests that don't yet have a cost report
      const res2 = await fetch(
        `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests?status=COMPLETED`,
        { cache: "no-store" },
      );
      if (res2.ok) {
        const data2 = await res2.json();
        const completed = (data2.requests || []).filter(
          (r: any) => r.organizationId === organizationId && !r.hasCostReport,
        );
        maintenanceRequests.push(...completed);
      }
    } else {
      requestsError = "Failed to load maintenance requests.";
    }
  } catch (err) {
    requestsError = err instanceof Error ? err.message : "Failed to load maintenance requests.";
  }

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
          href="/transport/maintenance/cost-reports"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Cost Reports
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Submit Maintenance Cost Report
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Record the actual maintenance cost after service is completed. Actual
          values are compared against the original estimate. You cannot verify
          your own report.
        </p>
      </header>

      {requestsError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{requestsError}</p>
        </div>
      )}

      {maintenanceRequests.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            No approved or completed maintenance requests available. A cost
            report can only be linked to an APPROVED or COMPLETED maintenance
            request. Create and approve a maintenance request first.
          </p>
        </div>
      )}

      <form
        action={async (formData: FormData): Promise<void> => {
          const maintenanceRequestId = formData.get(
            "maintenanceRequestId",
          ) as string;
          const vehicleId = formData.get("vehicleId") as string;
          const maintenanceRecordId =
            (formData.get("maintenanceRecordId") as string) || undefined;
          const actualCost = formData.get("actualCost") as string;
          const partsCost = (formData.get("partsCost") as string) || undefined;
          const labourCost = (formData.get("labourCost") as string) || undefined;
          const otherCharges = (formData.get("otherCharges") as string) || undefined;
          const serviceProvider =
            (formData.get("serviceProvider") as string) || undefined;
          const serviceDate = formData.get("serviceDate") as string;
          const odometer = (formData.get("odometer") as string) || undefined;
          const description =
            (formData.get("description") as string) || undefined;

          if (!maintenanceRequestId || !isValidUuid(maintenanceRequestId)) {
            return;
          }
          if (!vehicleId || !isValidUuid(vehicleId)) {
            return;
          }
          const cost = Number(actualCost);
          if (!Number.isFinite(cost) || cost < 0) {
            return;
          }

          const res = await fetch(
            `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                maintenanceRequestId,
                vehicleId,
                maintenanceRecordId,
                actualCost: cost,
                partsCost: partsCost ? Number(partsCost) : undefined,
                labourCost: labourCost ? Number(labourCost) : undefined,
                otherCharges: otherCharges ? Number(otherCharges) : undefined,
                serviceProvider,
                serviceDate: serviceDate || new Date().toISOString(),
                odometer: odometer ? Number(odometer) : null,
                description,
              }),
            },
          );

          if (res.ok) {
            return;
          } else {
            const err = await res.json().catch(() => ({}));
            return;
          }
        }}
        className="space-y-4"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">
            Cost Report Details
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Maintenance Request <span className="text-red-500">*</span>
              </label>
              <select
                name="maintenanceRequestId"
                defaultValue={initialMaintenanceRequestId}
                required
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">
                  Select an approved maintenance request...
                </option>
                {maintenanceRequests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.vehicleRegistration} · {r.title} · est.
                    {formatCurrencyAmount(r.estimatedCost)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Vehicle <span className="text-red-500">*</span>
              </label>
              <input name="vehicleId" type="hidden" />
              <select
                name="vehicleId"
                required
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">Select vehicle...</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Maintenance Record (optional)
              </label>
              <input
                name="maintenanceRecordId"
                placeholder="Maintenance record UUID"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Actual Cost <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">
                  ETB
                </span>
                <input
                  name="actualCost"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  className="rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Parts Cost
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">
                  ETB
                </span>
                <input
                  name="partsCost"
                  type="number"
                  step="0.01"
                  min="0"
                  className="rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Labour Cost
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">
                  ETB
                </span>
                <input
                  name="labourCost"
                  type="number"
                  step="0.01"
                  min="0"
                  className="rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Other Charges
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">
                  ETB
                </span>
                <input
                  name="otherCharges"
                  type="number"
                  step="0.01"
                  min="0"
                  className="rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Service Provider
              </label>
              <input
                name="serviceProvider"
                placeholder="e.g., Auto Service Center"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Odometer Reading (optional)
              </label>
              <input
                name="odometer"
                type="number"
                step="0.01"
                min="0"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Service Date
              </label>
              <input
                name="serviceDate"
                type="datetime-local"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Description
              </label>
              <textarea
                name="description"
                rows={3}
                placeholder="Description of work performed"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              ></textarea>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Link
            href="/transport/maintenance/cost-reports"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Submit Cost Report
          </button>
        </div>
      </form>
    </main>
  );
}
