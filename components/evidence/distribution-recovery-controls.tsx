"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  enqueueMissingReportDistributionsAction,
  retryFailedReportDistributionAction,
} from "@/lib/evidence/report-distribution-recovery-actions";

interface RetryDistributionControlProps {
  distributionId: string;
  status: string;
  isOrganizationAdministrator: boolean;
}

export function RetryDistributionControl({
  distributionId,
  status,
  isOrganizationAdministrator,
}: RetryDistributionControlProps) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    code?: string;
    message: string;
  } | null>(null);

  if (!isOrganizationAdministrator || status !== "FAILED_PERMANENT") {
    return null;
  }

  function handleConfirmRetry() {
    setFeedback(null);
    startTransition(async () => {
      const res = await retryFailedReportDistributionAction({ distributionId });
      if (!res.ok) {
        setFeedback({ kind: "error", code: res.code, message: res.error });
        setConfirming(false);
        return;
      }
      setConfirming(false);
      setFeedback({
        kind: "success",
        message: `Retry queued (attempt limit increased to ${res.data.maxAttempts}; existing attempts preserved). Delivery has not completed yet.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="mt-2 space-y-1.5 print:hidden">
      {!confirming ? (
        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setConfirming(true);
          }}
          className="inline-flex items-center rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
        >
          Retry Delivery
        </button>
      ) : (
        <div className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 space-y-1.5">
          <p>
            Grant <strong>one additional delivery attempt</strong>? Existing attempt history is preserved and delivery is queued for the background worker.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isPending}
              onClick={handleConfirmRetry}
              className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isPending ? "Queueing..." : "Confirm Retry"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setConfirming(false)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`rounded border px-2 py-1.5 text-[11px] ${
            feedback.kind === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.message}
          {feedback.code === "RECIPIENT_INACTIVE" && (
            <div className="mt-1">
              <Link
                href="/organization/settings"
                className="font-semibold underline hover:text-red-950"
              >
                Open Organization Settings
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface EnqueueMissingRecipientsControlProps {
  reportId: string;
  distributionCount: number;
  missingRecipients: boolean;
  isOrganizationAdministrator: boolean;
}

export function EnqueueMissingRecipientsControl({
  reportId,
  distributionCount,
  missingRecipients,
  isOrganizationAdministrator,
}: EnqueueMissingRecipientsControlProps) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    code?: string;
    message: string;
  } | null>(null);

  if (!isOrganizationAdministrator || distributionCount > 0 || !missingRecipients) {
    return null;
  }

  function handleConfirmEnqueue() {
    setFeedback(null);
    startTransition(async () => {
      const res = await enqueueMissingReportDistributionsAction({ reportId });
      if (!res.ok) {
        setFeedback({ kind: "error", code: res.code, message: res.error });
        setConfirming(false);
        return;
      }
      setConfirming(false);
      setFeedback({
        kind: "success",
        message: `Queued ${res.data.enqueuedCount} distribution obligation(s). Delivery and request closure occur after the background worker succeeds.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="mt-3 space-y-2 print:hidden">
      {!confirming ? (
        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setConfirming(true);
          }}
          className="inline-flex items-center rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Enqueue Distributions
        </button>
      ) : (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
          <p>
            Resolve current active organization-wide <span className="font-mono font-semibold">REPORT_RECIPIENT</span> assignments and create distribution obligations for this report? Delivery and closure do not occur immediately.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={handleConfirmEnqueue}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isPending ? "Enqueueing..." : "Confirm Enqueue"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setConfirming(false)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`rounded-md border px-3 py-2 text-xs ${
            feedback.kind === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.message}
          {feedback.code === "NO_ELIGIBLE_RECIPIENTS" && (
            <div className="mt-1">
              <Link
                href="/organization/settings"
                className="font-semibold underline hover:text-red-950"
              >
                Configure REPORT_RECIPIENT in Organization Settings
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
