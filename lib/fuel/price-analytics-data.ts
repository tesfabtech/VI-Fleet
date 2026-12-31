import { prisma } from "@/lib/prisma";
import type { FuelType } from "@prisma/client";

export type PricePeriod = "30_DAYS" | "3_MONTHS" | "6_MONTHS" | "12_MONTHS" | "ALL";

export type CurrentPriceData = {
  fuelType: FuelType;
  currentPrice: number;
  currency: string;
  effectiveDate: Date;
  source: string;
  sourceRegion: string | null;
  sourceCountry: string | null;
  priceMovement: number | null; // percentage change from previous price
  previousPrice: number | null;
  fetchedAt: Date | null;
  fetchError: string | null;
};

export type PriceHistoryPoint = {
  date: Date;
  petrolPrice: number | null;
  dieselPrice: number | null;
};

function getPeriodStartDate(period: PricePeriod): Date {
  const now = new Date();
  switch (period) {
    case "30_DAYS":
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    case "3_MONTHS":
      return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    case "6_MONTHS":
      return new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);
    case "12_MONTHS":
      return new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    case "ALL":
      return new Date(0); // Beginning of time
  }
}

export async function getCurrentPriceData(
  organizationId: string,
  fuelType: FuelType
): Promise<CurrentPriceData | null> {
  const currentPrice = await prisma.fuelPrice.findFirst({
    where: {
      organizationId,
      fuelType,
      isCurrent: true,
    },
    orderBy: {
      effectiveFrom: "desc",
    },
  });

  if (!currentPrice) return null;

  // Get previous price for movement calculation
  const previousPrice = await prisma.fuelPrice.findFirst({
    where: {
      organizationId,
      fuelType,
      isCurrent: false,
      effectiveFrom: {
        lt: currentPrice.effectiveFrom,
      },
    },
    orderBy: {
      effectiveFrom: "desc",
    },
  });

  let priceMovement: number | null = null;
  if (previousPrice) {
    const current = Number(currentPrice.pricePerLiter);
    const previous = Number(previousPrice.pricePerLiter);
    if (previous > 0) {
      priceMovement = ((current - previous) / previous) * 100;
    }
  }

  // Use current date if effectiveFrom is in the future or too old
  const effectiveDate = currentPrice.effectiveFrom > new Date() || 
    currentPrice.effectiveFrom < new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
    ? new Date() // Use today's date for display
    : currentPrice.effectiveFrom;

  return {
    fuelType: currentPrice.fuelType,
    currentPrice: Number(currentPrice.pricePerLiter),
    currency: currentPrice.currency,
    effectiveDate,
    source: currentPrice.source,
    sourceRegion: currentPrice.sourceRegion,
    sourceCountry: currentPrice.sourceCountry,
    priceMovement,
    previousPrice: previousPrice ? Number(previousPrice.pricePerLiter) : null,
    fetchedAt: currentPrice.fetchedAt,
    fetchError: currentPrice.fetchError,
  };
}

