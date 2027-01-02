import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import VerificationReportsSummaryPanel from "@/components/evidence/verification-reports-summary-panel";
import {
  getVerificationReportSummariesForRequest,
  isActiveOrganizationAdministrator,
} from "@/lib/evidence/verification-report-queries";
import { getApprovalCertificatesForRequest } from "@/lib/workflow/approval-certificate-service";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { formatCurrencyAmount } from "@/components/energy/energy-badges";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(v: string | undefined): v is string {
  return Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
}

function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function formatDateTime(date: string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function statusBadgeCls(status: string): string {
  switch (status) {
    case "PENDING":   return "bg-amber-100 text-amber-800 border-amber-200";
    case "APPROVED":  return "bg-blue-100 text-blue-800 border-blue-200";
    case "REJECTED":  return "bg-red-100 text-red-800 border-red-200";
    case "COMPLETED": return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "CANCELLED": return "bg-slate-100 text-slate-700 border-slate-200";
    default:          return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function InfoBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-1 text-sm text-slate-900">{children}</div>
    </div>
  );
}

export default async function MaintenanceRequestDetailPage({ params, searchParams }: Props) {
  let context: Awaited<ReturnType<typeof requireAuthorizationContext>>;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  const [{ id }, query] = await Promise.all([params, searchParams]);

  if (!context.organizationId || !isValidUuid(id)) notFound();

  const { organizationId, isSystemAdministrator } = context;

  const success = value(query.success);
  const error   = value(query.error);

  // ── Permissions ───────────────────────────────────────────────────────────
  const canApprove  = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE,  { organizationId });
  const canReject   = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_REJECT,   { organizationId });
  const canCancel   = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE,   { organizationId });
  const canComplete = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE,  { organizationId });
  const canVerify   = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, { organizationId });

  // ── Load request ──────────────────────────────────────────────────────────
  let request: any = null;
  let fetchError: string | null = null;

  const hasViewPermission = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_VIEW, { organizationId });
  if (hasViewPermission) {
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const body = await res.json();
        // The API wraps in `maintenanceRequest` for single-record responses
        request = body.maintenanceRequest ?? body;
      } else if (res.status === 404) {
        notFound();
      } else {
        const err = await res.json().catch(() => ({}));
        fetchError = err.error || `Failed to load maintenance request (${res.status}).`;
      }
    } catch (err) {
      fetchError = err instanceof Error ? err.message : "Failed to load maintenance request.";
    }
  } else {
    fetchError = "You do not have permission to view this maintenance request.";
  }

  if (!request && !fetchError) notFound();

  if (!request) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <EnergyContextPanel isSystemAdministrator={isSystemAdministrator} organizationId={organizationId} organizationName={undefined} organizations={[]} />
        <h1 className="text-2xl font-bold text-slate-950">Maintenance Request</h1>
        {fetchError && <p className="text-sm text-red-600">{fetchError}</p>}
      </main>
    );
  }

  const isCorrective = request.maintenanceType === "CORRECTIVE";
  const isPending    = request.status === "PENDING";
  const isApproved   = request.status === "APPROVED";
  const isCompleted  = request.status === "COMPLETED";
  const isRejected   = request.status === "REJECTED";
  const isCancelled  = request.status === "CANCELLED";

  const hasCostReport = !!request.costReport;
  const costReportPendingVerification =
    hasCostReport &&
    (request.costReport.verificationStatus === "PENDING" ||
     request.costReport.verificationStatus === "RETURNED");
  const costReportVerified = hasCostReport && request.costReport.verificationStatus === "VERIFIED";

  const requesterName  = [request.requestedBy?.firstName, request.requestedBy?.lastName].filter(Boolean).join(" ") || "—";
  const approverName   = request.approvedBy  ? [request.approvedBy.firstName,  request.approvedBy.lastName ].filter(Boolean).join(" ") || "—" : "—";
  const vehicleIdValue = request.vehicleId ?? "";

  // ── Personnel for assignment dropdown ─────────────────────────────────────
  let personnel: Array<{ id: string; name: string }> = [];
  try {
    const users = await prisma.user.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });
    personnel = users.map((u) => ({
      id:   u.id,
      name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "Unknown",
    }));
  } catch {
    // Personnel dropdown will be empty on error — non-critical
  }

  const isOrganizationAdministrator = isActiveOrganizationAdministrator(
    context.assignments,
  );
  const hasFuelViewPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, {
      organizationId,
    });
  const hasMaintenanceViewPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
      organizationId,
    });

  const [verificationReports, maintLifecycleRow, approvalCertificates] = await Promise.all([
    getVerificationReportSummariesForRequest({
      organizationId,
      domain: "MAINTENANCE_COST_REPORT",
      requestId: id,
      userId: context.userId,
      isSystemAdministrator,
      isOrganizationAdministrator,
      hasFuelViewPermission,
      hasMaintenanceViewPermission,
    }),
    prisma.maintenanceRequest.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { lifecycleStage: true, status: true, executionStatus: true },
    }),
    getApprovalCertificatesForRequest({
      organizationId,
      domain: "MAINTENANCE_REQUEST",
      requestId: id,
    }),
  ]);

  // ── Back link: preserve tab context when coming from the requests list ────
  const backHref = isCorrective
    ? "/transport/maintenance/requests?tab=corrective"
    : "/transport/maintenance/requests?tab=preventive";

  return (
    <main className="min-h-screen bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      {/* ── Toast feedback ──────────────────────────────────────────────────── */}
      {success === "approved" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 16 16" fill="none"><path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Maintenance request approved successfully.
        </div>
      )}
      {success === "rejected" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/><path d="M8 5v3.5M8 10.5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
          Maintenance request returned for correction.
        </div>
      )}
      {success === "completed" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 16 16" fill="none"><path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Maintenance completion recorded successfully.
        </div>
      )}
      {success === "cancelled" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/></svg>
          Maintenance request cancelled.
        </div>
      )}
      {success === "verified" && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Maintenance cost report verified. The request is now closed.
        </div>
      )}
      {success === "returned" && (
        <div role="status" className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
          Cost report returned for correction.
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* ── Page header ──────────────────────────────────────────────────────── */}
      <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <Link href={backHref} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Maintenance Requests
        </Link>
        
        <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
                <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                </svg>
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{request.title}</h1>
                {request.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{request.description}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeCls(request.status)}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {request.status}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/30 px-3 py-1 text-xs font-semibold text-blue-800 dark:text-blue-300">
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {request.maintenanceType}
              </span>
            </div>
          </div>
          
          <div className="flex flex-wrap gap-3">
            {hasCostReport && (
              <Link
                href={`/transport/maintenance/cost-reports/${request.costReport.id}`}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                View Cost Report
              </Link>
            )}
            {request.linkedRecordId && (
              <Link
                href={`/transport/maintenance/records/${request.linkedRecordId}`}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                View Maintenance Record
              </Link>
            )}
          </div>
        </div>
      </div>

      {approvalCertificates.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm space-y-2">
          <h2 className="text-sm font-bold text-slate-900">
            Official Approval Certificates
          </h2>
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {approvalCertificates.map((cert) => (
              <li
                key={cert.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-slate-900">
                    {cert.certificateNumber}
                  </span>
                  <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                    V{cert.versionNumber}
                  </span>
                  <span className="ml-2 text-slate-500">
                    Cycle #{cert.cycleNumber} · {cert.approvalMode}
                  </span>
                </div>
                <Link
                  href={`/transport/approval-certificates/${cert.id}`}
                  className="font-semibold text-slate-800 underline hover:text-slate-600"
                >
                  View / Print
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(maintLifecycleRow?.lifecycleStage || verificationReports.length > 0) && (
        <VerificationReportsSummaryPanel
          lifecycleStage={maintLifecycleRow?.lifecycleStage ?? null}
          requestStatus={maintLifecycleRow?.status ?? request.status}
          executionStatus={maintLifecycleRow?.executionStatus ?? null}
          reports={verificationReports}
        />
      )}

      {/* ── Request details ───────────────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-sm font-semibold text-slate-700">Request Details</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <InfoBox label="Vehicle">{request.vehicle?.registrationNumber || request.vehicleRegistration || "—"}</InfoBox>
          <InfoBox label="Maintenance Type">{request.maintenanceType}</InfoBox>
          <InfoBox label="Requested By">{requesterName}</InfoBox>
          <InfoBox label="Requested Date">{formatDate(request.requestedDate)}</InfoBox>
          {request.urgency && <InfoBox label="Priority">{request.urgency}</InfoBox>}
          {request.issueCategory && <InfoBox label="Issue Category">{request.issueCategory}</InfoBox>}
          {request.estimatedCost && (
            <InfoBox label="Estimated Cost">{formatCurrencyAmount(request.estimatedCost)}</InfoBox>
          )}
          {request.odometer && (
            <InfoBox label="Reported Odometer">{Number(request.odometer).toLocaleString()} km</InfoBox>
          )}
          {request.preferredServiceDate && (
            <InfoBox label="Preferred Service Date">{formatDate(request.preferredServiceDate)}</InfoBox>
          )}
        </div>

        {request.rejectionReason && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
              {isCorrective ? "Return / Rejection Reason" : "Rejection Reason"}
            </p>
            <p className="mt-1 text-sm text-red-900">{request.rejectionReason}</p>
          </div>
        )}
      </section>

      {/* ── Approval record (when approved or beyond) ─────────────────────────── */}
      {request.approvedAt && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-sm font-semibold text-slate-700">
            {isRejected ? "Rejection Record" : "Approval Record"}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <InfoBox label={isRejected ? "Rejected By" : "Approved By"}>{approverName}</InfoBox>
            <InfoBox label={isRejected ? "Rejected At" : "Approved At"}>{formatDateTime(request.approvedAt)}</InfoBox>
          </div>
        </section>
      )}

      {/* ── Linked records ────────────────────────────────────────────────────── */}
      {(request.linkedRecord || request.costReport) && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-sm font-semibold text-slate-700">Linked Records</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {request.linkedRecord && (
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Maintenance Record</p>
                <p className="mt-1 text-sm font-medium text-slate-900">{request.linkedRecord.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {request.linkedRecord.cost ? `${formatCurrencyAmount(request.linkedRecord.cost)} · ` : ""}
                  {formatDate(request.linkedRecord.maintenanceDate)}
                </p>
              </div>
            )}
            {request.costReport && (
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cost Report</p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {formatCurrencyAmount(request.costReport.actualCost)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Status: {request.costReport.status} · Verification: {request.costReport.verificationStatus}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          CORRECTIVE-SPECIFIC LIFECYCLE SECTIONS
      ══════════════════════════════════════════════════════════════════════════ */}

      {/* ── Stage 1 (PENDING): Approve or Return for Correction ──────────────── */}
      {isCorrective && isPending && (canApprove || canReject) && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-6 shadow-xs">
          <h2 className="mb-1 text-sm font-semibold text-amber-900">Review Corrective Request</h2>
          <p className="mb-5 text-xs text-amber-700">
            Approve to authorise the maintenance work, or return with a reason if more
            information is needed. Opening this page does not automatically approve the request.
          </p>

          <div className="flex flex-wrap items-start gap-4">
            {/* Approve */}
            {canApprove && (
              <form
                action={async () => {
                  "use server";
                  const res = await fetch(
                    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}?action=decide`,
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "APPROVE" }),
                    },
                  );
                  if (res.ok) {
                    redirect(`/transport/maintenance/requests/${id}?success=approved`);
                  }
                  const err = await res.json().catch(() => ({}));
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to approve.")}`);
                }}
                className="inline-block"
              >
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Approve Request
                </button>
              </form>
            )}

            {/* Return for Correction */}
            {canReject && (
              <form
                action={async (formData: FormData) => {
                  "use server";
                  const reason = (formData.get("reason") as string | null)?.trim() ?? "";
                  if (reason.length < 3) {
                    redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent("A return reason (at least 3 characters) is required.")}`);
                  }
                  const res = await fetch(
                    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}?action=decide`,
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "REJECT", reason }),
                    },
                  );
                  if (res.ok) {
                    redirect(`/transport/maintenance/requests/${id}?success=rejected`);
                  }
                  const err = await res.json().catch(() => ({}));
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to return.")}`);
                }}
                className="flex flex-col gap-2 sm:flex-row sm:items-start"
              >
                <div className="flex flex-col gap-1">
                  <label htmlFor={`return-reason-${id}`} className="text-xs font-medium text-amber-800">
                    Return reason <span className="text-red-500">*</span>
                  </label>
                  <input
                    id={`return-reason-${id}`}
                    name="reason"
                    type="text"
                    required
                    minLength={3}
                    placeholder="Explain what additional information is needed…"
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 sm:w-80"
                  />
                </div>
                <button
                  type="submit"
                  className="mt-5 self-start rounded-lg border border-amber-500 bg-white px-5 py-2.5 text-sm font-semibold text-amber-700 hover:bg-amber-50 sm:mt-0"
                  style={{ marginTop: "auto" }}
                >
                  Resubmit with Reason
                </button>
              </form>
            )}
          </div>
        </section>
      )}

      {/* ── Stage 2 (APPROVED): Record actual maintenance completion ─────────── */}
      {isCorrective && isApproved && !hasCostReport && canComplete && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-6 shadow-xs">
          <h2 className="mb-1 text-sm font-semibold text-blue-900">Record Maintenance Completion</h2>
          <p className="mb-5 text-xs text-blue-700">
            Enter the actual maintenance work performed. This creates a maintenance record and
            submits a cost report for final verification. Status will change to COMPLETED.
          </p>
          <form
            action={async (formData: FormData) => {
              "use server";
              const title           = (formData.get("title")          as string | null)?.trim() ?? "";
              const description     = (formData.get("description")    as string | null)?.trim() || undefined;
              const maintenanceDate = (formData.get("maintenanceDate") as string | null)?.trim() ?? "";
              const odometer        = (formData.get("odometer")        as string | null)?.trim() || undefined;
              const serviceProvider = (formData.get("serviceProvider") as string | null)?.trim() || undefined;
              const partsCostRaw    = (formData.get("partsCost")       as string | null)?.trim() || "0";
              const labourCostRaw   = (formData.get("labourCost")      as string | null)?.trim() || "0";
              const otherCostRaw    = (formData.get("otherCost")       as string | null)?.trim() || "0";
              const notes           = (formData.get("notes")           as string | null)?.trim() || undefined;

              if (!title || !maintenanceDate || !vehicleIdValue) {
                redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent("Title, maintenance date, and vehicle are required.")}`);
              }

              // Step 1: report-completion creates MaintenanceRecord + sets status=COMPLETED
              const r1 = await fetch(
                `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}?action=report-completion`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    title,
                    description,
                    maintenanceType: "CORRECTIVE",
                    maintenanceDate,
                    odometer: odometer ? Number(odometer) : undefined,
                    serviceProvider,
                    cost: undefined, // cost breakdown comes via cost report
                    notes,
                    vehicleId: vehicleIdValue,
                  }),
                },
              );
              if (!r1.ok) {
                const e = await r1.json().catch(() => ({}));
                redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(e.error || "Failed to record completion.")}`);
              }

              // Step 2: create cost report with actual cost breakdown
              const partsCost   = Number(partsCostRaw)  || 0;
              const labourCost  = Number(labourCostRaw) || 0;
              const otherCost   = Number(otherCostRaw)  || 0;
              const actualCost  = partsCost + labourCost + otherCost;

              const r2 = await fetch(
                `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    maintenanceRequestId: id,
                    vehicleId: vehicleIdValue,
                    actualCost,
                    partsCost,
                    labourCost,
                    otherCharges: otherCost,
                    serviceDate: maintenanceDate,
                    odometer: odometer ? Number(odometer) : undefined,
                    serviceProvider,
                    description,
                  }),
                },
              );
              if (!r2.ok) {
                // report-completion already ran — cost report creation failed
                // redirect to show the partial success; the cost report can be
                // created manually from the cost-reports page.
                const e = await r2.json().catch(() => ({}));
                redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(e.error || "Completion recorded but cost report creation failed. Submit it manually.")}`);
              }

              redirect(`/transport/maintenance/requests/${id}?success=completed`);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Work Performed <span className="text-red-500">*</span>
                </label>
                <input
                  name="title"
                  required
                  defaultValue={request.title}
                  placeholder="Describe the actual work done…"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Completion Date <span className="text-red-500">*</span>
                </label>
                <input
                  name="maintenanceDate"
                  type="date"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Odometer Reading (km)</label>
                <input
                  name="odometer"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="e.g. 48500"
                  defaultValue={request.odometer ?? ""}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Service Provider / Workshop</label>
                <input
                  name="serviceProvider"
                  placeholder="e.g. City Auto Garage"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Parts Cost (ETB)</label>
                <input name="partsCost" type="number" min="0" step="0.01" defaultValue="0" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Labour Cost (ETB)</label>
                <input name="labourCost" type="number" min="0" step="0.01" defaultValue="0" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Other Charges (ETB)</label>
                <input name="otherCost" type="number" min="0" step="0.01" defaultValue="0" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700">Additional Notes</label>
                <textarea
                  name="notes"
                  rows={2}
                  placeholder="Any additional notes about this maintenance…"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700">Repair Description</label>
                <textarea
                  name="description"
                  rows={2}
                  placeholder="Detailed repair description, parts replaced, etc."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="flex items-center gap-3 border-t border-blue-100 pt-4">
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Submit Completion
              </button>
              <p className="text-xs text-blue-700">
                Submitting will record the maintenance work and create a cost report awaiting verification.
              </p>
            </div>
          </form>
        </section>
      )}

      {/* ── Stage 3 (COMPLETED): Verify or Return cost report ────────────────── */}
      {isCorrective && isCompleted && costReportPendingVerification && canVerify && (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 shadow-xs">
          <h2 className="mb-1 text-sm font-semibold text-emerald-900">Verify Maintenance Completion</h2>
          <p className="mb-5 text-xs text-emerald-700">
            Review the submitted maintenance details and cost report. Verify to close the request,
            or return with a reason if corrections are needed. You cannot verify a report you submitted.
          </p>

          {/* Cost report details */}
          {request.costReport && (
            <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <InfoBox label="Actual Cost">{formatCurrencyAmount(request.costReport.actualCost)}</InfoBox>
              <InfoBox label="Report Status">{request.costReport.status}</InfoBox>
              <InfoBox label="Verification">{request.costReport.verificationStatus}</InfoBox>
            </div>
          )}

          <div className="flex flex-wrap items-start gap-4">
            {/* Verify */}
            <form
              action={async (formData: FormData) => {
                "use server";
                const notes = (formData.get("notes") as string | null)?.trim() || undefined;
                const reportId = request.costReport?.id;
                if (!reportId) {
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent("No cost report found.")}`);
                }
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports/${reportId}`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "VERIFY", notes }),
                  },
                );
                if (res.ok) {
                  redirect(`/transport/maintenance/requests/${id}?success=verified`);
                }
                const err = await res.json().catch(() => ({}));
                redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to verify.")}`);
              }}
              className="inline-block"
            >
              <input name="notes" type="hidden" value="" />
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Verify &amp; Close
              </button>
            </form>

            {/* Return for Correction */}
            <form
              action={async (formData: FormData) => {
                "use server";
                const reason = (formData.get("reason") as string | null)?.trim() ?? "";
                if (reason.length < 3) {
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent("A return reason (at least 3 characters) is required.")}`);
                }
                const reportId = request.costReport?.id;
                if (!reportId) {
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent("No cost report found.")}`);
                }
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports/${reportId}`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "RETURN", notes: reason }),
                  },
                );
                if (res.ok) {
                  redirect(`/transport/maintenance/requests/${id}?success=returned`);
                }
                const err = await res.json().catch(() => ({}));
                redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to return.")}`);
              }}
              className="flex flex-col gap-2 sm:flex-row sm:items-start"
            >
              <div className="flex flex-col gap-1">
                <label htmlFor={`return-cr-reason-${id}`} className="text-xs font-medium text-emerald-800">
                  Return reason <span className="text-red-500">*</span>
                </label>
                <input
                  id={`return-cr-reason-${id}`}
                  name="reason"
                  type="text"
                  required
                  minLength={3}
                  placeholder="Explain what needs to be corrected…"
                  className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 sm:w-72"
                />
              </div>
              <button
                type="submit"
                className="mt-5 self-start rounded-lg border border-emerald-400 bg-white px-5 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 sm:mt-0"
                style={{ marginTop: "auto" }}
              >
                Return for Correction
              </button>
            </form>
          </div>
        </section>
      )}

      {/* ── Stage 3 (COMPLETED) — cost report already verified ───────────────── */}
      {isCorrective && isCompleted && costReportVerified && (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center gap-2">
            <svg className="h-5 w-5 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            <p className="text-sm font-semibold text-emerald-900">
              Maintenance verified and closed.
            </p>
          </div>
          <p className="mt-1 text-xs text-emerald-700 pl-7">
            This corrective maintenance request has been fully verified. It is preserved in the
            database and accessible via the cost report.
          </p>
        </section>
      )}

      {/* ── Stage 3 (COMPLETED) — waiting for cost report submission ─────────── */}
      {isCorrective && isCompleted && !hasCostReport && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
          <p className="text-sm font-semibold text-blue-900">Awaiting Cost Report</p>
          <p className="mt-1 text-xs text-blue-700">
            Maintenance work has been recorded. A cost report must be submitted before verification can proceed.
          </p>
          {canComplete && (
            <div className="mt-3">
              <Link
                href={`/transport/maintenance/cost-reports/new?maintenanceRequestId=${id}`}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Submit Cost Report
              </Link>
            </div>
          )}
        </section>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          PREVENTIVE-SPECIFIC LIFECYCLE SECTIONS (unchanged logic)
      ══════════════════════════════════════════════════════════════════════════ */}

      {/* PENDING: Approve / Reject */}
      {!isCorrective && isPending && (canApprove || canReject || canCancel) && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-sm font-semibold text-slate-700">Actions</h2>
          <div className="flex flex-wrap gap-3">
            {canApprove && (
              <form
                action={async () => {
                  "use server";
                  const res = await fetch(
                    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}?action=decide`,
                    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "APPROVE" }) },
                  );
                  if (res.ok) redirect(`/transport/maintenance/requests/${id}?success=approved`);
                  const err = await res.json().catch(() => ({}));
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to approve.")}`);
                }}
              >
                <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
                  Approve Request
                </button>
              </form>
            )}
            {canReject && (
              <form
                action={async (formData: FormData) => {
                  "use server";
                  const reason = (formData.get("rejectionReason") as string | null)?.trim() ?? "";
                  if (reason.length < 3) redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent("A rejection reason (at least 3 characters) is required.")}`);
                  const res = await fetch(
                    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}?action=decide`,
                    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "REJECT", reason }) },
                  );
                  if (res.ok) redirect(`/transport/maintenance/requests/${id}?success=rejected`);
                  const err = await res.json().catch(() => ({}));
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to reject.")}`);
                }}
                className="flex items-center gap-2"
              >
                <input name="rejectionReason" type="text" required minLength={3} placeholder="Rejection reason…" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-64" />
                <button type="submit" className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800">Reject</button>
              </form>
            )}
            {canCancel && (
              <form
                action={async () => {
                  "use server";
                  const res = await fetch(
                    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}?action=cancel`,
                    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) },
                  );
                  if (res.ok) redirect(`/transport/maintenance/requests/${id}?success=cancelled`);
                  const err = await res.json().catch(() => ({}));
                  redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to cancel.")}`);
                }}
              >
                <button type="submit" className="rounded-lg bg-slate-600 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">Cancel Request</button>
              </form>
            )}
          </div>
        </section>
      )}

      {/* APPROVED: Report completion */}
      {!isCorrective && isApproved && !hasCostReport && canComplete && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-6 shadow-xs">
          <div className="flex items-start gap-3 mb-5">
            <div>
              <p className="text-sm font-semibold text-blue-900">Request Approved — Awaiting Execution</p>
              <p className="mt-1 text-xs text-blue-700">
                Once maintenance service is completed, record the work and submit a cost report.
                The requester cannot verify their own cost report.
              </p>
            </div>
          </div>
          <form
            action={async (formData: FormData) => {
              "use server";
              const title           = (formData.get("title")          as string | null)?.trim() ?? "";
              const maintenanceDate = (formData.get("maintenanceDate") as string | null)?.trim() ?? "";
              const odometer        = (formData.get("odometer")        as string | null)?.trim() || undefined;
              const serviceProvider = (formData.get("serviceProvider") as string | null)?.trim() || undefined;
              const cost            = (formData.get("cost")            as string | null)?.trim() || undefined;
              const notes           = (formData.get("notes")           as string | null)?.trim() || undefined;
              const description     = (formData.get("description")     as string | null)?.trim() || undefined;
              if (!title || !maintenanceDate || !vehicleIdValue) {
                redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent("Title, maintenance date, and vehicle are required.")}`);
              }
              const res = await fetch(
                `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests/${id}?action=report-completion`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ title, description, maintenanceType: "PREVENTIVE", maintenanceDate, odometer: odometer ? Number(odometer) : undefined, serviceProvider, cost: cost ? Number(cost) : undefined, notes, vehicleId: vehicleIdValue }),
                },
              );
              if (res.ok) redirect(`/transport/maintenance/requests/${id}?success=completed`);
              const err = await res.json().catch(() => ({}));
              redirect(`/transport/maintenance/requests/${id}?error=${encodeURIComponent(err.error || "Failed to report completion.")}`);
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Title <span className="text-red-500">*</span></label>
                <input name="title" required className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Maintenance Date <span className="text-red-500">*</span></label>
                <input name="maintenanceDate" type="date" required className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Odometer Reading</label>
                <input name="odometer" type="number" step="0.01" min="0" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Service Provider</label>
                <input name="serviceProvider" placeholder="e.g. Auto Service Center" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Cost (ETB)</label>
                <input name="cost" type="number" step="0.01" min="0" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
                <textarea name="notes" rows={2} placeholder="Completion notes" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full" />
              </div>
            </div>
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">
              Report Maintenance Completion
            </button>
          </form>
        </section>
      )}
      </div>
    </main>
  );
}
