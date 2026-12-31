"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TripStatus } from "@prisma/client";
import { formatAddisDateTime } from "@/lib/date-format";
import {
  formatCoordinatePair,
  formatHeadingDisplay,
  formatRelativeAge,
  formatSpeedDisplay,
} from "@/lib/gps/live-map-helpers";
import {
  canShowTripLiveMapAction,
  computeTripLiveFreshness,
  createInitialTripLiveState,
  createTripLiveLocationPoller,
  formatAccuracyDisplay,
  formatMovementLabel,
  reduceTripLiveLocationState,
  TRIP_LIVE_POLL_INTERVAL_MS,
  TRIP_LIVE_STALE_THRESHOLD_MS,
  type TripLiveFreshnessStatus,
  type TripLiveLocationState,
  type TripLivePoller,
} from "@/lib/gps/trip-live-map-helpers";

const TripLiveMap = dynamic(() => import("./trip-live-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[320px] items-center justify-center bg-slate-100 text-xs font-medium text-slate-600">
      Loading map…
    </div>
  ),
});

export interface TripLiveMapActionProps {
  tripId: string;
  tripStatus: TripStatus;
  vehicleRegistration: string;
  tripPurpose: string;
}

const FRESHNESS_STYLES: Record<
  TripLiveFreshnessStatus,
  { label: string; className: string }