export async function getPriceHistoryData(
  organizationId: string,
  period: PricePeriod
): Promise<PriceHistoryPoint[]> {
  const startDate = getPeriodStartDate(period);

  const prices = await prisma.fuelPrice.findMany({
    where: {
      organizationId,
      effectiveFrom: {
        gte: startDate,
      },
      fuelType: {
        in: ["PETROL", "DIESEL"],
      },
    },
    orderBy: {
      effectiveFrom: "asc",
    },
    select: {
      fuelType: true,
      pricePerLiter: true,
      effectiveFrom: true,
    },
  });

  // Group by effective date and fuel type
  const dateMap = new Map<string, { petrol: number | null; diesel: number | null }>();

  prices.forEach((price) => {
    const dateKey = price.effectiveFrom.toISOString().split("T")[0];
    
    if (!dateMap.has(dateKey)) {
      dateMap.set(dateKey, { petrol: null, diesel: null });
    }
    
    const entry = dateMap.get(dateKey)!;
    if (price.fuelType === "PETROL") {
      entry.petrol = Number(price.pricePerLiter);
    } else if (price.fuelType === "DIESEL") {
      entry.diesel = Number(price.pricePerLiter);
    }
  });

  // Convert to array and sort by date
  const result: PriceHistoryPoint[] = Array.from(dateMap.entries())
    .map(([dateStr, prices]) => ({
      date: new Date(dateStr),
      petrolPrice: prices.petrol,
      dieselPrice: prices.diesel,
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  // Fill in missing data points with previous values (step-line effect)
  let lastPetrol: number | null = null;
  let lastDiesel: number | null = null;

  return result.map((point) => {
    if (point.petrolPrice !== null) lastPetrol = point.petrolPrice;
    if (point.dieselPrice !== null) lastDiesel = point.dieselPrice;

    return {
      date: point.date,
      petrolPrice: point.petrolPrice ?? lastPetrol,
      dieselPrice: point.dieselPrice ?? lastDiesel,
    };
  });
}

export async function getPriceSourceInfo(organizationId: string) {
  const prices = await prisma.fuelPrice.findMany({
    where: {
      organizationId,
      isCurrent: true,
    },
    select: {
      source: true,
      sourceRegion: true,
      sourceCountry: true,
      effectiveFrom: true,
      fetchedAt: true,
      fetchError: true,
      fuelType: true,
    },
  });

  return prices;
}

export type ComparisonData = {
  metric: string;
  petrol: number;
  diesel: number;
};

export async function getComparisonData(organizationId: string): Promise<ComparisonData[]> {
  const currentPrices = await prisma.fuelPrice.findMany({
    where: {
      organizationId,
      isCurrent: true,
      fuelType: {
        in: ["PETROL", "DIESEL"],
      },
    },
    select: {
      fuelType: true,
      pricePerLiter: true,
    },
  });

  // Get average prices over last 30 days
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recentPrices = await prisma.fuelPrice.findMany({
    where: {
      organizationId,
      effectiveFrom: {
        gte: thirtyDaysAgo,
      },
      fuelType: {
        in: ["PETROL", "DIESEL"],
      },
    },
    select: {
      fuelType: true,
      pricePerLiter: true,
    },
  });

  // Calculate averages
  const petrolPrices = recentPrices.filter(p => p.fuelType === "PETROL");
  const dieselPrices = recentPrices.filter(p => p.fuelType === "DIESEL");

  const avgPetrol = petrolPrices.length > 0
    ? petrolPrices.reduce((sum, p) => sum + Number(p.pricePerLiter), 0) / petrolPrices.length
    : 0;
  const avgDiesel = dieselPrices.length > 0
    ? dieselPrices.reduce((sum, p) => sum + Number(p.pricePerLiter), 0) / dieselPrices.length
    : 0;

  const currentPetrol = currentPrices.find(p => p.fuelType === "PETROL");
  const currentDiesel = currentPrices.find(p => p.fuelType === "DIESEL");

  return [
    {
      metric: "Current",
      petrol: currentPetrol ? Number(currentPetrol.pricePerLiter) : 0,
      diesel: currentDiesel ? Number(currentDiesel.pricePerLiter) : 0,
    },
    {
      metric: "30-Day Avg",
      petrol: avgPetrol,
      diesel: avgDiesel,
    },
  ];
}

export type PriceMovement = {
  date: Date;
  fuelType: "PETROL" | "DIESEL";
  fromPrice: number;
  toPrice: number;
  changePercent: number;
  changeAmount: number;
};

export async function getRecentPriceMovements(
  organizationId: string,
  limit: number = 5
): Promise<PriceMovement[]> {
  // Get all price changes in chronological order
  const allPrices = await prisma.fuelPrice.findMany({
    where: {
      organizationId,
      fuelType: {
        in: ["PETROL", "DIESEL"],
      },
    },
    orderBy: {
      effectiveFrom: "desc",
    },
    select: {
      fuelType: true,
      pricePerLiter: true,
      effectiveFrom: true,
    },
  });

  const movements: PriceMovement[] = [];

  // Group by fuel type and find consecutive price changes
  const petrolPrices = allPrices.filter(p => p.fuelType === "PETROL");
  const dieselPrices = allPrices.filter(p => p.fuelType === "DIESEL");

  // Process petrol movements
  for (let i = 0; i < petrolPrices.length - 1 && movements.length < limit; i++) {
    const current = petrolPrices[i];
    const previous = petrolPrices[i + 1];

    const toPrice = Number(current.pricePerLiter);
    const fromPrice = Number(previous.pricePerLiter);
    const changeAmount = toPrice - fromPrice;
    const changePercent = fromPrice > 0 ? (changeAmount / fromPrice) * 100 : 0;

    if (changeAmount !== 0) {
      movements.push({
        date: current.effectiveFrom,
        fuelType: "PETROL",
        fromPrice,
        toPrice,
        changePercent,
        changeAmount,
      });
    }
  }

  // Process diesel movements
  for (let i = 0; i < dieselPrices.length - 1 && movements.length < limit; i++) {
    const current = dieselPrices[i];
    const previous = dieselPrices[i + 1];

    const toPrice = Number(current.pricePerLiter);
    const fromPrice = Number(previous.pricePerLiter);
    const changeAmount = toPrice - fromPrice;
    const changePercent = fromPrice > 0 ? (changeAmount / fromPrice) * 100 : 0;

    if (changeAmount !== 0) {
      movements.push({
        date: current.effectiveFrom,
        fuelType: "DIESEL",
        fromPrice,
        toPrice,
        changePercent,
        changeAmount,
      });
    }
  }

  // Sort by date descending and take limit
  return movements
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, limit);
}
