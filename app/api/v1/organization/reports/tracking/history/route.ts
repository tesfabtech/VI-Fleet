import type { NextRequest } from "next/server";
import { handleHistoricalRouteGet } from "@/lib/gps/history-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleHistoricalRouteGet(req);
}
