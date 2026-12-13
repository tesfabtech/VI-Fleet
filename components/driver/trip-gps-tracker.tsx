"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface TripGpsTrackerProps {
  tripId: string;
}

interface BufferedPing {
  latitude: number;
  longitude: number;
  timestamp: string;
  speedKmh: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  accuracyM: number | null;
  externalEventId: string;
}

const MAX_OFFLINE_BUFFER = 50;
const MIN_TRANSMIT_INTERVAL_MS = 8_000;

function getOrCreateClientSessionKey(): string {
  if (typeof window === "undefined") return "ssr";
  const storageKey = "vi-fleet-driver-session-key";
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `drv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(storageKey, generated);
    return generated;
  } catch {
    return `drv-${Date.now()}`;
  }
}

function readBufferedPings(storageKey: string): BufferedPing[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_OFFLINE_BUFFER) : [];
  } catch {
    return [];
  }
}

function writeBufferedPings(storageKey: string, pings: BufferedPing[]) {
  if (typeof window === "undefined") return;
  try {
    if (pings.length === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify(pings.slice(-MAX_OFFLINE_BUFFER)),
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function TripGpsTracker({ tripId }: TripGpsTrackerProps) {
  const storageKey = `vi-fleet-gps-buf:${tripId}`;
  const [status, setStatus] = useState<
    "initializing" | "active" | "permission_denied" | "unsupported" | "stopped"
  >(() =>
    typeof navigator !== "undefined" && !("geolocation" in navigator)
      ? "unsupported"
      : "initializing",
  );
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [bufferedCount, setBufferedCount] = useState<number>(
    () => readBufferedPings(storageKey).length,
  );
  const [lastAccuracyM, setLastAccuracyM] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastSendMsRef = useRef<number>(0);
  const flushingRef = useRef<boolean>(false);
  const stoppedRef = useRef<boolean>(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const sessionKeyRef = useRef<string>("ssr");

  const stopTracking = useCallback(() => {
    stoppedRef.current = true;
    if (
      watchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }
    setStatus("stopped");
  }, []);

  const flushPings = useCallback(
    async (newPing?: BufferedPing) => {
      if (stoppedRef.current) return;

      const currentQueue = readBufferedPings(storageKey);
      if (newPing) {
        currentQueue.push(newPing);
        writeBufferedPings(storageKey, currentQueue.slice(-MAX_OFFLINE_BUFFER));
        setBufferedCount(Math.min(currentQueue.length, MAX_OFFLINE_BUFFER));
      }

      if (flushingRef.current) return;
      const toSend = readBufferedPings(storageKey);
      if (toSend.length === 0) return;

      flushingRef.current = true;
      try {
        const res = await fetch("/api/v1/driver/tracking/locations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientSessionKey: sessionKeyRef.current,
            clientDeviceLabel:
              typeof navigator !== "undefined"
                ? navigator.userAgent.slice(0, 120)
                : "Mobile Browser",
            pings: toSend,
          }),
        });

        if (res.status === 409 || res.status === 401 || res.status === 403) {
          // Trip ended, reassigned, or driver access ended: clear buffer and stop cleanly.
          writeBufferedPings(storageKey, []);
          setBufferedCount(0);
          stopTracking();
          return;
        }

        if (res.ok) {
          writeBufferedPings(storageKey, []);
          setBufferedCount(0);
          setLastSentAt(new Date().toLocaleTimeString());
          setErrorBanner(null);
          setStatus("active");
        }
      } catch {
        setErrorBanner(
          "Offline or poor signal — GPS fixes are buffered locally and will sync automatically.",
        );
      } finally {
        flushingRef.current = false;
      }
    },
    [stopTracking, storageKey],
  );

  useEffect(() => {
    stoppedRef.current = false;
    sessionKeyRef.current = getOrCreateClientSessionKey();

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return;
    }

    // Best-effort heartbeat so TrackingSession opens cleanly even before first fix
    void fetch("/api/v1/driver/tracking/heartbeat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "HEARTBEAT",
        clientSessionKey: sessionKeyRef.current,
      }),
    }).catch(() => undefined);

    // Best-effort screen wake lock while trip tab is visible
    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: {
            request: (type: "screen") => Promise<{ release: () => Promise<void> }>;
          };
        };
        if (nav.wakeLock && document.visibilityState === "visible") {
          wakeLockRef.current = await nav.wakeLock.request("screen");
        }
      } catch {
        // Wake lock unsupported or denied — non-blocking
      }
    };
    void requestWakeLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !stoppedRef.current) {
        void requestWakeLock();
        void flushPings();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        if (stoppedRef.current) return;
        setStatus("active");
        setErrorBanner(null);

        const nowMs = Date.now();
        const coords = position.coords;
        if (typeof coords.accuracy === "number" && Number.isFinite(coords.accuracy)) {
          setLastAccuracyM(Math.round(coords.accuracy));
        }

        if (nowMs - lastSendMsRef.current < MIN_TRANSMIT_INTERVAL_MS) {
          return;
        }
        lastSendMsRef.current = nowMs;

        const speedKmh =
          typeof coords.speed === "number" &&
          Number.isFinite(coords.speed) &&
          coords.speed >= 0
            ? Math.round(coords.speed * 3.6 * 10) / 10
            : null;
        const headingDeg =
          typeof coords.heading === "number" &&
          Number.isFinite(coords.heading) &&
          coords.heading >= 0 &&
          coords.heading < 360
            ? coords.heading
            : null;

        const ping: BufferedPing = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          timestamp: new Date(position.timestamp || nowMs).toISOString(),
          speedKmh,
          headingDeg,
          altitudeM:
            typeof coords.altitude === "number" && Number.isFinite(coords.altitude)
              ? coords.altitude
              : null,
          accuracyM:
            typeof coords.accuracy === "number" && Number.isFinite(coords.accuracy)
              ? coords.accuracy
              : null,
          externalEventId: `sm:${sessionKeyRef.current}:${position.timestamp || nowMs}`,
        };

        void flushPings(ping);
      },
      (geoError) => {
        if (stoppedRef.current) return;
        if (geoError.code === 1) {
          setStatus("permission_denied");
          setErrorBanner(
            "Location permission denied. Your trip actions still work, though smartphone live GPS is paused.",
          );
          void fetch("/api/v1/driver/tracking/heartbeat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "PERMISSION_DENIED",
              clientSessionKey: sessionKeyRef.current,
            }),
          }).catch(() => undefined);
        } else {
          setErrorBanner("Waiting for GPS signal lock...");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4_000,
        timeout: 15_000,
      },
    );

    const onOnline = () => {
      if (!stoppedRef.current) void flushPings();
    };
    window.addEventListener("online", onOnline);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onOnline);
      stopTracking();
    };
  }, [flushPings, stopTracking, storageKey]);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              status === "active"
                ? "animate-pulse bg-emerald-500"
                : status === "permission_denied"
                  ? "bg-amber-500"
                  : status === "stopped"
                    ? "bg-slate-400"
                    : "bg-sky-500"
            }`}
          />
          <span className="font-semibold text-slate-900">
            {status === "active"
              ? "Live Trip GPS Active"
              : status === "permission_denied"
                ? "GPS Permission Required"
                : status === "unsupported"
                  ? "Browser GPS Unavailable"
                  : status === "stopped"
                    ? "Trip GPS Stopped"
                    : "Starting Trip GPS..."}
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          {lastSentAt ? `Synced ${lastSentAt}` : "Awaiting first fix"}
          {lastAccuracyM !== null ? ` • ±${lastAccuracyM}m` : ""}
          {bufferedCount > 0 ? ` • ${bufferedCount} buffered` : ""}
        </span>
      </div>

      {errorBanner ? (
        <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
          {errorBanner}
        </p>
      ) : (
        <p className="mt-1 text-[11px] text-slate-500">
          Keep the driver portal open during your active trip for continuous smartphone tracking; mobile browsers may pause location updates if backgrounded.
        </p>
      )}
    </div>
  );
}
