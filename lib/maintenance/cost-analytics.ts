import "server-only";
import { prisma } from "@/lib/prisma";

export type CostPeriod = "MONTHLY" | "QUARTERLY" | "YEARLY" | "CUSTOM";

type DateRange = { from: Date; to: Date };

function getPeriodRange(
  period: CostPeriod,
  customFrom?: Date,
  customTo?: Date,
): DateRange {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  switch (period) {
    case "MONTHLY":
      return { from: new Date(year, month, 1), to: now };
    case "QUARTERLY": {
      const quarterStart = Math.floor(month / 3) * 3;
      return { from: new Date(year, quarterStart, 1), to: now };
    }
    case "YEARLY":
      return { from: new Date(year, 0, 1), to: now };
    case "CUSTOM":
      if (customFrom && customTo) return { from: customFrom, to: customTo };
      return { from: new Date(year, 0, 1), to: now };
  }
}

function getPreviousPeriodRange(period: CostPeriod, current: DateRange): DateRange {
  const durationMs = current.to.getTime() - current.from.getTime();
  return {
    from: new Date(current.from.getTime() - durationMs),
    to: new Date(current.from.getTime()),
  };
}

export interface CostAnalyticsResult {
  kpis: {
    totalVerified: number;
    preventiveCost: number;
    correctiveCost: number;
    averageCost: number;
    verifiedCount: number;
    preventivePercent: number;
    correctivePercent: number;
  };
  previousPeriod?: {
    totalVerified: number;
    preventiveCost: number;
    correctiveCost: number;
  };
  monthlyTrend: Array<{
    month: string;
    preventive: number;
    corrective: number;
    total: number;
  }>;
  typeDistribution: Array<{ type: string; cost: number; count: number }>;
  categoryDistribution: Array<{ category: string; cost: number; count: number }>;
  vehicleRankings: Array<{
    vehicleId: string;
    registration: string;
    category: string;
    preventiveCost: number;
    correctiveCost: number;
    totalCost: number;
  }>;
  financialSummary: {
    totalPreventive: number;
    totalCorrective: number;
    totalVerified: number;
    averageCost: number;
    recordCount: number;
  };
}

