import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  NotFoundError,
  ServiceError,
  ValidationError,
} from "@/lib/driver-trip/types";
import {
  requireAuthorizationContext,
  type AuthorizationContext,
} from "@/lib/rbac";

/**
 * Represents a search result for a location, usable by autocomplete UI.
 */
export interface LocationSearchResult {
  id: string;
  name: string;
  displayName: string;
  region: string | null;
  zone: string | null;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  locationType: string;
  isActive: boolean;
  dataSource: "predefined" | "organization" | "external";
  organizationId: string | null;
}

/**
 * Input for searching locations.
 */
export interface LocationSearchInput {
  query: string;
  organizationId: string;
  limit?: number;
  includeExternal?: boolean;
  locationType?: string;
  activeOnly?: boolean;
  countryCode?: string;
}

/**
 * Result of searching locations across predefined catalogue, organization
 * locations, and optionally external geocoding.
 */
export interface LocationSearchOutput {
  results: LocationSearchResult[];
  total: number;
}

/**
 * Input for calculating a route between locations.
 */
export interface RouteCalculationInput {
  organizationId: string;
  origin: string;
  destination: string;
  originPlaceId?: string | null;
  destinationPlaceId?: string | null;
  originLat?: number | null;
  originLng?: number | null;
  destLat?: number | null;
  destLng?: number | null;
  journeyType: "ONE_WAY" | "ROUND_TRIP" | "MULTI_STOP" | "DIFFERENT_RETURN_LOCATION";
  intermediateStops?: Array<{
    name: string;
    placeId?: string | null;
    lat?: number | null;
    lng?: number | null;
  }>;
  returnDestination?: string | null;
  returnPlaceId?: string | null;
}

/**
 * A single route leg with distance and endpoints.
 */
export interface RouteLeg {
  origin: string;
  destination: string;
  originPlaceId: string | null;
  destinationPlaceId: string | null;
  distanceKm: number;
  durationSeconds?: number | null;
  polyline?: string | null;
}

/**
 * Result of a route distance calculation.
 */
export interface RouteCalculationResult {
  journeyType: string;
  origin: string;
  destination: string;
  originPlaceId: string | null;
  destinationPlaceId: string | null;
  legs: RouteLeg[];
  totalDistanceKm: number;
  totalDurationSeconds?: number | null;
  provider: string;
  calculatedAt: Date;
  coordinates?: Array<{ lat: number; lng: number }> | null;
  intermediateStops?: Array<{
    name: string;
    placeId: string | null;
    lat: number | null;
    lng: number | null;
  }> | null;
  returnDestination?: string | null;
  returnPlaceId?: string | null;
}

/**
 * Abstract route provider interface. Implementations can be swapped without
 * changing callers.
 */
export interface RouteProvider {
  name: string;
  calculateRoute(input: {
    origin: string;
    destination: string;
    originLat?: number | null;
    originLng?: number | null;
    destLat?: number | null;
    destLng?: number | null;
    intermediateStops?: Array<{ name: string; lat?: number | null; lng?: number | null }>;
  }): Promise<{
    legs: RouteLeg[];
    totalDistanceKm: number;
    totalDurationSeconds?: number | null;
    coordinates?: Array<{ lat: number; lng: number }> | null;
  }>;
}

class OsrmRouteProvider implements RouteProvider {
  readonly name = "OSRM";

