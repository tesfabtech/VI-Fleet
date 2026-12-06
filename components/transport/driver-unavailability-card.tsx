"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  cancelDriverUnavailability,
  createDriverUnavailability,
  type DriverUnavailabilityActionState,
} from "@/app/transport/drivers/management-actions";
import { formatAddisDateTime } from "@/lib/date-format";

export type DriverUnavailabilityItem = {
  id: string;
  type: "LEAVE" | "SUSPENSION" | "OTHER";
  startAt: string;
  endAt: string;
  reason: string;
  createdAt: string;
  deletedAt: string | null;
  createdByName: string | null;
};

const TYPE_BADGE: Record<DriverUnavailabilityItem["type"], string> = {
  LEAVE: "bg-blue-100 text-blue-800 border-blue-200",
  SUSPENSION: "bg-rose-100 text-rose-800 border-rose-200",
  OTHER: "bg-amber-100 text-amber-800 border-amber-200",
};

function CancelUnavailabilityButton({
  driverId,
  unavailabilityId,
}: {
  driverId: string;
  unavailabilityId: string;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState<
    DriverUnavailabilityActionState,
    FormData
  >(cancelDriverUnavailability, {});

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="driverId" value={driverId} />
      <input type="hidden" name="unavailabilityId" value={unavailabilityId} />
      <button
        type="submit"
        disabled={isPending}
        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
      >
        {isPending ? "Cancelling..." : "Cancel period"}
      </button>
      {state.error && (
        <span className="text-[11px] font-medium text-rose-700">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function DriverUnavailabilityCard({
  driverId,
  canUpdate,
  items,
  defaultStartLocal,
  defaultEndLocal,
  referenceNowMs,
}: {
  driverId: string;
  canUpdate: boolean;
  items: DriverUnavailabilityItem[];
  defaultStartLocal: string;
  defaultEndLocal: string;
  referenceNowMs: number;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, isPending] = useActionState<
    DriverUnavailabilityActionState,
    FormData
  >(createDriverUnavailability, {});

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state.ok, router]);

  const nowMs = referenceNowMs;
  const activeCount = items.filter(
    (item) =>
      !item.deletedAt &&
      new Date(item.startAt).getTime() <= nowMs &&
      new Date(item.endAt).getTime() >= nowMs,
  ).length;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">
            Leave & Unavailability Schedule
          </h2>
          <p className="mt-1 text-xs text-gray-500">
            Date-range leave, suspensions, and off-duty periods in Africa/Addis_Ababa (EAT). Drivers cannot be scheduled during active unavailability windows.
          </p>
        </div>
        {activeCount > 0 && (
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            Currently Unavailable ({activeCount})
          </span>
        )}
      </div>

      {canUpdate && (
        <form
          ref={formRef}
          action={formAction}
          className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3"
        >
          <input type="hidden" name="driverId" value={driverId} />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-600">
            Add Leave / Unavailability Period
          </h3>

          {state.error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800"
            >
              {state.error}
            </p>
          )}
          {state.ok && state.message && (
            <p
              role="status"
              className="rounded-lg border border-green-200 bg-green-50 p-3 text-xs font-semibold text-green-800"
            >
              {state.message}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-gray-700">
                Type *
              </label>
              <select
                name="type"
                defaultValue="LEAVE"
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              >
                <option value="LEAVE">Leave</option>
                <option value="SUSPENSION">Suspension</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700">
                Start (EAT) *
              </label>
              <input
                type="datetime-local"
                name="startAt"
                required
                defaultValue={defaultStartLocal}
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700">
                End (EAT) *
              </label>
              <input
                type="datetime-local"
                name="endAt"
                required
                defaultValue={defaultEndLocal}
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-medium text-gray-700">
                Reason *
              </label>
              <input
                type="text"
                name="reason"
                required
                minLength={3}
                maxLength={500}
                placeholder="e.g., Annual leave, medical leave, temporary suspension..."
                className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              />
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:opacity-50"
            >
              {isPending ? "Saving..." : "Record Unavailability"}
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 p-5 text-center text-xs text-gray-500">
          No leave or unavailability records on file for this driver.
        </p>
      ) : (
        <div className="divide-y divide-gray-100 rounded-xl border border-gray-200">
          {items.map((item) => {
            const startMs = new Date(item.startAt).getTime();
            const endMs = new Date(item.endAt).getTime();
            const isCancelled = Boolean(item.deletedAt);
            const isCurrent = !isCancelled && startMs <= nowMs && endMs >= nowMs;
            const isPast = !isCancelled && endMs < nowMs;

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-3 p-4 text-xs sm:flex-row sm:items-center ${
                  isCancelled ? "bg-gray-50/70 opacity-75" : "bg-white"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TYPE_BADGE[item.type]}`}
                    >
                      {item.type}
                    </span>
                    {isCancelled ? (
                      <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-semibold text-gray-700">
                        Cancelled
                      </span>
                    ) : isCurrent ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Active Now
                      </span>
                    ) : isPast ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        Completed
                      </span>
                    ) : (
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                        Upcoming
                      </span>
                    )}
                    <span className="font-semibold text-gray-900">
                      {formatAddisDateTime(item.startAt)} →{" "}
                      {formatAddisDateTime(item.endAt)}
                    </span>
                  </div>
                  <p className="text-gray-700">{item.reason}</p>
                  <p className="text-[11px] text-gray-400">
                    Recorded {formatAddisDateTime(item.createdAt)}
                    {item.createdByName ? ` by ${item.createdByName}` : ""}
                    {item.deletedAt
                      ? ` • Cancelled ${formatAddisDateTime(item.deletedAt)}`
                      : ""}
                  </p>
                </div>

                {canUpdate && !isCancelled && !isPast && (
                  <CancelUnavailabilityButton
                    driverId={driverId}
                    unavailabilityId={item.id}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
