/**
 * Admin Monitoring Actions
 * Server Actions for acknowledging and dismissing vehicle events
 */

"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext } from "@/lib/rbac";

type ActionResult = {
  success: boolean;
  error?: string;
};

/**
 * Acknowledge a vehicle event
 * This marks the event as seen by a manager without resolving it
 */
export async function acknowledgeEventAction(
  eventId: string
): Promise<ActionResult> {
  try {
    const authContext = await getAuthorizationContext();
    
    if (!authContext || !authContext.organizationId) {
      return {
        success: false,
        error: "Unauthorized",
      };
    }

    if (!authContext.hasPermission("gps:view")) {
      return {
        success: false,
        error: "Insufficient permissions",
      };
    }

    // Verify event belongs to user's organization
    const event = await prisma.vehicleEvent.findUnique({
      where: { id: eventId },
      include: {
        vehicle: {
          select: { organizationId: true },
        },
      },
    });

    if (!event) {
      return {
        success: false,
        error: "Event not found",
      };
    }

    if (event.vehicle.organizationId !== authContext.organizationId) {
      return {
        success: false,
        error: "Unauthorized",
      };
    }

    // Acknowledge the event
    await prisma.vehicleEvent.update({
      where: { id: eventId },
      data: {
        acknowledgedAt: new Date(),
        acknowledgedBy: authContext.userId,
      },
    });

    revalidatePath("/transport/monitoring");
    revalidatePath("/transport/monitoring/events");
    revalidatePath(`/transport/monitoring/vehicles/${event.vehicleId}`);

    return {
      success: true,
    };
  } catch (error) {
    console.error("Error acknowledging event:", error);
    return {
      success: false,
      error: "Failed to acknowledge event",
    };
  }
}

/**
 * Dismiss a vehicle event
 * This marks the event as not requiring attention and removes it from active alerts
 */
export async function dismissEventAction(
  eventId: string
): Promise<ActionResult> {
  try {
    const authContext = await getAuthorizationContext();
    
    if (!authContext || !authContext.organizationId) {
      return {
        success: false,
        error: "Unauthorized",
      };
    }

    if (!authContext.hasPermission("gps:view")) {
      return {
        success: false,
        error: "Insufficient permissions",
      };
    }

    // Verify event belongs to user's organization
    const event = await prisma.vehicleEvent.findUnique({
      where: { id: eventId },
      include: {
        vehicle: {
          select: { organizationId: true },
        },
      },
    });

    if (!event) {
      return {
        success: false,
        error: "Event not found",
      };
    }

    if (event.vehicle.organizationId !== authContext.organizationId) {
      return {
        success: false,
        error: "Unauthorized",
      };
    }

    // Dismiss the event
    await prisma.vehicleEvent.update({
      where: { id: eventId },
      data: {
        status: "DISMISSED",
        dismissedAt: new Date(),
        dismissedBy: authContext.userId,
      },
    });

    revalidatePath("/transport/monitoring");
    revalidatePath("/transport/monitoring/events");
    revalidatePath(`/transport/monitoring/vehicles/${event.vehicleId}`);

    return {
      success: true,
    };
  } catch (error) {
    console.error("Error dismissing event:", error);
    return {
      success: false,
      error: "Failed to dismiss event",
    };
  }
}

