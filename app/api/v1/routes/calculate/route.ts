import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import { calculateRoute } from "@/lib/locations/location-service";

export const dynamic = "force-dynamic";

const VALID_JOURNEY_TYPES = [
  "ONE_WAY",
  "ROUND_TRIP",
  "MULTI_STOP",
  "DIFFERENT_RETURN_LOCATION",
];

export async function POST(req: NextRequest) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      return jsonError(
        new Error("Operation requires an active organization membership."),
        403,
      );
    }

    const body = await req.json();
    const {
      origin,
      destination,
      originPlaceId,
      destinationPlaceId,
      originLat,
      originLng,
      destLat,
      destLng,
      journeyType,
      intermediateStops,
      returnDestination,
      returnPlaceId,
    } = body;

    if (!origin || typeof origin !== "string" || origin.trim().length === 0) {
      throw new ValidationError("Origin is required.");
    }
    if (
      !destination ||
      typeof destination !== "string" ||
      destination.trim().length === 0
    ) {
      throw new ValidationError("Destination is required.");
    }
    if (
      !journeyType ||
      !VALID_JOURNEY_TYPES.includes(journeyType)
    ) {
      throw new ValidationError(
        "Invalid journeyType. Must be ONE_WAY, ROUND_TRIP, MULTI_STOP, or DIFFERENT_RETURN_LOCATION.",
      );
    }

    const parsedOriginLat = originLat !== null && originLat !== undefined ? Number(originLat) : null;
    const parsedOriginLng = originLng !== null && originLng !== undefined ? Number(originLng) : null;
    const parsedDestLat = destLat !== null && destLat !== undefined ? Number(destLat) : null;
    const parsedDestLng = destLng !== null && destLng !== undefined ? Number(destLng) : null;
    const coordinates = [parsedOriginLat, parsedOriginLng, parsedDestLat, parsedDestLng];
    if (coordinates.some((value) => value === null || !Number.isFinite(value))) {
      throw new ValidationError("Valid selected location coordinates are required.");
    }
    if (
      parsedOriginLat! < -90 || parsedOriginLat! > 90 ||
      parsedDestLat! < -90 || parsedDestLat! > 90 ||
      parsedOriginLng! < -180 || parsedOriginLng! > 180 ||
      parsedDestLng! < -180 || parsedDestLng! > 180
    ) {
      throw new ValidationError("Selected location coordinates are out of range.");
    }

    const parsedIntermediateStops = Array.isArray(intermediateStops)
      ? intermediateStops.map((s: any) => ({
          name: s.name || "",
          placeId: s.placeId ?? null,
          lat: s.lat !== null && s.lat !== undefined ? Number(s.lat) : null,
          lng: s.lng !== null && s.lng !== undefined ? Number(s.lng) : null,
        }))
      : [];

    const result = await calculateRoute({
      organizationId: context.organizationId,
      origin: origin.trim(),
      destination: destination.trim(),
      originPlaceId: originPlaceId ?? null,
      destinationPlaceId: destinationPlaceId ?? null,
      originLat: parsedOriginLat,
      originLng: parsedOriginLng,
      destLat: parsedDestLat,
      destLng: parsedDestLng,
      journeyType: journeyType as
        | "ONE_WAY"
        | "ROUND_TRIP"
        | "MULTI_STOP"
        | "DIFFERENT_RETURN_LOCATION",
      intermediateStops: parsedIntermediateStops,
      returnDestination:
        returnDestination !== null && returnDestination !== undefined
          ? String(returnDestination)
          : null,
      returnPlaceId: returnPlaceId ?? null,
    });

    return jsonSuccess(result, "Route calculated successfully.");
  } catch (err) {
    return jsonError(err);
  }
}
