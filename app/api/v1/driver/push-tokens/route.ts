import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { ValidationError } from "@/lib/driver-trip/types";
import {
  deactivatePushDevice,
  listUserPushDeviceSummary,
  registerPushDevice,
} from "@/lib/notifications/push-registration-service";

export const dynamic = "force-dynamic";

async function readJsonObject(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ValidationError("Request body must be a JSON object.");
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError("Malformed JSON request body.");
  }
}

export async function GET(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);
    const summary = await listUserPushDeviceSummary(authContext);
    return jsonSuccess(summary);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);
    const body = await readJsonObject(req);

    // Server always derives organizationId, userId, and mobileSessionId from authContext.
    // Client-supplied userId or organizationId are intentionally ignored.
    const registration = await registerPushDevice(authContext, {
      expoPushToken: body.expoPushToken,
      platform: body.platform,
      deviceName: body.deviceName,
      appVersion: body.appVersion,
    });

    return jsonSuccess(registration, "Push notification device registered.", 200);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);
    let body: Record<string, unknown> = {};
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      try {
        const parsed = await req.json();
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        body = {};
      }
    }

    const result = await deactivatePushDevice(authContext, {
      expoPushToken: body.expoPushToken,
      reason:
        typeof body.reason === "string" ? body.reason : "USER_LOGOUT",
    });

    return jsonSuccess(result, "Push notification device deactivated.");
  } catch (err) {
    return jsonError(err);
  }
}
