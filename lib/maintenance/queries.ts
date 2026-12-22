import "server-only";

import { Prisma, type MaintenanceStatus, type MaintenanceType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getMaintenanceScheduleAlert,
  MAINTENANCE_ALERT_THRESHOLDS,
} from "@/lib/maintenance/business-logic";

export const MAINTENANCE_PAGE_SIZE = 10;

export type RecordFilters = {
  search?: string;
  type?: MaintenanceType;
  vehicleId?: string;
  status?: MaintenanceStatus;
  from?: Date;
  to?: Date;
};

export type ScheduleFilters = {
  search?: string;
  type?: MaintenanceType;
  vehicleId?: string;
  status?: MaintenanceStatus;
};

export interface ActivePreventiveScheduleItem {
  id: string;
  vehicleId: string;
  vehicle: {
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
    currentOdometer: string | null;
    remainingMileage: string | null;
  };
  title: string;
  description: string | null;
  nextServiceDate: Date | null;
  nextServiceOdometer: string | null;
  serviceStatus: string;
  createdAt: Date;
}

export interface ActivePreventiveSchedulesPageResult {
  schedules: ActivePreventiveScheduleItem[];
  total: number;
  page: number;
  pageCount: number;
  vehicles: Array<{
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
    currentOdometer: string | null;
    remainingMileage: string | null;
  }>;
}

