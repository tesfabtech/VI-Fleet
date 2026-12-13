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
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <header>
        <Link
          href="/transport/vehicles"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to vehicles
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-slate-950">
          Register a vehicle
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Add vehicle details and optionally assign or register a GPS device
          for your organization.
        </p>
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
