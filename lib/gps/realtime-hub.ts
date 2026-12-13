import { EventEmitter } from "node:events";
import type { Prisma } from "@prisma/client";
import type { VehicleTrackingUpdateEvent } from "./types";

const GPS_NOTIFY_CHANNEL = "gps_vehicle_updates";

const globalForGpsHub = globalThis as unknown as {
  __viFleetGpsEmitter?: EventEmitter;
};

function getEmitter(): EventEmitter {
  if (!globalForGpsHub.__viFleetGpsEmitter) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(500);
    globalForGpsHub.__viFleetGpsEmitter = emitter;
  }
  return globalForGpsHub.__viFleetGpsEmitter;
}

/**
 * Publishes a vehicle tracking update to local SSE listeners and notifies
 * peer Node instances via PostgreSQL NOTIFY (when running on a DB connection
 * that supports LISTEN/NOTIFY). Never throws on notification failure.
 */
export async function publishVehicleTrackingUpdate(
  event: VehicleTrackingUpdateEvent,
  db?: Prisma.TransactionClient,
): Promise<void> {
  try {
    getEmitter().emit(`org:${event.organizationId}`, event);
  } catch {
    // Non-fatal
  }

  if (db) {
    try {
      const payload = JSON.stringify(event);
      await db.$executeRaw`SELECT pg_notify(${GPS_NOTIFY_CHANNEL}, ${payload})`;
    } catch {
      // Non-fatal: incremental SSE polling handles peer synchronization
    }
  }
}

export function subscribeOrganizationTrackingUpdates(
  organizationId: string,
  listener: (event: VehicleTrackingUpdateEvent) => void,
): () => void {
  const emitter = getEmitter();
  const channel = `org:${organizationId}`;
  emitter.on(channel, listener);
  return () => {
    emitter.off(channel, listener);
  };
}
