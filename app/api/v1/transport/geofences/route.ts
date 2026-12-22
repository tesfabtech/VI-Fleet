import type { NextRequest } from "next/server";
import {
  handleGeofencesGet,
  handleGeofencesPost,
} from "@/lib/geofences/api-handlers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleGeofencesGet(req);
}

export async function POST(req: NextRequest) {
  return handleGeofencesPost(req);
}
