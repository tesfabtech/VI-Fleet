import { NextRequest, NextResponse } from "next/server";
import { resolveOperationalGpsContext } from "@/lib/gps/access";
import { getLiveFleetSnapshot } from "@/lib/gps/query-service";
import { subscribeOrganizationTrackingUpdates } from "@/lib/gps/realtime-hub";
import { PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEARTBEAT_INTERVAL_MS = 15_000;
const DB_POLL_INTERVAL_MS = 2_500;
const AUTH_REVALIDATE_INTERVAL_MS = 30_000;

export async function GET(req: NextRequest) {
  const initialContext = await resolveOperationalGpsContext(PERMISSIONS.GPS_VIEW);
  if (!initialContext) {
    return NextResponse.json(
      { ok: false, error: "Forbidden", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const organizationId = initialContext.organizationId;
  const lastEventIdHeader = req.headers.get("last-event-id");
  const sinceParam = req.nextUrl.searchParams.get("since") ?? lastEventIdHeader;
  const parsedSinceMs = sinceParam ? Date.parse(sinceParam) : NaN;
  const initialSince = Number.isFinite(parsedSinceMs)
    ? new Date(parsedSinceMs)
    : null;

  const encoder = new TextEncoder();

  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let lastDeltaAt = initialSince ?? new Date();
      let pollingInFlight = false;

      const safeClose = () => {
        if (closed) return;
        closed = true;
        if (cleanupFn) {
          cleanupFn();
          cleanupFn = null;
        }
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      const sendEvent = (event: string, data: unknown, id?: string) => {
        if (closed) return;
        try {
          let frame = "";
          if (id) frame += `id: ${id}\n`;
          frame += `event: ${event}\n`;
          frame += `data: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(frame));
        } catch {
          safeClose();
        }
      };

      const sendComment = (comment: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ${comment}\n\n`));
        } catch {
          safeClose();
        }
      };

      // Send initial snapshot (or deltas if client reconnected with Last-Event-ID)
      try {
        const now = new Date();
        const vehicles = await getLiveFleetSnapshot(organizationId, undefined, {
          updatedAfter: initialSince ?? undefined,
          now,
        });
        lastDeltaAt = now;
        sendEvent(
          initialSince ? "vehicles_delta" : "snapshot",
          {
            generatedAt: now.toISOString(),
            vehicles,
          },
          now.toISOString(),
        );
      } catch (err) {
        sendEvent("error", {
          message: err instanceof Error ? err.message : "Failed initial snapshot",
        });
      }

      const fetchAndPushVehicle = async (vehicleId?: string) => {
        if (closed || pollingInFlight) return;
        pollingInFlight = true;
        try {
          const now = new Date();
          const all = await getLiveFleetSnapshot(organizationId, undefined, {
            updatedAfter: vehicleId ? undefined : lastDeltaAt,
            now,
          });
          const relevant = vehicleId
            ? all.filter((v) => v.vehicleId === vehicleId)
            : all;
          lastDeltaAt = now;
          if (relevant.length > 0) {
            sendEvent(
              "vehicles_delta",
              {
                generatedAt: now.toISOString(),
                vehicles: relevant,
              },
              now.toISOString(),
            );
          }
        } catch {
          // Keep stream resilient across transient errors
        } finally {
          pollingInFlight = false;
        }
      };

      // In-process pub/sub listener for immediate low-latency delivery
      const unsubscribeHub = subscribeOrganizationTrackingUpdates(
        organizationId,
        (evt) => {
          void fetchAndPushVehicle(evt.vehicleId);
        },
      );

      // Periodic incremental DB poll (handles peer instances / out-of-band updates)
      const pollTimer = setInterval(() => {
        void fetchAndPushVehicle();
      }, DB_POLL_INTERVAL_MS);

      // Periodic heartbeat + full freshness refresh for STALE/DISCONNECTED transitions
      const heartbeatTimer = setInterval(async () => {
        if (closed) return;
        sendComment("heartbeat");
        try {
          const now = new Date();
          const vehicles = await getLiveFleetSnapshot(organizationId, undefined, {
            now,
          });
          sendEvent(
            "snapshot",
            {
              generatedAt: now.toISOString(),
              vehicles,
            },
            now.toISOString(),
          );
        } catch {
          // Non-fatal
        }
      }, HEARTBEAT_INTERVAL_MS);

      // Revalidate user auth + RBAC every 30s so revoked sessions stop receiving telemetry
      const authTimer = setInterval(async () => {
        if (closed) return;
        try {
          const fresh = await resolveOperationalGpsContext(PERMISSIONS.GPS_VIEW);
          if (!fresh || fresh.organizationId !== organizationId) {
            sendEvent("unauthorized", {
              error: "Session expired or permission revoked.",
            });
            safeClose();
          }
        } catch {
          safeClose();
        }
      }, AUTH_REVALIDATE_INTERVAL_MS);

      const onAbort = () => safeClose();
      req.signal.addEventListener("abort", onAbort);

      cleanupFn = () => {
        unsubscribeHub();
        clearInterval(pollTimer);
        clearInterval(heartbeatTimer);
        clearInterval(authTimer);
        req.signal.removeEventListener("abort", onAbort);
      };
    },
    cancel() {
      if (cleanupFn) {
        cleanupFn();
        cleanupFn = null;
      }
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