export async function getActivePreventiveSchedulesPage(
  organizationId: string,
  page: number,
  filters: {
    search?: string;
    vehicleId?: string;
    serviceStatus?: string;
    from?: Date;
    to?: Date;
  }
): Promise<ActivePreventiveSchedulesPageResult> {
  const skip = (page - 1) * MAINTENANCE_PAGE_SIZE;

  const where: Prisma.MaintenanceScheduleWhereInput = {
    organizationId,
    deletedAt: null,
    maintenanceType: "PREVENTIVE",
    status: "SCHEDULED",
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            {
              vehicle: {
                is: {
                  registrationNumber: { contains: filters.search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
    ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
    ...(filters.serviceStatus ? { serviceStatus: filters.serviceStatus } : {}),
    ...(filters.from || filters.to
      ? {
          nextServiceDate: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.maintenanceSchedule.count({ where }),
    prisma.maintenanceSchedule.findMany({
      where,
      orderBy: [{ nextServiceDate: "asc" }, { createdAt: "desc" }],
      skip,
      take: MAINTENANCE_PAGE_SIZE,
      include: {
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
            currentOdometer: true,
            remainingMileage: true,
          },
        },
      },
    }),
  ]);

  const schedules: ActivePreventiveScheduleItem[] = rows.map((s) => ({
    id: s.id,
    vehicleId: s.vehicleId,
    vehicle: {
      id: s.vehicle.id,
      registrationNumber: s.vehicle.registrationNumber,
      make: s.vehicle.make,
      model: s.vehicle.model,
      currentOdometer: s.vehicle.currentOdometer?.toString() ?? null,
      remainingMileage: s.vehicle.remainingMileage?.toString() ?? null,
    },
    title: s.title,
    description: s.description,
    nextServiceDate: s.nextServiceDate,
    nextServiceOdometer: s.nextServiceOdometer?.toString() ?? null,
    serviceStatus: s.status,
    createdAt: s.createdAt,
  }));

  // Also fetch vehicles for the eligible vehicles page
  const vehicles = await prisma.vehicle.findMany({
    where: {
      organizationId,
      deletedAt: null,
      status: "ACTIVE",
      currentOdometer: { not: null },
      nextServiceOdometer: { not: null },
      serviceMileage: { not: null },
    },
    orderBy: { registrationNumber: "asc" },
    select: {
      id: true,
      registrationNumber: true,
      make: true,
      model: true,
      currentOdometer: true,
      remainingMileage: true,
    },
  });

  return {
    schedules,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / MAINTENANCE_PAGE_SIZE)),
    vehicles: vehicles.map((v) => ({
      id: v.id,
      registrationNumber: v.registrationNumber,
      make: v.make,
      model: v.model,
      currentOdometer: v.currentOdometer?.toString() ?? null,
      remainingMileage: v.remainingMileage?.toString() ?? null,
    })),
  };
}

export interface MaintenanceRecordItem {
  id: string;
  vehicleId: string;
  vehicleRegistration: string;
  vehicleMake: string | null;
  vehicleModel: string | null;
  maintenanceType: MaintenanceType;
  title: string;
  description: string | null;
  actualCost: string | null;
  maintenanceDate: Date;
  odometer: string | null;
  serviceProvider: string | null;
  status: MaintenanceStatus;
  createdAt: Date;
}

export async function getMaintenanceRecordsPage(
  organizationId: string,
  page: number,
  filters: RecordFilters
): Promise<{
  records: MaintenanceRecordItem[];
  total: number;
  page: number;
  pageCount: number;
  vehicles: Array<{
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
  }>;
}> {
  const skip = (page - 1) * MAINTENANCE_PAGE_SIZE;

  const where: Prisma.MaintenanceRecordWhereInput = {
    organizationId,
    deletedAt: null,
    ...(filters.type ? { maintenanceType: filters.type } : {}),
    ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.from || filters.to
      ? {
          maintenanceDate: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
      : {}),
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            { description: { contains: filters.search, mode: "insensitive" } },
            {
              vehicle: {
                is: {
                  registrationNumber: { contains: filters.search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows, vehicles] = await Promise.all([
    prisma.maintenanceRecord.count({ where }),
    prisma.maintenanceRecord.findMany({
      where,
      orderBy: [{ maintenanceDate: "desc" }, { createdAt: "desc" }],
      skip,
      take: MAINTENANCE_PAGE_SIZE,
      include: {
        vehicle: {
          select: { registrationNumber: true, make: true, model: true },
        },
      },
    }),
    prisma.vehicle.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: "ACTIVE",
      },
      orderBy: { registrationNumber: "asc" },
      select: {
        id: true,
        registrationNumber: true,
        make: true,
        model: true,
      },
    }),
  ]);

  const records: MaintenanceRecordItem[] = rows.map((r) => ({
    id: r.id,
    vehicleId: r.vehicleId,
    vehicleRegistration: r.vehicle?.registrationNumber ?? "—",
    vehicleMake: r.vehicle?.make ?? null,
    vehicleModel: r.vehicle?.model ?? null,
    maintenanceType: r.maintenanceType,
    title: r.title,
    description: r.description,
    actualCost: r.cost?.toString() ?? null,
    maintenanceDate: r.maintenanceDate,
    odometer: r.odometer?.toString() ?? null,
    serviceProvider: r.serviceProvider,
    status: r.status,
    createdAt: r.createdAt,
  }));

  return {
    records,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / MAINTENANCE_PAGE_SIZE)),
    vehicles: vehicles.map((v) => ({
      id: v.id,
      registrationNumber: v.registrationNumber,
      make: v.make,
      model: v.model,
    })),
  };
}

export interface MaintenanceScheduleItem {
  id: string;
  vehicleId: string;
  vehicleRegistration: string;
  vehicleMake: string | null;
  vehicleModel: string | null;
  maintenanceType: MaintenanceType;
  title: string;
  description: string | null;
  intervalDays: number | null;
  intervalKm: string | null;
  lastServiceDate: Date | null;
  lastServiceOdometer: string | null;
  nextServiceDate: Date | null;
  nextServiceOdometer: string | null;
  status: MaintenanceStatus;
  deletedAt: Date | null;
  serviceStatus: string;
  createdAt: Date;
  vehicle: {
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
    currentOdometer: string | null;
  };
}

