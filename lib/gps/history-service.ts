import "server-only";

import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { NotFoundError, ValidationError } from "@/lib/driver-trip/types";
import {
  resolveGpsReportsContext,
  type GpsReportsAccessContext,
} from "./access";
import { prisma } from "@/lib/prisma";
import {
  isValidUuid,
  resolveRawGpsAvailability,
  validateHistoricalRouteQueryInput,
  type HistoricalRoutePointDTO,
  type HistoricalRouteResponseDTO,
  type HistoricalTripMetaDTO,
  type HistoricalTripOptionDTO,
  type HistoricalTripSummaryDTO,
  type HistoricalVehicleMetaDTO,
} from "./history-helpers";

function toNum(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizeRouteGeometry(
  raw: unknown,
): { type: "LineString"; coordinates: Array<[number, number]> } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as { type?: unknown; coordinates?: unknown };
  if (obj.type !== "LineString" || !Array.isArray(obj.coordinates)) return null;

  const coords: Array<[number, number]> = [];
  for (const pt of obj.coordinates) {
    if (
      Array.isArray(pt) &&
      pt.length === 2 &&
      typeof pt[0] === "number" &&
      typeof pt[1] === "number" &&
      Number.isFinite(pt[0]) &&
      Number.isFinite(pt[1])
    ) {
      coords.push([pt[0], pt[1]]);
    }
  }
  return coords.length > 0 ? { type: "LineString", coordinates: coords } : null;
}

export async function listHistoricalVehiclesForOrganization(
  organizationId: string,
): Promise<HistoricalVehicleMetaDTO[]> {
  return prisma.vehicle.findMany({
    where: {
      organizationId,
      deletedAt: null,
    },
    orderBy: { registrationNumber: "asc" },
    select: {
      id: true,
      registrationNumber: true,
      make: true,
      model: true,
      year: true,
      vehicleType: true,
      status: true,
    },
  });
}

