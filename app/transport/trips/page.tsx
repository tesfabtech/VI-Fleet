import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Prisma, TripStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  buildTripDepartmentScopeFilter,
  buildTripRequestScopeFilter,
  getAuthorizedDispatchDepartmentScope,
  getAuthorizedTripDepartmentScope,
  hasScopedTripPermission,
} from "@/lib/trips/access";
import {
  decodeSpecialRequirements,
  formatAddisDateTime,
} from "@/lib/department-auth";
import { TransportCannotFulfilButton } from "@/app/organization/requests/review-actions";
import {
  ManagerInterruptionReviewControl,
  ManagerCompletionReviewControl,
} from "@/components/transport/report-review-controls";
import { serializeCompletionReportForReview } from "@/lib/driver-trip/serializer";
import { DashboardView } from "./dashboard-view";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import { MasterTripTable, type MasterTripListItem } from "@/components/trips/master-trip-table";
import "@/styles/master-table.css";
import "@/app/transport/trips/trips-page.css";

const TRIP_STATUSES: TripStatus[] = [
  "SCHEDULED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

const tripStatusBadge: Record<TripStatus, string> = {
  SCHEDULED: "trips-badge trips-badge-scheduled",
  IN_PROGRESS: "trips-badge trips-badge-in-progress",
  COMPLETED: "trips-badge trips-badge-completed",
  CANCELLED: "trips-badge trips-badge-cancelled",
};

type PageProps = {
  searchParams: Promise<{
    tab?: string;
    status?: string;
    q?: string;
  }>;
};

export default async function TransportTripsPage({ searchParams }: PageProps) {
  const authContext = await getAuthorizationContext();
  if (!authContext) redirect("/login");
  if (!authContext.organizationId) notFound();

  const hasAccess =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH);

  if (!hasAccess) notFound();

  // Parse search params
  const params = await searchParams;
  
  // Navigation items for transport section
  const navItems = [
    {
      label: "Fleet Monitoring",
      href: "/transport/monitoring",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      label: "Vehicles",
      href: "/transport/vehicles",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
        </svg>
      ),
    },
    {
      label: "Drivers",
      href: "/transport/drivers",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      label: "Trips",
      href: "/transport/trips",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        </svg>
      ),
    },
  ];
  
  // Show dashboard view by default (no tab, status, or search query)
  if (!params.tab && !params.status && !params.q) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <MasterPageNavigation
          items={navItems}
          title="Trip Management"
          description="Schedule and manage transportation requests, monitor active trips, and review driver reports"
          organizationName={authContext.organizationName ?? undefined}
        />
        <DashboardView authContext={authContext} />
      </main>
    );
  }

  // Otherwise show detailed management view
  const organizationId = authContext.organizationId;
  const viewScope = getAuthorizedTripDepartmentScope(authContext, [
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_DISPATCH,
  ]);
  const dispatchScope = getAuthorizedDispatchDepartmentScope(authContext);
  const hasAnyDispatch =
    dispatchScope === "ALL" || dispatchScope.length > 0;
  const canViewVehicles =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.VEHICLES_VIEW, { organizationId });
  const canViewDrivers =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.DRIVERS_VIEW, { organizationId });

  const requestScopeWhere = buildTripRequestScopeFilter(
    organizationId,
    viewScope,
  ) as Prisma.TransportationRequestWhereInput;
  const tripScopeWhere = buildTripDepartmentScopeFilter(
    organizationId,
    viewScope,
    "direct",
  ) as Prisma.TripWhereInput;
  const reportScopeWhere = buildTripDepartmentScopeFilter(
    organizationId,
    viewScope,
    "viaTrip",
  );

  const activeTab =
    params.tab === "trips"
      ? "trips"
      : params.tab === "interruptions"
        ? "interruptions"
        : params.tab === "completions"
          ? "completions"
          : "queue";

  const statusFilter = TRIP_STATUSES.includes(params.status as TripStatus)
    ? (params.status as TripStatus)
    : undefined;
  const query = (params.q ?? "").trim().slice(0, 120);

  // Approved requests awaiting dispatch (either no trip yet, or previous trip was CANCELLED)
  const queueWhere: Prisma.TransportationRequestWhereInput = {
    ...requestScopeWhere,
    status: "APPROVED",
    deletedAt: null,
    OR: [{ trip: { is: null } }, { trip: { status: "CANCELLED" } }],
    ...(query
      ? {
        AND: [
          {
            OR: [
              { purpose: { contains: query, mode: "insensitive" } },
              { origin: { contains: query, mode: "insensitive" } },
              { destination: { contains: query, mode: "insensitive" } },
              {
                department: { name: { contains: query, mode: "insensitive" } },
              },
            ],
          },
        ],
      }
      : {}),
  };

  const tripsWhere: Prisma.TripWhereInput = {
    ...tripScopeWhere,
    deletedAt: null,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(query
      ? {
        AND: [
          {
            OR: [
              {
                transportationRequest: {
                  purpose: { contains: query, mode: "insensitive" },
                },
              },
              {
                transportationRequest: {
                  destination: { contains: query, mode: "insensitive" },
                },
              },
              {
                vehicle: {
                  registrationNumber: { contains: query, mode: "insensitive" },
                },
              },
              {
                driver: { firstName: { contains: query, mode: "insensitive" } },
              },
              {
                driver: { lastName: { contains: query, mode: "insensitive" } },
              },
            ],
          },
        ],
      }
      : {}),
  };

  const [
    readyToSchedule,
    trips,
    scheduledCount,
    inProgressCount,
    pendingInterruptionsCount,
    pendingCompletionsCount,
    interruptionReportsCount,
    completionReportsCount,
  ] = await Promise.all([
    prisma.transportationRequest.findMany({
      where: queueWhere,
      orderBy: { requestedStart: "asc" },
      take: 30,
      include: {
        department: { select: { name: true } },
        requestedBy: {
          select: { firstName: true, lastName: true, email: true, phone: true },
        },
        reviewedBy: { select: { firstName: true, lastName: true, email: true } },
        trip: { select: { id: true, status: true } },
      },
    }),
    prisma.trip.findMany({
      where: tripsWhere,
      orderBy: { scheduledStart: "desc" },
      take: 30,
      include: {
        transportationRequest: {
          select: {
            id: true,
            departmentId: true,
            purpose: true,
            origin: true,
            destination: true,
            passengerCount: true,
            department: { select: { name: true } },
          },
        },
        vehicle: {
          select: {
            registrationNumber: true,
            make: true,
            model: true,
            seatingCapacity: true,
          },
        },
        driver: {
          select: { firstName: true, lastName: true, phone: true },
        },
      },
    }),
    prisma.trip.count({
      where: { ...tripScopeWhere, status: "SCHEDULED", deletedAt: null },
    }),
    prisma.trip.count({
      where: { ...tripScopeWhere, status: "IN_PROGRESS", deletedAt: null },
    }),
    prisma.tripInterruptionReport.count({
      where: {
        ...(reportScopeWhere as Prisma.TripInterruptionReportWhereInput),
        status: "PENDING_REVIEW",
      },
    }),
    prisma.tripCompletionReport.count({
      where: {
        ...(reportScopeWhere as Prisma.TripCompletionReportWhereInput),
        reviewStatus: "PENDING_REVIEW",
      },
    }),
    prisma.tripInterruptionReport.count({
      where: reportScopeWhere as Prisma.TripInterruptionReportWhereInput,
    }),
    prisma.tripCompletionReport.count({
      where: reportScopeWhere as Prisma.TripCompletionReportWhereInput,
    }),
  ]);

  // Load interruption reports or completion reports only when their tab is active
  const [interruptionReports, completionReports, activeVehicles, activeDrivers] =
    await Promise.all([
      activeTab === "interruptions"
        ? prisma.tripInterruptionReport.findMany({
          where: {
            ...(reportScopeWhere as Prisma.TripInterruptionReportWhereInput),
            ...(query
              ? {
                AND: [
                  {
                    OR: [
                      { description: { contains: query, mode: "insensitive" } },
                      {
                        trip: {
                          transportationRequest: {
                            purpose: { contains: query, mode: "insensitive" },
                          },
                        },
                      },
                    ],
                  },
                ],
              }
              : {}),
          },
          orderBy: [{ status: "asc" }, { reportedAt: "desc" }],
          take: 40,
          include: {
            reportedByDriver: {
              select: { firstName: true, lastName: true, phone: true },
            },
            reviewedBy: {
              select: { firstName: true, lastName: true },
            },
            trip: {
              select: {
                id: true,
                status: true,
                vehicle: {
                  select: { registrationNumber: true, make: true, model: true },
                },
                transportationRequest: {
                  select: { departmentId: true, purpose: true, origin: true, destination: true },
                },
              },
            },
          },
        })
        : Promise.resolve([]),
      activeTab === "completions"
        ? prisma.tripCompletionReport.findMany({
          where: {
            ...(reportScopeWhere as Prisma.TripCompletionReportWhereInput),
            ...(query
              ? {
                AND: [
                  {
                    OR: [
                      { description: { contains: query, mode: "insensitive" } },
                      {
                        trip: {
                          transportationRequest: {
                            purpose: { contains: query, mode: "insensitive" },
                          },
                        },
                      },
                    ],
                  },
                ],
              }
              : {}),
          },
          orderBy: [{ reviewStatus: "asc" }, { submittedAt: "desc" }],
          take: 40,
          include: {
            submittedByDriver: {
              select: { firstName: true, lastName: true },
            },
            reviewedBy: {
              select: { firstName: true, lastName: true },
            },
            revisions: {
              orderBy: { revisionNumber: "asc" },
            },
            trip: {
              select: {
                id: true,
                status: true,
                vehicle: {
                  select: { registrationNumber: true, make: true, model: true },
                },
                transportationRequest: {
                  select: { departmentId: true, purpose: true, origin: true, destination: true },
                },
              },
            },
          },
        })
        : Promise.resolve([]),
      activeTab === "interruptions" && hasAnyDispatch
        ? prisma.vehicle.findMany({
          where: {
            organizationId,
            status: "ACTIVE",
            availability: { not: "UNAVAILABLE" },
            deletedAt: null,
          },
          select: { id: true, registrationNumber: true, make: true, model: true },
        })
        : Promise.resolve([]),
      activeTab === "interruptions" && hasAnyDispatch
        ? prisma.driver.findMany({
          where: {
            organizationId,
            status: "ACTIVE",
            deletedAt: null,
            OR: [
              { userId: null },
              { user: { status: "ACTIVE", deletedAt: null } },
            ],
          },
          select: { id: true, firstName: true, lastName: true },
        })
        : Promise.resolve([]),
    ]);

  // Transform trips data for master table
  const masterTripsData: MasterTripListItem[] = trips.map((trip) => ({
    id: trip.id,
    reference: `TRIP-${trip.id.substring(0, 8)}`,
    purpose: trip.transportationRequest.purpose,
    origin: trip.transportationRequest.origin,
    destination: trip.transportationRequest.destination,
    scheduledDate: trip.scheduledStart,
    status: trip.status,
    departmentName: trip.transportationRequest.department.name,
    vehicleRegistration: trip.vehicle.registrationNumber,
    driverName: `${trip.driver.firstName} ${trip.driver.lastName}`,
  }));

  return (
    <main className="space-y-6 p-4 sm:p-6">
      {/* Master Page Navigation */}
      <MasterPageNavigation
        items={navItems}
        title="Trip Management"
        description="Schedule and manage transportation requests, monitor active trips, and review driver reports"
        organizationName={authContext.organizationName ?? undefined}
      />

      {/* Show master table when viewing trips tab */}
      {activeTab === "trips" && (
        <MasterTripTable
          trips={masterTripsData}
          canDispatch={hasAnyDispatch}
          canView={true}
        />
      )}

      {/* Keep existing content for other tabs */}
      {activeTab !== "trips" && (
        <div className="space-y-6">

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Link
          href="/transport/trips?tab=queue"
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-amber-300"
        >
          <p className="text-xs font-semibold text-slate-500 uppercase">
            Ready to Schedule
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">
            {readyToSchedule.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Approved requests awaiting vehicle & driver
          </p>
        </Link>

        <Link
          href="/transport/trips?tab=trips&status=SCHEDULED"
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-blue-300"
        >
          <p className="text-xs font-semibold text-slate-500 uppercase">
            Scheduled Trips
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-600">
            {scheduledCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Assigned and awaiting driver departure
          </p>
        </Link>

        <Link
          href="/transport/trips?tab=trips&status=IN_PROGRESS"
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-emerald-300"
        >
          <p className="text-xs font-semibold text-slate-500 uppercase">
            In Progress Now
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">
            {inProgressCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Vehicles actively on the road
          </p>
        </Link>

        <Link
          href="/transport/trips?tab=interruptions"
          className={`rounded-xl border p-4 shadow-2xs transition hover:border-rose-300 ${pendingInterruptionsCount > 0
              ? "border-rose-200 bg-rose-50/40"
              : "border-slate-200 bg-white"
            }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Interruptions
            </p>
            {pendingInterruptionsCount > 0 && (
              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                {pendingInterruptionsCount} Pending
              </span>
            )}
          </div>
          <p className="mt-1 text-2xl font-bold text-rose-700">
            {interruptionReportsCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Driver incident & delay reports
          </p>
        </Link>

        <Link
          href="/transport/trips?tab=completions"
          className={`rounded-xl border p-4 shadow-2xs transition hover:border-blue-300 ${pendingCompletionsCount > 0
              ? "border-amber-200 bg-amber-50/40"
              : "border-slate-200 bg-white"
            }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Completions
            </p>
            {pendingCompletionsCount > 0 && (
              <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">
                {pendingCompletionsCount} Pending
              </span>
            )}
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {completionReportsCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Driver trip closeout reports
          </p>
        </Link>
      </div>

      {/* Main Content Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1">
            <Link
              href="/transport/trips?tab=queue"
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${activeTab === "queue"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Ready to Schedule ({readyToSchedule.length})
            </Link>
            <Link
              href="/transport/trips?tab=trips"
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${activeTab === "trips"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Scheduled & Active Trips ({trips.length})
            </Link>
            <Link
              href="/transport/trips?tab=interruptions"
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${activeTab === "interruptions"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
                }`}
            >
              <span>Interruption Reports</span>
              {pendingInterruptionsCount > 0 && (
                <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {pendingInterruptionsCount}
                </span>
              )}
            </Link>
            <Link
              href="/transport/trips?tab=completions"
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${activeTab === "completions"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
                }`}
            >
              <span>Completion Reports</span>
              {pendingCompletionsCount > 0 && (
                <span className="rounded-full bg-amber-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {pendingCompletionsCount}
                </span>
              )}
            </Link>
          </div>

          <form action="/transport/trips" method="GET" className="flex gap-2">
            <input type="hidden" name="tab" value={activeTab} />
            {statusFilter && (
              <input type="hidden" name="status" value={statusFilter} />
            )}
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search purpose, plate, driver..."
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-900 sm:w-64"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Filter
            </button>
          </form>
        </div>

        {activeTab === "trips" && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/transport/trips?tab=trips"
              className={`rounded-full px-3 py-1 text-xs font-semibold ${!statusFilter
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700"
                }`}
            >
              All Trip Statuses
            </Link>
            {TRIP_STATUSES.map((st) => (
              <Link
                key={st}
                href={`/transport/trips?tab=trips&status=${st}`}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${statusFilter === st
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-700"
                  }`}
              >
                {st}
              </Link>
            ))}
          </div>
        )}

        {/* TAB 1: Approved Requests Ready to Schedule */}
        {activeTab === "queue" && (
          readyToSchedule.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                All approved requests have been scheduled!
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Switch to the &quot;Scheduled &amp; Active Trips&quot; tab to view or manage assigned trips.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead>
                  <tr className="text-xs font-semibold text-slate-500 uppercase">
                    <th className="py-3 pr-4">Approved Request & Route</th>
                    <th className="px-4 py-3">Department & Contact</th>
                    <th className="px-4 py-3">Requested Window (EAT)</th>
                    <th className="px-4 py-3">Passengers & Pref</th>
                    <th className="py-3 pl-4 text-right">Dispatch Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {readyToSchedule.map((req) => {
                    const meta = decodeSpecialRequirements(
                      req.specialRequirements,
                    );
                    const requesterName =
                      [req.requestedBy.firstName, req.requestedBy.lastName]
                        .filter(Boolean)
                        .join(" ")
                        .trim() ||
                      req.requestedBy.email ||
                      "Requester";

                    return (
                      <tr key={req.id} className="hover:bg-slate-50 align-top">
                        <td className="py-3.5 pr-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">
                              {req.purpose}
                            </span>
                            {meta.priority === "URGENT" && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                URGENT
                              </span>
                            )}
                            {req.trip?.status === "CANCELLED" && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Needs Rescheduling
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {req.origin} → {req.destination}
                          </p>
                          {meta.adminReviewNote && (
                            <p className="mt-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-900">
                              <strong>Admin Note:</strong>{" "}
                              {meta.adminReviewNote}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-xs">
                          <p className="font-semibold text-slate-900">
                            {req.department.name}
                          </p>
                          <p className="text-slate-600">
                            {meta.contactName || requesterName}
                          </p>
                          {(meta.contactPhone || req.requestedBy.phone) && (
                            <p className="text-slate-500">
                              {meta.contactPhone || req.requestedBy.phone}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          <div className="font-semibold">
                            {formatAddisDateTime(req.requestedStart)}
                          </div>
                          <div className="text-slate-400">
                            to {formatAddisDateTime(req.requestedEnd)}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          <p className="font-semibold">
                            {req.passengerCount} pax
                          </p>
                          <p className="text-slate-500">
                            Pref: {meta.vehiclePreference}
                          </p>
                        </td>

                        <td className="py-3.5 pl-4 text-right">
                          {hasScopedTripPermission(
                            authContext,
                            PERMISSIONS.TRIPS_DISPATCH,
                            organizationId,
                            req.departmentId,
                          ) ? (
                            <div className="inline-flex flex-col items-end gap-1.5">
                              <Link
                                href={`/transport/trips/schedule/${req.id}`}
                                className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700"
                              >
                                Schedule Vehicle & Driver →
                              </Link>
                              <TransportCannotFulfilButton
                                requestId={req.id}
                                existingFlag={meta.transportFlagReason}
                              />
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              View only
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* TAB 2: Scheduled & Active Trips - Now using Master Table at top of page */}

        {/* TAB 3: Interruption Reports */}
        {activeTab === "interruptions" && (
          interruptionReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No trip interruption reports found.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                When drivers encounter breakdowns, delays, or route obstacles, their operational reports will appear here for manager review and resolution.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {interruptionReports.map((rep) => (
                <div key={rep.id} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
                    <div>
                      <Link
                        href={`/transport/trips/${rep.trip.id}`}
                        className="font-bold text-blue-700 hover:underline"
                      >
                        Trip: {rep.trip.transportationRequest.purpose}
                      </Link>{" "}
                      • Vehicle: <strong>{rep.trip.vehicle.registrationNumber}</strong>{" "}
                      • Route: {rep.trip.transportationRequest.origin} →{" "}
                      {rep.trip.transportationRequest.destination}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Trip Status: <strong>{rep.trip.status}</strong>
                    </span>
                  </div>
                  {hasScopedTripPermission(
                    authContext,
                    PERMISSIONS.TRIPS_DISPATCH,
                    organizationId,
                    rep.trip.transportationRequest.departmentId,
                  ) ? (
                    <ManagerInterruptionReviewControl
                      report={rep}
                      tripId={rep.trip.id}
                      availableVehicles={activeVehicles}
                      availableDrivers={activeDrivers}
                    />
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      Status: <strong>{rep.status}</strong> — View-only access (dispatch permission required to review).
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}

        {/* TAB 4: Completion Reports */}
        {activeTab === "completions" && (
          completionReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No trip completion reports found.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                When drivers finish trips and submit closeout reports with odometer readings, their reports will appear here for administrative verification and sign-off.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {completionReports.map((rep) => (
                <div key={rep.id} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
                    <div>
                      <Link
                        href={`/transport/trips/${rep.trip.id}`}
                        className="font-bold text-blue-700 hover:underline"
                      >
                        Trip: {rep.trip.transportationRequest.purpose}
                      </Link>{" "}
                      • Vehicle: <strong>{rep.trip.vehicle.registrationNumber}</strong>{" "}
                      • Route: {rep.trip.transportationRequest.origin} →{" "}
                      {rep.trip.transportationRequest.destination}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Trip Status: <strong>{rep.trip.status}</strong>
                    </span>
                  </div>
                  {hasScopedTripPermission(
                    authContext,
                    PERMISSIONS.TRIPS_DISPATCH,
                    organizationId,
                    rep.trip.transportationRequest.departmentId,
                  ) ? (
                    <ManagerCompletionReviewControl
                      report={serializeCompletionReportForReview(rep)}
                      tripId={rep.trip.id}
                    />
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      Review Status: <strong>{rep.reviewStatus}</strong> — View-only access (dispatch permission required to review).
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}
      </div>
      </div>
      )}
      {/* End of non-trips tabs content */}
    </main>
  );
}
