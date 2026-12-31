import LiveTrackingWorkspace from "@/components/tracking/live-tracking-workspace";
import {
  getOrganizationAlertFocusContext,
  getOrganizationGeofenceById,
} from "@/lib/geofences/service";
import { requireOperationalGpsPageContext } from "@/lib/gps/access";
import {
  getLiveFleetSnapshot,
  listGpsDeviceAuditEvents,
} from "@/lib/gps/query-service";
import { hasGpsReportsAuthority, PERMISSIONS } from "@/lib/rbac";
import "@/app/transport/tracking/tracking-page.css";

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

  const rawVehicleId =
    typeof params.vehicleId === "string" ? params.vehicleId.trim() : null;
  const rawFocusGeofenceId =
    typeof params.focusGeofenceId === "string"
      ? params.focusGeofenceId.trim()
      : null;
  const rawAlertId =
    typeof params.alertId === "string" ? params.alertId.trim() : null;

  // Fetch ONLY the vehicles, audit trail, optional single Focus Fence, and optional single Alert Focus.
  // Never fetch all geofences on initial SSR (lazy "Zones" eye toggle handles optional full-list loading).
  const [vehicles, audits, focusGeofence, alertFocus] = await Promise.all([
    getLiveFleetSnapshot(context.organizationId),
    listGpsDeviceAuditEvents(context.organizationId, { limit: 40 }),
    rawFocusGeofenceId
      ? getOrganizationGeofenceById(context.organizationId, rawFocusGeofenceId)
      : Promise.resolve(null),
    rawAlertId
      ? getOrganizationAlertFocusContext(
          context.organizationId,
          context.userId,
          rawAlertId,
        )
      : Promise.resolve(null),
  ]);

  const verifiedDeepLinkedVehicleId =
    rawVehicleId && vehicles.some((v) => v.vehicleId === rawVehicleId)
      ? rawVehicleId
      : null;

  return (
    <LiveTrackingWorkspace
      organizationName={context.organizationName}
      initialVehicles={vehicles}
      initialSelectedVehicleId={verifiedDeepLinkedVehicleId}
      initialDeepLinkedVehicleId={verifiedDeepLinkedVehicleId}
      initialFocusGeofence={focusGeofence}
      initialAlertFocus={alertFocus}
      initialAudits={audits.map((a) => ({
        id: a.id,
        action: a.action,
        actorLabel: a.actorLabel,
        reason: a.reason,
        createdAt: a.createdAt.toISOString(),
        deviceIdentifier: a.gpsDevice?.deviceIdentifier ?? null,
        vehicleRegistrationNumber: a.vehicle?.registrationNumber ?? null,
      }))}
      canManage={context.canManage}
      canOverride={context.canOverride}
      canViewReports={hasGpsReportsAuthority(context.authContext)}
    />
  );
}
