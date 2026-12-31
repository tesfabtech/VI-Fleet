import "./trip-history-page.css";
import TripHistoryWorkspace from "@/components/tracking/trip-history-workspace";
import { requireGpsReportsPageContext } from "@/lib/gps/access";
import {
  getVehicleHistoricalRoute,
  listHistoricalTripsForVehicle,
  listHistoricalVehiclesForOrganization,
} from "@/lib/gps/history-service";
import { resolveHistoryAtWindow } from "@/lib/gps/deep-link";

export const dynamic = "force-dynamic";

export default async function TripHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireGpsReportsPageContext(),
  ]);

  const vehicles = await listHistoricalVehiclesForOrganization(
    context.organizationId,
  );

  const requestedVehicleId =
    typeof params.vehicleId === "string" &&
    vehicles.some((v) => v.id === params.vehicleId)
      ? params.vehicleId
      : (vehicles[0]?.id ?? "");

  const requestedTripId =
    typeof params.tripId === "string" ? params.tripId : "";
  const atWindow = resolveHistoryAtWindow(params.at);

  const initialTrips = requestedVehicleId
    ? await listHistoricalTripsForVehicle(
        context.organizationId,
        requestedVehicleId,
      ).catch(() => [])
    : [];

  const validInitialTripId = initialTrips.some((t) => t.id === requestedTripId)
    ? requestedTripId
    : "";

  const initialRoute = requestedVehicleId
    ? await getVehicleHistoricalRoute(context.organizationId, {
        vehicleId: requestedVehicleId,
        tripId: validInitialTripId || undefined,
        start: !validInitialTripId ? atWindow?.start.toISOString() : undefined,
        end: !validInitialTripId ? atWindow?.end.toISOString() : undefined,
      }).catch(() => null)
    : null;

  return (
    <TripHistoryWorkspace
      organizationName={context.organizationName}
      initialVehicles={vehicles}
      initialTrips={initialTrips}
      initialSelectedVehicleId={requestedVehicleId}
      initialSelectedTripId={validInitialTripId}
      initialFocusAt={atWindow?.targetIso ?? null}
      initialRoute={initialRoute}
    />
  );
}
