import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthorizedApprovalCertificateDetail } from "@/lib/workflow/approval-certificate-service";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { PrintApprovalCertificateButton } from "./print-button";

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

function formatApprovalMode(mode: string): string {
  switch (mode) {
    case "HUMAN_APPROVAL":
      return "Human Final Approval";
    case "OPTIONAL_STAGE_SKIPPED":
      return "Optional Stage Skipped";
    case "AUTO_APPROVED":
      return "Automatic Approval";
    default:
      return mode;
  }
}

export default async function ApprovalCertificatePage({ params }: Props) {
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
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW, { organizationId }) ||
    context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, {
      organizationId,
    });
  const hasMaintenanceViewPermission =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_VIEW, {
      organizationId,
    }) ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
      organizationId,
    });

  const detail = await getAuthorizedApprovalCertificateDetail({
    organizationId,
    certificateId: id,
    userId: context.userId,
    isSystemAdministrator: context.isSystemAdministrator,
    assignments: context.assignments,
    hasFuelViewPermission,
    hasMaintenanceViewPermission,
  });

  if (!detail) {
    notFound();
  }

  const { certificate, snapshot, malformedSections } = detail;
  const isFuel = certificate.domain === "FUEL_REQUEST";
  const requestId = isFuel
    ? certificate.fuelRequestId
    : certificate.maintenanceRequestId;
  const requestHref = requestId
    ? isFuel
      ? `/transport/fuel/requests/${requestId}`
      : `/transport/maintenance/requests/${requestId}`
    : null;

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 print:max-w-none print:p-0">
      <div className="flex flex-col gap-3 border-b-2 border-slate-900 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
              {isFuel
                ? "Fuel Request Approval Certificate"
                : "Maintenance Request Approval Certificate"}
            </span>
            <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
              Immutable Snapshot · Version {certificate.versionNumber}
            </span>
          </div>
          <h1 className="font-mono text-2xl font-bold tracking-tight text-slate-950">
            {certificate.certificateNumber}
          </h1>
          <p className="text-sm text-slate-600">
            Issued {formatDateTime(certificate.issuedAt)} · Workflow Cycle #
            {certificate.cycleNumber} · Mode:{" "}
            <strong className="text-slate-900">
              {formatApprovalMode(certificate.approvalMode)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {requestHref && (
            <Link
              href={requestHref}
              className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to Request
            </Link>
          )}
          <PrintApprovalCertificateButton />
        </div>
      </div>

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        This official Approval Certificate records immutable final-approval scope and decisions at approval time. It is distinct from Preventive Maintenance Work Orders and post-evidence Verification Reports. Final approval authorizes operational execution; it does not mean the request is fulfilled or closed.
      </p>

      {!snapshot ? (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This approval certificate does not contain a recognized v1 immutable snapshot structure.
        </section>
      ) : (
        <>
          {malformedSections.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <strong>Malformed snapshot section(s):</strong>{" "}
              <span className="font-mono">{malformedSections.join(", ")}</span>.
              Affected entries were omitted rather than substituted with live request data.
            </div>
          )}

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Organization &amp; Issuance
              </h2>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Organization</dt>
                  <dd className="font-semibold text-slate-900">
                    {snapshot.organization.name}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">
                    {snapshot.approvalMode === "OPTIONAL_STAGE_SKIPPED"
                      ? "Last Human Approver"
                      : "Issuer"}
                  </dt>
                  <dd className="text-right font-medium text-slate-900">
                    {snapshot.issuedBy.name ??
                      (snapshot.approvalMode === "AUTO_APPROVED"
                        ? "System (no human approver)"
                        : "No human approver recorded")}
                  </dd>
                </div>
                {snapshot.issuedBy.note && (
                  <div className="flex justify-between gap-4 border-t border-slate-100 pt-1.5 text-xs">
                    <dt className="text-slate-500">
                      {snapshot.approvalMode === "OPTIONAL_STAGE_SKIPPED"
                        ? "Stage Skip Provenance"
                        : "Issuance Note"}
                    </dt>
                    <dd className="text-right text-slate-700">
                      {snapshot.issuedBy.note}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Version &amp; Amendment Context
              </h2>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Certificate Version</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    V{snapshot.versionNumber}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Amendment Reapproval</dt>
                  <dd className="text-slate-900">
                    {snapshot.amendmentContext.isAmendment ? "Yes" : "No (Initial Approval)"}
                  </dd>
                </div>
                {snapshot.amendmentContext.previousCertificateNumber && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Previous Certificate</dt>
                    <dd className="font-mono text-xs text-slate-800">
                      {snapshot.amendmentContext.previousCertificateNumber}
                    </dd>
                  </div>
                )}
                {snapshot.amendmentContext.resubmissionComment && (
                  <div className="pt-1 text-xs text-slate-600">
                    <span className="font-semibold">Resubmission note:</span>{" "}
                    {snapshot.amendmentContext.resubmissionComment}
                  </div>
                )}
              </dl>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              Approved Scope (Immutable Snapshot)
            </h2>
            {!snapshot.approvedScope ? (
              <p className="mt-2 text-xs text-amber-800">
                No request snapshot was recorded on workflow cycle #{snapshot.cycleNumber}.
              </p>
            ) : isFuel ? (
              <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Purpose</dt>
                  <dd className="font-medium text-slate-900">
                    {readString(snapshot.approvedScope, "purpose")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Estimated Liters</dt>
                  <dd className="font-semibold text-slate-900">
                    {readString(snapshot.approvedScope, "estimatedLiters")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Estimated Unit Price</dt>
                  <dd className="text-slate-900">
                    {readString(snapshot.approvedScope, "estimatedUnitPrice")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Estimated Total Cost</dt>
                  <dd className="font-bold text-slate-950">
                    {readString(snapshot.approvedScope, "estimatedTotalCost")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Current Odometer</dt>
                  <dd className="text-slate-900">
                    {readString(snapshot.approvedScope, "currentOdometer")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Distance (km)</dt>
                  <dd className="text-slate-900">
                    {readString(snapshot.approvedScope, "distanceKm")}
                  </dd>
                </div>
              </dl>
            ) : (
              <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Title</dt>
                  <dd className="font-medium text-slate-900">
                    {readString(snapshot.approvedScope, "title")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Estimated Cost</dt>
                  <dd className="font-bold text-slate-950">
                    {readString(snapshot.approvedScope, "estimatedCost")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Urgency</dt>
                  <dd className="text-slate-900">
                    {readString(snapshot.approvedScope, "urgency")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Odometer</dt>
                  <dd className="text-slate-900">
                    {readString(snapshot.approvedScope, "odometer")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Issue Category</dt>
                  <dd className="text-slate-900">
                    {readString(snapshot.approvedScope, "issueCategory")}
                  </dd>
                </div>
                <div className="sm:col-span-3">
                  <dt className="text-xs text-slate-500">Description</dt>
                  <dd className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-800">
                    {readString(snapshot.approvedScope, "description")}
                  </dd>
                </div>
              </dl>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              Approval Decision Chain (Cycle #{snapshot.cycleNumber})
            </h2>
            {snapshot.approvalChain.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No human approval decisions were recorded for this cycle ({formatApprovalMode(snapshot.approvalMode)}).
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                    <tr>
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
        </>
      )}
    </main>
  );
}
