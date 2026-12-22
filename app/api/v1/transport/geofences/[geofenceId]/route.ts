import type { NextRequest } from "next/server";
import {
  handleGeofenceDelete,
  handleGeofenceDetailGet,
  handleGeofencePatch,
} from "@/lib/geofences/api-handlers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ geofenceId: string }> },
) {
  const { geofenceId } = await context.params;
  return handleGeofenceDetailGet(req, geofenceId);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ geofenceId: string }> },
) {
  const { geofenceId } = await context.params;
  return handleGeofencePatch(req, geofenceId);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ geofenceId: string }> },
) {
  const { geofenceId } = await context.params;
  return handleGeofenceDelete(req, geofenceId);
}
