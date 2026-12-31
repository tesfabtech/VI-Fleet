"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getResubmitCookieOptions,
  RESUBMIT_COOKIE_NAME,
} from "@/lib/organization-application/resubmit-cookie";
import {
  createDefaultStartResubmissionDependencies,
  createDefaultTrackingDependencies,
  prepareRejectedResubmissionCore,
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

export interface StartResubmissionState {
  error?: string;
}

export async function startRejectedApplicationResubmission(
  _previousState: StartResubmissionState,
  formData: FormData,
): Promise<StartResubmissionState> {
  const rawApplicationNumber = String(formData.get("applicationNumber") ?? "");
  const rawContactEmail = String(formData.get("contactEmail") ?? "");

  let issuedToken: string | null = null;

  try {
    const deps = await createDefaultStartResubmissionDependencies();
    const res = await prepareRejectedResubmissionCore(
      { rawApplicationNumber, rawContactEmail },
      deps,
    );

    if (!res.ok) {
      return { error: res.error };
    }

    const cookieStore = await cookies();
    cookieStore.set(
      RESUBMIT_COOKIE_NAME,
      res.token,
      getResubmitCookieOptions(),
    );
    issuedToken = res.token;
  } catch (error) {
    console.error(
      "Start resubmission failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return {
      error: "Unable to open application resubmission right now. Please try again.",
    };
  }

  if (issuedToken) {
    redirect("/register?resubmit=1");
  }

  return {
    error: "Unable to open application resubmission right now.",
  };
}
