import { prisma } from "@/lib/prisma";
import type { AuthorizationContext } from "@/lib/rbac";

// Date utility functions to avoid external dependency
function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

function subMonths(date: Date, months: number): Date {
  const newDate = new Date(date);
  newDate.setMonth(newDate.getMonth() - months);
  return newDate;
}

function startOfYear(date: Date): Date {
  return new Date(date.getFullYear(), 0, 1);
}

function format(date: Date, formatStr: string): string {
  if (formatStr === "MMM yyyy") {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${months[date.getMonth()]} ${date.getFullYear()}`;
  } else if (formatStr === "MMM dd") {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const day = date.getDate().toString().padStart(2, '0');
    return `${months[date.getMonth()]} ${day}`;
  }
  return date.toISOString();
}

export type FuelAnalyticsPeriod = "THIS_MONTH" | "LAST_MONTH" | "LAST_3_MONTHS" | "THIS_YEAR";

export type FuelAnalyticsKPIs = {
  totalExpenditure: number;
  purchaseCount: number;
  expenditureChange: number;
  totalLiters: number;
  litersChange: number;
  petrolExpenditure: number;
  petrolLiters: number;
  petrolChange: number;
  dieselExpenditure: number;
  dieselLiters: number;
  dieselChange: number;
};

export type MonthlyExpenditureData = {
  month: string;
  total: number;
  petrol: number;
  diesel: number;
};

export type PurchaseCompletionData = {
  completionRate: number;
  purchasedCount: number;
  eligibleApprovedCount: number;
  previousRate: number;
};

export type TripFuelData = {
  totalExpenditure: number;
  tripCount: number;
  averagePerTrip: number;
  topTrips: Array<{
    tripId: string;
    route: string;
    vehicle: string;
    fuelType: string;
    liters: number;
    cost: number;
  }>;
};

export type DailyUsageData = {
  date: string;
  vehicleCount: number;
  petrolLiters: number;
  petrolCost: number;
  dieselLiters: number;
  dieselCost: number;
  totalCost: number;
};

export type FuelTypeComparison = {
  petrolLiters: number;
  petrolCost: number;
  petrolPercentage: number;
  dieselLiters: number;
  dieselCost: number;
  dieselPercentage: number;
};

function getPeriodDates(period: FuelAnalyticsPeriod): { start: Date; end: Date; previousStart: Date; previousEnd: Date } {
  const now = new Date();
  
  switch (period) {
    case "THIS_MONTH": {
      const start = startOfMonth(now);
      const end = endOfMonth(now);
      const previousStart = startOfMonth(subMonths(now, 1));
      const previousEnd = endOfMonth(subMonths(now, 1));
      return { start, end, previousStart, previousEnd };
    }
    case "LAST_MONTH": {
      const lastMonth = subMonths(now, 1);
      const start = startOfMonth(lastMonth);
      const end = endOfMonth(lastMonth);
      const previousStart = startOfMonth(subMonths(lastMonth, 1));
      const previousEnd = endOfMonth(subMonths(lastMonth, 1));
      return { start, end, previousStart, previousEnd };
    }
    case "LAST_3_MONTHS": {
      const start = startOfMonth(subMonths(now, 2));
      const end = endOfMonth(now);
      const previousStart = startOfMonth(subMonths(now, 5));
      const previousEnd = endOfMonth(subMonths(now, 3));
      return { start, end, previousStart, previousEnd };
    }
    case "THIS_YEAR": {
      const start = startOfYear(now);
      const end = new Date();
      const lastYear = new Date(now.getFullYear() - 1, 0, 1);
      const previousStart = startOfYear(lastYear);
      const previousEnd = new Date(lastYear.getFullYear(), now.getMonth(), now.getDate());
      return { start, end, previousStart, previousEnd };
    }
  }
}

function calculatePercentageChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

export async function getFuelAnalyticsKPIs(
  authContext: AuthorizationContext,
  period: FuelAnalyticsPeriod
): Promise<FuelAnalyticsKPIs> {
  const { start, end, previousStart, previousEnd } = getPeriodDates(period);
  
  // Current period data
  const currentPurchases = await prisma.fuelPurchaseReport.findMany({
    where: {
      organizationId: authContext.organizationId!,
      status: "VERIFIED",
      transactionDate: {
        gte: start,
        lte: end,
      },
      deletedAt: null,
    },
    include: {
      fuelRequest: {
        select: {
          fuelType: true,
        },
      },
    },
  });

  // Previous period data
  const previousPurchases = await prisma.fuelPurchaseReport.findMany({
    where: {
      organizationId: authContext.organizationId!,
      status: "VERIFIED",
      transactionDate: {
        gte: previousStart,
        lte: previousEnd,
      },
      deletedAt: null,
    },
    include: {
      fuelRequest: {
        select: {
          fuelType: true,
        },
      },
    },
  });

  // Calculate current period metrics
  const totalExpenditure = currentPurchases.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);
  const totalLiters = currentPurchases.reduce((sum, p) => sum + Number(p.actualLiters), 0);
  const purchaseCount = currentPurchases.length;

  const petrolPurchases = currentPurchases.filter(p => p.fuelRequest.fuelType === "PETROL");
  const petrolExpenditure = petrolPurchases.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);
  const petrolLiters = petrolPurchases.reduce((sum, p) => sum + Number(p.actualLiters), 0);

  const dieselPurchases = currentPurchases.filter(p => p.fuelRequest.fuelType === "DIESEL");
  const dieselExpenditure = dieselPurchases.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);
  const dieselLiters = dieselPurchases.reduce((sum, p) => sum + Number(p.actualLiters), 0);

  // Calculate previous period metrics for comparison
  const previousExpenditure = previousPurchases.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);
  const previousLiters = previousPurchases.reduce((sum, p) => sum + Number(p.actualLiters), 0);
  
  const previousPetrol = previousPurchases.filter(p => p.fuelRequest.fuelType === "PETROL");
  const previousPetrolExpenditure = previousPetrol.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);
  
  const previousDiesel = previousPurchases.filter(p => p.fuelRequest.fuelType === "DIESEL");
  const previousDieselExpenditure = previousDiesel.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);

  return {
    totalExpenditure,
    purchaseCount,
    expenditureChange: calculatePercentageChange(totalExpenditure, previousExpenditure),
    totalLiters,
    litersChange: calculatePercentageChange(totalLiters, previousLiters),
    petrolExpenditure,
    petrolLiters,
    petrolChange: calculatePercentageChange(petrolExpenditure, previousPetrolExpenditure),
    dieselExpenditure,
    dieselLiters,
    dieselChange: calculatePercentageChange(dieselExpenditure, previousDieselExpenditure),
  };
}

export async function getMonthlyExpenditureData(
  authContext: AuthorizationContext,
  period: FuelAnalyticsPeriod
): Promise<MonthlyExpenditureData[]> {
  const { start, end } = getPeriodDates(period);

  const purchases = await prisma.fuelPurchaseReport.findMany({
    where: {
      organizationId: authContext.organizationId!,
      status: "VERIFIED",
      transactionDate: {
        gte: start,
        lte: end,
      },
      deletedAt: null,
    },
    include: {
      fuelRequest: {
        select: {
          fuelType: true,
        },
      },
    },
    orderBy: {
      transactionDate: "asc",
    },
  });

  // Group by month
  const monthlyData = new Map<string, { total: number; petrol: number; diesel: number }>();

  purchases.forEach((purchase) => {
    const monthKey = format(new Date(purchase.transactionDate), "MMM yyyy");
    const cost = Number(purchase.actualTotalCost);
    
    if (!monthlyData.has(monthKey)) {
      monthlyData.set(monthKey, { total: 0, petrol: 0, diesel: 0 });
    }
    
    const data = monthlyData.get(monthKey)!;
    data.total += cost;
    
    if (purchase.fuelRequest.fuelType === "PETROL") {
      data.petrol += cost;
    } else if (purchase.fuelRequest.fuelType === "DIESEL") {
      data.diesel += cost;
    }
  });

  return Array.from(monthlyData.entries()).map(([month, data]) => ({
    month,
    ...data,
  }));
}

export async function getPurchaseCompletionData(
  authContext: AuthorizationContext,
  period: FuelAnalyticsPeriod
): Promise<PurchaseCompletionData> {
  const { start, end, previousStart, previousEnd } = getPeriodDates(period);

  // Current period
  const eligibleApprovedCount = await prisma.fuelRequest.count({
    where: {
      organizationId: authContext.organizationId!,
      status: { in: ["APPROVED", "PURCHASED", "FULFILLED"] },
      approvedAt: {
        gte: start,
        lte: end,
      },
      deletedAt: null,
    },
  });

  const purchasedCount = await prisma.fuelRequest.count({
    where: {
      organizationId: authContext.organizationId!,
      status: { in: ["PURCHASED", "FULFILLED"] },
      purchaseActionAt: {
        gte: start,
        lte: end,
      },
      deletedAt: null,
    },
  });

  // Previous period
  const previousEligible = await prisma.fuelRequest.count({
    where: {
      organizationId: authContext.organizationId!,
      status: { in: ["APPROVED", "PURCHASED", "FULFILLED"] },
      approvedAt: {
        gte: previousStart,
        lte: previousEnd,
      },
      deletedAt: null,
    },
  });

  const previousPurchased = await prisma.fuelRequest.count({
    where: {
      organizationId: authContext.organizationId!,
      status: { in: ["PURCHASED", "FULFILLED"] },
      purchaseActionAt: {
        gte: previousStart,
        lte: previousEnd,
      },
      deletedAt: null,
    },
  });

  const completionRate = eligibleApprovedCount > 0 ? (purchasedCount / eligibleApprovedCount) * 100 : 0;
  const previousRate = previousEligible > 0 ? (previousPurchased / previousEligible) * 100 : 0;

  return {
    completionRate,
    purchasedCount,
    eligibleApprovedCount,
    previousRate,
  };
}

export async function getTripFuelData(
  authContext: AuthorizationContext,
  period: FuelAnalyticsPeriod
): Promise<TripFuelData> {
  const { start, end } = getPeriodDates(period);

  const tripPurchases = await prisma.fuelPurchaseReport.findMany({
    where: {
      organizationId: authContext.organizationId!,
      status: "VERIFIED",
      transactionDate: {
        gte: start,
        lte: end,
      },
      fuelRequest: {
        tripId: { not: null },
      },
      deletedAt: null,
    },
    include: {
      fuelRequest: {
        include: {
          trip: {
            include: {
              transportationRequest: {
                select: {
                  origin: true,
                  destination: true,
                },
              },
            },
          },
          vehicle: {
            select: {
              registrationNumber: true,
            },
          },
        },
      },
    },
    orderBy: {
      actualTotalCost: "desc",
    },
    take: 10,
  });

  const totalExpenditure = tripPurchases.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);
  const uniqueTrips = new Set(tripPurchases.map(p => p.fuelRequest.tripId).filter(Boolean));
  const tripCount = uniqueTrips.size;
  const averagePerTrip = tripCount > 0 ? totalExpenditure / tripCount : 0;

  const topTrips = tripPurchases.slice(0, 5).map((purchase) => ({
    tripId: purchase.fuelRequest.tripId || "",
    route: purchase.fuelRequest.trip
      ? `${purchase.fuelRequest.trip.transportationRequest.origin} → ${purchase.fuelRequest.trip.transportationRequest.destination}`
      : "Unknown route",
    vehicle: purchase.fuelRequest.vehicle.registrationNumber,
    fuelType: purchase.fuelRequest.fuelType,
    liters: Number(purchase.actualLiters),
    cost: Number(purchase.actualTotalCost),
  }));

  return {
    totalExpenditure,
    tripCount,
    averagePerTrip,
    topTrips,
  };
}

export async function getDailyUsageData(
  authContext: AuthorizationContext,
  period: FuelAnalyticsPeriod
): Promise<DailyUsageData[]> {
  const { start, end } = getPeriodDates(period);

  const dailyPurchases = await prisma.fuelPurchaseReport.findMany({
    where: {
      organizationId: authContext.organizationId!,
      status: "VERIFIED",
      transactionDate: {
        gte: start,
        lte: end,
      },
      fuelRequest: {
        tripId: null, // Daily usage only
      },
      deletedAt: null,
    },
    include: {
      fuelRequest: {
        select: {
          fuelType: true,
          vehicleId: true,
        },
      },
    },
    orderBy: {
      transactionDate: "asc",
    },
  });

  // Group by date
  const dailyData = new Map<string, {
    vehicles: Set<string>;
    petrolLiters: number;
    petrolCost: number;
    dieselLiters: number;
    dieselCost: number;
    totalCost: number;
  }>();

  dailyPurchases.forEach((purchase) => {
    const dateKey = format(new Date(purchase.transactionDate), "MMM dd");
    const cost = Number(purchase.actualTotalCost);
    const liters = Number(purchase.actualLiters);
    
    if (!dailyData.has(dateKey)) {
      dailyData.set(dateKey, {
        vehicles: new Set(),
        petrolLiters: 0,
        petrolCost: 0,
        dieselLiters: 0,
        dieselCost: 0,
        totalCost: 0,
      });
    }
    
    const data = dailyData.get(dateKey)!;
    data.vehicles.add(purchase.fuelRequest.vehicleId);
    data.totalCost += cost;
    
    if (purchase.fuelRequest.fuelType === "PETROL") {
      data.petrolLiters += liters;
      data.petrolCost += cost;
    } else if (purchase.fuelRequest.fuelType === "DIESEL") {
      data.dieselLiters += liters;
      data.dieselCost += cost;
    }
  });

  return Array.from(dailyData.entries()).map(([date, data]) => ({
    date,
    vehicleCount: data.vehicles.size,
    petrolLiters: data.petrolLiters,
    petrolCost: data.petrolCost,
    dieselLiters: data.dieselLiters,
    dieselCost: data.dieselCost,
    totalCost: data.totalCost,
  }));
}

export async function getFuelTypeComparison(
  authContext: AuthorizationContext,
  period: FuelAnalyticsPeriod
): Promise<FuelTypeComparison> {
  const { start, end } = getPeriodDates(period);

  const purchases = await prisma.fuelPurchaseReport.findMany({
    where: {
      organizationId: authContext.organizationId!,
      status: "VERIFIED",
      transactionDate: {
        gte: start,
        lte: end,
      },
      deletedAt: null,
    },
    include: {
      fuelRequest: {
        select: {
          fuelType: true,
        },
      },
    },
  });

  const petrolPurchases = purchases.filter(p => p.fuelRequest.fuelType === "PETROL");
  const dieselPurchases = purchases.filter(p => p.fuelRequest.fuelType === "DIESEL");

  const petrolLiters = petrolPurchases.reduce((sum, p) => sum + Number(p.actualLiters), 0);
  const petrolCost = petrolPurchases.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);
  
  const dieselLiters = dieselPurchases.reduce((sum, p) => sum + Number(p.actualLiters), 0);
  const dieselCost = dieselPurchases.reduce((sum, p) => sum + Number(p.actualTotalCost), 0);

  const totalCost = petrolCost + dieselCost;
  const petrolPercentage = totalCost > 0 ? (petrolCost / totalCost) * 100 : 0;
  const dieselPercentage = totalCost > 0 ? (dieselCost / totalCost) * 100 : 0;

  return {
    petrolLiters,
    petrolCost,
    petrolPercentage,
    dieselLiters,
    dieselCost,
    dieselPercentage,
  };
}