export async function getMaintenanceSchedulesPage(
  organizationId: string,
  page: number,
  filters: ScheduleFilters
): Promise<{
  schedules: MaintenanceScheduleItem[];
  total: number;
  page: number;
  pageCount: number;
  vehicles: Array<{
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
  }>;
}> {
  const skip = (page - 1) * MAINTENANCE_PAGE_SIZE;

  const where: Prisma.MaintenanceScheduleWhereInput = {
    organizationId,
    deletedAt: null,
    ...(filters.type ? { maintenanceType: filters.type } : {}),
    ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            {
              vehicle: {
                is: {
                  registrationNumber: { contains: filters.search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows, vehicles] = await Promise.all([
    prisma.maintenanceSchedule.count({ where }),
    prisma.maintenanceSchedule.findMany({
      where,
      orderBy: [{ nextServiceDate: "asc" }, { createdAt: "desc" }],
      skip,
      take: MAINTENANCE_PAGE_SIZE,
      include: {
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
            currentOdometer: true,
          },
        },
      },
    }),
    prisma.vehicle.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: "ACTIVE",
      },
      orderBy: { registrationNumber: "asc" },
      select: {
        id: true,
        registrationNumber: true,
        make: true,
        model: true,
      },
    }),
  ]);

  const schedules: MaintenanceScheduleItem[] = rows.map((s) => ({
    id: s.id,
    vehicleId: s.vehicleId,
    vehicleRegistration: s.vehicle?.registrationNumber ?? "—",
    vehicleMake: s.vehicle?.make ?? null,
    vehicleModel: s.vehicle?.model ?? null,
    maintenanceType: s.maintenanceType,
    title: s.title,
    description: s.description,
    intervalDays: s.intervalDays,
    intervalKm: s.intervalKm?.toString() ?? null,
    lastServiceDate: s.lastServiceDate,
    lastServiceOdometer: s.lastServiceOdometer?.toString() ?? null,
    nextServiceDate: s.nextServiceDate,
    nextServiceOdometer: s.nextServiceOdometer?.toString() ?? null,
    status: s.status,
    deletedAt: s.deletedAt,
    serviceStatus: s.status,
    createdAt: s.createdAt,
    vehicle: {
      id: s.vehicle?.id ?? "",
      registrationNumber: s.vehicle?.registrationNumber ?? "—",
      make: s.vehicle?.make ?? null,
      model: s.vehicle?.model ?? null,
      currentOdometer: s.vehicle?.currentOdometer?.toString() ?? null,
    },
  }));

  return {
    schedules,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / MAINTENANCE_PAGE_SIZE)),
    vehicles: vehicles.map((v) => ({
      id: v.id,
      registrationNumber: v.registrationNumber,
      make: v.make,
      model: v.model,
    })),
  };
}

