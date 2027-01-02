import Link from "next/link";
import { notFound } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { formatCurrencyAmount } from "@/components/energy/energy-badges";
import { getFuelRequestById } from "@/lib/fuel/request-service";
import FuelRequestTracker from "@/components/fuel/fuel-request-tracker";
import VerificationReportsSummaryPanel from "@/components/evidence/verification-reports-summary-panel";
import {
  getVerificationReportSummariesForRequest,
  isActiveOrganizationAdministrator,
} from "@/lib/evidence/verification-report-queries";
import { getApprovalCertificatesForRequest } from "@/lib/workflow/approval-certificate-service";
import { prisma } from "@/lib/prisma";
import {
  approveFuelRequestAction,
  rejectFuelRequestAction,
  resubmitFuelRequestAction,
} from "../actions";
import "../../../transport-detail-pages.css";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(v: string | undefined): v is string {
  return Boolean(
    v &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
  );
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date as string);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date as string);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PENDING:           "bg-amber-50 text-amber-700 border-amber-200",
    CHANGES_REQUESTED: "bg-amber-50 text-amber-800 border-amber-300",
    APPROVED:          "bg-emerald-50 text-emerald-700 border-emerald-200",
    PURCHASED:         "bg-emerald-50 text-emerald-700 border-emerald-200",
    FULFILLED:         "bg-emerald-50 text-emerald-700 border-emerald-200",
    REJECTED:          "bg-red-50 text-red-700 border-red-200",
    CANCELLED:         "bg-slate-100 text-slate-500 border-slate-200",
  };
  const label: Record<string, string> = {
    PENDING:           "Pending",
    CHANGES_REQUESTED: "Changes Requested",
    APPROVED:          "Approved",
    PURCHASED:         "Purchased",
    FULFILLED:         "Purchased",
    REJECTED:          "Rejected",
    CANCELLED:         "Cancelled",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[status] ?? "bg-slate-100 text-slate-500 border-slate-200"}`}
    >
      {label[status] ?? status}
    </span>
  );
}

function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <div className="mt-1 text-sm text-slate-900 dark:text-slate-100">{children}</div>
    </div>
  );
}

export default async function FuelRequestDetailPage({ params, searchParams }: Props) {
  const [{ id }, query, context] = await Promise.all([
    params,
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId || !isValidUuid(id)) notFound();

  const { organizationId, isSystemAdministrator } = context;
  const success = value(query.success);
  const error   = value(query.error);

  const hasViewPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW, { organizationId });

  let request: Awaited<ReturnType<typeof getFuelRequestById>> | null = null;
  let fetchError: string | null = null;

  if (hasViewPermission) {
    try {
      request = await getFuelRequestById(organizationId, id);
    } catch (err) {
      fetchError = err instanceof Error ? err.message : "Failed to load fuel request.";
    }
  } else {
    fetchError = "You do not have permission to view this fuel request.";
  }

  if (!request) {
    return (
      <main className="space-y-6 bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6 min-h-screen">
        <EnergyContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={organizationId}
          organizationName={undefined}
          organizations={[]}
        />
        <Link href="/transport/fuel/requests" className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-600 dark:bg-slate-700 px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-slate-700 dark:hover:bg-slate-600 hover:text-white/80 hover:shadow-lg cursor-pointer">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Fuel Requests
        </Link>
        <h1 className="text-2xl font-bold text-slate-950 dark:text-slate-50">Fuel Request</h1>
        {fetchError && (
          <p className="rounded-lg border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-800 dark:text-red-300">
            {fetchError}
          </p>
        )}
      </main>
    );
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

  const [verificationReports, fuelLifecycleRow, approvalCertificates] = await Promise.all([
    getVerificationReportSummariesForRequest({
      organizationId,
      domain: "FUEL_PURCHASE_REPORT",
      requestId: request.id,
      userId: context.userId,
      isSystemAdministrator,
      isOrganizationAdministrator,
      hasFuelViewPermission,
      hasMaintenanceViewPermission,
    }),
    prisma.fuelRequest.findFirst({
      where: { id: request.id, organizationId, deletedAt: null },
      select: { lifecycleStage: true, status: true },
    }),
    getApprovalCertificatesForRequest({
      organizationId,
      domain: "FUEL_REQUEST",
      requestId: request.id,
    }),
  ]);

  const canApprove = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_APPROVE, { organizationId });
  const canReject  = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_REJECT,  { organizationId });
  const canCancel  = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_CREATE,  { organizationId });

  const requesterName =
    [request.requestedBy?.firstName, request.requestedBy?.lastName]
      .filter(Boolean)
      .join(" ") || "—";
  const approverName =
    request.approvedBy
      ? [request.approvedBy.firstName, request.approvedBy.lastName]
          .filter(Boolean)
          .join(" ") || "—"
      : "—";

  const isPending  = request.status === "PENDING";
  const isChangesRequested = request.status === "CHANGES_REQUESTED";
  const isApproved = request.status === "APPROVED";
  const isRejected = request.status === "REJECTED";
  const isPurchased =
    request.status === "PURCHASED" || request.status === "FULFILLED";
  const hasPurchaseAction = Boolean((request as { purchaseActionAt?: Date | null }).purchaseActionAt);
  const canResubmit =
    isChangesRequested &&
    request.requestedById === context.userId &&
    !hasPurchaseAction;

  const latestChangesDecision = isChangesRequested
    ? await prisma.approvalWorkflowInstance
        .findFirst({
          where: {
            organizationId,
            entityType: "FUEL_REQUEST",
            entityId: id,
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            decisions: {
              where: { decisionType: "REQUEST_CHANGES" },
              orderBy: { decidedAt: "desc" },
              take: 1,
              select: {
                comment: true,
                decidedAt: true,
                approver: { select: { firstName: true, lastName: true } },
              },
            },
          },
        })
        .then((inst) => ({
          instanceId: inst?.id ?? null,
          decision: inst?.decisions[0] ?? null,
        }))
    : null;

  const requestedDateInputValue = request.requestedDate
    ? new Date(request.requestedDate).toISOString().slice(0, 10)
    : "";

  return (
    <main className="mx-auto max-w-4xl space-y-6 bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      {/* ── Toast feedback ──────────────────────────────────────────────────── */}
      {success === "approved" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          <svg className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Fuel request approved.
        </div>
      )}
      {success === "rejected" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <svg className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M8 5v3.5M8 10.5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          Fuel request rejected.
        </div>
      )}
      {success === "cancelled" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
          Fuel request cancelled.
        </div>
      )}
      {success === "resubmitted" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          Fuel request updated and resubmitted for approval.
        </div>
      )}
      {success === "resubmitted_approved" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          Fuel request resubmitted and automatically approved (all conflicting stages skipped to prevent self-approval). Purchase must be confirmed separately.
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}

      {/* ── Page header ─────────────────────────────────────────────────────── */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="w-full">
          <Link
            href="/transport/fuel/requests"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-600 dark:bg-slate-700 px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-slate-700 dark:hover:bg-slate-600 hover:text-white/80 hover:shadow-lg cursor-pointer"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Back to Fuel Requests
          </Link>
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <svg className="h-7 w-7 text-blue-600 dark:text-blue-400" viewBox="0 0 24 24" fill="none">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z" fill="currentColor" opacity="0.3"/>
                <path d="M12 6v6l4 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <h1 className="text-2xl font-bold text-slate-950 dark:text-slate-50">
                Fuel Request{" "}
                <span className="font-mono text-lg text-slate-500 dark:text-slate-400">
                  {id.slice(0, 8).toUpperCase()}
                </span>
              </h1>
            </div>
            <StatusBadge status={request.status} />
          </div>
          {request.purpose && (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{request.purpose}</p>
          )}
        </div>
      </header>

      {/* ── Request progress tracker - PRIMARY FOCUS ────────────────────────── */}
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="mb-5">
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Request Tracking</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Monitor approval workflow and fulfillment status</p>
        </div>
        <FuelRequestTracker
          status={request.status}
          createdAt={request.createdAt}
          approvedAt={request.approvedAt}
          purchaseActionAt={(request as any).purchaseActionAt ?? null}
          rejectionReason={request.rejectionReason ?? null}
          rejectedAt={isRejected ? request.approvedAt : null}
        />
      </section>

      {/* ── Quick Request Summary ─────────────────────────────────────────── */}
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="mb-4">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Request Summary</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Key details for this fuel request</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <InfoRow label="Vehicle">
            {request.vehicle?.registrationNumber || "—"}
          </InfoRow>
          <InfoRow label="Driver">{requesterName}</InfoRow>
          <InfoRow label="Fuel Type">{request.fuelType}</InfoRow>
          <InfoRow label="Request Type">
            {request.requestType === "TRIP_BASED" ? "Trip-based" : "Daily operation"}
          </InfoRow>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <InfoRow label="Quantity">
            {Number(request.estimatedLiters).toLocaleString("en-US", {
              maximumFractionDigits: 3,
            })}{" "}
            {request.fuelType?.toUpperCase() === "ELECTRICITY" ? "kWh" : "L"}
          </InfoRow>
          <InfoRow label="Unit Price">
            {request.estimatedUnitPrice
              ? `${formatCurrencyAmount(request.estimatedUnitPrice)} ETB`
              : "—"}
          </InfoRow>
          <InfoRow label="Total Cost">
            <span className="font-semibold text-base">
              {formatCurrencyAmount(request.estimatedTotalCost)} ETB
            </span>
          </InfoRow>
          <InfoRow label="Submitted">
            {formatDateTime(request.createdAt)}
          </InfoRow>
        </div>
      </section>

      {/* ── Workflow Decision History ────────────────────────────────────── */}
      {(request.approvedAt || isRejected) && (
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              {isRejected ? "Rejection Details" : "Approval Details"}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {isRejected 
                ? "Why this request was rejected" 
                : "Authorization record for this fuel request"}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <InfoRow label="Decision">
              <StatusBadge status={request.status} />
            </InfoRow>
            <InfoRow label="Decided By">{approverName}</InfoRow>
            <InfoRow label="Decided At">{formatDateTime(request.approvedAt)}</InfoRow>
          </div>
          {isRejected && request.rejectionReason && (
            <div className="mt-4 rounded-lg bg-red-50 dark:bg-red-900/20 px-4 py-3 border border-red-200 dark:border-red-700/60">
              <p className="text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400 mb-2 flex items-center gap-2">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
                Rejection Reason
              </p>
              <p className="text-sm text-red-900 dark:text-red-200 font-medium">{request.rejectionReason}</p>
            </div>
          )}
        </section>
      )}

      {/* ── Purchase Fulfillment Status ────────────────────────────────────── */}
      {isPurchased && (request as any).purchaseActionAt && (
        <section className="rounded-2xl border border-emerald-200/60 dark:border-emerald-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <h2 className="mb-4 text-xl font-bold text-slate-800 dark:text-slate-100">Purchase Fulfillment</h2>
          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 px-4 py-4 border border-emerald-200 dark:border-emerald-700/60">
            <div className="flex items-start gap-3 mb-3">
              <svg className="h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  ✓ Fuel Purchase Confirmed
                </p>
                <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">
                  Driver confirmed purchase on{" "}
                  <span className="font-semibold">
                    {formatDateTime((request as any).purchaseActionAt)}
                  </span>
                </p>
              </div>
            </div>
            <div className="mt-3">
              <Link
                href="/transport/fuel/purchase-reports"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-emerald-600/75 to-emerald-700/75 dark:from-emerald-500/75 dark:to-emerald-600/75 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-all hover:from-emerald-600/50 hover:to-emerald-700/50 dark:hover:from-emerald-500/50 dark:hover:to-emerald-600/50 hover:text-white/80 hover:shadow-md"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                View Purchase Reports
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── Approval Documentation ────────────────────────────────────── */}
      {approvalCertificates.length > 0 && (
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30 space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Approval Certificates
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Official signed approval documents for audit and compliance
            </p>
          </div>
          <ul className="space-y-2">
            {approvalCertificates.map((cert) => (
              <li
                key={cert.id}
                className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-4 py-3 shadow-md dark:shadow-lg dark:shadow-black/20"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <svg className="h-5 w-5 text-indigo-600 dark:text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                      </svg>
                      <span className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100">
                        {cert.certificateNumber}
                      </span>
                      <span className="rounded bg-indigo-100 dark:bg-indigo-900/40 px-2 py-0.5 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
                        Version {cert.versionNumber}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Approval Cycle #{cert.cycleNumber} · {cert.approvalMode} Mode
                    </div>
                  </div>
                  <Link
                    href={`/transport/approval-certificates/${cert.id}`}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-all hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    View Certificate
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(fuelLifecycleRow?.lifecycleStage || verificationReports.length > 0) && (
        <VerificationReportsSummaryPanel
          lifecycleStage={fuelLifecycleRow?.lifecycleStage ?? null}
          requestStatus={fuelLifecycleRow?.status ?? request.status}
          reports={verificationReports}
        />
      )}

      {/* ── Change Request Workflow ──────────────────────────────────────────── */}
      {isChangesRequested && (
        <section className="rounded-2xl border border-amber-200/60 dark:border-amber-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30 space-y-5">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">
              <span className="inline-flex items-center gap-2">
                <svg className="h-6 w-6 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                Changes Requested
              </span>
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              An approver has requested modifications before this request can be approved
            </p>
          </div>
          
          <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 px-4 py-4 border border-amber-200 dark:border-amber-700/60">
            {latestChangesDecision?.decision ? (
              <>
                <div className="flex items-start gap-3">
                  <svg className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                  </svg>
                  <div className="flex-1">
                    <p className="text-sm font-bold text-amber-900 dark:text-amber-200 mb-2">Approver's Feedback:</p>
                    <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-medium bg-white dark:bg-slate-800/60 px-3 py-2 rounded border border-amber-200 dark:border-amber-700/40">
                      {latestChangesDecision.decision.comment || "Please review and update this request."}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    Requested by{" "}
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {[
                        latestChangesDecision.decision.approver.firstName,
                        latestChangesDecision.decision.approver.lastName,
                      ]
                        .filter(Boolean)
                        .join(" ") || "Approver"}
                    </span>
                  </span>
                  <span>•</span>
                  <span>{formatDateTime(latestChangesDecision.decision.decidedAt)}</span>
                  {latestChangesDecision.instanceId && (
                    <>
                      <span>•</span>
                      <Link
                        href={`/approvals/${latestChangesDecision.instanceId}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-3 py-1 text-xs font-semibold text-white shadow-md transition-all hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-sm"
                      >
                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        View Full Workflow
                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </Link>
                    </>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-amber-800 dark:text-amber-400 font-medium">
                An approver requested changes before this request can proceed.
              </p>
            )}
          </div>

          {canResubmit && (
            <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
              <form action={resubmitFuelRequestAction} className="space-y-4">
                <input type="hidden" name="requestId" value={request.id} />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Edit &amp; Resubmit Request
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Update the requested details below to start a new approval cycle on the existing workflow instance. Previous review history is preserved.
                  </p>
                </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="resubmit-purpose" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Purpose <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="resubmit-purpose"
                    name="purpose"
                    type="text"
                    required
                    minLength={3}
                    maxLength={200}
                    defaultValue={request.purpose}
                    className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-liters" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estimated Quantity ({request.fuelType?.toUpperCase() === "ELECTRICITY" ? "kWh" : "L"}) <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="resubmit-liters"
                    name="estimatedLiters"
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    readOnly={request.requestType === "TRIP_BASED"}
                    defaultValue={request.estimatedLiters.toString()}
                    className={`w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 ${request.requestType === "TRIP_BASED" ? "opacity-60 cursor-not-allowed" : ""}`}
                  />
                  {request.requestType === "TRIP_BASED" && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Preserved from the trip-based fuel calculation.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="resubmit-unit-price" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estimated Unit Price (ETB)
                  </label>
                  <input
                    id="resubmit-unit-price"
                    name="estimatedUnitPrice"
                    type="number"
                    step="0.0001"
                    min="0"
                    readOnly={request.requestType === "TRIP_BASED"}
                    defaultValue={request.estimatedUnitPrice ? request.estimatedUnitPrice.toString() : ""}
                    className={`w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 ${request.requestType === "TRIP_BASED" ? "opacity-60 cursor-not-allowed" : ""}`}
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-total-cost" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estimated Total Cost (ETB)
                  </label>
                  <input
                    id="resubmit-total-cost"
                    name="estimatedTotalCost"
                    type="number"
                    step="0.01"
                    min="0"
                    readOnly={request.requestType === "TRIP_BASED"}
                    defaultValue={request.estimatedTotalCost.toString()}
                    className={`w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400 ${request.requestType === "TRIP_BASED" ? "opacity-60 cursor-not-allowed" : ""}`}
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-odometer" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Current Odometer (km)
                  </label>
                  <input
                    id="resubmit-odometer"
                    name="currentOdometer"
                    type="number"
                    step="0.01"
                    min="0.01"
                    defaultValue={request.currentOdometer ? request.currentOdometer.toString() : ""}
                    className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Requested Date
                  </label>
                  <input
                    id="resubmit-date"
                    name="requestedDate"
                    type="date"
                    defaultValue={requestedDateInputValue}
                    className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="resubmit-comment" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Resubmission Notes (Optional)
                  </label>
                  <textarea
                    id="resubmit-comment"
                    name="comment"
                    rows={2}
                    placeholder="Summarize what you updated for the approver..."
                    className="w-full rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:focus:ring-blue-400"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-all hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  Save &amp; Resubmit for Approval
                </button>
              </div>
              </form>
            </div>
          )}
        </section>
      )}

      {/* ── Manager Review Actions ─────────────────────────────────────────── */}
      {isPending && (canApprove || canReject) && (
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-5">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              <span className="inline-flex items-center gap-2">
                <svg className="h-6 w-6 text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Approval Decision Required
              </span>
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              <span className="font-semibold">Important:</span> Approval authorizes the driver to purchase fuel. The driver must separately confirm the actual purchase after it's complete.
            </p>
          </div>

          <div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
            <div className="flex flex-col gap-4">
              {/* Approve */}
              {canApprove && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                    ✓ Approve Request
                  </label>
                  <form action={approveFuelRequestAction}>
                    <input type="hidden" name="requestId" value={id} />
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-emerald-600/75 to-emerald-700/75 dark:from-emerald-500/75 dark:to-emerald-600/75 px-5 py-3 text-sm font-semibold text-white shadow-lg transition-all hover:from-emerald-600/50 hover:to-emerald-700/50 dark:hover:from-emerald-500/50 dark:hover:to-emerald-600/50 hover:text-white/80 hover:shadow-md"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                      Approve Fuel Request
                    </button>
                  </form>
                </div>
              )}

              {/* Reject */}
              {canReject && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                    ✗ Reject Request
                  </label>
                  <form action={rejectFuelRequestAction} className="space-y-3">
                    <input type="hidden" name="requestId" value={id} />
                    <div>
                      <label htmlFor={`reject-reason-${id}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Rejection reason <span className="text-red-500">*</span>
                      </label>
                      <input
                        id={`reject-reason-${id}`}
                        name="rejectionReason"
                        type="text"
                        required
                        minLength={3}
                        placeholder="Explain why this request cannot be approved…"
                        className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-red-400 dark:focus:border-red-400 focus:outline-none focus:ring-1 focus:ring-red-400 dark:focus:ring-red-400"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg border-2 border-red-300 dark:border-red-700/60 bg-white dark:bg-slate-800 px-5 py-3 text-sm font-semibold text-red-700 dark:text-red-400 shadow-sm transition-all hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-700/80 dark:hover:text-red-400/80 hover:shadow-md"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                      </svg>
                      Reject Fuel Request
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Pending Approval Status ─────────────────────────────────────── */}
      {isApproved && !(request as any).purchaseActionAt && (
        <section className="rounded-2xl border border-blue-200/60 dark:border-blue-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <h2 className="mb-4 text-xl font-bold text-slate-800 dark:text-slate-100">Awaiting Driver Action</h2>
          <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 px-4 py-4 border border-blue-200 dark:border-blue-700/60">
            <div className="flex items-start gap-3">
              <svg className="mt-0.5 h-6 w-6 shrink-0 text-blue-500 dark:text-blue-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <circle cx="12" cy="12" r="10"/>
                <path d="M12 6v6l4 2"/>
              </svg>
              <div>
                <p className="text-sm font-bold text-blue-900 dark:text-blue-300">Request Approved — Pending Purchase</p>
                <p className="mt-2 text-sm text-blue-700 dark:text-blue-400">
                  This request has been authorized. The driver can now proceed to purchase fuel and must confirm the transaction from their dashboard. Once confirmed, this request will appear in the Fuel Purchase Reports.
                </p>
                <div className="mt-3 rounded-lg bg-blue-100 dark:bg-blue-900/40 px-3 py-2 border-l-4 border-blue-500 dark:border-blue-400">
                  <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                    💡 Next Step: Driver must complete the purchase and mark it as fulfilled
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Cancel (PENDING only, for authorized users) ─────────────────────── */}
      {isPending && canCancel && (
        <div className="text-right">
          <Link
            href={`/api/v1/transport/fuel/requests/${id}?action=cancel`}
            className="text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:underline"
          >
            Cancel this request
          </Link>
        </div>
      )}
    </main>
  );
}
