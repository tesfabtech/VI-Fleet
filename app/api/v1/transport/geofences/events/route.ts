import type { NextRequest } from "next/server";
import { handleGeofenceEventsGet } from "@/lib/geofences/api-handlers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleGeofenceEventsGet(req);
}