  async calculateRoute(input: {
    origin: string;
    destination: string;
    originLat?: number | null;
    originLng?: number | null;
    destLat?: number | null;
    destLng?: number | null;
    intermediateStops?: Array<{ name: string; lat?: number | null; lng?: number | null }>;
  }) {
    const points = [
      [input.originLng, input.originLat],
      ...(input.intermediateStops ?? []).map((stop) => [stop.lng, stop.lat]),
      [input.destLng, input.destLat],
    ];
    if (points.some((point) => point.some((value) => typeof value !== "number" || !Number.isFinite(value)))) {
      throw new ValidationError("Road routing requires valid coordinates for both locations.");
    }

    const baseUrl = (process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org").replace(/\/$/, "");
    const coordinateString = points.map((point) => `${point[0]},${point[1]}`).join(";");
    const response = await fetch(`${baseUrl}/route/v1/driving/${coordinateString}?overview=false&steps=false`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) throw new ServiceError(`Route provider returned HTTP ${response.status}.`, 502, "ROUTE_PROVIDER_ERROR");
    const payload = await response.json() as { code?: string; routes?: Array<{ distance: number; duration: number }> };
    if (payload.code !== "Ok" || !payload.routes?.[0]) {
      throw new ServiceError("Unable to calculate a driving route for the selected locations.", 422, "ROUTE_NOT_FOUND");
    }
    const route = payload.routes[0];
    return {
      legs: [{
        origin: input.origin,
        destination: input.destination,
        originPlaceId: null,
        destinationPlaceId: null,
        distanceKm: Math.round((route.distance / 1000) * 100) / 100,
        durationSeconds: Math.round(route.duration),
        polyline: null,
      }],
      totalDistanceKm: Math.round((route.distance / 1000) * 100) / 100,
      totalDurationSeconds: Math.round(route.duration),
      coordinates: null,
    };
  }
}

function resolveRouteProvider(): RouteProvider {
  return new OsrmRouteProvider();
}

/**
 * Searches locations across three sources:
 * 1. Predefined Ethiopian location catalogue (organization_id IS NULL)
 * 2. Organization-managed custom locations (tenant-isolated)
 * 3. Optional external geocoding (placeholder - no external API key configured)
 *
 * Organization isolation is enforced server-side: only locations belonging to
 * the caller's organization are returned for organization-managed locations.
 */
export async function searchLocations(
  input: LocationSearchInput,
): Promise<LocationSearchOutput> {
  const context = await requireAuthorizationContext();
  const organizationId = context.organizationId;

  if (!organizationId) {
    throw new ServiceError(
      "Operation requires an active organization membership.",
      403,
      "ORGANIZATION_REQUIRED",
    );
  }

  // Resolve the organization making the request (never trust client orgId)
  const requestingOrgId = organizationId;

  const limit = Math.min(input.limit ?? 20, 50);
  const query = (input.query ?? "").trim();
  const activeOnly = input.activeOnly !== false;

  const results: LocationSearchResult[] = [];

  // 1. Search predefined Ethiopian locations (shared catalogue, org_id IS NULL)
  const predefinedLocations = await prisma.location.findMany({
    where: {
      organizationId: null,
      isActive: activeOnly,
      countryCode: input.countryCode?.toUpperCase() ?? "ET",
      ...(input.locationType
        ? { locationType: input.locationType as any }
        : {}),
    },
    orderBy: [{ name: "asc" }],
    take: 300,
    select: {
      id: true,
      name: true,
      alternativeNames: true,
      region: true,
      zone: true,
      countryCode: true,
      latitude: true,
      longitude: true,
      placeId: true,
      locationType: true,
      isActive: true,
      dataSource: true,
      organizationId: true,
    },
  });

  const normalizedQuery = query.toLowerCase();
  const fuzzyDistance = (left: string, right: string) => {
    const a = left.toLowerCase();
    const b = right.toLowerCase();
    if (Math.abs(a.length - b.length) > 3) return 99;
    const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = previous[0];
      previous[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const old = previous[j];
        previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
        diagonal = old;
      }
    }
    return previous[b.length];
  };
  const rankedPredefinedLocations = query
    ? predefinedLocations
        .map((loc) => {
          const candidates = [loc.name, loc.alternativeNames ?? "", loc.region ?? "", loc.zone ?? ""]
            .map((value) => value.toLowerCase());
          const includes = candidates.some((value) => value.includes(normalizedQuery));
          const distance = Math.min(...candidates.map((value) => fuzzyDistance(normalizedQuery, value.slice(0, Math.max(normalizedQuery.length, 12)))));
          return { loc, score: includes ? 0 : distance };
        })
        .filter(({ score }) => score <= (normalizedQuery.length >= 5 ? 3 : 2))
        .sort((a, b) => a.score - b.score || a.loc.name.localeCompare(b.loc.name))
        .slice(0, limit)
        .map(({ loc }) => loc)
    : predefinedLocations.slice(0, limit);

  for (const loc of rankedPredefinedLocations) {
    results.push(mapLocationToSearchResult(loc, "predefined"));
  }

