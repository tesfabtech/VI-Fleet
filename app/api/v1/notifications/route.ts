import { NextRequest, NextResponse } from "next/server";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { prisma } from "@/lib/prisma";
import {
  hasTransportDispatchAuthority,
  PERMISSIONS,
} from "@/lib/rbac";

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

  const [rawNotifications, unreadCount] = await Promise.all([
    prisma.alert.findMany({
      where: {
        organizationId: actor.organizationId,
        recipientUserId: actor.userId,
        deletedAt: null,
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
        tripId: true,
        actionUrl: true,
        readAt: true,
        occurredAt: true,
      },
    }),
    prisma.alert.count({
      where: {
        organizationId: actor.organizationId,
        recipientUserId: actor.userId,
        deletedAt: null,
        readAt: null,
      },
    }),
  ]);

  const authContext = actor.rbacContext;

  const canDispatch = hasTransportDispatchAuthority(authContext);
  const canViewOrgRequests = Boolean(
    authContext?.hasPermission(PERMISSIONS.ORG_VIEW) &&
      authContext?.hasPermission(PERMISSIONS.REQUESTS_VIEW),
  );

  const notifications = rawNotifications.map((n) => {
    if (n.alertType === "REQUEST_APPROVED_FOR_DISPATCH" && !canDispatch) {
      const targetUrl =
        n.entityId && canViewOrgRequests
          ? `/organization/requests/${n.entityId}`
          : n.entityId
            ? `/department/requests/${n.entityId}`
            : "/organization/requests";
      return {
        ...n,
        title: n.title.replace(
          /^(\[URGENT\]\s*)?Approved for Dispatch:/i,
          "$1Request Approved — Ready for Scheduling:",
        ),
        message: `${n.message} Awaiting Transport Manager driver & vehicle assignment.`,
        actionUrl: targetUrl,
      };
    }
    return n;
  });

  return NextResponse.json({
    unreadCount,
    notifications,
  });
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
