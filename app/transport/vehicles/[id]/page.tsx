import Link from "next/link";
import { notFound } from "next/navigation";
import {
  VehicleAvailability,
  VehicleStatus,
  type VehicleTrackingStatus,
} from "@prisma/client";
import { requireVehicleContext } from "@/lib/vehicles/access";
import { prisma } from "@/lib/prisma";
import {
  getAuthorizationContext,
  hasOperationalGpsAuthority,
  PERMISSIONS,
} from "@/lib/rbac";
import { listOrganizationGpsDevices } from "@/lib/gps/device-service";
import { computeVehicleTrackingStatus } from "@/lib/gps/failover-service";
import {
  formatCoordinatePair,
  formatHeadingDisplay,
  formatRelativeAge,
  formatSpeedDisplay,
} from "@/lib/gps/live-map-helpers";
import { listGpsDeviceAuditEvents } from "@/lib/gps/query-service";
import DeviceManagementPanel from "@/components/tracking/device-management-panel";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const statusStyles: Record<VehicleStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800",
  INACTIVE: "bg-slate-100 text-slate-700",
  MAINTENANCE: "bg-amber-100 text-amber-800",
};

const availabilityStyles: Record<VehicleAvailability, string> = {
  AVAILABLE: "bg-blue-100 text-blue-800",
  ASSIGNED: "bg-violet-100 text-violet-800",
  UNAVAILABLE: "bg-slate-100 text-slate-700",
};

const trackingBadgeStyles: Record<VehicleTrackingStatus, string> = {
  LIVE: "bg-emerald-100 text-emerald-800",
  STALE: "bg-orange-100 text-orange-800",
  DISCONNECTED: "bg-red-100 text-red-800",
  UNTRACKED: "bg-slate-100 text-slate-700",
};

function badge(style: string) {
  return `inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${style}`;
}

function formatDate(date: Date | null | undefined) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Addis_Ababa",
  }).format(date);
}

function value(input: string | string[] | undefined) {
  return typeof input === "string" ? input : "";
}

