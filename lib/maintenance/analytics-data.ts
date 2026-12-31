import { prisma } from "@/lib/prisma";
import { MaintenanceType, VehicleStatus } from "@prisma/client";

export type MaintenancePeriod = "MONTHLY" | "QUARTERLY" | "YEARLY" | "CUSTOM";

type DateRange = {
  from: Date;
  to: Date;
};

export type MaintenanceAnalytics = {
  kpis: {
    totalRecords: number;
    scheduled: number;
    upcoming: number;
    overdue: number;
  };
  byType: Array<{
    type: MaintenanceType;
    spend: number;
  }>;
  monthly: Array<{
    month: string; // YYYY-MM
    preventiveCount: number;
    correctiveCount: number;
  }>;
  topVehicles: Array<{
    vehicleId: string;
    registration: string;
    type: string;
    spend: number;
  }>;
  attention: {
    overdue: {
      count: number;
      items: Array<{
        id: string;
        registration: string;
        kmOver: number;
        type: string;
      }>;
    };
    approaching: {
      count: number;
      items: Array<{
        id: string;
        registration: string;
        kmLeft: number;
        type: string;
      }>;
    };
    pendingPreventive: {
      count: number;
      items: Array<{
        id: string;
        reference: string;
        vehicleRegistration: string;
        title: string;
      }>;
    };
    correctiveToVerify: {
      count: number;
      items: Array<{
        id: string;
        reference: string;
        vehicleRegistration: string;
        cost: number;
      }>;
    };
  };
};

function getPeriodRange(period: MaintenancePeriod, customFrom?: Date, customTo?: Date): DateRange {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  switch (period) {
    case "MONTHLY":
      return {
        from: new Date(year, month, 1),
        to: now,
      };
    case "QUARTERLY": {
      const quarterStart = Math.floor(month / 3) * 3;
      return {
        from: new Date(year, quarterStart, 1),
        to: now,
      };
    }
    case "YEARLY":
      return {
        from: new Date(year, 0, 1),
        to: now,
      };
    case "CUSTOM":
      if (customFrom && customTo) {
        return { from: customFrom, to: customTo };
      }
      // Fallback to year to date
      return {
        from: new Date(year, 0, 1),
        to: now,
      };
  }
}

