"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  cancelTransportationRequest,
  createTransportationRequest,
  permanentlyDeleteTransportationRequest,
  resubmitTransportationRequest,
  restoreTransportationRequest,
  softDeleteTransportationRequest,
  updateTransportationRequest,
  type RequestActionState,
} from "./actions";
import { validateRequestSchedule } from "@/lib/request-schedule";
import type {
  PriorityOption,
  TripTypeOption,
  VehiclePreferenceOption,
} from "@/lib/department-auth";

export type RequestFormInitialValues = {
  requestId?: string;
  purpose: string;
  description: string;
  origin: string;
  destination: string;
  passengerCount: number;
  requestedStart: string;
  requestedEnd: string;
  tripType: TripTypeOption;
  priority: PriorityOption;
  vehiclePreference: VehiclePreferenceOption;
  contactName: string;
  contactPhone: string;
  cargoDetails: string;
  extraRequirements: string;
  notes: string;
};

export type CategoryResolutionClient = {
  mode: "SYSTEM_DEFAULT_ONLY" | "NORMAL_ONLY" | "CATEGORY_SELECTOR";
  showCategorySelector: boolean;
  defaultCategory: string;
  canSubmitAny: boolean;
  availableCategories: Array<{
    category: string;
    label: string;
    workflowName: string;
  }>;
};

type RequestFormProps = {
  mode: "create" | "edit" | "resubmit";
  initialValues: RequestFormInitialValues;
  maxVehicleCapacity: number;
  departmentName: string;
  organizationName: string;
  selectedDepartmentId?: string;
  departmentOptions?: Array<{ id: string; name: string }>;
  categoryResolution?: CategoryResolutionClient;
  lockedCategoryLabel?: string;
  changesReason?: string | null;
};

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none";

