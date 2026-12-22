import GeofencingWorkspace from "@/components/tracking/geofencing-workspace";
import {
  listOrganizationGeofenceEvents,
  listOrganizationGeofences,
  listOrganizationVehiclesForGeofenceSelector,
} from "@/lib/geofences/service";
import { requireOperationalGpsPageContext } from "@/lib/gps/access";
import { PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function GeofencingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireOperationalGpsPageContext(PERMISSIONS.GPS_VIEW),
  ]);

  const requestedGeofenceId =
    typeof params.geofenceId === "string" ? params.geofenceId : null;
  const requestedVehicleId =
    typeof params.vehicleId === "string" ? params.vehicleId : null;
  const requestedTab = params.tab === "events" ? "events" : "zones";

  const [geofences, vehicles, initialEvents] = await Promise.all([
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
    <GeofencingWorkspace
      organizationName={context.organizationName}
      initialGeofences={geofences}
      initialVehicles={vehicles}
      initialEvents={initialEvents}
      initialTab={requestedTab}
      initialSelectedGeofenceId={requestedGeofenceId}
      initialEventVehicleId={requestedVehicleId}
      canManage={context.canManage}
    />
  );
}