export async function getMaintenanceDashboard(organizationId: string) {
  const [
    totalRecords,
    scheduledRecords,
    recentRecords,
    schedules,
    recentSchedules,
    newRequests,
    pendingApprovalRequests,
    approvedAwaitingExecution,
    inProgressMaintenance,
    completedMaintenance,
    pendingCostVerification,
    dueVehicles,
    verifiedExpenditure,
  ] = await Promise.all([
    // Total verified maintenance records (cost reports that passed verification)
    prisma.maintenanceCostReport.count({
      where: {
        organizationId,
        deletedAt: null,
        status: "VERIFIED",
        verificationStatus: "VERIFIED",
      },
    }),
    prisma.maintenanceSchedule.count({
      where: {
        organizationId,
        deletedAt: null,
        status: "SCHEDULED",
      },
    }),
    prisma.maintenanceRecord.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: [{ maintenanceDate: "desc" }, { createdAt: "desc" }],
      take: 5,
      include: {
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
          },
        },
      },
    }),
    prisma.maintenanceSchedule.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: "SCHEDULED",
      },
      select: {
        status: true,
        deletedAt: true,
        nextServiceDate: true,
        nextServiceOdometer: true,
        vehicle: { select: { currentOdometer: true } },
      },
    }),
    prisma.maintenanceSchedule.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: [{ nextServiceDate: "asc" }, { createdAt: "desc" }],
      take: 5,
      include: {
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            currentOdometer: true,
          },
        },
      },
    }),
    // New maintenance requests (PENDING)
    prisma.maintenanceRequest.count({
      where: {
        organizationId,
        deletedAt: null,
        status: "PENDING",
      },
    }),
    // Requests awaiting approval (same as PENDING)
    prisma.maintenanceRequest.count({
      where: {
        organizationId,
        deletedAt: null,
        status: "PENDING",
      },
    }),
    // Approved requests awaiting execution (APPROVED status, executionStatus APPROVED)
    prisma.maintenanceRequest.count({
      where: {
        organizationId,
        deletedAt: null,
        status: "APPROVED",
        executionStatus: "APPROVED",
      },
    }),
    // Maintenance in progress (executionStatus IN_PROGRESS)
    prisma.maintenanceRequest.count({
      where: {
        organizationId,
        deletedAt: null,
        executionStatus: "IN_PROGRESS",
      },
    }),
    // Completed maintenance (executionStatus COMPLETED)
    prisma.maintenanceRequest.count({
      where: {
        organizationId,
        deletedAt: null,
        executionStatus: "COMPLETED",
      },
    }),
    // Pending cost verification
    prisma.maintenanceCostReport.count({
      where: {
        organizationId,
        deletedAt: null,
        verificationStatus: "PENDING",
      },
    }),
    // Vehicles due for preventive maintenance (remaining mileage <= 500 KM: DUE or OVERDUE)
    // Computed from authoritative fields: nextServiceOdometer - currentOdometer <= 500
    prisma.$queryRaw<[{ count: bigint }]>`
      SELECT COUNT(*)::bigint as count
      FROM "vehicles"
      WHERE "organization_id" = ${organizationId}
        AND "deleted_at" IS NULL
        AND "current_odometer" IS NOT NULL
        AND "next_service_odometer" IS NOT NULL
        AND "service_mileage" IS NOT NULL
        AND ("next_service_odometer" - "current_odometer") <= 500
    `.then((result) => Number(result[0]?.count ?? 0)),
    // Total verified maintenance expenditure
    prisma.maintenanceCostReport.aggregate({
      where: {
        organizationId,
        deletedAt: null,
        status: "VERIFIED",
        verificationStatus: "VERIFIED",
      },
      _sum: {
        actualCost: true,
      },
    }),
  ]);

  let upcoming = 0;
  let overdue = 0;
  for (const schedule of schedules) {
    const alert = getMaintenanceScheduleAlert(
      {
        ...schedule,
        currentOdometer: schedule.vehicle.currentOdometer,
      },
      new Date(),
      MAINTENANCE_ALERT_THRESHOLDS,
    );
    if (alert === "UPCOMING") upcoming += 1;
    if (alert === "OVERDUE") overdue += 1;
  }

  const verifiedTotal = Number(verifiedExpenditure._sum.actualCost ?? 0);
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { currency: true },
  });

  return {
    totalRecords,
    scheduled: scheduledRecords,
    upcoming,
    overdue,
    due: dueVehicles,
    recentRecords,
    recentSchedules,
    // New dashboard stats
    newRequests,
    pendingApprovalRequests,
    approvedAwaitingExecution,
    inProgressMaintenance,
    completedMaintenance,
    pendingCostVerification,
    verifiedExpenditure: verifiedTotal,
    currency: organization?.currency ?? "ETB",
  };
}

// ─── Driver corrective maintenance queries ───────────────────────────────────

export type DriverCorrectiveStatus =
  | "PENDING"     // submitted, awaiting TM approval
  | "APPROVED"    // TM approved, driver can submit completion
  | "COMPLETED"   // driver submitted completion, awaiting TM verification
  | "VERIFIED"    // TM verified the cost report
  | "REJECTED"    // TM rejected
  | "CANCELLED";  // cancelled

