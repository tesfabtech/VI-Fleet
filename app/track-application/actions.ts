"use server";

import { headers } from "next/headers";
import {
  createDefaultTrackingDependencies,
  trackOrganizationApplicationCore,
  type TrackApplicationState,
} from "@/lib/organization-application/tracking-service";

function extractClientIp(requestHeaders: Headers): string {
  const forwarded = requestHeaders.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = requestHeaders.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export async function trackOrganizationApplication(
  _previousState: TrackApplicationState,
  formData: FormData,
): Promise<TrackApplicationState> {
  const rawApplicationNumber = String(formData.get("applicationNumber") ?? "");
  const rawContactEmail = String(formData.get("contactEmail") ?? "");

  try {
    const [requestHeaders, deps] = await Promise.all([
      headers(),
      createDefaultTrackingDependencies(),
    ]);

    return await trackOrganizationApplicationCore(
      {
        rawApplicationNumber,
        rawContactEmail,
        clientIp: extractClientIp(requestHeaders),
      },
      deps,
    );
  } catch (error) {
    console.error(
      "Application tracking lookup failed:",
      error instanceof Error ? error.message : "Unknown tracking error",
    );

    return {
      status: "error",
      error: "We could not check your application status right now. Please try again later.",
    };
  }
}
