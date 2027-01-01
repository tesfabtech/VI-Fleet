import Link from "next/link";
import { notFound } from "next/navigation";
import { updateVehicle } from "@/app/transport/vehicles/actions";
import VehicleForm from "@/components/vehicles/vehicle-form";
import { listOrganizationGpsDevices } from "@/lib/gps/device-service";
import { requireVehicleContext } from "@/lib/vehicles/access";
import { prisma } from "@/lib/prisma";
import {
  getAuthorizationContext,
  hasOperationalGpsAuthority,
  requirePermission,
  PERMISSIONS,
} from "@/lib/rbac";
import "../../../transport-detail-pages.css";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function EditVehiclePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query, context, authContext] = await Promise.all([
    params,
    searchParams,
    requireVehicleContext(),
    getAuthorizationContext(),
  ]);
  if (!context.isSystemAdministrator) {
    await requirePermission(PERMISSIONS.VEHICLES_UPDATE);
  }
  if (!UUID_RE.test(id)) notFound();

  const vehicle = await prisma.vehicle.findFirst({
    where: {
      id,
      organizationId: context.organizationId,
      deletedAt: null,
    },
  });
  if (!vehicle) notFound();

  const canManageGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_MANAGE),
  );

  const organizationDevices = canManageGps
    ? await listOrganizationGpsDevices(context.organizationId)
    : [];

  const toOption = (d: (typeof organizationDevices)[number]) => ({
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
  });

  const assignedDevices = organizationDevices
    .filter((d) => d.vehicleId === vehicle.id)
    .map(toOption);

  const returnFrom = typeof query.from === "string" ? query.from : undefined;
  const cancelHref =
    returnFrom === "list"
      ? "/transport/vehicles"
      : `/transport/vehicles/${vehicle.id}`;
  const backLabel =
    returnFrom === "list" ? "← Back to vehicles" : "← Back to vehicle";

  return (
    <main className="min-h-screen p-4 pb-12 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Back Navigation */}
        <Link
          href={cancelHref}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
        >
          <svg
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 19l-7-7 7-7"
            />
          </svg>
          {backLabel}
        </Link>

        {/* Page Header */}
        <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30 lg:p-8">
          <div className="flex items-start gap-6">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-100/80 dark:bg-blue-900/40 p-3 shadow-sm">
              <svg
                className="h-9 w-9 text-blue-600 dark:text-blue-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Edit {vehicle.registrationNumber}
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Update vehicle specifications, operational status, and GPS tracking configuration.
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <VehicleForm
          action={updateVehicle}
          values={{
            id: vehicle.id,
            registrationNumber: vehicle.registrationNumber,
            vin: vehicle.vin,
            make: vehicle.make,
            model: vehicle.model,
            year: vehicle.year,
            color: vehicle.color,
            vehicleType: vehicle.vehicleType,
            status: vehicle.status,
            availability: vehicle.availability,
            fuelType: vehicle.fuelType,
            seatingCapacity: vehicle.seatingCapacity,
            currentOdometer: vehicle.currentOdometer?.toString(),
            serviceMileage: vehicle.serviceMileage?.toString(),
            notes: vehicle.notes,
          }}
          cancelHref={cancelHref}
          submitLabel="Save vehicle changes"
          canManageGps={canManageGps}
          gpsPermissionNote={
            context.isSystemAdministrator
              ? "System Administrators cannot modify operational GPS devices. Sign in as a Transport Manager to change GPS assignments."
              : undefined
          }
          assignedDevices={assignedDevices}
          organizationDevices={organizationDevices.map(toOption)}
          returnFrom={returnFrom}
        />
      </div>
    </main>
  );
}
