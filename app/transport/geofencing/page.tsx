import GeofencingWorkspace from "@/components/tracking/geofencing-workspace";
import {
  listOrganizationGeofenceEvents,
  listOrganizationGeofences,
  listOrganizationVehiclesForGeofenceSelector,
} from "@/lib/geofences/service";
import { requireOperationalGpsPageContext } from "@/lib/gps/access";
import { hasGpsReportsAuthority, PERMISSIONS } from "@/lib/rbac";
import "@/app/transport/geofencing/geofencing-page.css";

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

  const verifiedGeofenceId =
    requestedGeofenceId && geofences.some((g) => g.id === requestedGeofenceId)
      ? requestedGeofenceId
      : null;
  const verifiedVehicleId =
    requestedVehicleId && vehicles.some((v) => v.id === requestedVehicleId)
      ? requestedVehicleId
      : null;
  const requestedTab =
    params.tab === "events" || (verifiedVehicleId && params.tab !== "zones")
      ? "events"
      : "zones";

  return (
    <GeofencingWorkspace
      organizationName={context.organizationName}
      initialGeofences={geofences}
      initialVehicles={vehicles}
      initialEvents={initialEvents}
      initialTab={requestedTab}
      initialSelectedGeofenceId={verifiedGeofenceId}
      initialEventVehicleId={verifiedVehicleId}
      canManage={context.canManage}
      canViewReports={hasGpsReportsAuthority(context.authContext)}
    />
  );
}