export async function listHistoricalTripsForVehicle(
  organizationId: string,
  vehicleId: string,
  options?: { limit?: number },
): Promise<HistoricalTripOptionDTO[]> {
  if (!isValidUuid(vehicleId)) {
    throw new ValidationError("Invalid vehicleId UUID.");
  }

  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!vehicle) {
    throw new NotFoundError("Vehicle not found in this organization.");
  }

  const take = Math.min(Math.max(options?.limit ?? 50, 1), 100);
  const trips = await prisma.trip.findMany({
    where: {
      organizationId,
      vehicleId: vehicle.id,
      deletedAt: null,
      status: { in: ["IN_PROGRESS", "COMPLETED", "CANCELLED"] },
    },
    orderBy: [{ actualStart: "desc" }, { scheduledStart: "desc" }],
    take,
    select: {
      id: true,
      vehicleId: true,
      status: true,
      scheduledStart: true,
      scheduledEnd: true,
      actualStart: true,
      actualEnd: true,
      transportationRequest: {
        select: {
          purpose: true,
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
      trackingSummary: {
        select: {
          pointCount: true,
          gpsDistanceKm: true,
        },
      },
    },
  });

  return trips.map((t) => ({
    id: t.id,
    vehicleId: t.vehicleId,
    status: t.status,
    purpose: t.transportationRequest.purpose,
    origin: t.transportationRequest.origin,
    destination: t.transportationRequest.destination,
    scheduledStart: t.scheduledStart.toISOString(),
    scheduledEnd: t.scheduledEnd.toISOString(),
    actualStart: t.actualStart?.toISOString() ?? null,
    actualEnd: t.actualEnd?.toISOString() ?? null,
    driverName: t.driver
      ? `${t.driver.firstName} ${t.driver.lastName}`.trim()
      : null,
    summaryPointCount: t.trackingSummary?.pointCount ?? null,
    gpsDistanceKm: toNum(t.trackingSummary?.gpsDistanceKm),
  }));
}

export async function getVehicleHistoricalRoute(
  organizationId: string,
  rawQuery: {
    vehicleId?: string | null;
    tripId?: string | null;
    start?: string | null;
    end?: string | null;
    limit?: string | number | null;
    offset?: string | number | null;
  },
  options?: { now?: Date },
): Promise<HistoricalRouteResponseDTO> {
  const validated = validateHistoricalRouteQueryInput(rawQuery, options);
  if (!validated.ok) {
    throw new ValidationError(validated.error);
  }

  const { vehicleId, tripId, start, end, limit, offset } = validated.params;

  const vehicle = await prisma.vehicle.findFirst({
    where: {
      id: vehicleId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      registrationNumber: true,
      make: true,
      model: true,
      year: true,
      vehicleType: true,
      status: true,
    },
  });

  if (!vehicle) {
    throw new NotFoundError("Vehicle not found in this organization.");
  }

  let tripMeta: HistoricalTripMetaDTO | null = null;
  if (tripId) {
    const tripRecord = await prisma.trip.findFirst({
      where: {
        id: tripId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        vehicleId: true,
        status: true,
        scheduledStart: true,
        scheduledEnd: true,
        actualStart: true,
        actualEnd: true,
        distanceKm: true,
        driver: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
          },
        },
        transportationRequest: {
          select: {
            purpose: true,
            origin: true,
            destination: true,
            department: {
              select: { name: true },
            },
          },
        },
        trackingSummary: true,
      },
    });

    if (!tripRecord) {
      throw new NotFoundError("Trip not found in this organization.");
    }

    if (tripRecord.vehicleId !== vehicle.id) {
      throw new ValidationError(
        "Selected trip does not belong to the selected vehicle.",
      );
    }

    const summary: HistoricalTripSummaryDTO | null = tripRecord.trackingSummary
      ? {
          id: tripRecord.trackingSummary.id,
          pointCount: tripRecord.trackingSummary.pointCount,
          firstRecordedAt:
            tripRecord.trackingSummary.firstRecordedAt?.toISOString() ?? null,
          lastRecordedAt:
            tripRecord.trackingSummary.lastRecordedAt?.toISOString() ?? null,
          startLatitude: toNum(tripRecord.trackingSummary.startLatitude),
          startLongitude: toNum(tripRecord.trackingSummary.startLongitude),
          endLatitude: toNum(tripRecord.trackingSummary.endLatitude),
          endLongitude: toNum(tripRecord.trackingSummary.endLongitude),
          gpsDistanceKm: toNum(tripRecord.trackingSummary.gpsDistanceKm),
          maxSpeedKmh: toNum(tripRecord.trackingSummary.maxSpeedKmh),
          avgSpeedKmh: toNum(tripRecord.trackingSummary.avgSpeedKmh),
          movingDurationSeconds: tripRecord.trackingSummary.movingDurationSeconds,
          stationaryDurationSeconds:
            tripRecord.trackingSummary.stationaryDurationSeconds,
          routeGeometry: normalizeRouteGeometry(
            tripRecord.trackingSummary.routeGeometry,
          ),
          sourceTypesUsed: tripRecord.trackingSummary.sourceTypesUsed,
          finalizedAt:
            tripRecord.trackingSummary.finalizedAt?.toISOString() ?? null,
          expiresAt: tripRecord.trackingSummary.expiresAt?.toISOString() ?? null,
        }
      : null;

    tripMeta = {
      id: tripRecord.id,
      status: tripRecord.status,
      scheduledStart: tripRecord.scheduledStart.toISOString(),
      scheduledEnd: tripRecord.scheduledEnd.toISOString(),
      actualStart: tripRecord.actualStart?.toISOString() ?? null,
      actualEnd: tripRecord.actualEnd?.toISOString() ?? null,
      distanceKm: toNum(tripRecord.distanceKm),
      purpose: tripRecord.transportationRequest.purpose,
      origin: tripRecord.transportationRequest.origin,
      destination: tripRecord.transportationRequest.destination,
      departmentName: tripRecord.transportationRequest.department.name,
      driver: tripRecord.driver,
      trackingSummary: summary,
    };
  }

  const whereClause: Prisma.GPSLocationWhereInput = {
    organizationId,
    vehicleId: vehicle.id,
    ...(tripMeta ? { tripId: tripMeta.id } : {}),
    ...(start || end
      ? {
          recordedAt: {
            ...(start ? { gte: start } : {}),
            ...(end ? { lte: end } : {}),
          },
        }
      : {}),
  };

  const [totalCount, rows] = await Promise.all([
    prisma.gPSLocation.count({ where: whereClause }),
    prisma.gPSLocation.findMany({
      where: whereClause,
      orderBy: [{ recordedAt: "asc" }, { id: "asc" }],
      skip: offset,
      take: limit,
      select: {
        id: true,
        latitude: true,
        longitude: true,
        recordedAt: true,
        speed: true,
        heading: true,
        accuracy: true,
        altitude: true,
        sourceType: true,
        isMoving: true,
        tripId: true,
        trackingSessionId: true,
      },
    }),
  ]);

  const points: HistoricalRoutePointDTO[] = [];
  for (const row of rows) {
    const lat = toNum(row.latitude);
    const lng = toNum(row.longitude);
    if (lat === null || lng === null) continue;
    points.push({
      id: row.id.toString(),
      latitude: lat,
      longitude: lng,
      recordedAt: row.recordedAt.toISOString(),
      speedKmh: toNum(row.speed),
      headingDeg: toNum(row.heading),
      accuracyM: toNum(row.accuracy),
      altitudeM: toNum(row.altitude),
      sourceType: row.sourceType,
      isMoving: row.isMoving,
      tripId: row.tripId,
      trackingSessionId: row.trackingSessionId,
    });
  }

  const rawGpsStatus = resolveRawGpsAvailability({
    totalRawPoints: totalCount,
    trip: tripMeta,
    windowEnd: end,
    now: options?.now,
  });

  return {
    organizationId,
    vehicle,
    trip: tripMeta,
    rawGpsStatus,
    appliedWindow: {
      start: start ? start.toISOString() : null,
      end: end ? end.toISOString() : null,
      maxRangeDays: 35,
    },
    pagination: {
      limit,
      offset,
      returnedCount: points.length,
      totalCount,
      hasMore: offset + rows.length < totalCount,
    },
    points,
  };
}

export async function handleHistoricalRouteGet(
  req: NextRequest,
  resolveContext: () => Promise<GpsReportsAccessContext | null> = resolveGpsReportsContext,
) {
  try {
    const context = await resolveContext();
    if (!context) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const sp = req.nextUrl.searchParams;
    const result = await getVehicleHistoricalRoute(context.organizationId, {
      vehicleId: sp.get("vehicleId"),
      tripId: sp.get("tripId"),
      start: sp.get("start"),
      end: sp.get("end"),
      limit: sp.get("limit"),
      offset: sp.get("offset"),
    });

    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}