> = {
  LIVE: {
    label: "Live",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  STALE: {
    label: "Stale",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  WAITING_FOR_GPS: {
    label: "Waiting for GPS",
    className: "border-blue-200 bg-blue-50 text-blue-800",
  },
  UNAVAILABLE: {
    label: "Unavailable",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
  TRACKING_ENDED: {
    label: "Tracking ended",
    className: "border-slate-300 bg-slate-100 text-slate-700",
  },
};

export function TripLiveMapAction({
  tripId,
  tripStatus,
  vehicleRegistration,
  tripPurpose,
}: TripLiveMapActionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<TripLiveLocationState>(() =>
    createInitialTripLiveState(tripStatus),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const pollerRef = useRef<TripLivePoller | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const stopPoller = useCallback(() => {
    if (pollerRef.current) {
      pollerRef.current.stop();
      pollerRef.current = null;
    }
  }, []);

  const handleOpen = () => {
    if (document.activeElement instanceof HTMLElement) {
      openerRef.current = document.activeElement;
    }
    setState(createInitialTripLiveState(tripStatus));
    setNowMs(Date.now());
    setIsOpen(true);
  };

  const handleClose = useCallback(() => {
    stopPoller();
    setIsOpen(false);
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && opener.isConnected) {
      requestAnimationFrame(() => opener.focus());
    }
  }, [stopPoller]);

  useEffect(() => {
    if (!isOpen) {
      stopPoller();
      return;
    }

    const poller = createTripLiveLocationPoller({
      tripId,
      intervalMs: TRIP_LIVE_POLL_INTERVAL_MS,
      onLoadingChange: (loading) => {
        setState((prev) =>
          prev.isLoading === loading ? prev : { ...prev, isLoading: loading },
        );
      },
      onResult: (result, checkedAtIso) => {
        setNowMs(Date.now());
        setState((prev) =>
          reduceTripLiveLocationState(prev, result, checkedAtIso),
        );
      },
    });

    pollerRef.current = poller;
    poller.start();

    const freshnessTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5_000);

    return () => {
      window.clearInterval(freshnessTimer);
      poller.stop();
      if (pollerRef.current === poller) {
        pollerRef.current = null;
      }
    };
  }, [isOpen, tripId, stopPoller]);

  useEffect(() => {
    if (!isOpen) return;

    const dialogEl = dialogRef.current;
    if (closeButtonRef.current) {
      closeButtonRef.current.focus();
    } else {
      dialogEl?.focus();
    }

    const FOCUSABLE_SELECTOR =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
        return;
      }

      if (e.key === "Tab" && dialogEl) {
        const focusable = Array.from(
          dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null);

        if (focusable.length === 0) {
          e.preventDefault();
          dialogEl.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !dialogEl.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogEl.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleClose]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const freshness = useMemo(
    () =>
      computeTripLiveFreshness({
        availability: state.availability,
        location: state.location,
        hasError: Boolean(state.error),
        nowMs,
        staleThresholdMs: TRIP_LIVE_STALE_THRESHOLD_MS,
      }),
    [state.availability, state.location, state.error, nowMs],
  );

  // Only render the action for IN_PROGRESS trips (unless dialog is already open
  // and needs to show the TRACKING_ENDED message after completing mid-session).
  if (!canShowTripLiveMapAction(tripStatus) && !isOpen) {
    return null;
  }

  const badge = FRESHNESS_STYLES[freshness];
  const loc = state.location;

  return (
    <>
      {canShowTripLiveMapAction(tripStatus) && (
        <button
          type="button"
          onClick={handleOpen}
          className="inline-flex shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 cursor-pointer"
        >
          Show on Live Map
        </button>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs sm:p-6"
          onClick={handleClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="trip-live-map-title"
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="trip-live-map-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Live Trip Location
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-600">
                  {vehicleRegistration} • {tripPurpose}
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>

            {/* Status / Error Banners */}
            <div className="space-y-2 border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs">
              {state.availability === "TRIP_NOT_IN_PROGRESS" && (
                <div
                  role="status"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-medium text-slate-800"
                >
                  Live tracking is no longer available because this trip is no
                  longer in progress ({state.tripStatus}).
                </div>
              )}

              {state.error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-medium text-rose-900"
                >
                  {state.error.message}
                  {loc && (
                    <span className="mt-0.5 block font-normal text-rose-800">
                      Showing the last known GPS position below.
                    </span>
                  )}
                </div>
              )}

              {!state.error &&
                state.availability !== "TRIP_NOT_IN_PROGRESS" &&
                !loc && (
                  <div
                    role="status"
                    className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900"
                  >
                    <p className="font-semibold">
                      {state.isLoading && !state.lastCheckedAt
                        ? "Checking for the driver's latest GPS location…"
                        : "Waiting for the driver's first GPS location."}
                    </p>
                    <p className="mt-0.5 text-[11px] text-blue-800">
                      Smartphone GPS updates depend on device signal and may
                      pause when the driver&apos;s browser or app is in the
                      background.
                    </p>
                  </div>
                )}

              {loc && freshness === "STALE" && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900"
                >
                  The displayed position may no longer represent the
                  vehicle&apos;s current location (last recorded{" "}
                  {formatRelativeAge(loc.recordedAt)}). Smartphone GPS may be
                  delayed, paused, or offline.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  Source: Trip-specific driver smartphone GPS (supplementary)
                </span>
                <span>
                  {state.pollingStopped
                    ? "Auto-refresh stopped"
                    : state.isLoading
                      ? "Refreshing…"
                      : `Refreshing every ${Math.round(TRIP_LIVE_POLL_INTERVAL_MS / 1000)}s`}
                </span>
              </div>
            </div>

            {/* Map Area */}
            <div className="h-[360px] w-full shrink-0 sm:h-[420px]">
              <TripLiveMap
                location={loc}
                freshness={freshness}
                vehicleRegistration={vehicleRegistration}
              />
            </div>

            {/* Telemetry Footer */}
            {loc && (
              <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-white px-5 py-3.5 text-xs sm:grid-cols-3 md:grid-cols-6">
                <div>
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Last Recorded
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {formatAddisDateTime(loc.recordedAt)}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {formatRelativeAge(loc.recordedAt)}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Received
                  </p>
                  <p className="mt-0.5 font-medium text-slate-800">
                    {formatAddisDateTime(loc.receivedAt)}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Accuracy
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {formatAccuracyDisplay(loc.accuracyM)}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Speed
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {formatSpeedDisplay(loc.speedKmh)}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Heading
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {formatHeadingDisplay(loc.headingDeg)}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    Movement
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {formatMovementLabel(loc.isMoving)}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {formatCoordinatePair(loc.latitude, loc.longitude)}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