  // 2. Search organization-managed locations (tenant-isolated)
  const remaining = limit - results.length;
  if (remaining > 0) {
    const orgLocations = await prisma.organizationLocation.findMany({
      where: {
        organizationId: requestingOrgId,
        isActive: activeOnly,
        ...(query
          ? {
              OR: [
                { name: { contains: query, mode: "insensitive" } },
                {
                  description: {
                    contains: query,
                    mode: "insensitive",
                  },
                },
                {
                  address: { contains: query, mode: "insensitive" },
                },
              ],
            }
          : {}),
        ...(input.locationType
          ? { locationCategory: input.locationType }
          : {}),
      },
      orderBy: [{ name: "asc" }],
      take: remaining,
      select: {
        id: true,
        name: true,
        description: true,
        address: true,
        latitude: true,
        longitude: true,
        placeId: true,
        locationCategory: true,
        isActive: true,
        createdById: true,
        organizationId: true,
      },
    });

    for (const loc of orgLocations) {
      results.push({
        id: loc.id,
        name: loc.name,
        displayName: loc.name,
        region: null,
        zone: null,
        countryCode: "ET",
        latitude: loc.latitude ? loc.latitude.toNumber() : null,
        longitude: loc.longitude ? loc.longitude.toNumber() : null,
        placeId: loc.placeId ?? null,
        locationType: loc.locationCategory ?? "OTHER",
        isActive: loc.isActive,
        dataSource: "organization",
        organizationId: loc.organizationId,
      });
    }
  }

  // 3. External geocoding. Nominatim is used server-side; it is not exposed
  // to the browser and credentials (where configured) remain server-only.
  if (input.includeExternal && query && remaining > 0) {
    const countryCode = input.countryCode?.trim().toLowerCase();
    const params = new URLSearchParams({
      q: query,
      format: "jsonv2",
      addressdetails: "1",
      limit: String(Math.min(remaining, 10)),
    });
    if (countryCode) params.set("countrycodes", countryCode);
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": process.env.NOMINATIM_USER_AGENT ?? "VI-Fleet/1.0",
      },
      cache: "no-store",
    });
    if (response.ok) {
      const externalResults = await response.json() as Array<{
        place_id: number | string;
        display_name: string;
        lat: string;
        lon: string;
        type?: string;
        address?: { state?: string; region?: string; county?: string; country_code?: string };
      }>;
      for (const item of externalResults) {
        const address = item.address ?? {};
        results.push({
          id: `external-${item.place_id}`,
          name: item.display_name.split(",")[0]?.trim() || item.display_name,
          displayName: item.display_name,
          region: address.state ?? address.region ?? address.county ?? null,
          zone: null,
          countryCode: (address.country_code ?? countryCode ?? "").toUpperCase(),
          latitude: Number(item.lat),
          longitude: Number(item.lon),
          placeId: String(item.place_id),
          locationType: "DESTINATION",
          isActive: true,
          dataSource: "external",
          organizationId: null,
        });
      }
    }
  }

  return {
    results,
    total: results.length,
  };
}

/**
 * Gets a single predefined Ethiopian location by ID.
 */
export async function getLocationById(
  locationId: string,
): Promise<LocationSearchResult | null> {
  const context = await requireAuthorizationContext();

  const location = await prisma.location.findFirst({
    where: {
      id: locationId,
      organizationId: null,
    },
    select: {
      id: true,
      name: true,
      alternativeNames: true,
      region: true,
      zone: true,
      countryCode: true,
      latitude: true,
      longitude: true,
      placeId: true,
      locationType: true,
      isActive: true,
      dataSource: true,
      organizationId: true,
    },
  });

  if (!location) return null;
  return mapLocationToSearchResult(location, "predefined");
}

/**
 * Lists predefined Ethiopian locations, optionally filtered by region/zone/type.
 */
