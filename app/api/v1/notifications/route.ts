import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  getHeaderNotificationsForActor,
  markHeaderNotificationsReadForActor,
} from "@/lib/notifications/service";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext } from "@/lib/rbac";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getAuthenticatedOrgUser() {
  const session = await auth();
  if (!session?.user?.id) return null;

  const user = await prisma.user.findFirst({
    where: {
      id: session.user.id,
      status: "ACTIVE",
      deletedAt: null,
      organization: {
        deletedAt: null,
        status: "ACTIVE",
      },
    },
    select: {
      id: true,
      organizationId: true,
    },
  });

  if (!user || !user.organizationId) return null;
  return { userId: user.id, organizationId: user.organizationId };
}

export async function GET() {
  const actor = await getAuthenticatedOrgUser();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const authContext = await getAuthorizationContext();
  const payload = await getHeaderNotificationsForActor({
    organizationId: actor.organizationId,
    userId: actor.userId,
    authContext,
  });

  return NextResponse.json(payload);
}

export async function PATCH(request: Request) {
  const actor = await getAuthenticatedOrgUser();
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
    const authContext = await getAuthorizationContext();
    const result = await markHeaderNotificationsReadForActor({
      organizationId: actor.organizationId,
      userId: actor.userId,
      authContext,
      markAll: true,
    });
    return NextResponse.json(result);
  }

  if (
    typeof body.notificationId === "string" &&
    UUID_REGEX.test(body.notificationId)
  ) {
    const authContext = await getAuthorizationContext();
    const result = await markHeaderNotificationsReadForActor({
      organizationId: actor.organizationId,
      userId: actor.userId,
      authContext,
      notificationId: body.notificationId,
    });
    return NextResponse.json(result);
  }

  return NextResponse.json(
    { error: "Provide markAll: true or a valid notificationId." },
    { status: 400 },
  );
}
