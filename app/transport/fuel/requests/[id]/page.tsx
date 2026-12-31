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
    <div className="rounded-lg bg-slate-50 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <div className="mt-1 text-sm text-slate-900">{children}</div>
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
      <main className="space-y-6 p-4 sm:p-6">
        <EnergyContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={organizationId}
          organizationName={undefined}
          organizations={[]}
        />
        <Link href="/transport/fuel/requests" className="text-sm font-semibold text-blue-700 hover:underline">
          ← Back to Fuel Requests
        </Link>
        <h1 className="text-2xl font-bold text-slate-950">Fuel Request</h1>
        {fetchError && (
          <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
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
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      {/* ── Toast feedback ──────────────────────────────────────────────────── */}
      {success === "approved" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <svg className="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Fuel request approved.
        </div>
      )}
      {success === "rejected" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <svg className="h-4 w-4 shrink-0 text-amber-500" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M8 5v3.5M8 10.5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          Fuel request rejected.
        </div>
      )}
      {success === "cancelled" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Fuel request cancelled.
        </div>
      )}
      {success === "resubmitted" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Fuel request updated and resubmitted for approval.
        </div>
      )}
      {success === "resubmitted_approved" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Fuel request resubmitted and automatically approved (all conflicting stages skipped to prevent self-approval). Purchase must be confirmed separately.
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* ── Page header ─────────────────────────────────────────────────────── */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <Link
            href="/transport/fuel/requests"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Fuel Requests
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-950">
              Fuel Request{" "}
              <span className="font-mono text-lg text-slate-500">
                {id.slice(0, 8).toUpperCase()}
              </span>
            </h1>
            <StatusBadge status={request.status} />
          </div>
          {request.purpose && (
            <p className="mt-1 text-sm text-slate-500">{request.purpose}</p>
          )}
        </div>
      </header>

      {/* ── Request details ─────────────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-sm font-semibold text-slate-700">Request Details</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <InfoRow label="Vehicle">
            {request.vehicle?.registrationNumber || "—"}
          </InfoRow>
          <InfoRow label="Driver">{requesterName}</InfoRow>
          <InfoRow label="Request Type">
            {request.requestType === "TRIP_BASED" ? "Trip-based" : "Daily operation"}
          </InfoRow>
          <InfoRow label="Fuel Type">{request.fuelType}</InfoRow>
          <InfoRow label="Estimated Quantity">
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
          <InfoRow label="Estimated Total Cost">
            <span className="font-semibold">
              {formatCurrencyAmount(request.estimatedTotalCost)} ETB
            </span>
          </InfoRow>
          <InfoRow label="Requested Date">
            {formatDate(request.requestedDate)}
          </InfoRow>
          <InfoRow label="Submitted">{formatDateTime(request.createdAt)}</InfoRow>
        </div>
      </section>

      {/* ── Request progress tracker ────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-5 text-sm font-semibold text-slate-700">Request Progress</h2>
        <FuelRequestTracker
          status={request.status}
          createdAt={request.createdAt}
          approvedAt={request.approvedAt}
          purchaseActionAt={(request as any).purchaseActionAt ?? null}
          rejectionReason={request.rejectionReason ?? null}
          rejectedAt={isRejected ? request.approvedAt : null}
        />
      </section>

      {/* ── Approval / rejection history ────────────────────────────────────── */}
      {(request.approvedAt || isRejected) && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-sm font-semibold text-slate-700">Decision Record</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <InfoRow label="Decision">
              <StatusBadge status={request.status} />
            </InfoRow>
            <InfoRow label="Decided By">{approverName}</InfoRow>
            <InfoRow label="Decided At">{formatDateTime(request.approvedAt)}</InfoRow>
          </div>
          {isRejected && request.rejectionReason && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-red-600">
                Rejection Reason
              </p>
              <p className="mt-1 text-sm text-red-900">{request.rejectionReason}</p>
            </div>
          )}
        </section>
      )}

      {/* ── Purchase confirmation record ────────────────────────────────────── */}
      {isPurchased && (request as any).purchaseActionAt && (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 shadow-xs">
          <h2 className="mb-1 text-sm font-semibold text-emerald-800">Purchase Confirmed</h2>
          <p className="text-sm text-emerald-700">
            Purchase confirmed on{" "}
            <span className="font-semibold">
              {formatDateTime((request as any).purchaseActionAt)}
            </span>
            .
          </p>
          <div className="mt-3">
            <Link
              href="/transport/fuel/purchase-reports"
              className="text-sm font-semibold text-emerald-800 hover:underline"
            >
              View in Purchase Reports →
            </Link>
          </div>
        </section>
      )}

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

      {(fuelLifecycleRow?.lifecycleStage || verificationReports.length > 0) && (
        <VerificationReportsSummaryPanel
          lifecycleStage={fuelLifecycleRow?.lifecycleStage ?? null}
          requestStatus={fuelLifecycleRow?.status ?? request.status}
          reports={verificationReports}
        />
      )}

      {/* ── Changes requested feedback & requester edit/resubmit form ──────── */}
      {isChangesRequested && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-6 shadow-xs space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-amber-900">
              Changes Requested by Approver
            </h2>
            {latestChangesDecision?.decision ? (
              <div className="mt-2 rounded-lg border border-amber-200 bg-white p-4 text-sm text-slate-800">
                <p className="whitespace-pre-wrap">
                  {latestChangesDecision.decision.comment || "Please review and update this request."}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Requested by{" "}
                  <span className="font-medium text-slate-700">
                    {[
                      latestChangesDecision.decision.approver.firstName,
                      latestChangesDecision.decision.approver.lastName,
                    ]
                      .filter(Boolean)
                      .join(" ") || "Approver"}
                  </span>{" "}
                  on {formatDateTime(latestChangesDecision.decision.decidedAt)}
                  {latestChangesDecision.instanceId && (
                    <>
                      {" "}•{" "}
                      <Link
                        href={`/approvals/${latestChangesDecision.instanceId}`}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        View Workflow Timeline
                      </Link>
                    </>
                  )}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-xs text-amber-800">
                An approver requested changes before this request can proceed.
              </p>
            )}
          </div>

          {canResubmit && (
            <form action={resubmitFuelRequestAction} className="space-y-4 rounded-lg border border-amber-200 bg-white p-5">
              <input type="hidden" name="requestId" value={request.id} />
              <h3 className="text-sm font-semibold text-slate-900">
                Edit &amp; Resubmit Request
              </h3>
              <p className="text-xs text-slate-500">
                Update the requested details below to start a new approval cycle on the existing workflow instance. Previous review history is preserved.
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="resubmit-purpose" className="block text-xs font-semibold text-slate-700 mb-1">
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
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-liters" className="block text-xs font-semibold text-slate-700 mb-1">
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
                    className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${request.requestType === "TRIP_BASED" ? "bg-slate-50 text-slate-600" : ""}`}
                  />
                  {request.requestType === "TRIP_BASED" && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Preserved from the trip-based fuel calculation.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="resubmit-unit-price" className="block text-xs font-semibold text-slate-700 mb-1">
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
                    className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${request.requestType === "TRIP_BASED" ? "bg-slate-50 text-slate-600" : ""}`}
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-total-cost" className="block text-xs font-semibold text-slate-700 mb-1">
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
                    className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${request.requestType === "TRIP_BASED" ? "bg-slate-50 text-slate-600" : ""}`}
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-odometer" className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Odometer (km)
                  </label>
                  <input
                    id="resubmit-odometer"
                    name="currentOdometer"
                    type="number"
                    step="0.01"
                    min="0.01"
                    defaultValue={request.currentOdometer ? request.currentOdometer.toString() : ""}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="resubmit-date" className="block text-xs font-semibold text-slate-700 mb-1">
                    Requested Date
                  </label>
                  <input
                    id="resubmit-date"
                    name="requestedDate"
                    type="date"
                    defaultValue={requestedDateInputValue}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="resubmit-comment" className="block text-xs font-semibold text-slate-700 mb-1">
                    Resubmission Notes (Optional)
                  </label>
                  <textarea
                    id="resubmit-comment"
                    name="comment"
                    rows={2}
                    placeholder="Summarize what you updated for the approver..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Save &amp; Resubmit for Approval
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* ── Manager approval actions (PENDING only) ─────────────────────────── */}
      {isPending && (canApprove || canReject) && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-1 text-sm font-semibold text-slate-700">Review this Request</h2>
          <p className="mb-5 text-xs text-slate-500">
            Approval authorises the driver to purchase fuel. It does not confirm
            that fuel was bought. The driver must confirm purchase separately.
          </p>

          <div className="flex flex-wrap items-start gap-4">
            {/* Approve */}
            {canApprove && (
              <form action={approveFuelRequestAction}>
                <input type="hidden" name="requestId" value={id} />
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                >
                  <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  Approve
                </button>
              </form>
            )}

            {/* Reject */}
            {canReject && (
              <form action={rejectFuelRequestAction} className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <input type="hidden" name="requestId" value={id} />
                <div className="flex flex-col gap-1">
                  <label htmlFor={`reject-reason-${id}`} className="text-xs font-medium text-slate-600">
                    Rejection reason <span className="text-red-500">*</span>
                  </label>
                  <input
                    id={`reject-reason-${id}`}
                    name="rejectionReason"
                    type="text"
                    required
                    minLength={3}
                    placeholder="Reason for rejecting this request…"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-red-400 focus:outline-none focus:ring-1 focus:ring-red-400 sm:w-72"
                  />
                </div>
                <button
                  type="submit"
                  className="mt-5 inline-flex items-center gap-2 self-start rounded-lg border border-red-300 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 shadow-sm transition-colors hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 sm:mt-0 sm:self-auto"
                  style={{ marginTop: "auto" }}
                >
                  <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                  </svg>
                  Reject
                </button>
              </form>
            )}
          </div>
        </section>
      )}

      {/* ── Approved — awaiting driver purchase confirmation ─────────────────── */}
      {isApproved && !(request as any).purchaseActionAt && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
          <div className="flex items-start gap-3">
            <svg className="mt-0.5 h-5 w-5 shrink-0 text-blue-500" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/>
              <path d="M8 7v4M8 5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
            <div>
              <p className="text-sm font-semibold text-blue-900">Approved — awaiting driver purchase confirmation</p>
              <p className="mt-1 text-xs text-blue-700">
                The driver will confirm purchase from their dashboard. Once confirmed,
                this request will appear in the Fuel Purchase Reports.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ── Cancel (PENDING only, for authorized users) ─────────────────────── */}
      {isPending && canCancel && (
        <div className="text-right">
          <form action={approveFuelRequestAction}>
            {/* We route cancel through the API directly — just a link is cleaner */}
          </form>
          <Link
            href={`/api/v1/transport/fuel/requests/${id}?action=cancel`}
            className="text-xs text-slate-400 hover:text-slate-600 hover:underline"
          >
            Cancel this request
          </Link>
        </div>
      )}
    </main>
  );
}
