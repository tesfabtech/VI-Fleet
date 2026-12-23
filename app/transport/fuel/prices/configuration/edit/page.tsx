import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS, requireAuthorizationContext } from "@/lib/rbac";
import { updateFuelConsumptionConfiguration } from "../../actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

export default async function EditFuelConsumptionConfigurationPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) notFound();

  const canConfigure =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PRICE_MANAGE, {
      organizationId: context.organizationId,
    }) ||
    context.hasPermission(PERMISSIONS.ORG_UPDATE, {
      organizationId: context.organizationId,
    });

  if (!canConfigure) notFound();

  const configuration = await prisma.organization.findUnique({
    where: { id: context.organizationId },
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

  if (!configuration) notFound();

  const updatedBy = configuration.fuelSettingsUpdatedBy
    ? [
        configuration.fuelSettingsUpdatedBy.firstName,
        configuration.fuelSettingsUpdatedBy.lastName,
      ]
        .filter(Boolean)
        .join(" ") ||
      configuration.fuelSettingsUpdatedBy.email ||
      "Authorized administrator"
    : null;

  return (
    <main className="space-y-5 p-4 sm:space-y-6 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={context.isSystemAdministrator}
        organizationId={context.organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <header>
        <Link
          href="/transport/fuel/prices"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Fuel Prices
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Edit Fuel Consumption Configuration
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Update the organization-specific values used for fuel request calculations.
        </p>
      </header>

      {value(params.error) && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{value(params.error)}</p>
        </div>
      )}

      <form
        action={updateFuelConsumptionConfiguration}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="grid gap-5 md:grid-cols-3">
          <div>
            <label
              htmlFor="smallVehicleConsumption"
              className="block text-sm font-semibold text-slate-800"
            >
              Small Vehicle Consumption Rate
            </label>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Estimated average fuel consumption for vehicles with fewer than 20 seats.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <input
                id="smallVehicleConsumption"
                name="smallVehicleConsumption"
                type="number"
                min="0.001"
                step="0.001"
                required
                defaultValue={configuration.smallVehicleConsumptionLPer100Km.toString()}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <span className="text-xs font-medium text-slate-500">L/100 km</span>
            </div>
          </div>

          <div>
            <label
              htmlFor="largeVehicleConsumption"
              className="block text-sm font-semibold text-slate-800"
            >
              Large Vehicle Consumption Rate
            </label>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Estimated average fuel consumption for vehicles with 20 or more seats.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <input
                id="largeVehicleConsumption"
                name="largeVehicleConsumption"
                type="number"
                min="0.001"
                step="0.001"
                required
                defaultValue={configuration.largeVehicleConsumptionLPer100Km.toString()}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <span className="text-xs font-medium text-slate-500">L/100 km</span>
            </div>
          </div>

          <div>
            <label
              htmlFor="fuelReservePercent"
              className="block text-sm font-semibold text-slate-800"
            >
              Reserve Allowance
            </label>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Additional percentage of the base fuel quantity for operational variations.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <input
                id="fuelReservePercent"
                name="fuelReservePercent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                required
                defaultValue={configuration.fuelReservePercent.toString()}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <span className="text-xs font-medium text-slate-500">%</span>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-lg bg-slate-50 p-4">
          <p className="text-xs font-semibold text-slate-700">Reserve Fuel Quantity</p>
          <p className="mt-1 text-xs text-slate-500">
            Automatically calculated for each fuel request: Base Fuel Quantity × Reserve
            Allowance Percentage ÷ 100. It is not manually configured.
          </p>
        </div>

        {updatedBy && (
          <p className="mt-4 text-xs text-slate-500">
            Last updated {configuration.updatedAt.toLocaleString()} by {updatedBy}.
          </p>
        )}

        <div className="mt-5 flex justify-end gap-3">
          <Link
            href="/transport/fuel/prices"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
          >
            Cancel
          </Link>
          <button
            type="submit"
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Update Configuration
          </button>
        </div>
      </form>
    </main>
  );
}
