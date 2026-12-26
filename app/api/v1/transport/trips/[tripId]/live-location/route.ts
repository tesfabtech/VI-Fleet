import { NextRequest } from "next/server";
import { handleTripLiveLocationGet } from "@/lib/gps/trip-live-location-handler";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ tripId: string }>;
};

export async function GET(_req: NextRequest, context: RouteContext) {
  const { tripId } = await context.params;
  return handleTripLiveLocationGet(tripId);
}