export async function getCostAnalytics(
  organizationId: string,
  period: CostPeriod,
  customFrom?: Date,
  customTo?: Date,
  includePrevious: boolean = false,
): Promise<CostAnalyticsResult> {
  const range = getPeriodRange(period, customFrom, customTo);

  // Fetch all verified cost reports in the period with request type
  const reports = await prisma.maintenanceCostReport.findMany({
    where: {
      organizationId,
      verificationStatus: "VERIFIED",
      serviceDate: { gte: range.from, lte: range.to },
      deletedAt: null,
    },
    select: {
      id: true,
      actualCost: true,
      serviceDate: true,
      vehicleId: true,
      vehicle: {
        select: {
          registrationNumber: true,
          vehicleType: true,
        },
      },
      maintenanceRequest: {
        select: {
          maintenanceType: true,
        },
      },
    },
    orderBy: { serviceDate: "desc" },
  });

  // Aggregate KPIs
  let preventiveCost = 0;
  let correctiveCost = 0;
  const verifiedCount = reports.length;

  for (const r of reports) {
    const cost = Number(r.actualCost);
    const type = r.maintenanceRequest?.maintenanceType ?? "CORRECTIVE";
    if (type === "PREVENTIVE") {
      preventiveCost += cost;
    } else {
      correctiveCost += cost;
    }
  }

  const totalVerified = preventiveCost + correctiveCost;
  const averageCost = verifiedCount > 0 ? totalVerified / verifiedCount : 0;
  const preventivePercent = totalVerified > 0 ? (preventiveCost / totalVerified) * 100 : 0;
  const correctivePercent = totalVerified > 0 ? (correctiveCost / totalVerified) * 100 : 0;

  // Previous period KPIs
  let previousPeriod: CostAnalyticsResult["previousPeriod"] | undefined;
  if (includePrevious) {
    const prevRange = getPreviousPeriodRange(period, range);
    const prevReports = await prisma.maintenanceCostReport.findMany({
      where: {
        organizationId,
        verificationStatus: "VERIFIED",
        serviceDate: { gte: prevRange.from, lte: prevRange.to },
        deletedAt: null,
      },
      select: {
        actualCost: true,
        maintenanceRequest: { select: { maintenanceType: true } },
      },
    });
    let prevPreventive = 0;
    let prevCorrective = 0;
    for (const r of prevReports) {
      const cost = Number(r.actualCost);
      if (r.maintenanceRequest?.maintenanceType === "PREVENTIVE") {
        prevPreventive += cost;
      } else {
        prevCorrective += cost;
      }
    }
    previousPeriod = {
      totalVerified: prevPreventive + prevCorrective,
      preventiveCost: prevPreventive,
      correctiveCost: prevCorrective,
    };
  }

  // Monthly trend — group by YYYY-MM
  const trendMap = new Map<string, { preventive: number; corrective: number }>();
  for (const r of reports) {
    const key = r.serviceDate.toISOString().slice(0, 7); // YYYY-MM
    if (!trendMap.has(key)) trendMap.set(key, { preventive: 0, corrective: 0 });
    const bucket = trendMap.get(key)!;
    const cost = Number(r.actualCost);
    const type = r.maintenanceRequest?.maintenanceType ?? "CORRECTIVE";
    if (type === "PREVENTIVE") bucket.preventive += cost;
    else bucket.corrective += cost;
  }
  const monthlyTrend = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      preventive: v.preventive,
      corrective: v.corrective,
      total: v.preventive + v.corrective,
    }));

  // Type distribution
  const typeDistribution: CostAnalyticsResult["typeDistribution"] = [
    { type: "Preventive", cost: preventiveCost, count: reports.filter(r => r.maintenanceRequest?.maintenanceType === "PREVENTIVE").length },
    { type: "Corrective", cost: correctiveCost, count: reports.filter(r => r.maintenanceRequest?.maintenanceType !== "PREVENTIVE").length },
  ].filter(d => d.count > 0);

  // Category distribution — use vehicleType as category proxy
  const categoryMap = new Map<string, { cost: number; count: number }>();
  for (const r of reports) {
    const cat = r.vehicle?.vehicleType ?? "Other";
    if (!categoryMap.has(cat)) categoryMap.set(cat, { cost: 0, count: 0 });
    const bucket = categoryMap.get(cat)!;
    bucket.cost += Number(r.actualCost);
    bucket.count += 1;
  }
  const categoryDistribution = Array.from(categoryMap.entries())
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.cost - a.cost);

  // Vehicle rankings
  const vehicleMap = new Map<string, {
    registration: string;
    category: string;
    preventiveCost: number;
    correctiveCost: number;
  }>();
  for (const r of reports) {
    if (!vehicleMap.has(r.vehicleId)) {
      vehicleMap.set(r.vehicleId, {
        registration: r.vehicle?.registrationNumber ?? "Unknown",
        category: r.vehicle?.vehicleType ?? "Other",
        preventiveCost: 0,
        correctiveCost: 0,
      });
    }
    const v = vehicleMap.get(r.vehicleId)!;
    const cost = Number(r.actualCost);
    const type = r.maintenanceRequest?.maintenanceType ?? "CORRECTIVE";
    if (type === "PREVENTIVE") v.preventiveCost += cost;
    else v.correctiveCost += cost;
  }
  const vehicleRankings = Array.from(vehicleMap.entries())
    .map(([vehicleId, v]) => ({
      vehicleId,
      ...v,
      totalCost: v.preventiveCost + v.correctiveCost,
    }))
    .sort((a, b) => b.totalCost - a.totalCost)
    .slice(0, 10);

  return {
    kpis: {
      totalVerified,
      preventiveCost,
      correctiveCost,
      averageCost,
      verifiedCount,
      preventivePercent,
      correctivePercent,
    },
    previousPeriod,
    monthlyTrend,
    typeDistribution,
    categoryDistribution,
    vehicleRankings,
    financialSummary: {
      totalPreventive: preventiveCost,
      totalCorrective: correctiveCost,
      totalVerified,
      averageCost,
      recordCount: verifiedCount,
    },
  };
}
