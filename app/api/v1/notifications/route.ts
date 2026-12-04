import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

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

  const [notifications, unreadCount] = await Promise.all([
    prisma.alert.findMany({
      where: {
        organizationId: actor.organizationId,
        recipientUserId: actor.userId,
      },
      orderBy: { occurredAt: "desc" },
      take: 25,
      select: {
        id: true,
        alertType: true,
        severity: true,
        title: true,
        message: true,
        entityType: true,
        entityId: true,
        actionUrl: true,
        readAt: true,
        occurredAt: true,
      },
    }),
    prisma.alert.count({
      where: {
        organizationId: actor.organizationId,
        recipientUserId: actor.userId,
        readAt: null,
      },
    }),
  ]);

  return NextResponse.json({
    unreadCount,
    notifications,
  });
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

  const now = new Date();

  if (body.markAll === true) {
    await prisma.alert.updateMany({
      where: {
        organizationId: actor.organizationId,
        recipientUserId: actor.userId,
        readAt: null,
      },
      data: { readAt: now },
    });
    return NextResponse.json({ ok: true, unreadCount: 0 });
  }

  if (typeof body.notificationId === "string" && UUID_REGEX.test(body.notificationId)) {
    await prisma.alert.updateMany({
      where: {
        id: body.notificationId,
        organizationId: actor.organizationId,
        recipientUserId: actor.userId,
        readAt: null,
      },
      data: { readAt: now },
    });

    const unreadCount = await prisma.alert.count({
      where: {
        organizationId: actor.organizationId,
        recipientUserId: actor.userId,
        readAt: null,
      },
    });
    return NextResponse.json({ ok: true, unreadCount });
  }

  return NextResponse.json(
    { error: "Provide markAll: true or a valid notificationId." },
    { status: 400 },
  );
}
