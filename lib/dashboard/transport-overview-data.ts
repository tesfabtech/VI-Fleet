import { prisma } from "@/lib/prisma";
import type { AuthorizationContext } from "@/lib/rbac";
import { PERMISSIONS } from "@/lib/rbac";
import {
  buildTripDepartmentScopeFilter,
  buildTripRequestScopeFilter,
  getAuthorizedTripDepartmentScope,
} from "@/lib/trips/access";
import type {
  TransportManagerOverviewData,
  DashboardPoint,
  DashboardStatus,
  VehicleSummary,
} from "@/components/dashboard/TransportManagerOverview";

export async function getTransportOverviewData(
  authContext: AuthorizationContext,
  rangeDays: 7 | 30 | 90 = 30
): Promise<TransportManagerOverviewData> {
  const organizationId = authContext.organizationId;
  if (!organizationId) {
    throw new Error("No organization ID available");
  }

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
  const canViewFuel =
    authContext.isSystemAdministrator ||
    authContext.hasPermission(PERMISSIONS.TRIPS_VIEW);

  const tripViewScope = getAuthorizedTripDepartmentScope(authContext, [
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_DISPATCH,
  ]);
  const requestScopeWhere = buildTripRequestScopeFilter(
    organizationId,
    tripViewScope
  );
  const tripScopeWhere = buildTripDepartmentScopeFilter(
    organizationId,
    tripViewScope,
    "direct"
  );

  const rangeStartDate = new Date();
  rangeStartDate.setDate(rangeStartDate.getDate() - rangeDays);

  // Fetch all required data in parallel
  const [
    // KPIs
    awaitingDispatchCount,
    pendingApprovalCount,
    scheduledTripsCount,
    inProgressTripsCount,
    overdueTripsCount,
    activeVehiclesCount,
    availableVehiclesData,
    assignedVehiclesData,
    activeDriversCount,

    // Dispatch data
    dispatchWorkflowData,
    requestsByStatusData,
    requestsOverTimeData,

    // Trips data
    tripsOverTimeData,
    tripStatusData,
    openJourneysData,

    // Vehicles data
    vehicleStatusData,
    vehicleUsageData,
    vehiclesByTypeData,
    yardVehiclesData,

    // Fuel data
    fuelRequestsByStatusData,
    fuelOverTimeData,
    fuelByVehicleData,
    fuelPurchasedLiters,
    fuelApprovedLiters,

    // Attention & Ready
    attentionItemsData,
    readyForDispatchData,
  ] = await Promise.all([
    // === KPIs ===
    // Awaiting Dispatch
    canViewTrips
      ? prisma.transportationRequest.count({
          where: {
            ...requestScopeWhere,
            status: "APPROVED",
            deletedAt: null,
            OR: [{ trip: { is: null } }, { trip: { status: "CANCELLED" } }],
          },
        })
      : Promise.resolve(0),

    // Pending Approval
    canViewTrips
      ? prisma.transportationRequest.count({
          where: {
            ...requestScopeWhere,
            status: "PENDING",
            deletedAt: null,
          },
        })
      : Promise.resolve(0),

    // Scheduled Trips
    canViewTrips
      ? prisma.trip.count({
          where: {
            ...tripScopeWhere,
            status: "SCHEDULED",
            deletedAt: null,
          },
        })
      : Promise.resolve(0),

    // In Progress Trips
    canViewTrips
      ? prisma.trip.count({
          where: {
            ...tripScopeWhere,
            status: "IN_PROGRESS",
            deletedAt: null,
          },
        })
      : Promise.resolve(0),

    // Overdue Trips (scheduled end < now, still in SCHEDULED or IN_PROGRESS)
    canViewTrips
      ? prisma.trip.count({
          where: {
            ...tripScopeWhere,
            status: { in: ["SCHEDULED", "IN_PROGRESS"] },
            scheduledEnd: { lt: new Date() },
            deletedAt: null,
          },
        })
      : Promise.resolve(0),

    // Active Vehicles
    canViewVehicles
      ? prisma.vehicle.count({
          where: { organizationId, status: "ACTIVE", deletedAt: null },
        })
      : Promise.resolve(0),

    // Available Vehicles (active but not assigned)
    canViewVehicles
      ? (async () => {
          const totalActive = await prisma.vehicle.count({
            where: { organizationId, status: "ACTIVE", deletedAt: null },
          });
          const assignedVehicles = await prisma.trip.findMany({
            where: {
              organizationId,
              status: { in: ["SCHEDULED", "IN_PROGRESS"] },
              deletedAt: null,
            },
            select: { vehicleId: true },
            distinct: ["vehicleId"],
          });
          return totalActive - assignedVehicles.length;
        })()
      : Promise.resolve(0),

    // Assigned Vehicles
    canViewVehicles
      ? (async () => {
          const assigned = await prisma.trip.findMany({
            where: {
              organizationId,
              status: { in: ["SCHEDULED", "IN_PROGRESS"] },
              deletedAt: null,
            },
            select: { vehicleId: true },
            distinct: ["vehicleId"],
          });
          return assigned.length;
        })()
      : Promise.resolve(0),

    // Active Drivers
    canViewDrivers
      ? prisma.driver.count({
          where: { organizationId, status: "ACTIVE", deletedAt: null },
        })
      : Promise.resolve(0),

    // === DISPATCH DATA ===
    // Dispatch Workflow (stages)
    canViewTrips
      ? Promise.all([
          prisma.transportationRequest.count({
            where: {
              ...requestScopeWhere,
              status: "PENDING",
              deletedAt: null,
            },
          }),
          prisma.transportationRequest.count({
            where: {
              ...requestScopeWhere,
              status: "APPROVED",
              deletedAt: null,
              OR: [{ trip: { is: null } }, { trip: { status: "CANCELLED" } }],
            },
          }),
          prisma.trip.count({
            where: {
              ...tripScopeWhere,
              status: "SCHEDULED",
              deletedAt: null,
            },
          }),
          prisma.trip.count({
            where: {
              ...tripScopeWhere,
              status: "COMPLETED",
              updatedAt: { gte: rangeStartDate },
              deletedAt: null,
            },
          }),
        ]).then(([pending, approved, scheduled, completed]) => ({
          pending,
          approved,
          scheduled,
          completed,
        }))
      : Promise.resolve({ pending: 0, approved: 0, scheduled: 0, completed: 0 }),

    // Requests by Status
    canViewTrips
      ? Promise.all([
          prisma.transportationRequest.count({
            where: { ...requestScopeWhere, status: "PENDING", deletedAt: null },
          }),
          prisma.transportationRequest.count({
            where: { ...requestScopeWhere, status: "APPROVED", deletedAt: null },
          }),
          prisma.transportationRequest.count({
            where: { ...requestScopeWhere, status: "REJECTED", deletedAt: null },
          }),
          prisma.transportationRequest.count({
            where: {
              ...requestScopeWhere,
              status: "CANCELLED",
              deletedAt: null,
            },
          }),
        ]).then(([pending, approved, rejected, cancelled]) => ({
          pending,
          approved,
          rejected,
          cancelled,
        }))
      : Promise.resolve({ pending: 0, approved: 0, rejected: 0, cancelled: 0 }),

    // Requests Over Time
    canViewTrips
      ? prisma.transportationRequest.findMany({
          where: {
            ...requestScopeWhere,
            createdAt: { gte: rangeStartDate },
            deletedAt: null,
          },
          select: { createdAt: true },
        })
      : Promise.resolve([]),

    // === TRIPS DATA ===
    // Trips Over Time
    canViewTrips
      ? prisma.trip.findMany({
          where: {
            ...tripScopeWhere,
            scheduledStart: { gte: rangeStartDate },
            deletedAt: null,
          },
          select: { scheduledStart: true },
        })
      : Promise.resolve([]),

    // Trip Status
    canViewTrips
      ? Promise.all([
          prisma.trip.count({
            where: { ...tripScopeWhere, status: "SCHEDULED", deletedAt: null },
          }),
          prisma.trip.count({
            where: {
              ...tripScopeWhere,
              status: "IN_PROGRESS",
              deletedAt: null,
            },
          }),
          prisma.trip.count({
            where: { ...tripScopeWhere, status: "COMPLETED", deletedAt: null },
          }),
          prisma.trip.count({
            where: { ...tripScopeWhere, status: "CANCELLED", deletedAt: null },
          }),
        ]).then(([scheduled, inProgress, completed, cancelled]) => ({
          scheduled,
          inProgress,
          completed,
          cancelled,
        }))
      : Promise.resolve({
          scheduled: 0,
          inProgress: 0,
          completed: 0,
          cancelled: 0,
        }),

    // Open Journeys
    canViewTrips
      ? prisma.trip.findMany({
          where: {
            ...tripScopeWhere,
            status: { in: ["SCHEDULED", "IN_PROGRESS"] },
            deletedAt: null,
          },
          select: {
            id: true,
            scheduledStart: true,
            status: true,
            transportationRequest: {
              select: {
                origin: true,
                destination: true,
              },
            },
          },
          orderBy: { scheduledStart: "asc" },
          take: 10,
        })
      : Promise.resolve([]),

    // === VEHICLES DATA ===
    // Vehicle Status
    canViewVehicles
      ? Promise.all([
          prisma.vehicle.count({
            where: { organizationId, status: "ACTIVE", deletedAt: null },
          }),
          prisma.vehicle.count({
            where: { organizationId, status: "MAINTENANCE", deletedAt: null },
          }),
          prisma.vehicle.count({
            where: { organizationId, status: "INACTIVE", deletedAt: null },
          }),
        ]).then(([active, maintenance, inactive]) => ({
          active,
          maintenance,
          inactive,
        }))
      : Promise.resolve({
          active: 0,
          maintenance: 0,
          inactive: 0,
        }),

    // Vehicle Usage (assigned/available breakdown)
    canViewVehicles
      ? (async () => {
          const activeCount = await prisma.vehicle.count({
            where: { organizationId, status: "ACTIVE", deletedAt: null },
          });
          const assignedVehicles = await prisma.trip.findMany({
            where: {
              organizationId,
              status: { in: ["SCHEDULED", "IN_PROGRESS"] },
              deletedAt: null,
            },
            select: { vehicleId: true },
            distinct: ["vehicleId"],
          });
          return {
            available: activeCount - assignedVehicles.length,
            assigned: assignedVehicles.length,
          };
        })()
      : Promise.resolve({ available: 0, assigned: 0 }),

    // Vehicles by Type (using vehicleType field from Vehicle model)
    canViewVehicles
      ? prisma.vehicle.groupBy({
          by: ["vehicleType"],
          where: { organizationId, deletedAt: null },
          _count: true,
        })
      : Promise.resolve([]),

    // Yard Vehicles (active vehicles for display)
    canViewVehicles
      ? (async () => {
          const vehicles = await prisma.vehicle.findMany({
            where: { organizationId, status: "ACTIVE", deletedAt: null },
            select: {
              id: true,
              registrationNumber: true,
              vehicleType: true,
            },
            orderBy: { registrationNumber: "asc" },
            take: 20,
          });

          const assignedVehicleIds = await prisma.trip
            .findMany({
              where: {
                organizationId,
                status: { in: ["SCHEDULED", "IN_PROGRESS"] },
                deletedAt: null,
              },
              select: { vehicleId: true },
              distinct: ["vehicleId"],
            })
            .then((trips) => new Set(trips.map((t) => t.vehicleId)));

          return vehicles.map((v) => ({
            id: v.id,
            registration: v.registrationNumber,
            type: v.vehicleType || "Unknown",
            state: assignedVehicleIds.has(v.id)
              ? ("Assigned" as const)
              : ("Available" as const),
          }));
        })()
      : Promise.resolve([]),

    // === FUEL DATA ===
    // Fuel Requests by Status
    canViewFuel
      ? Promise.all([
          prisma.fuelRequest.count({
            where: { organizationId, status: "PENDING", deletedAt: null },
          }),
          prisma.fuelRequest.count({
            where: { organizationId, status: "APPROVED", deletedAt: null },
          }),
          prisma.fuelRequest.count({
            where: { organizationId, status: "PURCHASED", deletedAt: null },
          }),
          prisma.fuelRequest.count({
            where: { organizationId, status: "REJECTED", deletedAt: null },
          }),
        ]).then(([pending, approved, purchased, rejected]) => ({
          pending,
          approved,
          purchased,
          rejected,
        }))
      : Promise.resolve({ pending: 0, approved: 0, purchased: 0, rejected: 0 }),

    // Fuel Over Time
    canViewFuel
      ? prisma.fuelRequest.findMany({
          where: {
            organizationId,
            createdAt: { gte: rangeStartDate },
            deletedAt: null,
          },
          select: { createdAt: true, estimatedLiters: true },
        })
      : Promise.resolve([]),

    // Fuel by Vehicle
    canViewFuel
      ? prisma.fuelRequest.groupBy({
          by: ["vehicleId"],
          where: {
            organizationId,
            status: { in: ["APPROVED", "PURCHASED"] },
            deletedAt: null,
          },
          _sum: { estimatedLiters: true },
          orderBy: { _sum: { estimatedLiters: "desc" } },
          take: 10,
        })
      : Promise.resolve([]),

    // Fuel Purchased Liters
    canViewFuel
      ? prisma.fuelRequest.aggregate({
          where: {
            organizationId,
            status: "PURCHASED",
            deletedAt: null,
          },
          _sum: { estimatedLiters: true },
        })
      : Promise.resolve({ _sum: { estimatedLiters: null } }),

    // Fuel Approved Liters (not yet purchased)
    canViewFuel
      ? prisma.fuelRequest.aggregate({
          where: {
            organizationId,
            status: "APPROVED",
            deletedAt: null,
          },
          _sum: { estimatedLiters: true },
        })
      : Promise.resolve({ _sum: { estimatedLiters: null } }),

    // === ATTENTION & READY ===
    // Attention Items
    canViewTrips || canViewVehicles
      ? (async () => {
          const items: Array<{
            id: string;
            title: string;
            description: string;
            severity: "critical" | "warning" | "info";
            href: string;
            actionLabel: string;
          }> = [];

          // Overdue trips
          if (canViewTrips) {
            const overdueTrips = await prisma.trip.findMany({
              where: {
                ...tripScopeWhere,
                status: { in: ["SCHEDULED", "IN_PROGRESS"] },
                scheduledEnd: { lt: new Date() },
                deletedAt: null,
              },
              select: {
                id: true,
                scheduledEnd: true,
                vehicle: { select: { registrationNumber: true } },
                driver: { select: { firstName: true, lastName: true } },
              },
              orderBy: { scheduledEnd: "asc" },
              take: 5,
            });

            items.push(
              ...overdueTrips.map((trip) => ({
                id: `overdue-${trip.id}`,
                title: `Overdue Trip - ${trip.vehicle?.registrationNumber || "Unknown"}`,
                description: `Scheduled end: ${trip.scheduledEnd.toISOString().split("T")[0]}`,
                severity: "critical" as const,
                href: `/transport/trips/${trip.id}`,
                actionLabel: "View trip",
              }))
            );
          }

          // Maintenance due soon
          if (canViewVehicles) {
            const maintenanceDue = await prisma.maintenanceSchedule.findMany({
              where: {
                organizationId,
                status: "SCHEDULED",
                deletedAt: null,
                nextServiceDate: {
                  lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                },
              },
              select: {
                id: true,
                vehicleId: true,
                nextServiceDate: true,
                title: true,
                vehicle: { select: { registrationNumber: true } },
              },
              orderBy: { nextServiceDate: "asc" },
              take: 5,
            });

            items.push(
              ...maintenanceDue.map((schedule) => {
                const isOverdue = schedule.nextServiceDate
                  ? new Date(schedule.nextServiceDate) < new Date()
                  : false;
                return {
                  id: `maintenance-${schedule.id}`,
                  title: `${isOverdue ? "Overdue" : "Due Soon"} - ${schedule.vehicle.registrationNumber}`,
                  description: schedule.title,
                  severity: (isOverdue ? "critical" : "warning") as const,
                  href: `/transport/vehicles/${schedule.vehicleId}`,
                  actionLabel: "View vehicle",
                };
              })
            );
          }

          return items;
        })()
      : Promise.resolve([]),

    // Ready for Dispatch
    canViewTrips
      ? prisma.transportationRequest.findMany({
          where: {
            ...requestScopeWhere,
            status: "APPROVED",
            deletedAt: null,
            OR: [{ trip: { is: null } }, { trip: { status: "CANCELLED" } }],
          },
          select: {
            id: true,
            origin: true,
            destination: true,
            requestedStart: true,
          },
          orderBy: { requestedStart: "asc" },
          take: 10,
        })
      : Promise.resolve([]),
  ]);

  // === TRANSFORM DATA ===

  // Helper: Group time-series data by date
  function groupByDate(
    items: Array<{ createdAt?: Date; scheduledStart?: Date }>,
    valueExtractor?: (item: any) => number
  ): DashboardPoint[] {
    const map = new Map<string, number>();

    items.forEach((item) => {
      const date = item.createdAt || item.scheduledStart;
      if (!date) return;

      const key = date.toISOString().split("T")[0];
      const value = valueExtractor ? valueExtractor(item) : 1;
      map.set(key, (map.get(key) || 0) + value);
    });

    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  // Dispatch workflow
  const workflowStages: DashboardStatus[] = [
    { label: "Pending", value: dispatchWorkflowData.pending, color: "amber" },
    { label: "Approved", value: dispatchWorkflowData.approved, color: "blue" },
    {
      label: "Scheduled",
      value: dispatchWorkflowData.scheduled,
      color: "teal",
    },
    {
      label: "Completed",
      value: dispatchWorkflowData.completed,
      color: "slate",
    },
  ];

  // Requests by status
  const requestsByStatus: DashboardStatus[] = [
    { label: "Pending", value: requestsByStatusData.pending, color: "amber" },
    { label: "Approved", value: requestsByStatusData.approved, color: "blue" },
    { label: "Rejected", value: requestsByStatusData.rejected, color: "red" },
    {
      label: "Cancelled",
      value: requestsByStatusData.cancelled,
      color: "slate",
    },
  ];

  // Requests over time
  const requestsOverTime = groupByDate(requestsOverTimeData);

  // Trips over time
  const tripsOverTime = groupByDate(tripsOverTimeData);

  // Trip status
  const tripStatus: DashboardStatus[] = [
    { label: "Scheduled", value: tripStatusData.scheduled, color: "blue" },
    { label: "In Progress", value: tripStatusData.inProgress, color: "teal" },
    { label: "Completed", value: tripStatusData.completed, color: "slate" },
    { label: "Cancelled", value: tripStatusData.cancelled, color: "red" },
  ];

  // Open journeys
  const openJourneys = openJourneysData.map((trip) => ({
    id: trip.id,
    from: trip.transportationRequest?.origin || "Unknown",
    to: trip.transportationRequest?.destination || "Unknown",
    date: trip.scheduledStart.toISOString().split("T")[0],
    status: trip.status,
  }));

  // Vehicle status (only 3 statuses: ACTIVE, MAINTENANCE, INACTIVE)
  const vehicleStatus: DashboardStatus[] = [
    { label: "Active", value: vehicleStatusData.active, color: "teal" },
    {
      label: "Maintenance",
      value: vehicleStatusData.maintenance,
      color: "amber",
    },
    { label: "Inactive", value: vehicleStatusData.inactive, color: "slate" },
  ];

  // Vehicle usage
  const vehicleUsage: DashboardStatus[] = [
    {
      label: "Available",
      value: vehicleUsageData.available,
      color: "teal",
    },
    { label: "Assigned", value: vehicleUsageData.assigned, color: "blue" },
  ];

  // Vehicles by type
  const vehiclesByType: DashboardPoint[] = vehiclesByTypeData.map((group) => ({
    label: group.vehicleType || "Unknown",
    value: group._count,
  }));

  // Fuel requests by status
  const fuelRequestsByStatus: DashboardStatus[] = [
    {
      label: "Pending",
      value: fuelRequestsByStatusData.pending,
      color: "amber",
    },
    {
      label: "Approved",
      value: fuelRequestsByStatusData.approved,
      color: "blue",
    },
    {
      label: "Purchased",
      value: fuelRequestsByStatusData.purchased,
      color: "teal",
    },
    { label: "Rejected", value: fuelRequestsByStatusData.rejected, color: "red" },
  ];

  // Fuel over time
  const fuelLitersOverTime = groupByDate(fuelOverTimeData, (item) =>
    item.estimatedLiters ? parseFloat(item.estimatedLiters.toString()) : 0
  );

  // Fuel by vehicle
  const fuelLitersByVehicle: DashboardPoint[] = await Promise.all(
    fuelByVehicleData.slice(0, 10).map(async (group) => {
      const vehicle = await prisma.vehicle.findUnique({
        where: { id: group.vehicleId },
        select: { registrationNumber: true },
      });
      return {
        label: vehicle?.registrationNumber || group.vehicleId,
        value: group._sum.estimatedLiters
          ? parseFloat(group._sum.estimatedLiters.toString())
          : 0,
      };
    })
  );

  // Ready for dispatch
  const readyForDispatch = readyForDispatchData.map((req) => ({
    id: req.id,
    route: `${req.origin || "Unknown"} → ${req.destination || "Unknown"}`,
    date: req.requestedStart.toISOString().split("T")[0],
    href: `/transport/requests/${req.id}`,
  }));

  return {
    kpis: {
      awaitingDispatch: awaitingDispatchCount,
      pendingApproval: pendingApprovalCount,
      activeScheduledTrips: scheduledTripsCount,
      tripsInProgress: inProgressTripsCount,
      overdueTrips: overdueTripsCount,
      activeVehicles: activeVehiclesCount,
      availableVehicles: await availableVehiclesData,
      assignedVehicles: await assignedVehiclesData,
      activeDrivers: activeDriversCount,
    },
    dispatch: {
      workflow: workflowStages,
      requestsByStatus,
      requestsOverTime,
    },
    trips: {
      tripsOverTime,
      status: tripStatus,
      openJourneys,
    },
    vehicles: {
      status: vehicleStatus,
      usage: vehicleUsage,
      byType: vehiclesByType,
      yard: yardVehiclesData,
    },
    fuel: {
      requestsByStatus: fuelRequestsByStatus,
      litersOverTime: fuelLitersOverTime,
      litersByVehicle: fuelLitersByVehicle,
      purchasedLiters: fuelPurchasedLiters._sum.estimatedLiters
        ? parseFloat(fuelPurchasedLiters._sum.estimatedLiters.toString())
        : 0,
      approvedLiters: fuelApprovedLiters._sum.estimatedLiters
        ? parseFloat(fuelApprovedLiters._sum.estimatedLiters.toString())
        : 0,
    },
    attention: attentionItemsData,
    readyForDispatch,
  };
}