export default async function VehicleDetailsPage({
  params,
  searchParams,
}: Props) {
  const [{ id }, query, context, authContext] = await Promise.all([
    params,
    searchParams,
    requireVehicleContext(),
    getAuthorizationContext(),
  ]);
  if (!UUID_RE.test(id)) notFound();

  const canEdit =
    context.isSystemAdministrator ||
    (authContext?.hasPermission(PERMISSIONS.VEHICLES_UPDATE) ?? false);
  const canViewGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_VIEW),
  );
  const canManageGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_MANAGE),
  );
  const canOverrideGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_OVERRIDE),
  );

  const vehicle = await prisma.vehicle.findFirst({
    where: {
      id,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    include: {
      organization: { select: { name: true, code: true } },
      trackingState: {
        include: {
          activeGpsDevice: true,
        },
      },
      gpsDevices: {
        where: { deletedAt: null },
        orderBy: [{ isPrimary: "desc" }, { priority: "asc" }, { createdAt: "asc" }],
      },
      trips: {
        where: {
          organizationId: context.organizationId,
          deletedAt: null,
        },
        orderBy: [{ scheduledStart: "desc" }, { createdAt: "desc" }],
        take: 10,
        include: {
          driver: {
            select: { id: true, firstName: true, lastName: true, phone: true },
          },
          transportationRequest: {
            select: { purpose: true, origin: true, destination: true },
          },
        },
      },
    },
  });
  if (!vehicle) notFound();

  const [gpsDevices, gpsAudits] = canViewGps
    ? await Promise.all([
        listOrganizationGpsDevices(context.organizationId, {
          vehicleId: vehicle.id,
        }),
        listGpsDeviceAuditEvents(context.organizationId, {
          vehicleId: vehicle.id,
          limit: 20,
        }),
      ])
    : [[], []];

  const activeTrip =
    vehicle.trips.find((t) => t.status === "IN_PROGRESS") ?? null;
  const scheduledTrips = vehicle.trips.filter((t) => t.status === "SCHEDULED");
  const recentTrips = vehicle.trips.filter(
    (t) => t.status !== "IN_PROGRESS" && t.status !== "SCHEDULED",
  );
  const currentDriver =
    activeTrip?.driver ?? scheduledTrips[0]?.driver ?? null;

  const activeDeviceRow =
    vehicle.trackingState?.activeGpsDevice ??
    vehicle.gpsDevices.find(
      (d) => d.id === vehicle.trackingState?.activeGpsDeviceId,
    ) ??
    null;

  const computedTracking = computeVehicleTrackingStatus({
    state: vehicle.trackingState,
    activeDevice: activeDeviceRow,
    now: new Date(),
  });

  const lastLat =
    vehicle.trackingState?.latitude !== null &&
    vehicle.trackingState?.latitude !== undefined
      ? Number(vehicle.trackingState.latitude)
      : null;
  const lastLon =
    vehicle.trackingState?.longitude !== null &&
    vehicle.trackingState?.longitude !== undefined
      ? Number(vehicle.trackingState.longitude)
      : null;
  const lastSpeed =
    vehicle.trackingState?.speed !== null &&
    vehicle.trackingState?.speed !== undefined
      ? Number(vehicle.trackingState.speed)
      : null;
  const lastHeading =
    vehicle.trackingState?.heading !== null &&
    vehicle.trackingState?.heading !== undefined
      ? Number(vehicle.trackingState.heading)
      : null;

  const success = value(query.success);
  const fromList = value(query.from) === "list";

  const details = [
    ["Registration number", vehicle.registrationNumber],
    ["Organization", vehicle.organization.name],
    ["VIN", vehicle.vin ?? "—"],
    ["Make", vehicle.make ?? "—"],
    ["Model", vehicle.model ?? "—"],
    ["Year", vehicle.year?.toString() ?? "—"],
    ["Color", vehicle.color ?? "—"],
    ["Vehicle type / category", vehicle.vehicleType ?? "—"],
    ["Operational status", vehicle.status.replaceAll("_", " ")],
    ["Availability", vehicle.availability.replaceAll("_", " ")],
    ["Fuel type", vehicle.fuelType ?? "—"],
    ["Seating capacity", vehicle.seatingCapacity?.toString() ?? "—"],
    ["Current odometer", vehicle.currentOdometer ? `${vehicle.currentOdometer.toString()} km` : "Not recorded"],
    ["Last service odometer", vehicle.lastServiceOdometer ? `${vehicle.lastServiceOdometer.toString()} km` : "Not recorded"],
    ["Service mileage interval", vehicle.serviceMileage ? `${vehicle.serviceMileage.toString()} km` : "Not set"],
    ["Next service odometer", vehicle.nextServiceOdometer ? `${vehicle.nextServiceOdometer.toString()} km` : "Not recorded"],
    ["Remaining mileage", vehicle.remainingMileage ? `${vehicle.remainingMileage.toString()} km` : "Not recorded"],
    ["Remaining mileage %", vehicle.remainingMileagePercentage ? `${vehicle.remainingMileagePercentage.toString()}%` : "Not recorded"],
    ["Created", formatDate(vehicle.createdAt)],
    ["Last updated", formatDate(vehicle.updatedAt)],
  ];

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      {success === "created" && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          Vehicle registered successfully.
        </p>
      )}
      {success === "updated" && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          Vehicle information updated.
        </p>
      )}

      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <Link
            href="/transport/vehicles"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to vehicles
          </Link>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-950">
              {vehicle.registrationNumber}
            </h1>
            <span className={badge(statusStyles[vehicle.status])}>
              {vehicle.status.replaceAll("_", " ")}
            </span>
            <span className={badge(availabilityStyles[vehicle.availability])}>
              {vehicle.availability.replaceAll("_", " ")}
            </span>
            {canViewGps ? (
              <span
                className={badge(
                  trackingBadgeStyles[computedTracking.trackingStatus],
                )}
              >
                GPS: {computedTracking.trackingStatus}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {[vehicle.year, vehicle.make, vehicle.model, vehicle.vehicleType]
              .filter(Boolean)
              .join(" ") || "Vehicle details"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewGps ? (
            <Link
              href={`/transport/tracking?vehicleId=${vehicle.id}`}
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open Live Tracking
            </Link>
          ) : null}
          {canEdit && (
            <Link
              href={`/transport/vehicles/${vehicle.id}/edit${fromList ? "?from=list" : ""}`}
              className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Edit vehicle
            </Link>
          )}
        </div>
      </header>

      {/* 1. Vehicle information */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-semibold text-slate-950">Vehicle information</h2>
        <dl className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {details.map(([label, detail]) => (
            <div key={label}>
              <dt className="text-sm text-slate-500">{label}</dt>
              <dd className="mt-1 break-words text-sm font-medium text-slate-900">
                {detail}
              </dd>
            </div>
          ))}
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-sm text-slate-500">Notes</dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm text-slate-900">
              {vehicle.notes || "—"}
            </dd>
          </div>
        </dl>
      </section>

      {/* 2. Tracking information */}
      {canViewGps ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-950">
                Tracking information
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Official latest GPS state for {vehicle.registrationNumber}.
              </p>
            </div>
            <span
              className={badge(
                trackingBadgeStyles[computedTracking.trackingStatus],
              )}
            >
              {computedTracking.trackingStatus}
            </span>
          </div>

          {lastLat === null || lastLon === null ? (
            <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              No GPS data received for this vehicle yet.
            </p>
          ) : (
            <dl className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-sm text-slate-500">Last GPS coordinates</dt>
                <dd className="mt-1 font-mono text-sm font-medium text-slate-900">
                  {formatCoordinatePair(lastLat, lastLon)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Last GPS update time</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {formatDate(vehicle.trackingState?.lastRecordedAt)} (
                  {formatRelativeAge(
                    vehicle.trackingState?.lastRecordedAt?.toISOString() ?? null,
                  )}
                  )
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">GPS source</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {vehicle.trackingState?.activeSourceType ?? "None"}
                  {activeDeviceRow
                    ? ` (${activeDeviceRow.deviceIdentifier})`
                    : ""}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Speed</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {formatSpeedDisplay(lastSpeed)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Heading</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {formatHeadingDisplay(lastHeading)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Movement status</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {vehicle.trackingState?.movementStatus ?? "UNKNOWN"}
                </dd>
              </div>
            </dl>
          )}
        </section>
      ) : null}

      {/* 3. Driver and trip information */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-semibold text-slate-950">
          Driver and trip information
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Current assigned driver
            </p>
            {currentDriver ? (
              <div className="mt-2 space-y-1 text-sm">
                <p className="font-semibold text-slate-900">
                  {currentDriver.firstName} {currentDriver.lastName}
                </p>
                <p className="text-slate-600">
                  Phone: {currentDriver.phone || "—"}
                </p>
                <p className="text-xs text-slate-500">
                  {activeTrip ? "Currently executing trip" : "Scheduled next trip"}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">No driver assigned.</p>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Current active trip
            </p>
            {activeTrip ? (
              <div className="mt-2 space-y-1 text-sm">
                <p className="font-semibold text-slate-900">
                  {activeTrip.transportationRequest.purpose}
                </p>
                <p className="text-slate-700">
                  {activeTrip.transportationRequest.origin} →{" "}
                  {activeTrip.transportationRequest.destination}
                </p>
                <p className="text-xs text-slate-500">
                  Started: {formatDate(activeTrip.actualStart)}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">No active trip.</p>
            )}
          </div>
        </div>

        <div className="mt-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Scheduled &amp; recent trips
          </h3>
          {scheduledTrips.length === 0 && recentTrips.length === 0 ? (
            <p className="mt-2 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
              No scheduled or recent trips recorded for this vehicle.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {[...scheduledTrips, ...recentTrips].map((trip) => (
                <article
                  key={trip.id}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {trip.transportationRequest.purpose}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {trip.transportationRequest.origin} →{" "}
                      {trip.transportationRequest.destination} • Driver:{" "}
                      {trip.driver.firstName} {trip.driver.lastName}
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 sm:text-right">
                    <p className="font-semibold text-slate-800">
                      {trip.status.replaceAll("_", " ")}
                    </p>
                    <p className="mt-0.5">{formatDate(trip.scheduledStart)}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. GPS device information & management */}
      {canViewGps ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-semibold text-slate-950">
                GPS device information
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {gpsDevices.length > 0
                  ? `${gpsDevices.length} persistent GPS ${gpsDevices.length === 1 ? "device" : "devices"} assigned to ${vehicle.registrationNumber}.`
                  : "No GPS device assigned."}
              </p>
            </div>
            {canEdit && canManageGps ? (
              <Link
                href={`/transport/vehicles/${vehicle.id}/edit${fromList ? "?from=list" : ""}`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Manage Assignment in Edit
              </Link>
            ) : null}
          </div>

          <DeviceManagementPanel
            vehicleId={vehicle.id}
            vehicleRegistrationNumber={vehicle.registrationNumber}
            devices={gpsDevices}
            activeGpsDeviceId={vehicle.trackingState?.activeGpsDeviceId ?? null}
            activeSourceType={vehicle.trackingState?.activeSourceType ?? null}
            isFallbackActive={vehicle.trackingState?.isFallbackActive ?? false}
            primaryRecoveredPending={
              vehicle.trackingState?.primaryRecoveredPending ?? false
            }
            manualOverrideDeviceId={
              vehicle.trackingState?.manualOverrideDeviceId ?? null
            }
            manualOverrideReason={
              vehicle.trackingState?.manualOverrideReason ?? null
            }
            audits={gpsAudits.map((a) => ({
              id: a.id,
              action: a.action,
              actorLabel: a.actorLabel,
              reason: a.reason,
              createdAt: a.createdAt.toISOString(),
              deviceIdentifier: a.gpsDevice?.deviceIdentifier ?? null,
              vehicleRegistrationNumber: a.vehicle?.registrationNumber ?? null,
            }))}
            canManage={canManageGps}
            canOverride={canOverrideGps}
          />
        </section>
      ) : null}
    </main>
  );
}
