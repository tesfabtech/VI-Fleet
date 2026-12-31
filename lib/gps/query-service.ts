import "server-only";

import { ValidationError } from "@/lib/driver-trip/types";
import { prisma } from "@/lib/prisma";
import {
  computeDeviceFreshness,
  computeVehicleTrackingStatus,
} from "./failover-service";
import { isValidUuid } from "./history-helpers";
import type {
  LiveDeviceSummaryDTO,
  LiveTrackingFilters,
  LiveVehicleDTO,
  TripLiveLocationQueryResult,
} from "./types";

function toNum(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

/**
 * Loads the live fleet tracking snapshot for an organization (no department filter,
 * because vehicles are organization-wide pool assets).
 */
export async function getLiveFleetSnapshot(
  organizationId: string,
  filters?: LiveTrackingFilters,
  options?: { updatedAfter?: Date; now?: Date },
): Promise<LiveVehicleDTO[]> {
  const now = options?.now ?? new Date();
  const search = filters?.search?.trim().toLowerCase() ?? "";

  const vehicles = await prisma.vehicle.findMany({
    where: {
      organizationId,
      deletedAt: null,
      ...(search
        ? {
            registrationNumber: {
              contains: search,
              mode: "insensitive",
            },
          }
        : {}),
      ...(options?.updatedAfter
        ? {
            trackingState: {
              updatedAt: { gt: options.updatedAfter },
            },
          }
        : {}),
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
      availability: true,
      trackingState: {
        include: {
          activeGpsDevice: true,
        },
      },
      gpsDevices: {
        where: { deletedAt: null },
        orderBy: [{ isPrimary: "desc" }, { priority: "asc" }, { createdAt: "asc" }],
      },
      trips: {
        where: {
          organizationId,
          status: "IN_PROGRESS",
          deletedAt: null,
        },
        orderBy: { actualStart: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          scheduledStart: true,
          scheduledEnd: true,
          actualStart: true,
          transportationRequest: {
            select: {
              purpose: true,
              origin: true,
              destination: true,
            },
          },
          driver: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
            },
          },
        },
      },
    },
  });

  const mapped: LiveVehicleDTO[] = vehicles.map((v) => {
    const state = v.trackingState;
    const activeTripRow = v.trips[0] ?? null;

    const activeDevice =
      state?.activeGpsDevice ??
      v.gpsDevices.find((d) => d.id === state?.activeGpsDeviceId) ??
      null;

    const { trackingStatus, isStale } = computeVehicleTrackingStatus({
      state,
      activeDevice,
      now,
    });

    const devices: LiveDeviceSummaryDTO[] = v.gpsDevices.map((d) => ({
      id: d.id,
      deviceIdentifier: d.deviceIdentifier,
      deviceModel: d.deviceModel,
      sourceType: d.sourceType,
      status: d.status,
      connectionStatus: d.connectionStatus,
      effectiveConnectionStatus: computeDeviceFreshness(d, now),
      isPrimary: d.isPrimary,
      priority: d.priority,
      autoFailoverEnabled: d.autoFailoverEnabled,
      recoveryPolicy: d.recoveryPolicy,
      staleThresholdSeconds: d.staleThresholdSeconds,
      lastSeenAt: d.lastSeenAt?.toISOString() ?? null,
      lastLocationAt: d.lastLocationAt?.toISOString() ?? null,
      lastDisconnectedAt: d.lastDisconnectedAt?.toISOString() ?? null,
      lastLatitude: toNum(d.lastLatitude),
      lastLongitude: toNum(d.lastLongitude),
    }));

    return {
      vehicleId: v.id,
      registrationNumber: v.registrationNumber,
      make: v.make,
      model: v.model,
      year: v.year,
      vehicleType: v.vehicleType,
      vehicleStatus: v.status,
      vehicleAvailability: v.availability,

      trackingStatus,
      movementStatus: state?.movementStatus ?? "UNKNOWN",
      isStale,

      latitude: toNum(state?.latitude),
      longitude: toNum(state?.longitude),
      speedKmh: toNum(state?.speed),
      headingDeg: toNum(state?.heading),
      altitudeM: toNum(state?.altitude),
      accuracyM: toNum(state?.accuracy),
      ignitionStatus: state?.ignitionStatus ?? null,

      lastRecordedAt: state?.lastRecordedAt?.toISOString() ?? null,
      lastReceivedAt: state?.lastReceivedAt?.toISOString() ?? null,

      activeSourceType: state?.activeSourceType ?? activeDevice?.sourceType ?? null,
      activeGpsDeviceId: state?.activeGpsDeviceId ?? null,
      activeDeviceIdentifier: activeDevice?.deviceIdentifier ?? null,
      isPrimaryActive: activeDevice ? activeDevice.isPrimary : null,
      isFallbackActive: state?.isFallbackActive ?? false,
      primaryRecoveredPending: state?.primaryRecoveredPending ?? false,
      manualOverrideDeviceId: state?.manualOverrideDeviceId ?? null,
      manualOverrideReason: state?.manualOverrideReason ?? null,

      activeTrip: activeTripRow
        ? {
            id: activeTripRow.id,
            status: activeTripRow.status,
            purpose: activeTripRow.transportationRequest.purpose,
            origin: activeTripRow.transportationRequest.origin,
            destination: activeTripRow.transportationRequest.destination,
            scheduledStart: activeTripRow.scheduledStart.toISOString(),
            scheduledEnd: activeTripRow.scheduledEnd.toISOString(),
            actualStart: activeTripRow.actualStart?.toISOString() ?? null,
            driver: activeTripRow.driver,
          }
        : null,

      devices,
      updatedAt: state?.updatedAt.toISOString() ?? null,
    };
  });

  return mapped.filter((item) => {
    if (filters?.movement && filters.movement !== "ALL") {
      if (item.movementStatus !== filters.movement) return false;
    }
    if (filters?.trackingStatus && filters.trackingStatus !== "ALL") {
      if (item.trackingStatus !== filters.trackingStatus) return false;
    }
    if (filters?.activeTrip === "ACTIVE" && !item.activeTrip) return false;
    if (filters?.activeTrip === "NONE" && item.activeTrip) return false;
    if (filters?.sourceType && filters.sourceType !== "ALL") {
      const hasMatchingSource =
        item.activeSourceType === filters.sourceType ||
        item.devices.some((d) => d.sourceType === filters.sourceType);
      if (!hasMatchingSource) return false;
    }
    return true;
  });
}

