import LiveTrackingWorkspace from "@/components/tracking/live-tracking-workspace";
import {
  listOrganizationGeofenceEvents,
  listOrganizationGeofences,
  listOrganizationVehiclesForGeofenceSelector,
} from "@/lib/geofences/service";
import { requireOperationalGpsPageContext } from "@/lib/gps/access";
import {
  getLiveFleetSnapshot,
  listGpsDeviceAuditEvents,
} from "@/lib/gps/query-service";
import { PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function LiveTrackingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireOperationalGpsPageContext(PERMISSIONS.GPS_VIEW),
  ]);

  const requestedVehicleId =
    typeof params.vehicleId === "string" ? params.vehicleId : null;
  const requestedGeofenceId =
    typeof params.geofenceId === "string" ? params.geofenceId : null;
  const requestedTab =
    params.tab === "geofences" || params.tab === "events"
      ? params.tab
      : "fleet";

  const [vehicles, audits, geofences, geofenceVehicles, initialGeofenceEvents] =
    await Promise.all([
      getLiveFleetSnapshot(context.organizationId),
      listGpsDeviceAuditEvents(context.organizationId, { limit: 40 }),
      listOrganizationGeofences(context.organizationId),
      listOrganizationVehiclesForGeofenceSelector(context.organizationId),
      listOrganizationGeofenceEvents(context.organizationId, {
        geofenceId: requestedGeofenceId ?? undefined,
        vehicleId: requestedVehicleId ?? undefined,
        page: 1,
        pageSize: 20,
      }).catch(() => ({
        events: [],
        totalCount: 0,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      })),
    ]);

  return (
    <LiveTrackingWorkspace
      organizationName={context.organizationName}
      initialVehicles={vehicles}
      initialSelectedVehicleId={requestedVehicleId}
      initialAudits={audits.map((a) => ({
        id: a.id,
        action: a.action,
        actorLabel: a.actorLabel,
        reason: a.reason,
        createdAt: a.createdAt.toISOString(),
        deviceIdentifier: a.gpsDevice?.deviceIdentifier ?? null,
        vehicleRegistrationNumber: a.vehicle?.registrationNumber ?? null,
      }))}
      initialGeofences={geofences}
      initialGeofenceVehicles={geofenceVehicles}
      initialGeofenceEvents={initialGeofenceEvents}
      initialTab={requestedTab}
      initialSelectedGeofenceId={requestedGeofenceId}
      canManage={context.canManage}
      canOverride={context.canOverride}
    />
  );
}
