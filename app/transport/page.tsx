import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import {
  buildTripDepartmentScopeFilter,
  buildTripRequestScopeFilter,
  getAuthorizedTripDepartmentScope,
  hasScopedTripPermission,
} from "@/lib/trips/access";
import {
  decodeSpecialRequirements,
  formatAddisDateTime,
} from "@/lib/department-auth";
import { TransportCannotFulfilButton } from "@/app/organization/requests/review-actions";

export default async function TransportDashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const authContext = await getAuthorizationContext();
  if (!authContext) notFound();

  if (isCustomRoleDashboardUser(authContext)) {
    redirect("/workspace");
  }

  const hasTransportAccess =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH) ||
    authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW) ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.MAINTENANCE_VIEW);

  if (!hasTransportAccess) notFound();

  const organizationId = authContext.organizationId;
  if (!organizationId) notFound();

  const canViewTrips =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH);
  const canViewVehicles =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW);
  const canViewDrivers =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW);

  const tripViewScope = getAuthorizedTripDepartmentScope(authContext, [
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_DISPATCH,
  ]);
  const requestScopeWhere = buildTripRequestScopeFilter(
    organizationId,
    tripViewScope,
  );
  const tripScopeWhere = buildTripDepartmentScopeFilter(
    organizationId,
    tripViewScope,
    "direct",
  );

  const [
    awaitingDispatchRequests,
    scheduledTripsCount,
    activeVehiclesCount,
    activeDriversCount,
  ] = await Promise.all([
    canViewTrips
      ? prisma.transportationRequest.findMany({
          where: {
            ...requestScopeWhere,
            status: "APPROVED",
            deletedAt: null,
            OR: [{ trip: { is: null } }, { trip: { status: "CANCELLED" } }],
          },
          orderBy: { requestedStart: "asc" },
          take: 15,
          include: {
            department: { select: { name: true } },
            requestedBy: {
              select: { firstName: true, lastName: true, email: true, phone: true },
            },
            reviewedBy: { select: { firstName: true, lastName: true, email: true } },
            trip: { select: { id: true, status: true } },
          },
        })
      : Promise.resolve([]),
    canViewTrips
      ? prisma.trip.count({
          where: {
            ...tripScopeWhere,
            status: { in: ["SCHEDULED", "IN_PROGRESS"] },
            deletedAt: null,
          },
        })
      : Promise.resolve(0),
    canViewVehicles
      ? prisma.vehicle.count({
          where: { organizationId, status: "ACTIVE", deletedAt: null },
        })
      : Promise.resolve(0),
    canViewDrivers
      ? prisma.driver.count({
          where: { organizationId, status: "ACTIVE", deletedAt: null },
        })
      : Promise.resolve(0),
  ]);

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-600 uppercase">
            Transport Operations Workspace
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Dispatch & Fleet Overview
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Schedule organization-approved transportation requests, assign eligible vehicles and drivers, and track active fleet trips.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {canViewTrips && (
            <Link
              href="/transport/trips"
              className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              Open Trip Scheduling ({awaitingDispatchRequests.length})
            </Link>
          )}
          {canViewVehicles && (
            <Link
              href="/transport/vehicles"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Vehicles ({activeVehiclesCount})
            </Link>
          )}
          {canViewDrivers && (
            <Link
              href="/transport/drivers"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Drivers ({activeDriversCount})
            </Link>
          )}
        </div>
      </section>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {canViewTrips && (
          <>
            <Link
              href="/transport/trips"
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-amber-300"
            >
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Awaiting Dispatch
              </p>
              <p className="mt-2 text-3xl font-bold text-amber-600">
                {awaitingDispatchRequests.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Approved requests requiring scheduling →
              </p>
            </Link>

            <Link
              href="/transport/trips"
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
            >
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Active & Scheduled Trips
              </p>
              <p className="mt-2 text-3xl font-bold text-blue-600">
                {scheduledTripsCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Trips currently underway or queued →
              </p>
            </Link>
          </>
        )}

        {canViewVehicles && (
          <Link
            href="/transport/vehicles"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300"
          >
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Active Vehicles
            </p>
            <p className="mt-2 text-3xl font-bold text-emerald-600">
              {activeVehiclesCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Vehicles available in fleet pool →
            </p>
          </Link>
        )}

        {canViewDrivers && (
          <Link
            href="/transport/drivers"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-400"
          >
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Active Drivers
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {activeDriversCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Verified drivers for assignment →
            </p>
          </Link>
        )}
      </div>

      {canViewTrips && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 p-6">
            <h3 className="text-lg font-bold text-slate-900">
              Ready for Trip Dispatch
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Organization-approved requests pending vehicle and driver assignment.
            </p>
          </div>

          {awaitingDispatchRequests.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                No approved requests awaiting dispatch
              </p>
              <p className="mt-1 text-xs text-slate-500">
                New requests approved by organization administrators will appear here for vehicle and driver scheduling.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {awaitingDispatchRequests.map((req) => {
                const specialReqs = decodeSpecialRequirements(
                  req.specialRequirements,
                );
                return (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                          {req.department.name}
                        </span>
                        <span className="text-xs text-slate-400">•</span>
                        <span className="text-xs text-slate-500">
                          Requested by {req.requestedBy.firstName}{" "}
                          {req.requestedBy.lastName}
                        </span>
                      </div>

                      <h4 className="text-base font-semibold text-slate-900">
                        {req.purpose}
                      </h4>

                      <p className="text-xs text-slate-500">
                        <span className="font-medium text-slate-700">
                          {req.origin}
                        </span>{" "}
                        →{" "}
                        <span className="font-medium text-slate-700">
                          {req.destination}
                        </span>{" "}
                        | Window: {formatAddisDateTime(req.requestedStart)} –{" "}
                        {formatAddisDateTime(req.requestedEnd)}
                      </p>

                      <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-500">
                        <span>👥 {req.passengerCount} passengers</span>
                        {specialReqs.vehiclePreference && (
                          <span>
                            • Pref: {specialReqs.vehiclePreference.replace("_", " ")}
                          </span>
                        )}
                        {specialReqs.tripType && (
                          <span>• {specialReqs.tripType.replace("_", " ")}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {hasScopedTripPermission(
                        authContext,
                        PERMISSIONS.TRIPS_DISPATCH,
                        organizationId,
                        req.departmentId,
                      ) ? (
                        <>
                          <Link
                            href={`/transport/trips/schedule/${req.id}`}
                            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
                          >
                            Schedule & Assign
                          </Link>
                          <TransportCannotFulfilButton requestId={req.id} />
                        </>
                      ) : (
                        <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
                          Awaiting Transport Manager
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
