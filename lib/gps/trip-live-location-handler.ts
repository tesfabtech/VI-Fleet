import "server-only";

import { NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { NotFoundError, ValidationError } from "@/lib/driver-trip/types";
import {
  getAuthorizationContext,
  PERMISSIONS,
  type AuthorizationContext,
} from "@/lib/rbac";
import { hasScopedTripPermission } from "@/lib/trips/access";
import { isValidUuid } from "./history-helpers";
import { getLatestTripSmartphoneLocation } from "./query-service";
import type {
  TripLiveLocationQueryResult,
  TripLiveLocationResponseDTO,
} from "./types";

export interface TripLiveLocationHandlerDeps {
  resolveAuthContext?: () => Promise<AuthorizationContext | null>;
  loadLocation?: (
    organizationId: string,
    tripId: string,
  ) => Promise<TripLiveLocationQueryResult | null>;
}

/**
 * Shared handler for `GET /api/v1/transport/trips/[tripId]/live-location`.
 *
 * Mirrors the exact authentication, permission, organization isolation, and
 * department-scope rules enforced by `app/transport/trips/[tripId]/page.tsx`.
 */
export async function handleTripLiveLocationGet(
  tripId: string,
  deps: TripLiveLocationHandlerDeps = {},
) {
  try {
    const resolveAuthContext =
      deps.resolveAuthContext ?? getAuthorizationContext;
    const loadLocation = deps.loadLocation ?? getLatestTripSmartphoneLocation;

    const authContext = await resolveAuthContext();
    if (!authContext) {
      return NextResponse.json(
        { ok: false, error: "Authentication required", code: "UNAUTHORIZED" },
        { status: 401 },
      );
    }

    const organizationId = authContext.organizationId;
    if (!organizationId) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    const hasTripAccess =
      authContext.isSystemAdministrator ||
      authContext.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
      authContext.hasPermission(PERMISSIONS.TRIPS_DISPATCH);

    if (!hasTripAccess) {
      return NextResponse.json(
        { ok: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 },
      );
    }

    if (!isValidUuid(tripId)) {
      throw new ValidationError("Invalid tripId UUID.");
    }

    const result = await loadLocation(organizationId, tripId);
    if (!result) {
      throw new NotFoundError("Trip not found.");
    }

    if (
      !hasScopedTripPermission(
        authContext,
        [PERMISSIONS.TRIPS_VIEW, PERMISSIONS.TRIPS_DISPATCH],
        organizationId,
        result.trip.departmentId,
      )
    ) {
      throw new NotFoundError("Trip not found.");
    }

    let payload: TripLiveLocationResponseDTO;
    if (result.trip.status !== "IN_PROGRESS") {
      payload = {
        tripId: result.trip.id,
        tripStatus: result.trip.status,
        isLiveTrackable: false,
        availability: "TRIP_NOT_IN_PROGRESS",
        location: null,
      };
    } else if (!result.location) {
      payload = {
        tripId: result.trip.id,
        tripStatus: result.trip.status,
        isLiveTrackable: true,
        availability: "NO_LOCATION",
        location: null,
      };
    } else {
      payload = {
        tripId: result.trip.id,
        tripStatus: result.trip.status,
        isLiveTrackable: true,
        availability: "AVAILABLE",
        location: result.location,
      };
    }

    return jsonSuccess(payload);
  } catch (err) {
    return jsonError(err);
  }
}