export async function listEthiopianLocations({
  organizationId,
  region,
  zone,
  locationType,
  activeOnly = true,
  limit = 100,
}: {
  organizationId: string;
  region?: string | null;
  zone?: string | null;
  locationType?: string | null;
  activeOnly?: boolean;
  limit?: number;
}): Promise<LocationSearchResult[]> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  const locations = await prisma.location.findMany({
    where: {
      organizationId: null,
      ...(activeOnly ? { isActive: true } : {}),
      ...(region ? { region } : {}),
      ...(zone ? { zone } : {}),
      ...(locationType ? { locationType: locationType as any } : {}),
    },
    orderBy: [{ name: "asc" }],
    take: Math.min(limit, 200),
    select: {
      id: true,
      name: true,
      alternativeNames: true,
      region: true,
      zone: true,
      countryCode: true,
      latitude: true,
      longitude: true,
      placeId: true,
      locationType: true,
      isActive: true,
      dataSource: true,
      organizationId: true,
    },
  });

  return locations.map((loc) => mapLocationToSearchResult(loc, "predefined"));
}

/**
 * Creates a new organization-managed custom location. Tenant-scoped: the
 * organization is resolved from the server session, never from input.
 */
export async function createOrganizationLocation({
  organizationId,
  actor,
  name,
  description,
  address,
  latitude,
  longitude,
  placeId,
  locationCategory,
}: {
  organizationId: string;
  actor: { userId: string; actorLabel: string };
  name: string;
  description?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  placeId?: string | null;
  locationCategory?: string | null;
}): Promise<LocationSearchResult> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  if (!name || name.trim().length === 0) {
    throw new ValidationError("Location name is required.");
  }

  const location = await prisma.organizationLocation.create({
    data: {
      organizationId,
      name: name.trim(),
      description: description ?? null,
      address: address ?? null,
      latitude: latitude !== null && latitude !== undefined ? new Prisma.Decimal(latitude) : null,
      longitude: longitude !== null && longitude !== undefined ? new Prisma.Decimal(longitude) : null,
      placeId: placeId ?? null,
      locationCategory: locationCategory ?? "OTHER",
      isActive: true,
      createdById: actor.userId,
    },
    select: {
      id: true,
      name: true,
      description: true,
      address: true,
      latitude: true,
      longitude: true,
      placeId: true,
      locationCategory: true,
      isActive: true,
      createdById: true,
      organizationId: true,
    },
  });

  return {
    id: location.id,
    name: location.name,
    displayName: location.name,
    region: null,
    zone: null,
    countryCode: "ET",
    latitude: location.latitude ? location.latitude.toNumber() : null,
    longitude: location.longitude ? location.longitude.toNumber() : null,
    placeId: location.placeId ?? null,
    locationType: location.locationCategory ?? "OTHER",
    isActive: location.isActive,
    dataSource: "organization",
    organizationId: location.organizationId,
  };
}

/**
 * Lists organization-managed custom locations for the caller's organization.
 */
export async function listOrganizationLocations({
  organizationId,
  activeOnly = true,
  limit = 100,
}: {
  organizationId: string;
  activeOnly?: boolean;
  limit?: number;
}): Promise<LocationSearchResult[]> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  const locations = await prisma.organizationLocation.findMany({
    where: {
      organizationId,
      ...(activeOnly ? { isActive: true } : {}),
    },
    orderBy: [{ name: "asc" }],
    take: Math.min(limit, 200),
    select: {
      id: true,
      name: true,
      description: true,
      address: true,
      latitude: true,
      longitude: true,
      placeId: true,
      locationCategory: true,
      isActive: true,
      createdById: true,
      organizationId: true,
    },
  });

  return locations.map((loc) => ({
    id: loc.id,
    name: loc.name,
    displayName: loc.name,
    region: null,
    zone: null,
    countryCode: "ET",
    latitude: loc.latitude ? loc.latitude.toNumber() : null,
    longitude: loc.longitude ? loc.longitude.toNumber() : null,
    placeId: loc.placeId ?? null,
    locationType: loc.locationCategory ?? "OTHER",
    isActive: loc.isActive,
    dataSource: "organization",
    organizationId: loc.organizationId,
  }));
}

/**
 * Updates an organization-managed custom location. Only the creating
 * organization can update its own locations.
 */