export default function RequestForm({
  mode,
  initialValues: init,
  maxVehicleCapacity,
  departmentName,
  organizationName,
  selectedDepartmentId,
  departmentOptions,
  categoryResolution,
  lockedCategoryLabel,
  changesReason,
}: RequestFormProps) {
  const router = useRouter();
  const actionFn =
    mode === "create"
      ? createTransportationRequest
      : mode === "resubmit"
        ? resubmitTransportationRequest
        : updateTransportationRequest;
  const [state, formAction, isPending] = useActionState<RequestActionState, FormData>(
    actionFn,
    {},
  );
  const [passengers, setPassengers] = useState(init.passengerCount || 1);
  const [priority, setPriority] = useState<PriorityOption>(init.priority || "STANDARD");
  const [requestedStart, setRequestedStart] = useState(init.requestedStart || "");
  const [requestedEnd, setRequestedEnd] = useState(init.requestedEnd || "");
  const [startDirty, setStartDirty] = useState(false);
  const [endDirty, setEndDirty] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const blockedByInitiatingRole =
    mode === "create" && categoryResolution !== undefined && !categoryResolution.canSubmitAny;

  const scheduleValidation = validateRequestSchedule({
    requestedStart,
    requestedEnd,
    priority,
    mode,
  });

  const startValidationActive =
    startDirty ||
    submitAttempted ||
    mode !== "create" ||
    Boolean(state.fieldErrors?.requestedStart);
  const endValidationActive =
    startDirty ||
    endDirty ||
    submitAttempted ||
    mode !== "create" ||
    Boolean(state.fieldErrors?.requestedEnd);

  const startErrorMsg = startValidationActive
    ? (scheduleValidation.errors.requestedStart ??
      (requestedStart === init.requestedStart ? state.fieldErrors?.requestedStart : undefined))
    : undefined;
  const endErrorMsg = endValidationActive
    ? (scheduleValidation.errors.requestedEnd ??
      (requestedEnd === init.requestedEnd ? state.fieldErrors?.requestedEnd : undefined))
    : undefined;

  useEffect(() => {
    if (!state.ok) return;
    if (mode === "create" && state.requestId) {
      router.push(`/department/requests/${state.requestId}?submitted=1`);
    } else if ((mode === "edit" || mode === "resubmit") && init.requestId) {
      router.replace(`/department/requests/${init.requestId}?updated=1`);
      router.refresh();
    }
  }, [state.ok, state.requestId, mode, init.requestId, router]);

  const err = (field: string) =>
    state.fieldErrors?.[field] ? (
      <p className="mt-1 text-xs font-medium text-rose-600">{state.fieldErrors[field]}</p>
    ) : null;

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        setSubmitAttempted(true);
        const check = validateRequestSchedule({
          requestedStart,
          requestedEnd,
          priority,
          mode,
        });
        if (!check.ok) {
          e.preventDefault();
        }
      }}
      className="space-y-5"
    >
      {init.requestId && <input type="hidden" name="requestId" value={init.requestId} />}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        <span>
          <strong className="text-slate-800">{organizationName}</strong> • {departmentName}
        </span>
        <span>Timezone: Africa/Addis_Ababa (UTC+3)</span>
      </div>

      {blockedByInitiatingRole && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
          <p className="font-bold">Role Not Authorized to Initiate Request</p>
          <p className="mt-1 text-xs text-rose-800">
            Your current role assignment in {departmentName} is not configured as an eligible initiating role for any active approval workflow. Contact your organization administrator.
          </p>
        </div>
      )}

      {mode === "create" && departmentOptions && departmentOptions.length > 1 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <label className="block text-xs font-semibold text-slate-700">
            Submitting Department *
          </label>
          <select
            name="departmentId"
            value={selectedDepartmentId ?? departmentOptions[0]?.id}
            onChange={(e) =>
              router.replace(`/department/requests/new?departmentId=${e.target.value}`)
            }
            className={inputCls}
          >
            {departmentOptions.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {mode === "create" && departmentOptions && departmentOptions.length <= 1 && selectedDepartmentId && (
        <input type="hidden" name="departmentId" value={selectedDepartmentId} />
      )}

      {mode === "create" && categoryResolution?.showCategorySelector && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs space-y-2">
          <label className="block text-xs font-bold text-indigo-950 uppercase tracking-wide">
            Request Category *
          </label>
          <select
            key={`${selectedDepartmentId ?? "default"}:${categoryResolution.availableCategories.map((c) => c.category).join(",")}`}
            name="category"
            defaultValue={categoryResolution.defaultCategory}
            className={inputCls}
          >
            {categoryResolution.availableCategories.map((cat) => (
              <option key={cat.category} value={cat.category}>
                {cat.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-indigo-800">
            Choose from the transportation workflow categories your active role is eligible to initiate in this department.
          </p>
        </div>
      )}

      {mode === "create" && categoryResolution && !categoryResolution.showCategorySelector && (
        <input type="hidden" name="category" value={categoryResolution.defaultCategory} />
      )}

      {mode !== "create" && lockedCategoryLabel && (
        <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-2.5 text-xs text-indigo-950">
          <span>
            Request Category: <strong>{lockedCategoryLabel}</strong>
          </span>
          <span className="text-indigo-700">Category is locked once submitted</span>
        </div>
      )}

      {state.error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <p className="font-semibold">{state.error}</p>
          {state.overlapWarning && (
            <label className="mt-2.5 flex items-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-900">
              <input type="checkbox" name="confirmOverlap" value="true" className="h-4 w-4" />
              Confirm overlapping schedule — submit this request anyway
            </label>
          )}
        </div>
      )}

      {state.ok && state.message && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          {state.message}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-base font-bold text-slate-900">1. Trip Purpose & Priority</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">Trip Purpose *</label>
            <input name="purpose" required maxLength={200} defaultValue={init.purpose} placeholder="e.g., Software Engineering Academic Field Visit" className={inputCls} />
            {err("purpose")}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Trip Type *</label>
            <select name="tripType" defaultValue={init.tripType} className={inputCls}>
              <option value="ROUND_TRIP">Round-Trip (Outbound & Return)</option>
              <option value="ONE_WAY">One-Way Drop-Off</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Priority *</label>
            <select
              name="priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityOption)}
              className={inputCls}
            >
              <option value="STANDARD">Standard (2+ hrs lead time)</option>
              <option value="URGENT">Urgent (15+ mins lead time)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">Detailed Trip Description *</label>
            <textarea name="description" required rows={3} maxLength={2000} defaultValue={init.description} placeholder="Describe the trip objective, key stops, and travelers..." className={inputCls} />
            {err("description")}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-base font-bold text-slate-900">2. Route, Schedule & Capacity</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Origin / Pickup Point *</label>
            <input name="origin" required maxLength={255} defaultValue={init.origin} placeholder="e.g., Main Campus Administration Gate" className={inputCls} />
            {err("origin")}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Destination *</label>
            <input name="destination" required maxLength={255} defaultValue={init.destination} placeholder="e.g., Hossana Industrial Park" className={inputCls} />
            {err("destination")}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Departure Date & Time (EAT) *</label>
            <input
              type="datetime-local"
              name="requestedStart"
              required
              value={requestedStart}
              onChange={(e) => {
                setRequestedStart(e.target.value);
                setStartDirty(true);
              }}
              aria-invalid={Boolean(startErrorMsg)}
              className={
                startErrorMsg
                  ? `${inputCls} border-rose-500 focus:border-rose-600`
                  : inputCls
              }
            />
            {startErrorMsg && (
              <p className="mt-1 text-xs font-medium text-rose-600">{startErrorMsg}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Return / End Time (EAT) *</label>
            <input
              type="datetime-local"
              name="requestedEnd"
              required
              value={requestedEnd}
              onChange={(e) => {
                setRequestedEnd(e.target.value);
                setEndDirty(true);
              }}
              aria-invalid={Boolean(endErrorMsg)}
              className={
                endErrorMsg
                  ? `${inputCls} border-rose-500 focus:border-rose-600`
                  : inputCls
              }
            />
            {endErrorMsg && (
              <p className="mt-1 text-xs font-medium text-rose-600">{endErrorMsg}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Passenger Count *</label>
            <input
              type="number"
              name="passengerCount"
              required
              min={1}
              max={200}
              value={passengers}
              onChange={(e) => setPassengers(Number(e.target.value) || 1)}
              className={inputCls}
            />
            {maxVehicleCapacity > 0 && passengers > maxVehicleCapacity && (
              <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                Exceeds largest single vehicle ({maxVehicleCapacity} seats) — will be flagged as Multi-Vehicle.
              </p>
            )}
            {err("passengerCount")}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Preferred Vehicle Type</label>
            <select name="vehiclePreference" defaultValue={init.vehiclePreference} className={inputCls}>
              <option value="ANY">Any Suitable Vehicle</option>
              <option value="SEDAN">Sedan / Automobile (1–4 pax)</option>
              <option value="SUV_4X4">4x4 / Field Cruiser</option>
              <option value="MINIBUS">Minibus / HiAce (5–15 pax)</option>
              <option value="BUS">Coaster / Bus (16+ pax)</option>
              <option value="PICKUP_CARGO">Pickup / Cargo Utility</option>
            </select>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-base font-bold text-slate-900">3. On-Site Contact, Cargo & Special Requirements</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">On-Site Pickup Contact Name</label>
            <input name="contactName" maxLength={120} defaultValue={init.contactName} placeholder="Person meeting driver" className={inputCls} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">On-Site Contact Phone</label>
            <input type="tel" name="contactPhone" maxLength={30} defaultValue={init.contactPhone} placeholder="+251 911 234 567" className={inputCls} />
            {err("contactPhone")}
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">Luggage / Equipment / Cargo</label>
            <input name="cargoDetails" maxLength={300} defaultValue={init.cargoDetails} placeholder="e.g., Lab equipment boxes (~40 kg) or hand luggage only" className={inputCls} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Special Requirements {priority === "URGENT" && <span className="text-rose-600">* (Urgent justification)</span>}
            </label>
            <textarea name="extraRequirements" rows={2} maxLength={1000} defaultValue={init.extraRequirements} placeholder="Accessibility needs, terrain notes, or urgency reason..." className={inputCls} />
            {err("extraRequirements")}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Additional Notes</label>
            <textarea name="notes" rows={2} maxLength={1000} defaultValue={init.notes} placeholder="Optional intermediate stops or coordination instructions..." className={inputCls} />
            {err("notes")}
          </div>
        </div>
      </div>

      {mode === "resubmit" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-6 shadow-xs space-y-3">
          <h2 className="text-base font-bold text-amber-900">
            Resubmission Notes for Approver
          </h2>
          {changesReason && (
            <div className="rounded-xl bg-white p-3 border border-amber-200 text-xs text-amber-900">
              <span className="font-bold">Approver Feedback:</span> {changesReason}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Response / Explanation of Changes (Optional)
            </label>
            <textarea
              name="comment"
              rows={2}
              maxLength={500}
              placeholder="e.g. Adjusted passenger count to 12 and attached updated itinerary..."
              className={inputCls}
            />
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending || blockedByInitiatingRole}
          className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
        >
          {isPending
            ? mode === "create"
              ? "Submitting..."
              : mode === "resubmit"
                ? "Resubmitting..."
                : "Saving..."
            : mode === "create"
              ? "Submit Transportation Request"
              : mode === "resubmit"
                ? "Resubmit Request for Approval"
                : "Save Request Changes"}
        </button>
      </div>
    </form>
  );
}

export function CancelRequestCard({
  requestId,
  currentStatus,
  hasScheduledTrip,
}: {
  requestId: string;
  currentStatus: "PENDING" | "CHANGES_REQUESTED" | "APPROVED" | "UNFULFILLABLE";
  hasScheduledTrip: boolean;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState<RequestActionState, FormData>(
    cancelTransportationRequest,
    {},
  );

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  return (
    <section className="rounded-2xl border border-rose-200 bg-rose-50/40 p-6">
      <h2 className="text-base font-bold text-rose-900">Cancel Transportation Request</h2>
      <p className="mt-1 text-xs text-rose-800">
        {currentStatus === "APPROVED" && hasScheduledTrip
          ? "Cancelling this approved request will automatically cancel its scheduled trip, release the assigned vehicle back to the fleet, and alert the Transport Manager."
          : "State a clear cancellation reason below if this trip is no longer needed."}
      </p>

      {state.error && (
        <p role="alert" className="mt-3 rounded-xl border border-rose-300 bg-white p-3 text-xs font-semibold text-rose-700">
          {state.error}
        </p>
      )}

      <form action={formAction} className="mt-4 space-y-3">
        <input type="hidden" name="requestId" value={requestId} />
        <textarea
          name="cancellationReason"
          required
          rows={2}
          minLength={5}
          maxLength={500}
          placeholder="Enter reason for cancelling this request (min 5 chars)..."
          className="w-full rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-rose-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
        >
          {isPending ? "Cancelling..." : "Confirm Request Cancellation"}
        </button>
      </form>
    </section>
  );
}

export function SoftDeleteButton({
  requestId,
  redirectAfter = false,
  compact = false,
}: {
  requestId: string;
  redirectAfter?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState<RequestActionState, FormData>(
    softDeleteTransportationRequest,
    {},
  );

  useEffect(() => {
    if (!state.ok) return;
    if (redirectAfter) {
      router.push("/department/requests/archive?archived=1");
    } else {
      router.refresh();
    }
  }, [state.ok, redirectAfter, router]);

  return (
    <form action={formAction} className="inline-flex flex-col items-end">
      <input type="hidden" name="requestId" value={requestId} />
      <button
        type="submit"
        disabled={isPending}
        title="Move request to Archive"
        className={
          compact
            ? "text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50"
            : "rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
        }
      >
        {isPending ? "Moving..." : compact ? "Archive" : "Move to Archive"}
      </button>
      {state.error && (
        <span className="mt-1 text-[11px] font-medium text-rose-600">{state.error}</span>
      )}
    </form>
  );
}

export function RestoreRequestButton({
  requestId,
  compact = false,
}: {
  requestId: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState<RequestActionState, FormData>(
    restoreTransportationRequest,
    {},
  );

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  return (
    <form action={formAction} className="inline-flex flex-col items-end">
      <input type="hidden" name="requestId" value={requestId} />
      <button
        type="submit"
        disabled={isPending}
        className={
          compact
            ? "rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            : "rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        }
      >
        {isPending ? "Restoring..." : "Restore Request"}
      </button>
      {state.error && (
        <span className="mt-1 text-[11px] font-medium text-rose-600">{state.error}</span>
      )}
    </form>
  );
}

export function PermanentDeleteButton({
  requestId,
  requestLabel,
  eligible = true,
  blockedReason = null,
  redirectAfter = false,
  compact = false,
}: {
  requestId: string;
  requestLabel?: string;
  eligible?: boolean;
  blockedReason?: string | null;
  redirectAfter?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [state, formAction, isPending] = useActionState<RequestActionState, FormData>(
    permanentlyDeleteTransportationRequest,
    {},
  );

  useEffect(() => {
    if (!state.ok || !state.deletedPermanently) return;
    if (redirectAfter) {
      router.push("/department/requests/archive");
    } else {
      router.refresh();
    }
  }, [state.ok, state.deletedPermanently, redirectAfter, router]);

  if (!eligible) {
    const reasonText =
      blockedReason ||
      "Retained for audit history because an approver has already acted on this request.";
    return (
      <div className="inline-flex flex-col items-end gap-1 text-right">
        <button
          type="button"
          disabled
          aria-disabled="true"
          title={reasonText}
          className={
            compact
              ? "rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-400 cursor-not-allowed"
              : "rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-400 cursor-not-allowed"
          }
        >
          Permanently Delete
        </button>
        <span className="max-w-xs text-[11px] font-medium text-amber-800">
          {reasonText}
        </span>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={() => {
          setAcknowledged(false);
          setConfirmOpen(true);
        }}
        className={
          compact
            ? "rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            : "rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
        }
      >
        Permanently Delete
      </button>

      {confirmOpen && !state.deletedPermanently && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`perm-del-title-${requestId}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 text-left"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div>
              <h3
                id={`perm-del-title-${requestId}`}
                className="text-base font-bold text-slate-900"
              >
                Permanently Delete Transportation Request?
              </h3>
              <p className="mt-1.5 text-xs text-slate-600">
                {requestLabel
                  ? `Request "${requestLabel}" has no recorded approver actions and will be permanently erased.`
                  : "This archived request has no recorded approver actions and will be permanently erased."}{" "}
                This action is <strong>irreversible</strong> and cannot be undone.
              </p>
            </div>

            {state.error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800"
              >
                {state.error}
              </div>
            )}

            <form action={formAction} className="space-y-4">
              <input type="hidden" name="requestId" value={requestId} />
              <label className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs font-medium text-rose-950">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  I understand this request will be permanently removed and cannot be restored later.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!acknowledged || isPending}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPending ? "Deleting..." : "Confirm Permanent Delete"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function EmptyRecycleBinButton({ count: _count }: { count?: number }) {
  // Policy Issue #49: Emptying the recycle bin is disabled pending organization data retention policy approval.
  // The UI does not render any enabled button, menu item, or confirmation dialog for irreversible deletion.
  return null;
}
