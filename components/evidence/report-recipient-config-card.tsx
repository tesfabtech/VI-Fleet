"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { configureReportRecipientRoleAction } from "@/lib/evidence/report-distribution-recovery-actions";

export interface ReportRecipientRoleOption {
  id: string;
  name: string;
  roleType: string;
}

interface ReportRecipientConfigCardProps {
  roles: ReportRecipientRoleOption[];
  currentRoleId: string | null;
  currentRoleName: string | null;
  currentIsActive: boolean;
  currentEligibleCount: number;
}

export default function ReportRecipientConfigCard({
  roles,
  currentRoleId,
  currentRoleName,
  currentIsActive,
  currentEligibleCount,
}: ReportRecipientConfigCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [roleId, setRoleId] = useState(currentRoleId ?? "");
  const [isActive, setIsActive] = useState(currentIsActive);
  const [eligibleCount, setEligibleCount] = useState(currentEligibleCount);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!roleId) {
      setFeedback({
        kind: "error",
        message: "Select an active organization role for verification report recipients.",
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await configureReportRecipientRoleAction({
        roleId,
        isActive,
      });

      if (!res.ok) {
        setFeedback({ kind: "error", message: res.error });
        return;
      }

      setEligibleCount(res.data.eligibleRecipientCount);
      setIsActive(res.data.isActive);
      setFeedback({
        kind: "success",
        message: res.data.isActive
          ? `Configuration saved. ${res.data.eligibleRecipientCount} active organization-wide recipient(s) currently qualify.`
          : "Report recipient configuration deactivated. Existing distribution records were not altered.",
      });
      router.refresh();
    });
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Verification Report Recipients
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Configure the <span className="font-mono font-semibold">REPORT_RECIPIENT</span> role for immutable Fuel &amp; Maintenance verification reports.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            currentRoleId && currentIsActive
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-800"
          }`}
        >
          {currentRoleId && currentIsActive ? "Active" : "Not configured"}
        </span>
      </div>

      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
        <div>
          <span className="font-semibold">Current role:</span>{" "}
          {currentRoleName ?? "None configured"}
        </div>
        <div>
          <span className="font-semibold">Eligible active org-wide recipients:</span>{" "}
          {eligibleCount}
        </div>
      </div>

      <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-600">
        <li>Only active users with active membership in this organization qualify.</li>
        <li>Assignments must be organization-wide; department-specific assignments do not qualify.</li>
        <li>Multiple active users assigned to the selected role all receive reports.</li>
        <li>Changing this setting does not rewrite existing distribution obligations.</li>
      </ul>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label
            htmlFor="report-recipient-role"
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Recipient Role
          </label>
          <select
            id="report-recipient-role"
            name="roleId"
            value={roleId}
            onChange={(e) => setRoleId(e.target.value)}
            disabled={isPending || roles.length === 0}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
          >
            <option value="">Select an active role...</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.roleType === "BUILT_IN" ? "Built-in" : "Custom"})
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            disabled={isPending}
            className="h-4 w-4 rounded border-slate-300"
          />
          Active for newly verified reports
        </label>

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
          </div>
        )}

        <button
          type="submit"
          disabled={isPending || roles.length === 0}
          className="inline-flex w-full items-center justify-center rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Saving..." : "Save Recipient Configuration"}
        </button>
      </form>
    </section>
  );
}
