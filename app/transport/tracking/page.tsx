import LiveTrackingWorkspace from "@/components/tracking/live-tracking-workspace";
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

  const [vehicles, audits] = await Promise.all([
    getLiveFleetSnapshot(context.organizationId),
    listGpsDeviceAuditEvents(context.organizationId, { limit: 40 }),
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
      canManage={context.canManage}
      canOverride={context.canOverride}
    />
  );
}
