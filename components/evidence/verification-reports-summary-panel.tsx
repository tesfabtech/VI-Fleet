import Link from "next/link";
import type { VerificationReportLinkSummary } from "@/lib/evidence/verification-report-queries";

interface VerificationReportsSummaryPanelProps {
  lifecycleStage: string | null;
  requestStatus: string | null;
  executionStatus?: string | null;
  reports: VerificationReportLinkSummary[];
}

function lifecycleBadgeClass(stage: string | null): string {
  switch (stage) {
    case "CLOSED":
      return "border-emerald-200 bg-emerald-100 text-emerald-800";
    case "REPORTING_PENDING":
      return "border-amber-200 bg-amber-100 text-amber-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function readinessBadgeClass(status: string): string {
  switch (status) {
    case "DELIVERED":
      return "border-emerald-200 bg-emerald-100 text-emerald-800";
    case "FAILED_PERMANENT":
    case "MISSING_RECIPIENTS":
      return "border-red-200 bg-red-100 text-red-800";
    case "FAILED_RETRYABLE":
      return "border-amber-200 bg-amber-100 text-amber-800";
    case "PROCESSING":
      return "border-blue-200 bg-blue-100 text-blue-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/**
 * Read-only summary panel cross-linking existing Fuel and Maintenance pages to
 * all authoritative immutable Verification Reports, lifecycle closure stage,
 * and aggregate in-app distribution readiness.
 */
export default function VerificationReportsSummaryPanel({
  lifecycleStage,
  requestStatus,
  executionStatus,
  reports,
}: VerificationReportsSummaryPanelProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Expenditure Closure &amp; Verification Reports
          </h2>
          <p className="text-xs text-slate-500">
            Lifecycle closure, verification report records, and required distribution delivery are tracked separately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${lifecycleBadgeClass(lifecycleStage)}`}
          >
            Lifecycle: {lifecycleStage ?? "LEGACY"}
          </span>
          {requestStatus && (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              Status: {requestStatus}
            </span>
          )}
          {executionStatus && (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              Execution: {executionStatus}
            </span>
          )}
        </div>
      </div>

      {reports.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          No immutable verification report has been generated yet.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {reports.map((report) => (
            <li
              key={report.id}
              className="flex flex-col gap-2 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-slate-900">
                    {report.reportNumber}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${readinessBadgeClass(report.readiness.status)}`}
                  >
                    Distribution: {report.readiness.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Generated {formatDate(report.generatedAt)} ·{" "}
                  {report.readiness.missingRecipients
                    ? "No active recipients configured"
                    : `${report.readiness.requiredDelivered}/${report.readiness.requiredTotal} required delivered`}
                  {report.readiness.failedRetryableCount > 0
                    ? ` · ${report.readiness.failedRetryableCount} retryable failure(s)`
                    : ""}
                  {report.readiness.failedPermanentCount > 0
                    ? ` · ${report.readiness.failedPermanentCount} permanent failure(s)`
                    : ""}
                </p>
              </div>
              <Link
                href={`/transport/verification-reports/${report.id}`}
                className="inline-flex w-fit items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                View Report
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
