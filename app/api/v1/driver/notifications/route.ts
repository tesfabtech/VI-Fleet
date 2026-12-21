import { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { ValidationError } from "@/lib/driver-trip/types";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Authenticated driver mobile inbox endpoint backed by the existing `Alert`
 * table (source of truth). Returns the standard `{ ok: true, data }` envelope
 * used by `/api/v1/driver/*` while keeping `/api/v1/notifications` unchanged
 * for the web application.
 */
export async function GET(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);
    const [notifications, unreadCount] = await Promise.all([
      prisma.alert.findMany({
        where: {
          organizationId: authContext.organizationId,
          recipientUserId: authContext.userId,
          deletedAt: null,
        },
        orderBy: { occurredAt: "desc" },
        take: 40,
        select: {
          id: true,
          alertType: true,
          severity: true,
          title: true,
          message: true,
          entityType: true,
          entityId: true,
          tripId: true,
          readAt: true,
          occurredAt: true,
        },
      }),
      prisma.alert.count({
        where: {
          organizationId: authContext.organizationId,
          recipientUserId: authContext.userId,
          deletedAt: null,
          readAt: null,
        },
      }),
    ]);

    return jsonSuccess({
      unreadCount,
      notifications: notifications.map((n) => ({
        id: n.id,
        alertType: n.alertType,
        severity: n.severity,
        title: n.title,
        message: n.message,
        entityType: n.entityType,
        entityId: n.entityId,
        tripId: n.tripId,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        occurredAt: n.occurredAt.toISOString(),
      })),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authContext = await resolveAuthContext(req);
    let body: { notificationId?: unknown; markAll?: unknown } = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as { notificationId?: unknown; markAll?: unknown };
      } else {
        throw new ValidationError("Request body must be a JSON object.");
      }
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError("Invalid JSON payload.");
    }

    const now = new Date();

    if (body.markAll === true) {
      await prisma.alert.updateMany({
        where: {
          organizationId: authContext.organizationId,
          recipientUserId: authContext.userId,
          deletedAt: null,
          readAt: null,
        },
        data: { readAt: now },
      });
      return jsonSuccess({ unreadCount: 0 });
    }

    if (
      typeof body.notificationId === "string" &&
      UUID_REGEX.test(body.notificationId)
    ) {
      await prisma.alert.updateMany({
        where: {
          id: body.notificationId,
          organizationId: authContext.organizationId,
          recipientUserId: authContext.userId,
          deletedAt: null,
          readAt: null,
        },
        data: { readAt: now },
      });

      const unreadCount = await prisma.alert.count({
        where: {
          organizationId: authContext.organizationId,
          recipientUserId: authContext.userId,
          deletedAt: null,
          readAt: null,
        },
      });
      return jsonSuccess({ unreadCount });
    }

    throw new ValidationError(
      "Provide markAll: true or a valid notificationId.",
    );
  } catch (err) {
    return jsonError(err);
  }
}
