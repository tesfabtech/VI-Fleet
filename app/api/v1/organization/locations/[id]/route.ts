import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  deleteOrganizationLocation,
  updateOrganizationLocation,
} from "@/lib/locations/location-service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      return jsonError(
        new Error("Operation requires an active organization membership."),
        403,
      );
    }

    const { id } = await params;
    if (!isValidUuid(id)) {
      throw new ValidationError("Invalid location ID.");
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
      isActive,
    } = body;

    const location = await updateOrganizationLocation({
      locationId: id,
      organizationId: context.organizationId,
      actor: {
        userId: context.userId,
        actorLabel: context.userName || context.userEmail || "User",
      },
      ...(name !== undefined ? { name } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(address !== undefined ? { address } : {}),
      ...(latitude !== undefined ? { latitude } : {}),
      ...(longitude !== undefined ? { longitude } : {}),
      ...(placeId !== undefined ? { placeId } : {}),
      ...(locationCategory !== undefined ? { locationCategory } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
    });

    return jsonSuccess(
      location,
      "Organization location updated successfully.",
    );
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      return jsonError(
        new Error("Operation requires an active organization membership."),
        403,
      );
    }

    const { id } = await params;
    if (!isValidUuid(id)) {
      throw new ValidationError("Invalid location ID.");
    }

    await deleteOrganizationLocation({
      locationId: id,
      organizationId: context.organizationId,
    });

    return jsonSuccess(null, "Organization location deactivated successfully.");
  } catch (err) {
    return jsonError(err);
  }
}
