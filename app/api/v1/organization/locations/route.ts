import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  createOrganizationLocation,
  listOrganizationLocations,
} from "@/lib/locations/location-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      return jsonError(
        new Error("Operation requires an active organization membership."),
        403,
      );
    }

    const sp = req.nextUrl.searchParams;
    const activeOnly = sp.get("activeOnly") !== "false";
    const limitRaw = Number(sp.get("limit") || "100");
    const limit =
      Number.isSafeInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 200
        ? limitRaw
        : 100;

    const locations = await listOrganizationLocations({
      organizationId: context.organizationId,
      activeOnly,
      limit,
    });

    return jsonSuccess(
      locations,
      "Organization locations retrieved successfully.",
    );
  } catch (err) {
    return jsonError(err);
  }
}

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
      name,
      description,
      address,
      latitude,
      longitude,
      placeId,
      locationCategory,
    } = body;

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      throw new ValidationError("Location name is required.");
    }

    const location = await createOrganizationLocation({
      organizationId: context.organizationId,
      actor: {
        userId: context.userId,
        actorLabel: context.userName || context.userEmail || "User",
      },
      name: name.trim(),
      description: description ?? null,
      address: address ?? null,
      latitude:
        latitude !== null && latitude !== undefined ? Number(latitude) : null,
      longitude:
        longitude !== null && longitude !== undefined
          ? Number(longitude)
          : null,
      placeId: placeId ?? null,
      locationCategory: locationCategory ?? null,
    });

    return jsonSuccess(
      location,
      "Organization location created successfully.",
      201,
    );
  } catch (err) {
    return jsonError(err);
  }
}