export type DriverCorrectiveItem = {
  requestId: string;
  vehicleId: string;
  vehicleRegistration: string;
  vehicleMake: string | null;
  vehicleModel: string | null;
  title: string;
  description: string | null;
  issueCategory: string | null;
  urgency: string;
  status: DriverCorrectiveStatus;
  requestedDate: Date;
  approvedAt: Date | null;
  rejectionReason: string | null;
  // linked cost report (once driver submitted completion)
  costReportId: string | null;
  costReportStatus: string | null;
  costReportVerificationStatus: string | null;
  costReportVerificationNotes: string | null;
  createdAt: Date;
};

/**
 * Returns corrective maintenance requests submitted by a specific driver (userId),
 * with their linked cost report status if present.
 */
export async function getDriverCorrectiveRequests(
  organizationId: string,
  userId: string,
  page: number,
  filters: { search?: string; status?: DriverCorrectiveStatus },
): Promise<{
  total: number;
  page: number;
  pageCount: number;
  items: DriverCorrectiveItem[];
}> {
  const skip = (page - 1) * MAINTENANCE_PAGE_SIZE;

  const where: Prisma.MaintenanceRequestWhereInput = {
    organizationId,
    requestedById: userId,
    maintenanceType: "CORRECTIVE",
    deletedAt: null,
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            { description: { contains: filters.search, mode: "insensitive" } },
            { issueCategory: { contains: filters.search, mode: "insensitive" } },
            {
              vehicle: {
                is: {
                  registrationNumber: {
                    contains: filters.search,
                    mode: "insensitive",
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.maintenanceRequest.count({ where }),
    prisma.maintenanceRequest.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: MAINTENANCE_PAGE_SIZE,
      include: {
        vehicle: { select: { registrationNumber: true, make: true, model: true } },
        costReport: {
          select: {
            id: true,
            status: true,
            verificationStatus: true,
            verificationNotes: true,
          },
        },
      },
    }),
  ]);

  let items: DriverCorrectiveItem[] = rows.map((r) => {
    const cr = r.costReport ?? null;

    // Derive the driver-visible status
    let driverStatus: DriverCorrectiveStatus;
    if (r.status === "CANCELLED") {
      driverStatus = "CANCELLED";
    } else if (r.status === "REJECTED") {
      driverStatus = "REJECTED";
    } else if (cr?.verificationStatus === "VERIFIED") {
      driverStatus = "VERIFIED";
    } else if (r.status === "COMPLETED" || cr !== null) {
      driverStatus = "COMPLETED";
    } else if (r.status === "APPROVED") {
      driverStatus = "APPROVED";
    } else {
      driverStatus = "PENDING";
    }

    return {
      requestId: r.id,
      vehicleId: r.vehicleId,
      vehicleRegistration: r.vehicle?.registrationNumber ?? "—",
      vehicleMake: r.vehicle?.make ?? null,
      vehicleModel: r.vehicle?.model ?? null,
      title: r.title,
      description: r.description,
      issueCategory: r.issueCategory,
      urgency: r.urgency,
      status: driverStatus,
      requestedDate: r.requestedDate,
      approvedAt: r.approvedAt,
      rejectionReason: r.rejectionReason,
      costReportId: cr?.id ?? null,
      costReportStatus: cr?.status ?? null,
      costReportVerificationStatus: cr?.verificationStatus ?? null,
      costReportVerificationNotes: cr?.verificationNotes ?? null,
      createdAt: r.createdAt,
    };
  });

  if (filters.status) {
    items = items.filter((i) => i.status === filters.status);
  }

  return {
    total: filters.status ? items.length : total,
    page,
    pageCount: Math.max(1, Math.ceil((filters.status ? items.length : total) / MAINTENANCE_PAGE_SIZE)),
    items,
  };
}

/**
 * Returns vehicles that a driver is assigned to.
 * Assignment is determined by: preferredVehicleId on Driver, OR vehicles
 * the driver has active/scheduled trips with. Falls back to all org vehicles
 * if no specific assignment is found (for orgs without trip-based assignment).
 */
export async function getDriverAssignedVehicles(
  organizationId: string,
  driverId: string,
): Promise<
  Array<{
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
    vehicleType: string | null;
    status: string;
    currentOdometer: string | null;
  }>
> {
  // First, get the driver record to check preferredVehicleId
  const driver = await prisma.driver.findFirst({
    where: { id: driverId, organizationId, deletedAt: null },
    select: { preferredVehicleId: true },
  });
  if (!driver) return [];

  // Collect vehicle IDs the driver is assigned to
  const vehicleIdSet = new Set<string>();

  // 1. Preferred vehicle
  if (driver.preferredVehicleId) {
    vehicleIdSet.add(driver.preferredVehicleId);
  }

  // 2. Vehicles from recent trips (last 90 days)
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const recentTrips = await prisma.trip.findMany({
    where: {
      organizationId,
      driverId,
      deletedAt: null,
      createdAt: { gte: ninetyDaysAgo },
    },
    select: { vehicleId: true },
  });
  for (const t of recentTrips) vehicleIdSet.add(t.vehicleId);

  // If no assignment found, return empty (force explicit assignment)
  if (vehicleIdSet.size === 0) {
    // Fallback: show all active vehicles in the org for orgs without
    // trip-based or preferred-vehicle assignment (small fleets)
    return prisma.vehicle.findMany({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
      orderBy: { registrationNumber: "asc" },
      select: {
        id: true,
        registrationNumber: true,
        make: true,
        model: true,
        vehicleType: true,
        status: true,
        currentOdometer: true,
      },
    }).then((vs) =>
      vs.map((v) => ({
        ...v,
        currentOdometer: v.currentOdometer?.toString() ?? null,
        status: v.status,
      })),
    );
  }

  const vehicles = await prisma.vehicle.findMany({
    where: {
      id: { in: Array.from(vehicleIdSet) },
      organizationId,
      deletedAt: null,
      status: "ACTIVE",
    },
    orderBy: { registrationNumber: "asc" },
    select: {
      id: true,
      registrationNumber: true,
      make: true,
      model: true,
      vehicleType: true,
      status: true,
      currentOdometer: true,
    },
  });

  return vehicles.map((v) => ({
    ...v,
    currentOdometer: v.currentOdometer?.toString() ?? null,
    status: v.status,
  }));
}

// ─── Driver-side query types ────────────────────────────────────────────────

export type DriverScheduleStatus =
  | "SCHEDULED"        // assigned, not yet completed by driver
  | "SUBMITTED"        // driver submitted completion, TM hasn't decided
  | "RETURNED"         // TM returned for correction
  | "VERIFIED"         // TM approved/verified
  | "REJECTED"         // TM rejected
  | "COMPLETED";       // schedule marked COMPLETED (mileage reset done)

export type DriverMaintenanceItem = {
  scheduleId: string;
  vehicleId: string;
  vehicleRegistration: string;
  vehicleMake: string | null;
  vehicleModel: string | null;
  maintenanceType: "PREVENTIVE";
  title: string;
  description: string | null;
  nextServiceDate: Date | null;
  nextServiceOdometer: string | null;
  scheduleStatus: "SCHEDULED" | "COMPLETED";
  driverStatus: DriverScheduleStatus;
  // linked cost report (if driver submitted)
  costReportId: string | null;
  costReportStatus: string | null;
  costReportVerificationStatus: string | null;
  costReportVerificationNotes: string | null;
  maintenanceRequestId: string | null;
  createdAt: Date;
};

/**
 * Returns all preventive maintenance schedules assigned to a specific driver.
 * Includes the linked cost report (if the driver has submitted completion details).
 * Enforces organization isolation.
 */
export async function getDriverMaintenanceSchedules(
  organizationId: string,
  driverId: string,
  page: number,
  filters: { search?: string; status?: DriverScheduleStatus },
): Promise<{
  total: number;
  page: number;
  pageCount: number;
  items: DriverMaintenanceItem[];
}> {
  const skip = (page - 1) * MAINTENANCE_PAGE_SIZE;

  const where: Prisma.MaintenanceScheduleWhereInput = {
    organizationId,
    driverId,
    deletedAt: null,
    maintenanceType: "PREVENTIVE",
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            {
              vehicle: {
                is: {
                  registrationNumber: {
                    contains: filters.search,
                    mode: "insensitive",
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.maintenanceSchedule.count({ where }),
    prisma.maintenanceSchedule.findMany({
      where,
      orderBy: [{ nextServiceDate: "asc" }, { createdAt: "desc" }],
      skip,
      take: MAINTENANCE_PAGE_SIZE,
      include: {
        vehicle: {
          select: { registrationNumber: true, make: true, model: true },
        },
        maintenanceRequests: {
          where: { deletedAt: null },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            costReport: {
              select: {
                id: true,
                status: true,
                verificationStatus: true,
                verificationNotes: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const items: DriverMaintenanceItem[] = rows.map((s) => {
    const req = s.maintenanceRequests[0] ?? null;
    const cr = req?.costReport ?? null;

    // Derive the driver-visible status
    let driverStatus: DriverScheduleStatus;
    if (s.status === "COMPLETED") {
      driverStatus = "COMPLETED";
    } else if (!cr) {
      driverStatus = "SCHEDULED";
    } else if (cr.verificationStatus === "VERIFIED") {
      driverStatus = "VERIFIED";
    } else if (cr.status === "REJECTED") {
      driverStatus = "REJECTED";
    } else if (cr.verificationStatus === "RETURNED") {
      driverStatus = "RETURNED";
    } else {
      driverStatus = "SUBMITTED";
    }

    return {
      scheduleId: s.id,
      vehicleId: s.vehicleId,
      vehicleRegistration: s.vehicle.registrationNumber,
      vehicleMake: s.vehicle.make,
      vehicleModel: s.vehicle.model,
      maintenanceType: "PREVENTIVE" as const,
      title: s.title,
      description: s.description,
      nextServiceDate: s.nextServiceDate,
      nextServiceOdometer: s.nextServiceOdometer?.toString() ?? null,
      scheduleStatus: s.status as "SCHEDULED" | "COMPLETED",
      driverStatus,
      costReportId: cr?.id ?? null,
      costReportStatus: cr?.status ?? null,
      costReportVerificationStatus: cr?.verificationStatus ?? null,
      costReportVerificationNotes: cr?.verificationNotes ?? null,
      maintenanceRequestId: req?.id ?? null,
      createdAt: s.createdAt,
    };
  });

  // Apply driverStatus filter in memory (after pagination to keep total correct)
  // For the total count with status filter we need a second pass
  if (filters.status) {
    const filtered = items.filter((i) => i.driverStatus === filters.status);
    return {
      total: filtered.length,
      page,
      pageCount: Math.max(1, Math.ceil(filtered.length / MAINTENANCE_PAGE_SIZE)),
      items: filtered,
    };
  }

  return {
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / MAINTENANCE_PAGE_SIZE)),
    items,
  };
}

export type VerifiedHistoryFilters = {
  search?: string;
  maintenanceType?: "PREVENTIVE" | "CORRECTIVE";
  vehicleId?: string;
  from?: Date;
  to?: Date;
};

export type VerifiedHistoryItem = {
  id: string;
  maintenanceRequestId: string;
  maintenanceType: MaintenanceType;
  vehicleId: string;
  vehicleRegistration: string;
  vehicleMake: string | null;
  vehicleModel: string | null;
  title: string;
  description: string | null;
  issueCategory: string | null;
  actualCost: Prisma.Decimal;
  serviceDate: Date;
  odometer: Prisma.Decimal | null;
  serviceProvider: string | null;
  status: string;
  verificationStatus: string;
  verifiedAt: Date | null;
  verifiedByName: string | null;
  submittedAt: Date;
  createdAt: Date;
};

/**
 * Returns verified maintenance cost reports (verificationStatus = VERIFIED)
 * joined with their maintenance request for type/description/vehicle.
 * This is the authoritative source for completed maintenance history.
 */
export async function getVerifiedMaintenanceHistory(
  organizationId: string,
  page: number,
  filters: VerifiedHistoryFilters,
): Promise<{
  total: number;
  page: number;
  pageCount: number;
  items: VerifiedHistoryItem[];
}> {
  const skip = (page - 1) * MAINTENANCE_PAGE_SIZE;

  const where: Prisma.MaintenanceCostReportWhereInput = {
    organizationId,
    deletedAt: null,
    status: "VERIFIED",
    verificationStatus: "VERIFIED",
    ...(filters.maintenanceType
      ? { maintenanceRequest: { maintenanceType: filters.maintenanceType } }
      : {}),
    ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
    ...(filters.from || filters.to
      ? {
          serviceDate: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
      : {}),
    ...(filters.search
      ? {
          OR: [
            {
              maintenanceRequest: {
                is: {
                  title: { contains: filters.search, mode: "insensitive" },
                },
              },
            },
            {
              maintenanceRequest: {
                is: {
                  description: { contains: filters.search, mode: "insensitive" },
                },
              },
            },
            {
              maintenanceRequest: {
                is: {
                  issueCategory: { contains: filters.search, mode: "insensitive" },
                },
              },
            },
            {
              vehicle: {
                is: {
                  registrationNumber: {
                    contains: filters.search,
                    mode: "insensitive",
                  },
                  organizationId,
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.maintenanceCostReport.count({ where }),
    prisma.maintenanceCostReport.findMany({
      where,
      orderBy: [{ serviceDate: "desc" }, { createdAt: "desc" }],
      skip,
      take: MAINTENANCE_PAGE_SIZE,
      include: {
        maintenanceRequest: {
          select: {
            id: true,
            maintenanceType: true,
            title: true,
            description: true,
            issueCategory: true,
          },
        },
        vehicle: {
          select: {
            registrationNumber: true,
            make: true,
            model: true,
          },
        },
        verifiedBy: {
          select: { firstName: true, lastName: true },
        },
      },
    }),
  ]);

  const items: VerifiedHistoryItem[] = rows.map((r) => ({
    id: r.id,
    maintenanceRequestId: r.maintenanceRequestId,
    maintenanceType:
      r.maintenanceRequest?.maintenanceType ?? ("OTHER" as MaintenanceType),
    vehicleId: r.vehicleId,
    vehicleRegistration: r.vehicle?.registrationNumber ?? "—",
    vehicleMake: r.vehicle?.make ?? null,
    vehicleModel: r.vehicle?.model ?? null,
    title: r.maintenanceRequest?.title ?? "—",
    description: r.maintenanceRequest?.description ?? null,
    issueCategory: r.maintenanceRequest?.issueCategory ?? null,
    actualCost: r.actualCost,
    serviceDate: r.serviceDate,
    odometer: r.odometer,
    serviceProvider: r.serviceProvider,
    status: r.status,
    verificationStatus: r.verificationStatus,
    verifiedAt: r.verifiedAt,
    verifiedByName: r.verifiedBy
      ? [r.verifiedBy.firstName, r.verifiedBy.lastName]
          .filter(Boolean)
          .join(" ") || null
      : null,
    submittedAt: r.submittedAt,
    createdAt: r.createdAt,
  }));

  return {
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / MAINTENANCE_PAGE_SIZE)),
    items,
  };
}