export async function updateOrganizationLocation({
  locationId,
  organizationId,
  actor,
  name,
  description,
  address,
  latitude,
  longitude,
  placeId,
  locationCategory,
  isActive,
}: {
  locationId: string;
  organizationId: string;
  actor: { userId: string; actorLabel: string };
  name?: string;
  description?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  placeId?: string | null;
  locationCategory?: string | null;
  isActive?: boolean;
}): Promise<LocationSearchResult> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  const existing = await prisma.organizationLocation.findFirst({
    where: { id: locationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError("Organization location not found.");
  }

  const location = await prisma.organizationLocation.update({
    where: { id: locationId },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(address !== undefined ? { address } : {}),
      ...(latitude !== undefined && latitude !== null
        ? { latitude: new Prisma.Decimal(latitude) }
        : {}),
      ...(longitude !== undefined && longitude !== null
        ? { longitude: new Prisma.Decimal(longitude) }
        : {}),
      ...(placeId !== undefined ? { placeId } : {}),
      ...(locationCategory !== undefined ? { locationCategory } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
    },
    select: {
      id: true,
      name: true,
      description: true,
      address: true,
      latitude: true,
      longitude: true,
      placeId: true,
      locationCategory: true,
      isActive: true,
      createdById: true,
      organizationId: true,
    },
  });

  return {
    id: location.id,
    name: location.name,
    displayName: location.name,
    region: null,
    zone: null,
    countryCode: "ET",
    latitude: location.latitude ? location.latitude.toNumber() : null,
    longitude: location.longitude ? location.longitude.toNumber() : null,
    placeId: location.placeId ?? null,
    locationType: location.locationCategory ?? "OTHER",
    isActive: location.isActive,
    dataSource: "organization",
    organizationId: location.organizationId,
  };
}

/**
 * Deactivates (soft deletes) an organization-managed custom location.
 */
export async function deleteOrganizationLocation({
  locationId,
  organizationId,
}: {
  locationId: string;
  organizationId: string;
}): Promise<void> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  const existing = await prisma.organizationLocation.findFirst({
    where: { id: locationId, organizationId },
  });
  if (!existing) {
    throw new NotFoundError("Organization location not found.");
  }

  await prisma.organizationLocation.update({
    where: { id: locationId },
    data: { isActive: false },
  });
}

/**
 * Calculates a route between origin and destination using the configured
 * route provider. Returns legs, total distance, and metadata.
 */
export async function calculateRoute(
  input: RouteCalculationInput,
): Promise<RouteCalculationResult> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== input.organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  if (!input.origin || !input.destination) {
    throw new ValidationError("Origin and destination are required.");
  }

  const provider = resolveRouteProvider();

  const routeResult = await provider.calculateRoute({
    origin: input.origin,
    destination: input.destination,
    originLat: input.originLat,
    originLng: input.originLng,
    destLat: input.destLat,
    destLng: input.destLng,
    intermediateStops: (input.intermediateStops ?? []).map((s) => ({
      name: s.name,
      lat: s.lat,
      lng: s.lng,
    })),
  });
  if (!Number.isFinite(routeResult.totalDistanceKm) || routeResult.totalDistanceKm <= 0) {
    throw new ServiceError("Route provider did not return a positive road distance.", 422, "INVALID_ROUTE_DISTANCE");
  }

  const now = new Date();

  return {
    journeyType: input.journeyType,
    origin: input.origin,
    destination: input.destination,
    originPlaceId: input.originPlaceId ?? null,
    destinationPlaceId: input.destinationPlaceId ?? null,
    legs: routeResult.legs,
    totalDistanceKm: routeResult.totalDistanceKm,
    totalDurationSeconds: routeResult.totalDurationSeconds ?? null,
    provider: provider.name,
    calculatedAt: now,
    coordinates: routeResult.coordinates ?? null,
    intermediateStops:
      input.intermediateStops?.map((s) => ({
        name: s.name,
        placeId: s.placeId ?? null,
        lat: s.lat ?? null,
        lng: s.lng ?? null,
      })) ?? null,
    returnDestination: input.returnDestination ?? null,
    returnPlaceId: input.returnPlaceId ?? null,
  };
}

/**
 * Creates a RouteSnapshot record in the database for a trip.
 */
