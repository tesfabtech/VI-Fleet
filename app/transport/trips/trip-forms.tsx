"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  cancelApprovedRequestByManager,
  evaluateSchedulingCandidatesAction,
  requestChangesOnApprovedRequest,
  scheduleOrReassignTrip,
  updateTripLifecycleStatus,
  type TripActionState,
} from "./actions";
import {
  flagUnfulfillableRequest,
  type ReviewActionState,
} from "@/app/organization/requests/actions";
import {
  resolveRecommendedVehicleForDriver,
  validateTripScheduleWindow,
  type EvaluatedDriverCandidate,
  type EvaluatedVehicleCandidate,
} from "@/lib/trip-scheduling";

export function ScheduleOrReassignTripForm({
  mode,
  requestId,
  tripId,
  expectedUpdatedAt = "",
  expectedTripUpdatedAt = "",
  initialVehicleId = "",
  initialDriverId = "",
  initialScheduledStart,
  initialScheduledEnd,
  initialNotes = "",
  vehicles: initialVehicles,
  drivers: initialDrivers,
}: {
  mode: "schedule" | "reassign";
  requestId: string;
  tripId?: string;
  expectedUpdatedAt?: string;
  expectedTripUpdatedAt?: string;
  initialVehicleId?: string;
  initialDriverId?: string;
  initialScheduledStart: string;
  initialScheduledEnd: string;
  initialNotes?: string;
  vehicles: EvaluatedVehicleCandidate[];
  drivers: EvaluatedDriverCandidate[];
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState<
    TripActionState,
    FormData
  >(scheduleOrReassignTrip, {});

  const [scheduledStart, setScheduledStart] = useState(initialScheduledStart);
  const [scheduledEnd, setScheduledEnd] = useState(initialScheduledEnd);
  const [dynamicCandidates, setDynamicCandidates] = useState<{
    windowKey: string;
    vehicles: EvaluatedVehicleCandidate[];
    drivers: EvaluatedDriverCandidate[];
  } | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [isRefreshingCandidates, startRefreshTransition] = useTransition();
  const hasMountedRef = useRef(false);
  const currentWindowKey = `${scheduledStart}|${scheduledEnd}`;
  const initialWindowKey = `${initialScheduledStart}|${initialScheduledEnd}`;
  const lastFetchedWindowRef = useRef(initialWindowKey);

  const vehicles =
    dynamicCandidates && dynamicCandidates.windowKey === currentWindowKey
      ? dynamicCandidates.vehicles
      : initialVehicles;
  const drivers =
    dynamicCandidates && dynamicCandidates.windowKey === currentWindowKey
      ? dynamicCandidates.drivers
      : initialDrivers;

  const dateCheck = validateTripScheduleWindow({
    scheduledStart,
    scheduledEnd,
    mode,
  });
  const dateValidationError = dateCheck.ok
    ? null
    : (dateCheck.error ?? "Invalid schedule start or end date/time.");

  const eligibleVehicles = vehicles.filter((v) => v.eligible);
  const ineligibleVehicles = vehicles.filter((v) => !v.eligible);
  const eligibleDrivers = drivers.filter((d) => d.eligible);
  const ineligibleDrivers = drivers.filter((d) => !d.eligible);

  const defaultDriverId = initialDriverId || eligibleDrivers[0]?.id || "";
  const defaultDriver = drivers.find((d) => d.id === defaultDriverId);
  const initialRecommendation = resolveRecommendedVehicleForDriver(
    defaultDriver,
    vehicles,
  );

  const [selectedDriverId, setSelectedDriverId] = useState(defaultDriverId);
  const [selectedVehicleId, setSelectedVehicleId] = useState(
    initialVehicleId ||
      initialRecommendation.suggestedVehicleId ||
      eligibleVehicles[0]?.id ||
      "",
  );
  const [recommendationNotice, setRecommendationNotice] = useState<{
    status: "PREFERRED_AVAILABLE" | "PREFERRED_UNAVAILABLE" | "NO_PREFERENCE";
    message: string | null;
  }>({
    status: initialRecommendation.status,
    message: initialRecommendation.message,
  });

  // Dynamically re-evaluate driver and vehicle eligibility when schedule dates change
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (currentWindowKey === lastFetchedWindowRef.current) {
      return;
    }

    if (!dateCheck.ok) {
      return;
    }

    const timer = setTimeout(() => {
      startRefreshTransition(async () => {
        setRefreshError(null);
        const res = await evaluateSchedulingCandidatesAction({
          requestId,
          tripId: tripId ?? null,
          scheduledStart,
          scheduledEnd,
          mode,
        });
        if (!res.ok || !res.vehicles || !res.drivers) {
          setRefreshError(
            res.error ?? "Could not refresh resource eligibility.",
          );
          return;
        }

        lastFetchedWindowRef.current = currentWindowKey;
        setDynamicCandidates({
          windowKey: currentWindowKey,
          vehicles: res.vehicles,
          drivers: res.drivers,
        });

        const nextEligibleDrivers = res.drivers.filter((d) => d.eligible);
        const nextEligibleVehicles = res.vehicles.filter((v) => v.eligible);

        const currentDriverStillEligible = nextEligibleDrivers.some(
          (d) => d.id === selectedDriverId,
        );
        const nextDriverId = currentDriverStillEligible
          ? selectedDriverId
          : nextEligibleDrivers[0]?.id ?? "";
        if (nextDriverId !== selectedDriverId) {
          setSelectedDriverId(nextDriverId);
        }

        const nextDriver = res.drivers.find((d) => d.id === nextDriverId);
        const rec = resolveRecommendedVehicleForDriver(nextDriver, res.vehicles);
        setRecommendationNotice({ status: rec.status, message: rec.message });

        const currentVehicleStillEligible = nextEligibleVehicles.some(
          (v) => v.id === selectedVehicleId,
        );
        if (!currentVehicleStillEligible) {
          setSelectedVehicleId(
            rec.suggestedVehicleId || nextEligibleVehicles[0]?.id || "",
          );
        }
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [
    currentWindowKey,
    dateCheck.ok,
    scheduledStart,
    scheduledEnd,
    mode,
    requestId,
    tripId,
    selectedDriverId,
    selectedVehicleId,
  ]);

  const handleDriverChange = (nextDriverId: string) => {
    setSelectedDriverId(nextDriverId);
    const nextDriver = drivers.find((d) => d.id === nextDriverId);
    const rec = resolveRecommendedVehicleForDriver(nextDriver, vehicles);
    setRecommendationNotice({ status: rec.status, message: rec.message });
    if (rec.suggestedVehicleId) {
      setSelectedVehicleId(rec.suggestedVehicleId);
    }
  };

  useEffect(() => {
    if (!state.ok) return;
    if (mode === "schedule" && state.tripId) {
      router.push(`/transport/trips/${state.tripId}?scheduled=1`);
    } else {
      router.refresh();
    }
  }, [state.ok, state.tripId, mode, router]);

  useEffect(() => {
    if (state.staleConflict) {
      router.refresh();
    }
  }, [state.staleConflict, router]);

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId);
  const selectedDriver = drivers.find((d) => d.id === selectedDriverId);
  const isSelectedVehicleDriverPreferred =
    Boolean(selectedDriver?.preferredVehicleId) &&
    selectedDriver?.preferredVehicleId === selectedVehicleId;

  const isSelectedDriverIneligible =
    Boolean(selectedDriver) && !selectedDriver?.eligible;
  const isSelectedVehicleIneligible =
    Boolean(selectedVehicle) && !selectedVehicle?.eligible;

  return (
    <form
      action={formAction}
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
    >
      <input type="hidden" name="requestId" value={requestId} />
      {expectedUpdatedAt && (
        <input type="hidden" name="expectedUpdatedAt" value={expectedUpdatedAt} />
      )}
      {expectedTripUpdatedAt && (
        <input
          type="hidden"
          name="expectedTripUpdatedAt"
          value={expectedTripUpdatedAt}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {mode === "schedule"
              ? "Assign Driver, Vehicle & Schedule Window"
              : "Reassign Driver, Vehicle or Adjust Schedule"}
          </h2>
          <p className="text-xs text-slate-500">
            Eligibility automatically refreshes when dates change. The server revalidates all rules before saving.
          </p>
        </div>
        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
          Timezone: Africa/Addis_Ababa (UTC+3)
        </span>
      </div>

      {state.error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800"
        >
          {state.error}
        </div>
      )}

      {dateValidationError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900"
        >
          {dateValidationError}
        </div>
      )}

      {refreshError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900"
        >
          {refreshError}
        </div>
      )}

      {state.ok && state.message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800"
        >
          {state.message}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Scheduled Departure (EAT) *
          </label>
          <input
            type="datetime-local"
            name="scheduledStart"
            required
            value={scheduledStart}
            onChange={(e) => setScheduledStart(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Scheduled Return / End (EAT) *
          </label>
          <input
            type="datetime-local"
            name="scheduledEnd"
            required
            value={scheduledEnd}
            onChange={(e) => setScheduledEnd(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {isRefreshingCandidates && (
        <p className="text-xs font-medium text-blue-700">
          Re-evaluating vehicle and driver availability for the selected window...
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-slate-700">
            1. Select Eligible Driver ({eligibleDrivers.length} free in window) *
          </label>
          <select
            name="driverId"
            required
            value={selectedDriverId}
            onChange={(e) => handleDriverChange(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="">-- Choose a driver --</option>
            {eligibleDrivers.length > 0 && (
              <optgroup label="✓ Eligible & Free in Window (Ranked by Fairness)">
                {eligibleDrivers.map((d, i) => (
                  <option key={d.id} value={d.id}>
                    {i === 0 ? "★ Recommended: " : ""}
                    {d.label} ({d.workloadBadge})
                  </option>
                ))}
              </optgroup>
            )}
            {ineligibleDrivers.length > 0 && (
              <optgroup label="✕ Unavailable / Conflicting in Window">
                {ineligibleDrivers.map((d) => (
                  <option key={d.id} value={d.id} disabled>
                    {d.label} — {d.reasons.join("; ")}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {selectedDriver && (
            <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
              <p
                className={`font-semibold ${
                  isSelectedDriverIneligible
                    ? "text-rose-700"
                    : "text-emerald-800"
                }`}
              >
                {selectedDriver.workloadBadge}
                {selectedDriver.phone ? ` • Tel: ${selectedDriver.phone}` : ""}
              </p>
              {isSelectedDriverIneligible && (
                <p className="mt-1 font-semibold text-rose-700">
                  Unavailable: {selectedDriver.reasons.join("; ")}
                </p>
              )}
              {selectedDriver.warnings.map((w) => (
                <p key={w} className="mt-0.5 text-amber-700">
                  ⚠ {w} (notify driver via phone/SMS)
                </p>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-700">
              2. Select Eligible Vehicle ({eligibleVehicles.length} free in window) *
            </label>
            {isSelectedVehicleDriverPreferred && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                ★ Driver&apos;s Preferred Vehicle
              </span>
            )}
          </div>
          <select
            name="vehicleId"
            required
            value={selectedVehicleId}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="">-- Choose a vehicle --</option>
            {eligibleVehicles.length > 0 && (
              <optgroup label="✓ Eligible & Available in Window">
                {eligibleVehicles.map((v, i) => {
                  const isDriverPref =
                    Boolean(selectedDriver?.preferredVehicleId) &&
                    selectedDriver?.preferredVehicleId === v.id;
                  return (
                    <option key={v.id} value={v.id}>
                      {isDriverPref
                        ? "★ Driver's Preferred Vehicle: "
                        : i === 0
                          ? "★ Best Capacity Fit: "
                          : ""}
                      {v.label} ({v.fitBadge})
                    </option>
                  );
                })}
              </optgroup>
            )}
            {ineligibleVehicles.length > 0 && (
              <optgroup label="✕ Unavailable / Conflicting in Window">
                {ineligibleVehicles.map((v) => {
                  const isDriverPref =
                    Boolean(selectedDriver?.preferredVehicleId) &&
                    selectedDriver?.preferredVehicleId === v.id;
                  return (
                    <option key={v.id} value={v.id} disabled>
                      {isDriverPref ? "[Driver's Preferred] " : ""}
                      {v.label} — {v.reasons.join("; ")}
                    </option>
                  );
                })}
              </optgroup>
            )}
          </select>

          {recommendationNotice.message && (
            <div
              className={`mt-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                recommendationNotice.status === "PREFERRED_AVAILABLE"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              {recommendationNotice.message}
              {selectedDriver?.preferredVehicleId &&
                recommendationNotice.status === "PREFERRED_AVAILABLE" &&
                selectedVehicleId !== selectedDriver.preferredVehicleId && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedVehicleId(
                        selectedDriver.preferredVehicleId ?? "",
                      )
                    }
                    className="ml-2 font-bold text-emerald-800 underline"
                  >
                    Use preferred vehicle
                  </button>
                )}
            </div>
          )}

          {selectedVehicle && (
            <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
              <p className="font-semibold text-slate-800">
                {selectedVehicle.fitBadge}
              </p>
              {isSelectedVehicleIneligible && (
                <p className="mt-1 font-semibold text-rose-700">
                  Unavailable: {selectedVehicle.reasons.join("; ")}
                </p>
              )}
              {selectedVehicle.warnings.map((w) => (
                <p key={w} className="mt-0.5 text-amber-700">
                  Note: {w}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700">
          Dispatch Instructions / Trip Notes (Visible to Driver & Department)
        </label>
        <textarea
          name="notes"
          rows={2}
          maxLength={800}
          defaultValue={initialNotes}
          placeholder="e.g., Meet passengers at Main Campus Gate 15 minutes before departure..."
          className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        />
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={
            isPending ||
            isRefreshingCandidates ||
            Boolean(dateValidationError) ||
            eligibleVehicles.length === 0 ||
            eligibleDrivers.length === 0 ||
            !selectedDriverId ||
            !selectedVehicleId ||
            isSelectedDriverIneligible ||
            isSelectedVehicleIneligible
          }
          className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending
            ? mode === "schedule"
              ? "Scheduling Trip..."
              : "Saving Reassignment..."
            : mode === "schedule"
              ? "Confirm Trip Schedule & Assign"
              : "Save Vehicle / Driver Reassignment"}
        </button>
      </div>
    </form>
  );
}

/**
 * Consequential Transport Manager request lifecycle actions:
 * - Request Changes (returns approved request to CHANGES_REQUESTED, cancels scheduled trip if present)
 * - Cancel Request (cancels approved request & scheduled trip, requires trips:cancel)
 * - Flag Unfulfillable (marks request UNFULFILLABLE when no trip is scheduled, notifies requester & admins)
 */
export function TransportManagerRequestActionsPanel({
  requestId,
  expectedUpdatedAt,
  hasScheduledTrip,
  hasInProgressOrCompletedTrip,
  canDispatch,
  canCancel,
}: {
  requestId: string;
  expectedUpdatedAt: string;
  hasScheduledTrip: boolean;
  hasInProgressOrCompletedTrip: boolean;
  canDispatch: boolean;
  canCancel: boolean;
}) {
  const router = useRouter();
  const [activePanel, setActivePanel] = useState<
    "changes" | "cancel" | "unfulfillable" | null
  >(null);

  const [changesState, changesAction, isChanging] = useActionState<
    TripActionState,
    FormData
  >(requestChangesOnApprovedRequest, {});

  const [cancelState, cancelAction, isCancelling] = useActionState<
    TripActionState,
    FormData
  >(cancelApprovedRequestByManager, {});

  const [unfulfillableReason, setUnfulfillableReason] = useState("");
  const [unfulfillableState, setUnfulfillableState] =
    useState<ReviewActionState>({});
  const [isFlagging, startFlagTransition] = useTransition();

  useEffect(() => {
    if (changesState.ok || cancelState.ok) {
      router.push("/transport/trips");
      router.refresh();
    }
  }, [changesState.ok, cancelState.ok, router]);

  useEffect(() => {
    if (changesState.staleConflict || cancelState.staleConflict) {
      router.refresh();
    }
  }, [changesState.staleConflict, cancelState.staleConflict, router]);

  if (hasInProgressOrCompletedTrip || (!canDispatch && !canCancel)) {
    return null;
  }

  const handleUnfulfillableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setUnfulfillableState({});
    startFlagTransition(async () => {
      const res = await flagUnfulfillableRequest(
        requestId,
        unfulfillableReason,
      );
      setUnfulfillableState(res);
      if (res.ok) {
        setActivePanel(null);
        router.push("/transport/trips");
        router.refresh();
      }
    });
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Request Lifecycle Actions (Transport Manager)
          </h2>
          <p className="text-xs text-slate-500">
            {hasScheduledTrip
              ? "Requesting changes or cancelling will safely cancel the scheduled trip and recalculate vehicle availability while preserving all history."
              : "Return this request for requester changes, flag it as unfulfillable, or cancel it within your authorized scope."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canDispatch && (
            <button
              type="button"
              onClick={() =>
                setActivePanel(activePanel === "changes" ? null : "changes")
              }
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Request Changes
            </button>
          )}
          {canDispatch && !hasScheduledTrip && (
            <button
              type="button"
              onClick={() =>
                setActivePanel(
                  activePanel === "unfulfillable" ? null : "unfulfillable",
                )
              }
              className="rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-900 hover:bg-orange-100"
            >
              Flag Unfulfillable
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() =>
                setActivePanel(activePanel === "cancel" ? null : "cancel")
              }
              className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              Cancel Request
            </button>
          )}
        </div>
      </div>

      {activePanel === "changes" && canDispatch && (
        <form
          action={changesAction}
          className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3"
        >
          <input type="hidden" name="requestId" value={requestId} />
          <input
            type="hidden"
            name="expectedUpdatedAt"
            value={expectedUpdatedAt}
          />
          <div>
            <h3 className="text-xs font-bold text-amber-950">
              Confirm Request Changes
            </h3>
            <p className="mt-0.5 text-xs text-amber-800">
              {hasScheduledTrip
                ? "This will cancel the scheduled trip assignment, release resources, set the request to CHANGES_REQUESTED, and notify the requester to revise and resubmit for a fresh approval cycle."
                : "This will set the request to CHANGES_REQUESTED and notify the requester to revise and resubmit for a fresh approval cycle."}
            </p>
          </div>
          {changesState.error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-300 bg-white p-2.5 text-xs font-semibold text-rose-700"
            >
              {changesState.error}
            </p>
          )}
          <div>
            <label className="block text-xs font-semibold text-amber-950">
              Required Changes / Reason *
            </label>
            <textarea
              name="reason"
              required
              minLength={5}
              maxLength={500}
              rows={2}
              placeholder="Explain what the requester needs to adjust (e.g., departure window, passenger count, pickup location)..."
              className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-amber-600 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              disabled={isChanging}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              Dismiss
            </button>
            <button
              type="submit"
              disabled={isChanging}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {isChanging ? "Submitting..." : "Confirm Request Changes"}
            </button>
          </div>
        </form>
      )}

      {activePanel === "unfulfillable" && canDispatch && !hasScheduledTrip && (
        <form
          onSubmit={handleUnfulfillableSubmit}
          className="rounded-xl border border-orange-200 bg-orange-50/50 p-4 space-y-3"
        >
          <div>
            <h3 className="text-xs font-bold text-orange-950">
              Confirm Mark Request Unfulfillable
            </h3>
            <p className="mt-0.5 text-xs text-orange-800">
              Marks the request as UNFULFILLABLE, removes it from the active scheduling queue, preserves approval history, and notifies both the requester and administrators.
            </p>
          </div>
          {unfulfillableState.error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-300 bg-white p-2.5 text-xs font-semibold text-rose-700"
            >
              {unfulfillableState.error}
            </p>
          )}
          <div>
            <label className="block text-xs font-semibold text-orange-950">
              Reason Request Cannot Be Fulfilled *
            </label>
            <textarea
              required
              minLength={5}
              maxLength={300}
              rows={2}
              value={unfulfillableReason}
              onChange={(e) => setUnfulfillableReason(e.target.value)}
              placeholder="e.g., No vehicle with 30-passenger capacity is available or serviceable for this window..."
              className="mt-1 w-full rounded-xl border border-orange-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-600 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              disabled={isFlagging}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              Dismiss
            </button>
            <button
              type="submit"
              disabled={isFlagging}
              className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
            >
              {isFlagging ? "Submitting..." : "Confirm Mark Unfulfillable"}
            </button>
          </div>
        </form>
      )}

      {activePanel === "cancel" && canCancel && (
        <form
          action={cancelAction}
          className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 space-y-3"
        >
          <input type="hidden" name="requestId" value={requestId} />
          <input
            type="hidden"
            name="expectedUpdatedAt"
            value={expectedUpdatedAt}
          />
          <div>
            <h3 className="text-xs font-bold text-rose-950">
              Confirm Request Cancellation
            </h3>
            <p className="mt-0.5 text-xs text-rose-800">
              {hasScheduledTrip
                ? "This will permanently cancel the transportation request and its scheduled trip, recalculate vehicle availability, preserve all history, and notify the requester."
                : "This will permanently cancel the approved transportation request, preserve approval history, and notify the requester."}
            </p>
          </div>
          {cancelState.error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-300 bg-white p-2.5 text-xs font-semibold text-rose-700"
            >
              {cancelState.error}
            </p>
          )}
          <div>
            <label className="block text-xs font-semibold text-rose-950">
              Cancellation Reason *
            </label>
            <textarea
              name="cancellationReason"
              required
              minLength={5}
              maxLength={500}
              rows={2}
              placeholder="State the reason for cancelling this transportation request..."
              className="mt-1 w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-rose-600 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              disabled={isCancelling}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              Dismiss
            </button>
            <button
              type="submit"
              disabled={isCancelling}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {isCancelling ? "Cancelling..." : "Confirm Request Cancellation"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function TripLifecycleControls({
  tripId,
  currentStatus,
  defaultOdometer,
  canComplete = true,
  canCancel = true,
}: {
  tripId: string;
  currentStatus: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  defaultOdometer?: number | null;
  canComplete?: boolean;
  canCancel?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isTransportManagerView = pathname.startsWith("/transport");

  const [state, formAction, isPending] = useActionState<
    TripActionState,
    FormData
  >(updateTripLifecycleStatus, {});

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  if (currentStatus === "COMPLETED" || currentStatus === "CANCELLED") {
    return null;
  }

  // Hide Start Trip on the Transport Manager dashboard (/transport/**); only show Start Trip to the Driver (/driver)
  const showStartOrCompleteCard =
    canComplete && !(isTransportManagerView && currentStatus === "SCHEDULED");

  if (!showStartOrCompleteCard && !canCancel) {
    return null;
  }

  return (
    <div className="space-y-4">
      {state.error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800"
        >
          {state.error}
        </p>
      )}

      {state.ok && state.message && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800"
        >
          {state.message}
        </p>
      )}

      <div
        className={`grid gap-4 ${
          showStartOrCompleteCard && canCancel ? "md:grid-cols-2" : "md:grid-cols-1"
        }`}
      >
        {showStartOrCompleteCard && (
          <form
            action={formAction}
            className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-3"
          >
            <input type="hidden" name="tripId" value={tripId} />
            <input
              type="hidden"
              name="targetStatus"
              value={
                currentStatus === "SCHEDULED" ? "IN_PROGRESS" : "COMPLETED"
              }
            />

            <h3 className="text-sm font-bold text-emerald-950">
              {currentStatus === "SCHEDULED"
                ? "Start Trip Execution (SCHEDULED → IN_PROGRESS)"
                : "Complete Trip (IN_PROGRESS → COMPLETED)"}
            </h3>
            <p className="text-xs text-emerald-800">
              {currentStatus === "SCHEDULED"
                ? "Marks the trip IN_PROGRESS, records actual departure time and starting odometer, and marks the vehicle ASSIGNED."
                : "Marks the trip COMPLETED, calculates distance traveled from ending odometer, and recalculates vehicle availability."}
            </p>

            <div>
              <label className="block text-xs font-semibold text-emerald-950">
                {currentStatus === "SCHEDULED"
                  ? "Starting Odometer (km)"
                  : "Ending Odometer (km)"}
              </label>
              <input
                type="number"
                name="odometer"
                step="0.01"
                min={defaultOdometer ?? 0}
                defaultValue={defaultOdometer ?? ""}
                placeholder="e.g., 45210"
                className="mt-1 w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-emerald-950">
                Execution Note (Optional)
              </label>
              <input
                type="text"
                name="statusNote"
                maxLength={300}
                placeholder={
                  currentStatus === "SCHEDULED"
                    ? "All passengers boarded at Main Gate"
                    : "Returned safely, vehicle refueled"
                }
                className="mt-1 w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {isPending
                ? "Updating..."
                : currentStatus === "SCHEDULED"
                  ? "Start Trip Now"
                  : "Mark Trip Completed"}
            </button>
          </form>
        )}

        {canCancel && (
        <form
          action={formAction}
          className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 space-y-3"
        >
          <input type="hidden" name="tripId" value={tripId} />
          <input type="hidden" name="targetStatus" value="CANCELLED" />

          <h3 className="text-sm font-bold text-rose-950">
            {currentStatus === "IN_PROGRESS"
              ? "Report Breakdown / Abort Active Trip"
              : "Cancel Scheduled Trip"}
          </h3>
          <p className="text-xs text-rose-800">
            {currentStatus === "IN_PROGRESS"
              ? "Aborts this in-progress trip, releases the assignment, and sends a CRITICAL breakdown alert to the Transport Office."
              : "Cancels this scheduled trip, recalculates vehicle availability, and returns the approved request to Awaiting Dispatch so another vehicle/driver can be assigned."}
          </p>

          <div>
            <label className="block text-xs font-semibold text-rose-950">
              {currentStatus === "IN_PROGRESS"
                ? "Breakdown / Incident Reason *"
                : "Cancellation Reason *"}
            </label>
            <textarea
              name="statusNote"
              required
              rows={2}
              minLength={5}
              maxLength={500}
              placeholder="State why this trip is being cancelled or aborted..."
              className="mt-1 w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {isPending
              ? "Processing..."
              : currentStatus === "IN_PROGRESS"
                ? "Confirm Breakdown & Abort Trip"
                : "Cancel Scheduled Trip"}
          </button>
        </form>
        )}
      </div>
    </div>
  );
}
