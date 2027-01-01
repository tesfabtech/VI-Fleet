import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  getAuthorizedVerificationReportDetail,
  isActiveOrganizationAdministrator,
} from "@/lib/evidence/verification-report-queries";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { PrintVerificationReportButton } from "../print-button";
import {
  EnqueueMissingRecipientsControl,
  RetryDistributionControl,
} from "@/components/evidence/distribution-recovery-controls";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const parsed = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function readString(
  obj: Record<string, unknown> | null | undefined,
  key: string,
): string {
  if (!obj) return "—";
  const v = obj[key];
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

function statusBadgeClass(status: string | null | undefined): string {
  switch (status) {
    case "DELIVERED":
    case "SUCCEEDED":
    case "CLOSED":
    case "VERIFIED":
    case "APPROVED":
      return "border-emerald-200 bg-emerald-100 text-emerald-800";
    case "FAILED_PERMANENT":
    case "MISSING_RECIPIENTS":
    case "REJECTED":
      return "border-red-200 bg-red-100 text-red-800";
    case "FAILED_RETRYABLE":
    case "REPORTING_PENDING":
    case "RETURNED":
      return "border-amber-200 bg-amber-100 text-amber-800";
    case "PROCESSING":
      return "border-blue-200 bg-blue-100 text-blue-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default async function VerificationReportDetailPage({ params }: Props) {
  const { id } = await params;

  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    notFound();
  }

  const organizationId = context.organizationId;
  const hasFuelViewPermission =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, {
      organizationId,
    });
  const hasMaintenanceViewPermission =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
      organizationId,
    });
  const isOrganizationAdministrator = isActiveOrganizationAdministrator(
    context.assignments,
  );

  const detail = await getAuthorizedVerificationReportDetail({
    organizationId,
    reportId: id,
    userId: context.userId,
    isSystemAdministrator: context.isSystemAdministrator,
    isOrganizationAdministrator,
    hasFuelViewPermission,
    hasMaintenanceViewPermission,
  });

  if (!detail) {
    notFound();
  }

  const { report, snapshot, malformedSections, readiness, distributions } = detail;
  const isFuel = report.domain === "FUEL_PURCHASE_REPORT";
  const fuelReq = report.fuelPurchaseReport?.fuelRequest ?? null;
  const maintReq = report.maintenanceCostReport?.maintenanceRequest ?? null;
  const vehicleLabel = isFuel
    ? report.fuelPurchaseReport?.vehicle.registrationNumber ?? "—"
    : report.maintenanceCostReport?.vehicle.registrationNumber ?? "—";
  const currentLifecycleStage = isFuel
    ? fuelReq?.lifecycleStage ?? null
    : maintReq?.lifecycleStage ?? null;
  const currentStatus = isFuel
    ? fuelReq?.status ?? null
    : maintReq?.status ?? null;
  const currentExecutionStatus = isFuel
    ? null
    : maintReq?.executionStatus ?? null;

  const approvedScope = snapshot?.approvedScopeSnapshot ?? null;
  const payload = snapshot?.acceptedRevision.payloadSnapshot ?? null;
  const preventiveSnapshot = snapshot?.preventiveAuthorizationSnapshot ?? null;

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 print:max-w-none print:p-0">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {isFuel ? "Fuel Verification Report" : "Maintenance Verification Report"}
            </span>
            <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
              Immutable Record
            </span>
          </div>
          <h1 className="font-mono text-2xl font-bold tracking-tight text-slate-950">
            {report.reportNumber}
          </h1>
          <p className="text-sm text-slate-600">
            Generated {formatDateTime(report.generatedAt)} · Vehicle:{" "}
            <span className="font-medium text-slate-900">{vehicleLabel}</span>
            {!isFuel && maintReq?.preventiveOccurrence?.workOrderNumber && (
              <>
                {" "}· Work Order:{" "}
                <span className="font-mono font-medium text-slate-900">
                  {maintReq.preventiveOccurrence.workOrderNumber}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Link
            href="/transport/verification-reports"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to List
          </Link>
          <PrintVerificationReportButton />
        </div>
      </div>

      {/* Live Current State (explicitly separated from immutable snapshot) */}
      <section className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Current Parent Request State (Live Record)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Reflects the authoritative parent record today — distinct from the immutable historical snapshot below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(currentLifecycleStage)}`}
            >
              Lifecycle: {currentLifecycleStage ?? "LEGACY"}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(currentStatus)}`}
            >
              Status: {currentStatus ?? "—"}
            </span>
            {currentExecutionStatus && (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                Execution: {currentExecutionStatus}
              </span>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs print:hidden">
          {isFuel && fuelReq && (
            <Link
              href={`/transport/fuel/requests/${fuelReq.id}`}
              className="font-semibold text-slate-800 underline hover:text-slate-600"
            >
              Open Fuel Request
            </Link>
          )}
          {isFuel && report.fuelPurchaseReport && (
            <Link
              href={`/transport/fuel/purchase-reports/${report.fuelPurchaseReport.id}`}
              className="font-semibold text-slate-800 underline hover:text-slate-600"
            >
              Open Fuel Purchase Report
            </Link>
          )}
          {!isFuel && maintReq && (
            <Link
              href={`/transport/maintenance/requests/${maintReq.id}`}
              className="font-semibold text-slate-800 underline hover:text-slate-600"
            >
              Open Maintenance Request
            </Link>
          )}
          {!isFuel && report.maintenanceCostReport && (
            <Link
              href={`/transport/maintenance/cost-reports/${report.maintenanceCostReport.id}`}
              className="font-semibold text-slate-800 underline hover:text-slate-600"
            >
              Open Maintenance Cost Report
            </Link>
          )}
        </div>
      </section>

      {!snapshot ? (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This verification report does not contain a recognized v1 immutable snapshot structure. Historical fields are unavailable.
        </section>
      ) : (
        <>
          {malformedSections.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Malformed Historical Snapshot Section(s)</p>
              <p className="mt-1 text-xs">
                One or more nested sections in the stored snapshot had unexpected structure and were omitted rather than substituted with live data:{" "}
                <span className="font-mono font-semibold">
                  {malformedSections.join(", ")}
                </span>
              </p>
            </div>
          )}

          {snapshot.legacyContextNotice && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Legacy Historical Context Notice</p>
              <p className="mt-1">{snapshot.legacyContextNotice}</p>
            </div>
          )}

          {/* Historical Provenance & Verifier Decision */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">
                Verification Decision (Immutable Snapshot)
              </h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Action</dt>
                  <dd>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(snapshot.verificationDecision.action)}`}
                    >
                      {snapshot.verificationDecision.action}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Verified By</dt>
                  <dd className="font-medium text-slate-900">
                    {snapshot.verificationDecision.decidedByName}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Verified At</dt>
                  <dd className="text-slate-700">
                    {formatDateTime(snapshot.verificationDecision.decidedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Verifier Notes</dt>
                  <dd className="mt-1 rounded bg-slate-50 p-2 text-xs text-slate-800">
                    {snapshot.verificationDecision.reason ?? "No verifier comment recorded."}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">
                Original Approved Scope
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Source:{" "}
                <span className="font-mono font-medium text-slate-700">
                  {snapshot.historicalApprovalSource}
                </span>
              </p>
              {!approvedScope ? (
                <p className="mt-3 text-xs text-amber-800">
                  Original approved scope snapshot is unavailable for this legacy record.
                </p>
              ) : isFuel ? (
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Purpose</dt>
                    <dd className="text-right font-medium text-slate-900">
                      {readString(approvedScope, "purpose")}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Estimated Liters</dt>
                    <dd className="text-slate-900">
                      {readString(approvedScope, "estimatedLiters")}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Estimated Unit Price</dt>
                    <dd className="text-slate-900">
                      {readString(approvedScope, "estimatedUnitPrice")}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Estimated Total Cost</dt>
                    <dd className="font-semibold text-slate-900">
                      {readString(approvedScope, "estimatedTotalCost")}
                    </dd>
                  </div>
                </dl>
              ) : (
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Title</dt>
                    <dd className="text-right font-medium text-slate-900">
                      {readString(approvedScope, "title")}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Type</dt>
                    <dd className="text-slate-900">
                      {readString(approvedScope, "maintenanceType")}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Estimated Cost</dt>
                    <dd className="font-semibold text-slate-900">
                      {readString(approvedScope, "estimatedCost")}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Odometer</dt>
                    <dd className="text-slate-900">
                      {readString(approvedScope, "odometer")}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </section>

          {/* Preventive Maintenance Work Order Snapshot */}
          {preventiveSnapshot && (
            <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">
                Preventive Authorization / Work Order Snapshot
              </h2>
              <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Work Order Number</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {readString(preventiveSnapshot, "workOrderNumber")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Authorized By</dt>
                  <dd className="font-medium text-slate-900">
                    {readString(preventiveSnapshot, "authorizedByName")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Authorized At</dt>
                  <dd className="text-slate-700">
                    {formatDateTime(
                      typeof preventiveSnapshot.authorizedAt === "string"
                        ? preventiveSnapshot.authorizedAt
                        : null,
                    )}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* Accepted Evidence Revision */}
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Accepted Evidence Revision (#{snapshot.acceptedRevision.revisionNumber})
              </h2>
              <span className="text-xs text-slate-500">
                Submitted {formatDateTime(snapshot.acceptedRevision.submittedAt)}
              </span>
            </div>

            {isFuel ? (
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-slate-500">Actual Liters</dt>
                  <dd className="font-semibold text-slate-900">
                    {readString(payload, "actualLiters")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Actual Unit Price</dt>
                  <dd className="font-semibold text-slate-900">
                    {readString(payload, "actualUnitPrice")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Actual Total Cost</dt>
                  <dd className="font-bold text-slate-950">
                    {readString(payload, "actualTotalCost")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Actual Odometer</dt>
                  <dd className="text-slate-900">
                    {readString(payload, "actualOdometer")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Station / Provider</dt>
                  <dd className="text-slate-900">
                    {readString(payload, "stationProvider")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Supplier Phone</dt>
                  <dd className="text-slate-900">
                    {readString(payload, "supplierPhone")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Receipt Number</dt>
                  <dd className="font-mono text-slate-900">
                    {readString(payload, "receiptNumber")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Transaction Date</dt>
                  <dd className="text-slate-900">
                    {formatDateTime(
                      typeof payload?.transactionDate === "string"
                        ? payload.transactionDate
                        : null,
                    )}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-slate-500">Service Provider</dt>
                    <dd className="font-semibold text-slate-900">
                      {readString(payload, "serviceProvider")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Provider Phone</dt>
                    <dd className="text-slate-900">
                      {readString(payload, "serviceProviderPhone")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Labour Cost</dt>
                    <dd className="text-slate-900">
                      {readString(payload, "labourCost")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Actual Total Cost</dt>
                    <dd className="font-bold text-slate-950">
                      {readString(payload, "actualCost")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Parts Cost</dt>
                    <dd className="text-slate-900">
                      {readString(payload, "partsCost")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Other Charges</dt>
                    <dd className="text-slate-900">
                      {readString(payload, "otherCharges")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Days in Garage</dt>
                    <dd className="text-slate-900">
                      {readString(payload, "daysInGarage")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Service Date</dt>
                    <dd className="text-slate-900">
                      {formatDateTime(
                        typeof payload?.serviceDate === "string"
                          ? payload.serviceDate
                          : null,
                      )}
                    </dd>
                  </div>
                </dl>

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Work Report
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm text-slate-800">
                    {readString(payload, "workReport")}
                  </p>
                </div>

                {snapshot.acceptedRevision.parts.length > 0 && (
                  <div className="overflow-x-auto">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Parts Breakdown
                    </h3>
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Part</th>
                          <th className="px-3 py-2">Part #</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Unit Price</th>
                          <th className="px-3 py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {snapshot.acceptedRevision.parts.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-medium text-slate-900">
                              {p.partName}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600">
                              {p.partNumber ?? "—"}
                            </td>
                            <td className="px-3 py-2 text-right text-slate-700">
                              {p.quantity}
                            </td>
                            <td className="px-3 py-2 text-right text-slate-700">
                              {p.unitPrice}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900">
                              {p.totalPrice}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Evidence Attachments (always resolved through authorized signed-URL endpoint) */}
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Evidence Attachments ({snapshot.acceptedRevision.evidence.length})
              </h3>
              {snapshot.acceptedRevision.evidence.length === 0 ? (
                <p className="text-xs text-slate-500">No evidence metadata recorded.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {snapshot.acceptedRevision.evidence.map((e) => (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">
                          {e.fileName}
                        </span>
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                          {e.category}
                        </span>
                        <span className="ml-2 text-slate-500">
                          {formatBytes(e.sizeBytes)} · {e.mimeType}
                        </span>
                      </div>
                      <a
                        href={`/api/v1/transport/evidence/${e.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-slate-800 underline hover:text-slate-600 print:hidden"
                      >
                        Open
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Approval Chain */}
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              Historical Approval Chain
            </h2>
            {snapshot.approvalChain.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No workflow approval decisions recorded in this snapshot.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Cycle</th>
                      <th className="px-3 py-2">Decision</th>
                      <th className="px-3 py-2">Approver</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Timestamp</th>
                      <th className="px-3 py-2">Comment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshot.approvalChain.map((d) => (
                      <tr key={d.decisionId}>
                        <td className="px-3 py-2 font-mono text-slate-700">
                          #{d.cycleNumber}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {d.decisionType}
                        </td>
                        <td className="px-3 py-2 text-slate-800">
                          {d.approverName ?? d.approverId}
                          {d.approverNameProvenance === "CURRENT_RECORD_SUPPLEMENTAL" && (
                            <span className="ml-1 text-[10px] text-amber-700">
                              (current record)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {d.matchedRoleName ?? "—"}
                          {d.matchedRoleNameProvenance === "CURRENT_RECORD_SUPPLEMENTAL" && (
                            <span className="ml-1 text-[10px] text-amber-700">
                              (current record)
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                          {formatDateTime(d.decidedAt)}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {d.comment ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Amendment / Revision History */}
          {snapshot.amendmentHistory.evidenceRevisions.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">
                Evidence Revision History
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Rev</th>
                      <th className="px-3 py-2">Submitted</th>
                      <th className="px-3 py-2">Decision</th>
                      <th className="px-3 py-2">Decided</th>
                      <th className="px-3 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshot.amendmentHistory.evidenceRevisions.map((r) => (
                      <tr key={r.revisionId}>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                          R{r.revisionNumber}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                          {formatDateTime(r.submittedAt)}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {r.decisionAction ?? "PENDING"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                          {formatDateTime(r.decidedAt)}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {r.decisionReason ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* Distribution Status & Delivery Tracking (Read-Only) */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              In-App Distribution Status & Delivery Tracking
            </h2>
            <p className="text-xs text-slate-500">
              Read-only status from authoritative distribution records. Automatic closure requires every required delivery to reach DELIVERED.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(readiness.status)}`}
            >
              {readiness.status}
            </span>
            <span className="text-xs font-medium text-slate-700">
              {readiness.missingRecipients
                ? "0 active recipients configured"
                : `${readiness.requiredDelivered}/${readiness.requiredTotal} required delivered`}
            </span>
          </div>
        </div>

        {distributions.length === 0 ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <p>
              No distribution records exist because no active organization-wide REPORT_RECIPIENT users were configured at verification time. Closure remains blocked until required recipients are configured and delivered.
            </p>
            <EnqueueMissingRecipientsControl
              reportId={report.id}
              distributionCount={distributions.length}
              missingRecipients={readiness.missingRecipients}
              isOrganizationAdministrator={isOrganizationAdministrator}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Recipient Snapshot</th>
                    <th className="px-3 py-2">Channel</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Attempts</th>
                    <th className="px-3 py-2">Timestamps</th>
                    <th className="px-3 py-2">Last Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {distributions.map((d) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900">
                          {d.recipientNameSnapshot ?? d.recipientUserId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {d.recipientRoleNameSnapshot ?? "Role snapshot unavailable"}
                          {d.isRequired ? " · Required" : " · Optional"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-700">
                        {d.channel}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(d.status)}`}
                        >
                          {d.status}
                        </span>
                        <RetryDistributionControl
                          distributionId={d.id}
                          status={d.status}
                          isOrganizationAdministrator={isOrganizationAdministrator}
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                        {d.attemptCount}/{d.maxAttempts}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-600">
                        <div>Created: {formatDateTime(d.createdAt)}</div>
                        <div>Updated: {formatDateTime(d.updatedAt)}</div>
                        {d.deliveredAt && (
                          <div>Delivered: {formatDateTime(d.deliveredAt)}</div>
                        )}
                        {d.nextRetryAt && (
                          <div>Next Retry: {formatDateTime(d.nextRetryAt)}</div>
                        )}
                      </td>
                      <td className="max-w-xs px-3 py-2 text-red-700">
                        {d.lastError ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {distributions.some((d) => d.attempts.length > 0) && (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Delivery Attempt History (Immutable)
                </h3>
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Recipient</th>
                        <th className="px-3 py-2">Attempt</th>
                        <th className="px-3 py-2">Outcome</th>
                        <th className="px-3 py-2">Timestamp</th>
                        <th className="px-3 py-2">Message</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {distributions.flatMap((d) =>
                        d.attempts.map((a) => (
                          <tr key={a.id}>
                            <td className="px-3 py-2 text-slate-800">
                              {d.recipientNameSnapshot ?? d.recipientUserId}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-700">
                              #{a.attemptNumber}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(a.outcome)}`}
                              >
                                {a.outcome}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                              {formatDateTime(a.attemptedAt)}
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {a.errorMessage ?? "—"}
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
