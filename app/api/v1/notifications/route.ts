
import { NextRequest, NextResponse } from "next/server";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import {
  getHeaderNotificationsForActor,
  markHeaderNotificationsReadForActor,
} from "@/lib/notifications/service";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getAuthenticatedOrgUser(req: NextRequest | Request) {
  try {
    const authContext = await resolveAuthContext(req);
    return {
      userId: authContext.userId,
      organizationId: authContext.organizationId,
      rbacContext: authContext.rbacContext,
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const actor = await getAuthenticatedOrgUser(req);

  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = await getHeaderNotificationsForActor({
    organizationId: actor.organizationId,
    userId: actor.userId,
    authContext: actor.rbacContext,
  });

  return NextResponse.json(payload);
}

export async function PATCH(request: Request) {
  const actor = await getAuthenticatedOrgUser(request);

  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { notificationId?: unknown; markAll?: unknown } = {};

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (body.markAll === true) {
    const result = await markHeaderNotificationsReadForActor({
      organizationId: actor.organizationId,
      userId: actor.userId,
      authContext: actor.rbacContext,
      markAll: true,
    });

    return NextResponse.json(result);
  }

  if (
    typeof body.notificationId === "string" &&
    UUID_REGEX.test(body.notificationId)
  ) {
    const result = await markHeaderNotificationsReadForActor({
      organizationId: actor.organizationId,
      userId: actor.userId,
      authContext: actor.rbacContext,
      notificationId: body.notificationId,
    });

    return NextResponse.json(result);
  }

  return NextResponse.json(
    { error: "Provide markAll: true or a valid notificationId." },
    { status: 400 },
  );
}
