import "server-only";

import { prisma } from "@/lib/prisma";
import type { AuthorizationContext } from "@/lib/rbac";
import { PERMISSIONS } from "@/lib/rbac";
import {
  buildTripDepartmentScopeFilter,
  getAuthorizedTripDepartmentScope,
} from "@/lib/trips/access";

export type TripsDashboardData = {
  kpis: {
    readyToSchedule: number;
    scheduled: number;
    inProgress: number;
    interruptions: number;
    completed: number;
  };
  weeklyTrips: Array<{ day: string; count: number; fullDate: string }>;
  fleetStatus: {
    available: number;
    assigned: number;
    maintenance: number;
  };
  scheduledTrips: Array<{
    id: string;
    tripNumber: string;
    route: string;
    date: string;
    driver: string;
    status: string;
  }>;
};

export async function getTripsDashboardData(
  authContext: AuthorizationContext
): Promise<TripsDashboardData> {
  const organizationId = authContext.organizationId;
  if (!organizationId) {
    throw new Error("No organization ID available");
  }

  const viewScope = getAuthorizedTripDepartmentScope(authContext, [
    PERMISSIONS.TRIPS_VIEW,
    PERMISSIONS.TRIPS_DISPATCH,
  ]);

  const tripScopeWhere = buildTripDepartmentScopeFilter(
    organizationId,
    viewScope,
    "direct"
  );

  // Get KPI counts
  const [
    readyToScheduleCount,
    scheduledCount,
    inProgressCount,
    interruptionsCount,
    completedLast30Days,
    weeklyTripsData,
    vehicleStatusData,
    scheduledTripsData,
  ] = await Promise.all([
    // Ready to schedule: approved requests without active trips
    prisma.transportationRequest.count({
      where: {
        organizationId,
        status: "APPROVED",
        deletedAt: null,
        OR: [{ trip: { is: null } }, { trip: { status: "CANCELLED" } }],
      },
    }),
    // Scheduled trips
    prisma.trip.count({
      where: { ...tripScopeWhere, status: "SCHEDULED", deletedAt: null },
    }),
    // In progress trips
    prisma.trip.count({
      where: { ...tripScopeWhere, status: "IN_PROGRESS", deletedAt: null },
    }),
    // Interruption reports (pending review)
    prisma.tripInterruptionReport.count({
      where: {
        trip: { organizationId, deletedAt: null },
        status: "PENDING_REVIEW",
      },
    }),
    // Completed trips in last 30 days
    prisma.trip.count({
      where: {
        ...tripScopeWhere,
        status: "COMPLETED",
        deletedAt: null,
        updatedAt: {
          gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        },
      },
    }),
    // Weekly trips data (last 7 days)
    getWeeklyTripsData(organizationId, tripScopeWhere),
    // Vehicle status counts
    getVehicleStatusCounts(organizationId),
    // Recent scheduled trips
    prisma.trip.findMany({
      where: { ...tripScopeWhere, status: "SCHEDULED", deletedAt: null },
      orderBy: { scheduledStart: "asc" },
      take: 10,
      include: {
        transportationRequest: {
          select: {
            origin: true,
            destination: true,
          },
        },
        driver: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
      },
    }),
  ]);

  // Format scheduled trips
  const scheduledTrips = scheduledTripsData.map((trip) => ({
    id: trip.id,
    tripNumber: `T-${trip.id.substring(0, 8)}`,
    route: `${trip.transportationRequest.origin} → ${trip.transportationRequest.destination}`,
    date: trip.scheduledStart.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    driver: trip.driver
      ? `${trip.driver.firstName} ${trip.driver.lastName}`
      : "Unassigned",
    status: "Scheduled",
  }));

  return {
    kpis: {
      readyToSchedule: readyToScheduleCount,
      scheduled: scheduledCount,
      inProgress: inProgressCount,
      interruptions: interruptionsCount,
      completed: completedLast30Days,
    },
    weeklyTrips: weeklyTripsData,
    fleetStatus: vehicleStatusData,
    scheduledTrips,
  };
}

async function getWeeklyTripsData(
  organizationId: string,
  tripScopeWhere: any
): Promise<Array<{ day: string; count: number; fullDate: string }>> {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const today = new Date();
  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - today.getDay() + 1); // Monday
  startOfWeek.setHours(0, 0, 0, 0);

  const trips = await prisma.trip.findMany({
    where: {
      ...tripScopeWhere,
      deletedAt: null,
      scheduledStart: {
        gte: startOfWeek,
      },
    },
    select: {
      scheduledStart: true,
    },
  });

  // Count trips by day of week
  const countsByDay = days.map(() => 0);
  const datesByDay: Date[] = [];
  
  // Calculate actual dates for each day
  for (let i = 0; i < 7; i++) {
    const date = new Date(startOfWeek);
    date.setDate(startOfWeek.getDate() + i);
    datesByDay.push(date);
  }
  
  trips.forEach((trip) => {
    const dayIndex = new Date(trip.scheduledStart).getDay();
    // Convert Sunday (0) to index 6, Monday (1) to 0, etc.
    const adjustedIndex = dayIndex === 0 ? 6 : dayIndex - 1;
    countsByDay[adjustedIndex]++;
  });

  return days.map((day, index) => ({
    day,
    count: countsByDay[index],
    fullDate: datesByDay[index].toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
    }),
  }));
}

async function getVehicleStatusCounts(
  organizationId: string
): Promise<{ available: number; assigned: number; maintenance: number }> {
  const [available, assigned, maintenance] = await Promise.all([
    prisma.vehicle.count({
      where: {
        organizationId,
        status: "ACTIVE",
        availability: "AVAILABLE",
        deletedAt: null,
      },
    }),
    prisma.vehicle.count({
      where: {
        organizationId,
        status: "ACTIVE",
        availability: "ASSIGNED",
        deletedAt: null,
      },
    }),
    prisma.vehicle.count({
      where: {
        organizationId,
        status: "MAINTENANCE",
        deletedAt: null,
      },
    }),
  ]);

  return { available, assigned, maintenance };
}
