import Link from "next/link";
import { createVehicle } from "@/app/transport/vehicles/actions";
import VehicleForm from "@/components/vehicles/vehicle-form";
import { listOrganizationGpsDevices } from "@/lib/gps/device-service";
import { requireVehicleContext } from "@/lib/vehicles/access";
import {
  getAuthorizationContext,
  hasOperationalGpsAuthority,
  requirePermission,
  PERMISSIONS,
} from "@/lib/rbac";

export default async function NewVehiclePage() {
  const [context, authContext] = await Promise.all([
    requireVehicleContext(),
    getAuthorizationContext(),
  ]);
  if (!context.isSystemAdministrator) {
    await requirePermission(PERMISSIONS.VEHICLES_CREATE);
  }

  const canManageGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_MANAGE),
  );

  const organizationDevices = canManageGps
    ? await listOrganizationGpsDevices(context.organizationId)
    : [];

  return (
    <main className="mx-auto max-w-4xl space-y-6 bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6 min-h-screen">
      <header>
        <Link
          href="/transport/vehicles"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-600 dark:bg-slate-700 px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-slate-700 dark:hover:bg-slate-600 hover:text-white/80 hover:shadow-lg cursor-pointer"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Vehicles
        </Link>

        <div className="mt-6 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="flex items-start gap-6">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
              <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
                <circle cx="7" cy="17" r="2" />
                <path d="M9 17h6" />
                <circle cx="17" cy="17" r="2" />
              </svg>
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold text-slate-950 dark:text-slate-50">Register a Vehicle</h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Add vehicle details and optionally assign or register a GPS device for your organization
              </p>
            </div>
          </div>
        </div>
      </header>
      <VehicleForm
        action={createVehicle}
        cancelHref="/transport/vehicles"
        submitLabel="Register vehicle"
        canManageGps={canManageGps}
        gpsPermissionNote={
          context.isSystemAdministrator
            ? "System Administrators cannot modify operational GPS devices. Sign in as a Transport Manager to assign or register GPS trackers."
            : undefined
        }
        organizationDevices={organizationDevices.map((d) => ({
          id: d.id,
          deviceIdentifier: d.deviceIdentifier,
          deviceModel: d.deviceModel,
          sourceType: d.sourceType,
          status: d.status,
          effectiveConnectionStatus: d.effectiveConnectionStatus,
          isPrimary: d.isPrimary,
          vehicleId: d.vehicleId,
          vehicleRegistrationNumber: d.vehicleRegistrationNumber,
          lastSeenAt: d.lastSeenAt,
        }))}
      />
    </main>
  );
}
