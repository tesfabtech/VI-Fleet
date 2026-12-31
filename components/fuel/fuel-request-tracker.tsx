/**
 * FuelRequestTracker
 *
 * Pure presentational component – no data fetching.
 * Renders the three-stage horizontal (desktop) + vertical (mobile) progress
 * tracker for a fuel request.
 *
 * Stage mapping:
 *   PENDING              → 1 completed stage  (Request Submitted only)
 *   APPROVED             → 2 completed stages (Request Submitted + Approved)
 *   PURCHASED / FULFILLED → 3 completed stages (all three)
 *   REJECTED / CANCELLED → 1 completed stage  (Request Submitted only)
 *
 * Visual rules (per spec):
 *   • Completed circles  – solid green (emerald-500) with white SVG checkmark
 *   • Completed labels   – green (emerald-700)
 *   • Completed lines    – green (emerald-500)
 *   • Incomplete circles – white with grey border (slate-300)
 *   • Incomplete labels  – grey (slate-400)
 *   • Incomplete lines   – grey (slate-200)
 *   • No blue active-stage highlighting
 *   • REJECTED → red banner with reason + timestamp shown below the tracker
 */

import type { FuelRequestStatus } from "@prisma/client";

interface FuelRequestTrackerProps {
  status: FuelRequestStatus;
  createdAt: Date;
  approvedAt: Date | null;
  purchaseActionAt: Date | null;
  rejectionReason?: string | null;
  rejectedAt?: Date | null;  // approvedAt doubles as the decision timestamp for rejections
}

const STAGES = ["Request Submitted", "Approved", "Purchased"] as const;

function completedStageCount(status: FuelRequestStatus): number {
  if (status === "PURCHASED" || status === "FULFILLED") return 3;
  if (status === "APPROVED") return 2;
  // PENDING, REJECTED, CANCELLED → submitted only
  return 1;
}

function formatDatetime(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function FuelRequestTracker({
  status,
  createdAt,
  approvedAt,
  purchaseActionAt,
  rejectionReason,
  rejectedAt,
}: FuelRequestTrackerProps) {
  const completedCount = completedStageCount(status);
  const isRejected = status === "REJECTED";
  const isChangesRequested = status === "CHANGES_REQUESTED";
  const isCancelled = status === "CANCELLED";

  // Dates per stage
  const stageDates: Array<string | null> = [
    formatDatetime(createdAt),
    formatDatetime(approvedAt),
    formatDatetime(purchaseActionAt),
  ];

  // completedGaps: how many of the two connecting lines are green
  // 3 stages → 2 gaps, indexed 0 and 1
  const completedGaps = Math.min(Math.max(completedCount - 1, 0), 2);
  const progressPercent = (completedGaps / 2) * 100;

  // Desktop: the grey rail and green fill both span between the circle centres of
  // the first and last column. With a 3-column grid each column is 33.333% wide,
  // so circle centres sit at 16.667%, 50%, and 83.333%.
  // The rail therefore runs from 16.667% to 83.333% (i.e. right-[16.667%]).
  // The green fill starts at 16.667% and its width covers (progressPercent/100)
  // of the rail's total length (66.666% of the container).
  const RAIL_LEFT = "16.667%";
  const RAIL_LENGTH_PCT = 100 - 2 * 16.667; // 66.666%

  return (
    <div>
      {/* ── Desktop tracker ────────────────────────────────────────────────── */}
      <div className="hidden sm:block">
        <div className="relative">
          {/* Grey background rail */}
          <div
            className="absolute top-[18px] h-1 -translate-y-1/2 bg-slate-200"
            style={{ left: RAIL_LEFT, right: RAIL_LEFT }}
          />
          {/* Green progress fill */}
          <div
            className="absolute top-[18px] h-1 -translate-y-1/2 bg-emerald-500 transition-[width] duration-500"
            style={{
              left: RAIL_LEFT,
              width: `${(progressPercent / 100) * RAIL_LENGTH_PCT}%`,
            }}
          />

          <div className="grid grid-cols-3">
            {STAGES.map((label, idx) => {
              const done = idx < completedCount;
              const date = stageDates[idx];
              return (
                <div key={label} className="flex min-w-0 flex-col items-center">
                  {/* Circle */}
                  <div
                    className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                      done
                        ? "border-emerald-500 bg-emerald-500"
                        : "border-slate-300 bg-white"
                    }`}
                  >
                    {done ? (
                      <svg
                        className="h-4 w-4 text-white"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M3 8l3.5 3.5L13 5"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      <span className="text-xs font-bold text-slate-400">
                        {idx + 1}
                      </span>
                    )}
                  </div>

                  {/* Label */}
                  <span
                    className={`mt-2 w-full px-1 text-center text-[11px] font-bold leading-tight ${
                      done ? "text-emerald-700" : "text-slate-400"
                    }`}
                  >
                    {label}
                  </span>

                  {/* Timestamp */}
                  {date && (
                    <span className="mt-1 w-full px-1 text-center text-[10px] leading-tight text-slate-400">
                      {date}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Mobile vertical stepper ────────────────────────────────────────── */}
      <div className="sm:hidden">
        <div className="relative">
          {/* Grey background rail */}
          <div className="absolute bottom-4 left-[17px] top-4 w-0.5 bg-slate-200" />
          {/* Green fill */}
          <div
            className="absolute left-[17px] top-4 w-0.5 bg-emerald-500 transition-[height] duration-500"
            style={{ height: `${progressPercent}%` }}
          />
          <div className="space-y-6">
            {STAGES.map((label, idx) => {
              const done = idx < completedCount;
              const date = stageDates[idx];
              return (
                <div key={label} className="relative flex min-h-9 items-center gap-3">
                  <div
                    className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                      done
                        ? "border-emerald-500 bg-emerald-500"
                        : "border-slate-300 bg-white"
                    }`}
                  >
                    {done ? (
                      <svg
                        className="h-4 w-4 text-white"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M3 8l3.5 3.5L13 5"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      <span className="text-xs font-bold text-slate-400">
                        {idx + 1}
                      </span>
                    )}
                  </div>
                  <div>
                    <p
                      className={`text-xs font-bold ${
                        done ? "text-emerald-700" : "text-slate-400"
                      }`}
                    >
                      {label}
                    </p>
                    {date && (
                      <p className="text-[10px] text-slate-400">{date}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Rejected banner ────────────────────────────────────────────────── */}
      {isRejected && (
        <div className="mt-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <svg
            className="mt-0.5 h-4 w-4 shrink-0 text-red-500"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M8 5v3.5M8 11h.01"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <div>
            <p className="font-semibold">Request Rejected</p>
            {rejectionReason && (
              <p className="mt-0.5">{rejectionReason}</p>
            )}
            {(rejectedAt ?? approvedAt) && (
              <p className="mt-1 text-[11px] text-red-500">
                {formatDatetime(rejectedAt ?? approvedAt)}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── Changes requested banner ──────────────────────────────────────── */}
      {isChangesRequested && (
        <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <p className="font-semibold">Changes Requested</p>
          <p className="mt-0.5 text-xs text-amber-700">
            An approver requested updates before approval can continue. Edit and resubmit this request to start a new review cycle.
          </p>
        </div>
      )}

      {/* ── Cancelled banner ───────────────────────────────────────────────── */}
      {isCancelled && (
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          <p className="font-semibold">Request Cancelled</p>
        </div>
      )}
    </div>
  );
}
