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
        className="inline-flex h-[38px] items-center justify-center rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-400 shadow-md transition-all duration-200 cursor-pointer hover:bg-red-100 dark:hover:bg-red-900/30 hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
      >
        {isPending ? "Cancelling..." : "Cancel period"}
      </button>
      {state.error && (
        <span className="text-[11px] font-medium text-red-700 dark:text-red-400">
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
    <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30 space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Leave & Unavailability Schedule
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Date-range leave, suspensions, and off-duty periods in Africa/Addis_Ababa (EAT). Drivers cannot be scheduled during active unavailability windows.
          </p>
        </div>
        {activeCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/30 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Currently Unavailable ({activeCount})
          </span>
        )}
      </div>

      {canUpdate && (
        <form
          ref={formRef}
          action={formAction}
          className="rounded-lg bg-[#c7dcdd]/30 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-700 p-5 space-y-4 shadow-md dark:shadow-lg dark:shadow-black/20"
        >
          <input type="hidden" name="driverId" value={driverId} />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Add Leave / Unavailability Period
          </h3>

          {state.error && (
            <p
              role="alert"
              className="rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 p-3 text-sm font-semibold text-red-800 dark:text-red-300"
            >
              {state.error}
            </p>
          )}
          {state.ok && state.message && (
            <p
              role="status"
              className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 p-3 text-sm font-semibold text-emerald-800 dark:text-emerald-300"
            >
              {state.message}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                Type *
              </label>
              <div className="relative">
                <select
                  name="type"
                  defaultValue="LEAVE"
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 pr-10 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all cursor-pointer appearance-none"
                >
                  <option value="LEAVE">Leave</option>
                  <option value="SUSPENSION">Suspension</option>
                  <option value="OTHER">Other</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg className="h-5 w-5 text-slate-900 dark:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                Start (EAT) *
              </label>
              <input
                type="datetime-local"
                name="startAt"
                required
                defaultValue={defaultStartLocal}
                className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                End (EAT) *
              </label>
              <input
                type="datetime-local"
                name="endAt"
                required
                defaultValue={defaultEndLocal}
                className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                Reason *
              </label>
              <input
                type="text"
                name="reason"
                required
                minLength={3}
                maxLength={500}
                placeholder="e.g., Annual leave, medical leave, temporary suspension..."
                className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:brightness-110 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/30 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:brightness-100"
            >
              {isPending ? "Saving..." : "Record Unavailability"}
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/50 dark:bg-slate-800/30 p-6 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No leave or unavailability records on file for this driver.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-700 rounded-xl border border-slate-200/60 dark:border-slate-700/60 overflow-hidden shadow-md dark:shadow-lg dark:shadow-black/20">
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
                  isCancelled ? "bg-slate-100/70 dark:bg-slate-800/40 opacity-75" : "bg-white dark:bg-slate-900/40"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TYPE_BADGE[item.type]}`}
                    >
                      {item.type}
                    </span>
                    {isCancelled ? (
                      <span className="rounded-full bg-slate-200 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                        Cancelled
                      </span>
                    ) : isCurrent ? (
                      <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                        Active Now
                      </span>
                    ) : isPast ? (
                      <span className="rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                        Completed
                      </span>
                    ) : (
                      <span className="rounded-full bg-blue-50 dark:bg-blue-900/40 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-400">
                        Upcoming
                      </span>
                    )}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatAddisDateTime(item.startAt)} →{" "}
                      {formatAddisDateTime(item.endAt)}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{item.reason}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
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
    </section>
  );
}
