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
import { ModernVehicleDetailHeader } from "@/components/vehicles/modern-vehicle-detail-header";
import { VehicleInformationCards } from "@/components/vehicles/vehicle-information-cards";
import "../../transport-detail-pages.css";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const statusStyles: Record<VehicleStatus, { bg: string; text: string; dot: string }> = {
  ACTIVE: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  INACTIVE: { bg: "bg-slate-50", text: "text-slate-600", dot: "bg-slate-400" },
  MAINTENANCE: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
};

const availabilityStyles: Record<VehicleAvailability, { bg: string; text: string; dot: string }> = {
  AVAILABLE: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  ASSIGNED: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500" },
  UNAVAILABLE: { bg: "bg-slate-50", text: "text-slate-600", dot: "bg-slate-400" },
};

const trackingBadgeStyles: Record<VehicleTrackingStatus, { bg: string; text: string; dot: string }> = {
  LIVE: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  STALE: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  DISCONNECTED: { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-500" },
  UNTRACKED: { bg: "bg-slate-50", text: "text-slate-600", dot: "bg-slate-400" },
};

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
      gpsDevices: true,
      trips: true,
    },
  });
  if (!vehicle) notFound();

  // Fetch related GPS devices and trips separately since they're one-to-one relations in the schema
  const [allGpsDevices, allTrips] = await Promise.all([
    prisma.gPSDevice.findMany({
      where: {
        organizationId: context.organizationId,
        vehicleId: vehicle.id,
        deletedAt: null,
      },
      orderBy: [{ isPrimary: "desc" }, { priority: "asc" }, { createdAt: "asc" }],
    }),
    prisma.trip.findMany({
      where: {
        organizationId: context.organizationId,
        vehicleId: vehicle.id,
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
    }),
  ]);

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
    allTrips.find((t) => t.status === "IN_PROGRESS") ?? null;
  const scheduledTrips = allTrips.filter((t) => t.status === "SCHEDULED");
  const recentTrips = allTrips.filter(
    (t) => t.status !== "IN_PROGRESS" && t.status !== "SCHEDULED",
  );
  const currentDriver =
    activeTrip?.driver ?? scheduledTrips[0]?.driver ?? null;

  const activeDeviceRow =
    vehicle.trackingState?.activeGpsDevice ??
    allGpsDevices.find(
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

  return (
    <main className="min-h-screen p-4 pb-12 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Success Messages */}
        {success === "created" && (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-800/40">
              <svg className="h-5 w-5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
              Vehicle registered successfully
            </p>
          </div>
        )}
        {success === "updated" && (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-800/40">
              <svg className="h-5 w-5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
              Vehicle information updated successfully
            </p>
          </div>
        )}

        {/* Modern Header */}
        <ModernVehicleDetailHeader
          vehicleId={vehicle.id}
          registrationNumber={vehicle.registrationNumber}
          vehicleDescription={[vehicle.year, vehicle.make, vehicle.model, vehicle.vehicleType]
            .filter(Boolean)
            .join(" ") || "Vehicle details"}
          status={vehicle.status}
          availability={vehicle.availability}
          trackingStatus={canViewGps ? computedTracking.trackingStatus : null}
          statusStyles={statusStyles}
          availabilityStyles={availabilityStyles}
          trackingBadgeStyles={trackingBadgeStyles}
          canEdit={canEdit}
          canViewGps={canViewGps}
          fromList={fromList}
        />

        {/* Vehicle Information Cards */}
        <VehicleInformationCards
          vehicle={vehicle}
          trackingState={vehicle.trackingState}
          activeDeviceRow={activeDeviceRow}
          computedTracking={computedTracking}
          lastLat={lastLat}
          lastLon={lastLon}
          lastSpeed={lastSpeed}
          lastHeading={lastHeading}
          currentDriver={currentDriver}
          activeTrip={activeTrip}
          scheduledTrips={scheduledTrips}
          recentTrips={recentTrips}
          canViewGps={canViewGps}
          formatDate={formatDate}
          formatCoordinatePair={formatCoordinatePair}
          formatRelativeAge={formatRelativeAge}
          formatSpeedDisplay={formatSpeedDisplay}
          formatHeadingDisplay={formatHeadingDisplay}
          trackingBadgeStyles={trackingBadgeStyles}
        />

        {/* GPS Device Management Panel (if applicable) */}
        {canManageGps && gpsDevices.length > 0 && (
          <DeviceManagementPanel
            vehicleId={vehicle.id}
            organizationId={context.organizationId}
            devices={gpsDevices}
            audits={gpsAudits}
            canManage={canManageGps}
            canOverride={canOverrideGps}
          />
        )}
      </div>
    </main>
  );
}
