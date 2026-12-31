import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  hasScopedTripPermission,
  hasTransportDispatchAuthority,
} from "@/lib/trips/access";
import { getSchedulingCandidatesForWindow } from "@/lib/trips/scheduling-service";
import {
  decodeSpecialRequirements,
  formatAddisDateTime,
  isUuid,
  toAddisDateTimeLocalValue,
} from "@/lib/department-auth";
import {
  calculateRoute,
  type RouteCalculationResult,
} from "@/lib/locations/location-service";
import "../../../transport-detail-pages.css";
import {
  estimateFuelConsumption,
  type FuelActor,
} from "@/lib/fuel/estimation-service";
import {
  ScheduleOrReassignTripForm,
  TransportManagerRequestActionsPanel,
} from "../../trip-forms";

type PageProps = {
  params: Promise<{ requestId: string }>;
};

export default async function ScheduleApprovedRequestPage({
  params,
}: PageProps) {
  const authContext = await getAuthorizationContext();
  if (!authContext) redirect("/login");
  if (!authContext.organizationId) notFound();

  const { requestId } = await params;
  if (!isUuid(requestId)) notFound();

  const hasAccess = hasTransportDispatchAuthority(authContext);

  if (!hasAccess) {
    if (
      authContext.hasPermission(PERMISSIONS.ORG_VIEW) &&
      authContext.hasPermission(PERMISSIONS.REQUESTS_VIEW)
    ) {
      redirect(`/organization/requests/${requestId}`);
    }
    notFound();
  }

  const organizationId = authContext.organizationId;

  const request = await prisma.transportationRequest.findFirst({
    where: {
      id: requestId,
      organizationId,
      status: "APPROVED",
      deletedAt: null,
    },
    include: {
      department: { select: { name: true } },
      requestedBy: {
        select: { firstName: true, lastName: true, email: true, phone: true },
      },
      reviewedBy: { select: { firstName: true, lastName: true, email: true } },
      trip: { select: { id: true, status: true } },
    },
  });

  if (!request) notFound();

  if (
    !hasScopedTripPermission(
      authContext,
      PERMISSIONS.TRIPS_DISPATCH,
      organizationId,
      request.departmentId,
    )
  ) {
    notFound();
  }

  if (request.trip && request.trip.status !== "CANCELLED") {
    redirect(`/transport/trips/${request.trip.id}`);
  }

  // Calculate route distance and optional fuel estimate for the request's origin/destination
  let routeResult: RouteCalculationResult | null = null;
  let fuelEstimate:
    | {
        estimatedLiters: number;
        consumptionKmPerLiter: number;
        source: string;
        vehicleRegistration: string | null;
      }
    | null = null;

  try {
    routeResult = await calculateRoute({
      organizationId,
      origin: request.origin,
      destination: request.destination,
      journeyType: "ONE_WAY",
    });
  } catch {
    // Route calculation failure is non-fatal; UI will show route without distance
  }

  const meta = decodeSpecialRequirements(request.specialRequirements);
  const canCancel = hasScopedTripPermission(
    authContext,
    PERMISSIONS.TRIPS_CANCEL,
    organizationId,
    request.departmentId,
  );

  const { vehicles: evaluatedVehicles, drivers: evaluatedDrivers } =
    await getSchedulingCandidatesForWindow({
      organizationId,
      scheduledStart: request.requestedStart,
      scheduledEnd: request.requestedEnd,
      passengerCount: request.passengerCount,
      vehiclePreference: meta.vehiclePreference,
    });

  const requesterName =
    [request.requestedBy.firstName, request.requestedBy.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    request.requestedBy.email ||
    "Department User";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          href="/transport/trips"
          className="text-xs font-semibold text-blue-600 hover:underline"
        >
          ← Back to Trip Scheduling Queue
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-900">
            Schedule Trip: {request.purpose}
          </h1>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-xs font-semibold text-emerald-800">
            APPROVED
          </span>
          {meta.priority === "URGENT" && (
            <span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
              URGENT
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Department: <strong>{request.department.name}</strong> • Requester:{" "}
          {requesterName}
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid gap-4 text-xs sm:grid-cols-4">
          <div>
            <p className="font-semibold text-slate-500 uppercase">Route</p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {request.origin} → {request.destination}
            </p>
            {routeResult && (
              <p className="mt-0.5 text-xs text-slate-500">
                {routeResult.totalDistanceKm.toFixed(1)} km • {routeResult.provider}
              </p>
            )}
          </div>
          <div>
            <p className="font-semibold text-slate-500 uppercase">
              Requested Window (EAT)
            </p>
            <p className="mt-1 font-medium text-slate-900">
              {formatAddisDateTime(request.requestedStart)}
            </p>
            <p className="text-slate-500">
              to {formatAddisDateTime(request.requestedEnd)}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-500 uppercase">
              Passengers & Pref
            </p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {request.passengerCount} pax ({meta.vehiclePreference})
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-500 uppercase">
              On-Site Contact
            </p>
            <p className="mt-1 font-medium text-slate-900">
              {meta.contactName || requesterName}
            </p>
            <p className="text-slate-500">
              {meta.contactPhone || request.requestedBy.phone || "No phone"}
            </p>
          </div>
        </div>

        {meta.adminReviewNote && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950">
            <strong>Organization Admin Dispatch Note:</strong>{" "}
            {meta.adminReviewNote}
          </div>
        )}
      </section>

      {routeResult && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-xs font-semibold text-slate-500 uppercase mb-3">
            Route & Fuel Estimate
          </h2>
          <div className="grid gap-4 text-xs sm:grid-cols-4">
            <div>
              <p className="font-semibold text-slate-500 uppercase">Distance</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {routeResult.totalDistanceKm.toFixed(1)} km
              </p>
              <p className="text-slate-500">{routeResult.provider}</p>
            </div>
            <div>
              <p className="font-semibold text-slate-500 uppercase">Journey Type</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                One Way
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-500 uppercase">Fuel Estimate</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                Select vehicle
              </p>
              <p className="text-slate-500">Litres shown on vehicle selection</p>
            </div>
            <div>
              <p className="font-semibold text-slate-500 uppercase">Legs</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {routeResult.legs.length}
              </p>
              <p className="text-slate-500">Route segments</p>
            </div>
          </div>
        </section>
      )}

      <ScheduleOrReassignTripForm
        mode="schedule"
        requestId={request.id}
        expectedUpdatedAt={request.updatedAt.toISOString()}
        initialScheduledStart={toAddisDateTimeLocalValue(
          request.requestedStart,
        )}
        initialScheduledEnd={toAddisDateTimeLocalValue(request.requestedEnd)}
        initialNotes={meta.adminReviewNote || ""}
        vehicles={evaluatedVehicles}
        drivers={evaluatedDrivers}
      />

      <TransportManagerRequestActionsPanel
        requestId={request.id}
        expectedUpdatedAt={request.updatedAt.toISOString()}
        hasScheduledTrip={false}
        hasInProgressOrCompletedTrip={false}
        canDispatch={true}
        canCancel={canCancel}
      />
    </div>
  );
}