/**
 * Loads recent GPS device audit events for an organization or vehicle.
 */
export async function listGpsDeviceAuditEvents(
  organizationId: string,
  options?: { vehicleId?: string; gpsDeviceId?: string; limit?: number },
) {
  const limit = Math.min(Math.max(options?.limit ?? 40, 1), 100);
  return prisma.gPSDeviceAuditEvent.findMany({
    where: {
      organizationId,
      ...(options?.vehicleId ? { vehicleId: options.vehicleId } : {}),
      ...(options?.gpsDeviceId ? { gpsDeviceId: options.gpsDeviceId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      gpsDevice: { select: { deviceIdentifier: true, sourceType: true } },
      vehicle: { select: { registrationNumber: true } },
    },
  });
}

/**
 * Read-only aggregated trip tracking reports for Organization Administrators & Transport Managers.
 */
export async function getOrganizationTripTrackingReports(
  organizationId: string,
  options?: { limit?: number; offset?: number; search?: string },
) {
  const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);
  const search = options?.search?.trim();

  const whereClause = {
    organizationId,
    ...(search
      ? {
          trip: {
            OR: [
              {
                vehicle: {
                  registrationNumber: { contains: search, mode: "insensitive" as const },
                },
              },
              {
                transportationRequest: {
                  purpose: { contains: search, mode: "insensitive" as const },
                },
              },
              {
                transportationRequest: {
                  destination: { contains: search, mode: "insensitive" as const },
                },
              },
            ],
          },
        }
      : {}),
  };

  const [summaries, total, aggregateStats] = await Promise.all([
    prisma.tripTrackingSummary.findMany({
      where: whereClause,
      orderBy: [{ finalizedAt: "desc" }, { createdAt: "desc" }],
      take: limit,
      skip: offset,
      include: {
        trip: {
          select: {
            id: true,
            status: true,
            scheduledStart: true,
            scheduledEnd: true,
            actualStart: true,
            actualEnd: true,
            distanceKm: true,
            vehicle: {
              select: {
                id: true,
                registrationNumber: true,
                make: true,
                model: true,
              },
            },
            driver: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            transportationRequest: {
              select: {
                purpose: true,
                origin: true,
                destination: true,
                department: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
    prisma.tripTrackingSummary.count({ where: whereClause }),
    prisma.tripTrackingSummary.aggregate({
      where: { organizationId },
      _sum: {
        gpsDistanceKm: true,
        pointCount: true,
        movingDurationSeconds: true,
      },
      _count: { id: true },
    }),
  ]);

  return {
    total,
    limit,
    offset,
    stats: {
      totalSummaries: aggregateStats._count.id,
      totalGpsDistanceKm: toNum(aggregateStats._sum.gpsDistanceKm) ?? 0,
      totalPointsRecorded: aggregateStats._sum.pointCount ?? 0,
      totalMovingMinutes: Math.round(
        (aggregateStats._sum.movingDurationSeconds ?? 0) / 60,
      ),
    },
    summaries: summaries.map((s) => ({
      id: s.id,
      tripId: s.tripId,
      pointCount: s.pointCount,
      firstRecordedAt: s.firstRecordedAt?.toISOString() ?? null,
      lastRecordedAt: s.lastRecordedAt?.toISOString() ?? null,
      startLatitude: toNum(s.startLatitude),
      startLongitude: toNum(s.startLongitude),
      endLatitude: toNum(s.endLatitude),
      endLongitude: toNum(s.endLongitude),
      gpsDistanceKm: toNum(s.gpsDistanceKm),
      maxSpeedKmh: toNum(s.maxSpeedKmh),
      avgSpeedKmh: toNum(s.avgSpeedKmh),
      movingDurationSeconds: s.movingDurationSeconds,
      stationaryDurationSeconds: s.stationaryDurationSeconds,
      routeGeometry: s.routeGeometry,
      sourceTypesUsed: s.sourceTypesUsed,
      finalizedAt: s.finalizedAt?.toISOString() ?? null,
      expiresAt: s.expiresAt?.toISOString() ?? null,
      trip: {
        id: s.trip.id,
        status: s.trip.status,
        scheduledStart: s.trip.scheduledStart.toISOString(),
        scheduledEnd: s.trip.scheduledEnd.toISOString(),
        actualStart: s.trip.actualStart?.toISOString() ?? null,
        actualEnd: s.trip.actualEnd?.toISOString() ?? null,
        odometerDistanceKm: toNum(s.trip.distanceKm),
        vehicle: s.trip.vehicle,
        driver: s.trip.driver,
        purpose: s.trip.transportationRequest.purpose,
        origin: s.trip.transportationRequest.origin,
        destination: s.trip.transportationRequest.destination,
        departmentName: s.trip.transportationRequest.department.name,
      },
    })),
  };
}

/**
 * Read-only platform support diagnostics for System Administrators after explicit
 * organization selection. Returns device health and vehicle tracking status only
 * (no raw driver tracking mutations or override capabilities).
 */
export async function getSystemAdminGpsDiagnostics(organizationId: string) {
  const now = new Date();
  const [devices, states, recentLocationsCount, recentAudits] = await Promise.all([
    prisma.gPSDevice.findMany({
      where: { organizationId, deletedAt: null },
      include: { vehicle: { select: { id: true, registrationNumber: true } } },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.vehicleTrackingState.findMany({
      where: { organizationId },
      include: { vehicle: { select: { registrationNumber: true } } },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.gPSLocation.count({
      where: {
        organizationId,
        receivedAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
      },
    }),
    prisma.gPSDeviceAuditEvent.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  return {
    summary: {
      totalDevices: devices.length,
      activeDevices: devices.filter((d) => d.status === "ACTIVE").length,
      onlineDevices: devices.filter(
        (d) => computeDeviceFreshness(d, now) === "ONLINE",
      ).length,
      staleDevices: devices.filter(
        (d) => computeDeviceFreshness(d, now) === "STALE",
      ).length,
      locationsLast24h: recentLocationsCount,
    },
    devices: devices.map((d) => ({
      id: d.id,
      deviceIdentifier: d.deviceIdentifier,
      sourceType: d.sourceType,
      status: d.status,
      effectiveConnectionStatus: computeDeviceFreshness(d, now),
      isPrimary: d.isPrimary,
      vehicleRegistrationNumber: d.vehicle?.registrationNumber ?? null,
      lastSeenAt: d.lastSeenAt?.toISOString() ?? null,
      lastLocationAt: d.lastLocationAt?.toISOString() ?? null,
      staleThresholdSeconds: d.staleThresholdSeconds,
      authTokenPrefix: d.authTokenPrefix,
    })),
    vehicleStates: states.map((s) => ({
      vehicleId: s.vehicleId,
      registrationNumber: s.vehicle.registrationNumber,
      trackingStatus: computeVehicleTrackingStatus({ state: s, now }).trackingStatus,
      movementStatus: s.movementStatus,
      activeSourceType: s.activeSourceType,
      isFallbackActive: s.isFallbackActive,
      primaryRecoveredPending: s.primaryRecoveredPending,
      lastRecordedAt: s.lastRecordedAt?.toISOString() ?? null,
      lastReceivedAt: s.lastReceivedAt?.toISOString() ?? null,
    })),
    recentAudits: recentAudits.map((a) => ({
      id: a.id,
      action: a.action,
      actorLabel: a.actorLabel,
      reason: a.reason,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

/**
 * Retrieves the latest accepted SMARTPHONE GPSLocation for a specific trip
 * within the authenticated organization.
 *
 * - Strictly scoped by `organizationId` and exact `tripId` association.
 * - Filters exclusively to `sourceType: "SMARTPHONE"` records.
 * - Orders by `recordedAt DESC, id DESC` (latest recorded position, not latest received).
 * - Does not query or return GPS positions when the trip is not `IN_PROGRESS`.
 * - Does not read from `VehicleTrackingState` or apply arbitrary accuracy filtering.
 */
export async function getLatestTripSmartphoneLocation(
  organizationId: string,
  tripId: string,
): Promise<TripLiveLocationQueryResult | null> {
  if (!isValidUuid(tripId)) {
    throw new ValidationError("Invalid tripId UUID.");
  }

  const trip = await prisma.trip.findFirst({
    where: {
      id: tripId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      organizationId: true,
      status: true,
      transportationRequest: {
        select: {
          departmentId: true,
        },
      },
    },
  });

  if (!trip) {
    return null;
  }

  if (trip.status !== "IN_PROGRESS") {
    return {
      trip: {
        id: trip.id,
        organizationId: trip.organizationId,
        departmentId: trip.transportationRequest.departmentId,
        status: trip.status,
      },
      location: null,
    };
  }

  const latest = await prisma.gPSLocation.findFirst({
    where: {
      organizationId,
      tripId: trip.id,
      sourceType: "SMARTPHONE",
    },
    orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      tripId: true,
      sourceType: true,
      latitude: true,
      longitude: true,
      recordedAt: true,
      receivedAt: true,
      accuracy: true,
      speed: true,
      heading: true,
      altitude: true,
      isMoving: true,
    },
  });

  const latitude = latest ? toNum(latest.latitude) : null;
  const longitude = latest ? toNum(latest.longitude) : null;

  return {
    trip: {
      id: trip.id,
      organizationId: trip.organizationId,
      departmentId: trip.transportationRequest.departmentId,
      status: trip.status,
    },
    location:
      latest && latitude !== null && longitude !== null
        ? {
            id: latest.id.toString(),
            tripId: latest.tripId ?? trip.id,
            sourceType: "SMARTPHONE",
            latitude,
            longitude,
            recordedAt: latest.recordedAt.toISOString(),
            receivedAt: latest.receivedAt.toISOString(),
            accuracyM: toNum(latest.accuracy),
            speedKmh: toNum(latest.speed),
            headingDeg: toNum(latest.heading),
            altitudeM: toNum(latest.altitude),
            isMoving: latest.isMoving ?? null,
          }
        : null,
  };
}
