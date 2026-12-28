"use client";

import { useActionState, useState } from "react";
import { processFinalResponsibilityDecisionAction } from "../actions";

interface FinalResponsibilityFormProps {
  instanceId: string;
  roleName: string;
  entityType: string;
}

export default function FinalResponsibilityForm({
  instanceId,
  roleName,
  entityType,
}: FinalResponsibilityFormProps) {
  const [activeAction, setActiveAction] = useState<"NONE" | "APPROVE" | "REJECT">(
    "NONE",
  );
  const [comment, setComment] = useState("");

  const [state, submitDecision, isPending] = useActionState(
    processFinalResponsibilityDecisionAction,
    {},
  );

  const isFuel = entityType === "FUEL_REQUEST";
  const fulfillmentNote = isFuel
    ? "Approving authorizes fuel purchase only. Purchase, receipt evidence, verification, and fulfillment remain separate steps."
    : "Approving authorizes the maintenance request only. Scheduling, execution, completion reporting, cost reporting, and verification remain separate steps.";

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-6 shadow-sm">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-indigo-100 pb-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
            Final Responsibility Decision Required
          </span>
          <h3 className="text-lg font-bold text-slate-900">
            Final Responsible Role: {roleName}
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            All intermediate approval stages have completed. {fulfillmentNote}
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-indigo-800 border border-indigo-200 shadow-xs">
          Approve or Reject Only
        </span>
      </div>

      {state?.message && (
        <div className="mt-4 rounded-lg bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">
          <p className="font-semibold">{state.message}</p>
        </div>
      )}

      {state?.error && (
        <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800">
          <p className="font-semibold">{state.error}</p>
        </div>
      )}

      {!state?.message && (
        <div className="mt-5 space-y-4">
          {activeAction === "NONE" && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveAction("APPROVE")}
                disabled={isPending}
                className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 transition"
              >
                Final Approve Request
              </button>

              <button
                type="button"
                onClick={() => setActiveAction("REJECT")}
                disabled={isPending}
                className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2 transition"
              >
                Reject Request
              </button>
            </div>
          )}

          {activeAction === "APPROVE" && (
            <form
              action={submitDecision}
              className="space-y-4 rounded-lg bg-white p-4 border border-emerald-200"
            >
              <input type="hidden" name="instanceId" value={instanceId} />
              <input type="hidden" name="decisionType" value="APPROVE" />
              <div>
                <label
                  htmlFor="final-approve-comment"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Approval Notes (Optional)
                </label>
                <textarea
                  id="final-approve-comment"
                  name="comment"
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Optional final approval notes..."
                  className="w-full rounded-md border border-slate-300 p-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-emerald-500"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                >
                  {isPending ? "Submitting..." : "Confirm Final Approval"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAction("NONE");
                    setComment("");
                  }}
                  disabled={isPending}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {activeAction === "REJECT" && (
            <form
              action={submitDecision}
              className="space-y-4 rounded-lg bg-white p-4 border border-rose-200"
            >
              <input type="hidden" name="instanceId" value={instanceId} />
              <input type="hidden" name="decisionType" value="REJECT" />
              <div>
                <label
                  htmlFor="final-reject-comment"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Rejection Reason <span className="text-rose-500">*</span>
                </label>
                <p className="text-xs text-slate-500 mb-2">
                  Provide an official reason for rejection. This will terminate the approval workflow.
                </p>
                <textarea
                  id="final-reject-comment"
                  name="comment"
                  rows={3}
                  required
                  minLength={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Enter reason for rejecting this request..."
                  className="w-full rounded-md border border-slate-300 p-2.5 text-sm text-slate-900 focus:border-rose-500 focus:ring-rose-500"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={isPending || comment.trim().length < 3}
                  className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:opacity-50"
                >
                  {isPending ? "Rejecting..." : "Confirm Rejection"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAction("NONE");
                    setComment("");
                  }}
                  disabled={isPending}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