export async function createRouteSnapshot({
  organizationId,
  tripId,
  journeyType,
  origin,
  destination,
  originPlaceId,
  destinationPlaceId,
  intermediateStops,
  legDistances,
  totalDistanceKm,
  coordinates,
  provider,
  isSuperseded = false,
}: {
  organizationId: string;
  tripId?: string | null;
  journeyType: string;
  origin: string;
  destination: string;
  originPlaceId?: string | null;
  destinationPlaceId?: string | null;
  intermediateStops?: unknown;
  legDistances?: unknown;
  totalDistanceKm: number;
  coordinates?: unknown;
  provider: string;
  isSuperseded?: boolean;
}): Promise<{
  id: string;
  totalDistanceKm: Prisma.Decimal;
  provider: string;
  calculatedAt: Date;
}> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  const data: Record<string, unknown> = {
    organizationId,
    tripId: tripId ?? null,
    journeyType: journeyType as any,
    origin,
    destination,
    originPlaceId: originPlaceId ?? null,
    destinationPlaceId: destinationPlaceId ?? null,
    totalDistanceKm: new Prisma.Decimal(totalDistanceKm),
    provider,
    isSuperseded,
  };

  if (intermediateStops !== null && intermediateStops !== undefined) {
    data.intermediateStops = intermediateStops as Prisma.InputJsonValue;
  }
  if (legDistances !== null && legDistances !== undefined) {
    data.legDistances = legDistances as Prisma.InputJsonValue;
  }
  if (coordinates !== null && coordinates !== undefined) {
    data.coordinates = coordinates as Prisma.InputJsonValue;
  }

  const snapshot = await prisma.routeSnapshot.create({
    data: data as Prisma.RouteSnapshotCreateInput,
    select: {
      id: true,
      totalDistanceKm: true,
      provider: true,
      calculatedAt: true,
    },
  });

  return {
    id: snapshot.id,
    totalDistanceKm: snapshot.totalDistanceKm,
    provider: snapshot.provider,
    calculatedAt: snapshot.calculatedAt,
  };
}

/**
 * Gets the latest non-superseded route snapshot for a trip.
 */
export async function getRouteSnapshotForTrip({
  tripId,
  organizationId,
}: {
  tripId: string;
  organizationId: string;
}): Promise<{
  id: string;
  journeyType: string;
  origin: string;
  destination: string;
  totalDistanceKm: number;
  provider: string;
  calculatedAt: Date;
  isSuperseded: boolean;
} | null> {
  const context = await requireAuthorizationContext();
  if (context.organizationId !== organizationId) {
    throw new ServiceError(
      "Access denied: organization mismatch.",
      403,
      "ORGANIZATION_MISMATCH",
    );
  }

  const snapshot = await prisma.routeSnapshot.findFirst({
    where: {
      tripId,
      organizationId,
      isSuperseded: false,
    },
    orderBy: { calculatedAt: "desc" },
    select: {
      id: true,
      journeyType: true,
      origin: true,
      destination: true,
      totalDistanceKm: true,
      provider: true,
      calculatedAt: true,
      isSuperseded: true,
    },
  });

  if (!snapshot) return null;

  return {
    id: snapshot.id,
    journeyType: snapshot.journeyType,
    origin: snapshot.origin,
    destination: snapshot.destination,
    totalDistanceKm: snapshot.totalDistanceKm.toNumber(),
    provider: snapshot.provider,
    calculatedAt: snapshot.calculatedAt,
    isSuperseded: snapshot.isSuperseded,
  };
}

/**
 * Maps a Prisma Location record to a LocationSearchResult.
 */
function mapLocationToSearchResult(
  loc: {
    id: string;
    name: string;
    alternativeNames: string | null;
    region: string | null;
    zone: string | null;
    countryCode: string;
    latitude: Prisma.Decimal | null;
    longitude: Prisma.Decimal | null;
    placeId: string | null;
    locationType: string;
    isActive: boolean;
    dataSource: string;
    organizationId: string | null;
  },
  dataSource: "predefined" | "organization" | "external",
): LocationSearchResult {
  return {
    id: loc.id,
    name: loc.name,
    displayName: loc.name,
    region: loc.region ?? null,
    zone: loc.zone ?? null,
    countryCode: loc.countryCode,
    latitude: loc.latitude ? loc.latitude.toNumber() : null,
    longitude: loc.longitude ? loc.longitude.toNumber() : null,
    placeId: loc.placeId ?? null,
    locationType: loc.locationType,
    isActive: loc.isActive,
    dataSource,
    organizationId: loc.organizationId,
  };
}
