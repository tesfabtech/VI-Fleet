import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma, type GPSSourceType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { GPS_CONFIG, haversineDistanceMeters } from "./validation";

type DbClient = Prisma.TransactionClient | typeof prisma;

interface SimplifyPoint {
  lat: number;
  lon: number;
  ts: string;
}

function perpendicularDistanceMeters(
  p: SimplifyPoint,
  a: SimplifyPoint,
  b: SimplifyPoint,
): number {
  if (a.lat === b.lat && a.lon === b.lon) {
    return haversineDistanceMeters(p.lat, p.lon, a.lat, a.lon);
  }
  const cosLat = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  const ax = a.lon * cosLat * 111_320;
  const ay = a.lat * 110_540;
  const bx = b.lon * cosLat * 111_320;
  const by = b.lat * 110_540;
  const px = p.lon * cosLat * 111_320;
  const py = p.lat * 110_540;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function ramerDouglasPeucker(
  points: SimplifyPoint[],
  epsilonMeters: number,
): SimplifyPoint[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let maxIndex = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const dist = perpendicularDistanceMeters(points[i], first, last);
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }

  if (maxDist > epsilonMeters) {
    const left = ramerDouglasPeucker(points.slice(0, maxIndex + 1), epsilonMeters);
    const right = ramerDouglasPeucker(points.slice(maxIndex), epsilonMeters);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export function simplifyRouteGeometry(
  points: SimplifyPoint[],
  maxPoints = 250,
): { type: "LineString"; coordinates: Array<[number, number]> } | null {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return {
      type: "LineString",
      coordinates: [[points[0].lon, points[0].lat]],
    };
  }

  let simplified = ramerDouglasPeucker(points, 15);
  if (simplified.length > maxPoints) {
    simplified = ramerDouglasPeucker(points, 50);
  }
  if (simplified.length > maxPoints) {
    const step = (simplified.length - 1) / (maxPoints - 1);
    const sampled: SimplifyPoint[] = [];
    for (let i = 0; i < maxPoints - 1; i++) {
      sampled.push(simplified[Math.round(i * step)]);
    }
    sampled.push(simplified[simplified.length - 1]);
    simplified = sampled;
  }

  return {
    type: "LineString",
    coordinates: simplified.map((p) => [
      Number(p.lon.toFixed(6)),
      Number(p.lat.toFixed(6)),
    ]),
  };
}

/**
 * Computes and persists/finalizes the 70-day TripTrackingSummary for a trip.
 * Safe to invoke repeatedly (idempotent upsert).
 */
export async function finalizeTripTrackingSummary(
  db: DbClient,
  organizationId: string,
  tripId: string,
  now: Date = new Date(),
) {
  const trip = await db.trip.findFirst({
    where: { id: tripId, organizationId },
    select: { id: true, actualEnd: true, updatedAt: true },
  });
  if (!trip) return null;

  const locations = await db.gPSLocation.findMany({
    where: { organizationId, tripId },
    orderBy: { recordedAt: "asc" },
    select: {
      latitude: true,
      longitude: true,
      speed: true,
      isMoving: true,
      sourceType: true,
      recordedAt: true,
    },
  });

  const referenceEnd = trip.actualEnd ?? now;
  const expiresAt = new Date(
    referenceEnd.getTime() +
      GPS_CONFIG.DEFAULT_SUMMARY_RETENTION_DAYS * 86_400_000,
  );

  if (locations.length === 0) {
    return db.tripTrackingSummary.upsert({
      where: { organizationId_tripId: { organizationId, tripId } },
      create: {
        id: randomUUID(),
        organizationId,
        tripId,
        pointCount: 0,
        sourceTypesUsed: [],
        finalizedAt: now,
        expiresAt,
      },
      update: {
        pointCount: 0,
        sourceTypesUsed: [],
        finalizedAt: now,
        expiresAt,
      },
    });
  }

  let distanceMeters = 0;
  let maxSpeedKmh: number | null = null;
  let speedSum = 0;
  let speedCount = 0;
  let movingSeconds = 0;
  let stationarySeconds = 0;
  const sourceTypesSet = new Set<GPSSourceType>();
  const simplifyInput: SimplifyPoint[] = [];

  for (let i = 0; i < locations.length; i++) {
    const loc = locations[i];
    const lat = Number(loc.latitude);
    const lon = Number(loc.longitude);
    const spd = loc.speed !== null ? Number(loc.speed) : null;
    sourceTypesSet.add(loc.sourceType);
    simplifyInput.push({ lat, lon, ts: loc.recordedAt.toISOString() });

    if (spd !== null && Number.isFinite(spd)) {
      maxSpeedKmh = maxSpeedKmh === null ? spd : Math.max(maxSpeedKmh, spd);
      speedSum += spd;
      speedCount++;
    }

    if (i > 0) {
      const prev = locations[i - 1];
      const dtSec =
        (loc.recordedAt.getTime() - prev.recordedAt.getTime()) / 1000;
      if (dtSec > 0 && dtSec <= 3600) {
        const segMeters = haversineDistanceMeters(
          Number(prev.latitude),
          Number(prev.longitude),
          lat,
          lon,
        );
        const impliedKmh = (segMeters / dtSec) * 3.6;
        if (impliedKmh <= GPS_CONFIG.MAX_SPEED_KMH && segMeters >= 5) {
          distanceMeters += segMeters;
        }
        if (loc.isMoving === true || (spd !== null && spd >= GPS_CONFIG.MIN_MOVING_SPEED_KMH)) {
          movingSeconds += Math.round(dtSec);
        } else if (loc.isMoving === false) {
          stationarySeconds += Math.round(dtSec);
        }
      }
    }
  }

  const first = locations[0];
  const last = locations[locations.length - 1];
  const avgSpeedKmh = speedCount > 0 ? speedSum / speedCount : null;
  const distanceKm = Number((distanceMeters / 1000).toFixed(2));
  const routeGeometry = simplifyRouteGeometry(simplifyInput);

  return db.tripTrackingSummary.upsert({
    where: { organizationId_tripId: { organizationId, tripId } },
    create: {
      id: randomUUID(),
      organizationId,
      tripId,
      pointCount: locations.length,
      firstRecordedAt: first.recordedAt,
      lastRecordedAt: last.recordedAt,
      startLatitude: first.latitude,
      startLongitude: first.longitude,
      endLatitude: last.latitude,
      endLongitude: last.longitude,
      gpsDistanceKm: new Prisma.Decimal(distanceKm),
      maxSpeedKmh:
        maxSpeedKmh !== null ? new Prisma.Decimal(maxSpeedKmh.toFixed(2)) : null,
      avgSpeedKmh:
        avgSpeedKmh !== null ? new Prisma.Decimal(avgSpeedKmh.toFixed(2)) : null,
      movingDurationSeconds: movingSeconds,
      stationaryDurationSeconds: stationarySeconds,
      routeGeometry: routeGeometry ?? Prisma.JsonNull,
      sourceTypesUsed: Array.from(sourceTypesSet),
      finalizedAt: now,
      expiresAt,
    },
    update: {
      pointCount: locations.length,
      firstRecordedAt: first.recordedAt,
      lastRecordedAt: last.recordedAt,
      startLatitude: first.latitude,
      startLongitude: first.longitude,
      endLatitude: last.latitude,
      endLongitude: last.longitude,
      gpsDistanceKm: new Prisma.Decimal(distanceKm),
      maxSpeedKmh:
        maxSpeedKmh !== null ? new Prisma.Decimal(maxSpeedKmh.toFixed(2)) : null,
      avgSpeedKmh:
        avgSpeedKmh !== null ? new Prisma.Decimal(avgSpeedKmh.toFixed(2)) : null,
      movingDurationSeconds: movingSeconds,
      stationaryDurationSeconds: stationarySeconds,
      routeGeometry: routeGeometry ?? Prisma.JsonNull,
      sourceTypesUsed: Array.from(sourceTypesSet),
      finalizedAt: now,
      expiresAt,
    },
  });
}

/**
 * Recovers and finalizes any COMPLETED or CANCELLED trips that do not yet have
 * a finalized TripTrackingSummary (e.g., if a completion request crashed or
 * delayed GPS points arrived afterwards).
 */
export async function recoverUnfinalizedTripSummaries(
  limit = 50,
  now: Date = new Date(),
): Promise<number> {
  const candidates = await prisma.trip.findMany({
    where: {
      status: { in: ["COMPLETED", "CANCELLED"] },
      trackingSummary: { is: null },
      OR: [
        { gpsLocations: { some: {} } },
        { actualStart: { not: null } },
      ],
    },
    take: limit,
    orderBy: { updatedAt: "asc" },
    select: { id: true, organizationId: true },
  });

  let finalized = 0;
  for (const trip of candidates) {
    await finalizeTripTrackingSummary(prisma, trip.organizationId, trip.id, now);
    finalized++;
  }
  return finalized;
}