export async function getMaintenanceAnalytics(
  organizationId: string,
  period: MaintenancePeriod,
  customFrom?: Date,
  customTo?: Date
): Promise<MaintenanceAnalytics> {
  const range = getPeriodRange(period, customFrom, customTo);

  // KPIs
  const [
    totalRecords,
    scheduled,
    verifiedCosts,
    activeVehicles,
  ] = await Promise.all([
    // Total records in period (schedules with next service date in range + completed records)
    Promise.all([
      prisma.maintenanceSchedule.count({
        where: {
          organizationId,
          nextServiceDate: {
            gte: range.from,
            lte: range.to,
          },
        },
      }),
      prisma.maintenanceRecord.count({
        where: {
          organizationId,
          maintenanceDate: {
            gte: range.from,
            lte: range.to,
          },
        },
      }),
    ]).then(([schedules, records]) => schedules + records),

    // Scheduled (preventive schedules with status SCHEDULED)
    prisma.maintenanceSchedule.count({
      where: {
        organizationId,
        maintenanceType: "PREVENTIVE",
        status: "SCHEDULED",
      },
    }),

    // Verified costs in period
    prisma.maintenanceCostReport.findMany({
      where: {
        organizationId,
        verificationStatus: "VERIFIED",
        serviceDate: {
          gte: range.from,
          lte: range.to,
        },
      },
      select: {
        actualCost: true,
        maintenanceRequest: {
          select: {
            maintenanceType: true,
          },
        },
      },
    }),

    // Active vehicles for upcoming/overdue calculations
    prisma.vehicle.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
      },
      select: {
        id: true,
        registrationNumber: true,
        vehicleType: true,
        currentOdometer: true,
        maintenanceSchedules: {
          where: {
            status: "SCHEDULED",
          },
          select: {
            id: true,
            nextServiceOdometer: true,
            title: true,
          },
        },
      },
    }),
  ]);

  // Calculate upcoming and overdue
  let upcoming = 0;
  let overdue = 0;
  const overdueItems: Array<{ id: string; registration: string; kmOver: number; type: string }> = [];
  const approachingItems: Array<{ id: string; registration: string; kmLeft: number; type: string }> = [];

  for (const vehicle of activeVehicles) {
    if (!vehicle.currentOdometer) continue;

    const currentOdo = Number(vehicle.currentOdometer);

    for (const schedule of vehicle.maintenanceSchedules) {
      if (!schedule.nextServiceOdometer) continue;

      const nextServiceOdo = Number(schedule.nextServiceOdometer);
      const kmDiff = nextServiceOdo - currentOdo;

      if (kmDiff < 0) {
        // Overdue
        overdue++;
        if (overdueItems.length < 3) {
          overdueItems.push({
            id: vehicle.id,
            registration: vehicle.registrationNumber,
            kmOver: Math.abs(kmDiff),
            type: vehicle.vehicleType || "Vehicle",
          });
        }
      } else if (kmDiff < 1000) {
        // Upcoming (under 1000 km left)
        upcoming++;
        if (approachingItems.length < 3) {
          approachingItems.push({
            id: vehicle.id,
            registration: vehicle.registrationNumber,
            kmLeft: kmDiff,
            type: vehicle.vehicleType || "Vehicle",
          });
        }
      }
    }
  }

  // Sort attention items
  overdueItems.sort((a, b) => b.kmOver - a.kmOver);
  approachingItems.sort((a, b) => a.kmLeft - b.kmLeft);

  // Calculate verified spend and breakdown
  const verifiedSpend = verifiedCosts.reduce((sum, cost) => sum + Number(cost.actualCost), 0);
  
  const byType = verifiedCosts.reduce((acc, cost) => {
    const type = cost.maintenanceRequest?.maintenanceType || "CORRECTIVE";
    const existing = acc.find(item => item.type === type);
    if (existing) {
      existing.spend += Number(cost.actualCost);
    } else {
      acc.push({ type, spend: Number(cost.actualCost) });
    }
    return acc;
  }, [] as Array<{ type: MaintenanceType; spend: number }>);

  // Monthly activity
  const recordsByMonth = await prisma.$queryRaw<Array<{
    month: string;
    maintenance_type: string;
    count: bigint;
  }>>`
    SELECT 
      TO_CHAR(maintenance_date, 'YYYY-MM') as month,
      maintenance_type,
      COUNT(*) as count
    FROM maintenance_records
    WHERE organization_id = ${organizationId}::uuid
      AND maintenance_date >= ${range.from}
      AND maintenance_date <= ${range.to}
    GROUP BY month, maintenance_type
    ORDER BY month
  `;

  const monthlyMap = new Map<string, { preventiveCount: number; correctiveCount: number }>();
  
  for (const row of recordsByMonth) {
    const month = row.month;
    if (!monthlyMap.has(month)) {
      monthlyMap.set(month, { preventiveCount: 0, correctiveCount: 0 });
    }
    const data = monthlyMap.get(month)!;
    if (row.maintenance_type === "PREVENTIVE") {
      data.preventiveCount = Number(row.count);
    } else {
      data.correctiveCount = Number(row.count);
    }
  }

  const monthly = Array.from(monthlyMap.entries()).map(([month, data]) => ({
    month,
    ...data,
  }));

  // Top 5 vehicles by cost
  const vehicleCosts = await prisma.maintenanceCostReport.groupBy({
    by: ["vehicleId"],
    where: {
      organizationId,
      verificationStatus: "VERIFIED",
      serviceDate: {
        gte: range.from,
        lte: range.to,
      },
    },
    _sum: {
      actualCost: true,
    },
    orderBy: {
      _sum: {
        actualCost: "desc",
      },
    },
    take: 5,
  });

  const topVehicleIds = vehicleCosts.map(vc => vc.vehicleId);
  const vehicles = await prisma.vehicle.findMany({
    where: {
      organizationId,
      id: { in: topVehicleIds },
    },
    select: {
      id: true,
      registrationNumber: true,
      vehicleType: true,
    },
  });

  const topVehicles = vehicleCosts.map(vc => {
    const vehicle = vehicles.find(v => v.id === vc.vehicleId);
    return {
      vehicleId: vc.vehicleId,
      registration: vehicle?.registrationNumber || "Unknown",
      type: vehicle?.vehicleType || "Vehicle",
      spend: Number(vc._sum.actualCost || 0),
    };
  });

  // Pending preventive requests
  const pendingPreventive = await prisma.maintenanceRequest.findMany({
    where: {
      organizationId,
      maintenanceType: "PREVENTIVE",
      status: "PENDING",
    },
    take: 3,
    orderBy: {
      requestedDate: "desc",
    },
    select: {
      id: true,
      title: true,
      vehicle: {
        select: {
          registrationNumber: true,
        },
      },
    },
  });

  const pendingPreventiveCount = await prisma.maintenanceRequest.count({
    where: {
      organizationId,
      maintenanceType: "PREVENTIVE",
      status: "PENDING",
    },
  });

  // Corrective to verify
  const correctiveToVerify = await prisma.maintenanceCostReport.findMany({
    where: {
      organizationId,
      status: "SUBMITTED",
      verificationStatus: "PENDING",
      maintenanceRequest: {
        maintenanceType: "CORRECTIVE",
      },
    },
    take: 3,
    orderBy: {
      submittedAt: "desc",
    },
    select: {
      id: true,
      actualCost: true,
      maintenanceRequest: {
        select: {
          id: true,
          vehicle: {
            select: {
              registrationNumber: true,
            },
          },
        },
      },
    },
  });

  const correctiveToVerifyCount = await prisma.maintenanceCostReport.count({
    where: {
      organizationId,
      status: "SUBMITTED",
      verificationStatus: "PENDING",
      maintenanceRequest: {
        maintenanceType: "CORRECTIVE",
      },
    },
  });

  return {
    kpis: {
      totalRecords,
      scheduled,
      upcoming,
      overdue,
    },
    byType,
    monthly,
    topVehicles,
    attention: {
      overdue: {
        count: overdue,
        items: overdueItems,
      },
      approaching: {
        count: upcoming,
        items: approachingItems,
      },
      pendingPreventive: {
        count: pendingPreventiveCount,
        items: pendingPreventive.map(item => ({
          id: item.id,
          reference: item.id.slice(0, 8).toUpperCase(),
          vehicleRegistration: item.vehicle.registrationNumber,
          title: item.title,
        })),
      },
      correctiveToVerify: {
        count: correctiveToVerifyCount,
        items: correctiveToVerify.map(item => ({
          id: item.id,
          reference: item.maintenanceRequest.id.slice(0, 8).toUpperCase(),
          vehicleRegistration: item.maintenanceRequest.vehicle.registrationNumber,
          cost: Number(item.actualCost),
        })),
      },
    },
  };
}
