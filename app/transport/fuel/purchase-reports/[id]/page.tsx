import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EvidenceUploadPanel from "@/components/evidence/evidence-upload-panel";
import VerificationReportsSummaryPanel from "@/components/evidence/verification-reports-summary-panel";
import { getVerificationReportSummariesForParent } from "@/lib/evidence/verification-report-queries";
import { prisma } from "@/lib/prisma";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { evaluateEvidenceVerifierEligibility } from "@/lib/operational-lifecycle/responsibilities";
import {
  decideFuelRevisionAction,
  saveFuelDraftAction,
  submitFuelDraftAction,
} from "./actions";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function val(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function badgeClass(status: string): string {
  switch (status) {
    case "VERIFIED":
      return "border-emerald-200 bg-emerald-100 text-emerald-800";
    case "RETURNED":
      return "border-amber-200 bg-amber-100 text-amber-800";
    case "REJECTED":
      return "border-red-200 bg-red-100 text-red-800";
    case "SUBMITTED":
      return "border-blue-200 bg-blue-100 text-blue-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function readSnapshotString(
  snapshot: Record<string, unknown>,
  key: string,
): string {
  const v = snapshot[key];
  return typeof v === "string" ? v : v === null || v === undefined ? "—" : String(v);
}

export default async function FuelPurchaseReportDetailPage({
  params,
  searchParams,
}: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId || !isValidUuid(id)) {
    notFound();
  }

  const organizationId = context.organizationId;
  const report = await prisma.fuelPurchaseReport.findFirst({
    where: { id, organizationId, deletedAt: null },
    include: {
      vehicle: { select: { registrationNumber: true, fuelType: true } },
      fuelRequest: {
        select: {
          id: true,
          requestType: true,
          purpose: true,
          status: true,
          lifecycleStage: true,
          estimatedLiters: true,
          estimatedUnitPrice: true,
          estimatedTotalCost: true,
          requestedById: true,
          tripId: true,
        },
      },
      submittedBy: { select: { firstName: true, lastName: true, email: true } },
      revisions: {
        orderBy: { revisionNumber: "desc" },
        include: {
          submittedBy: { select: { firstName: true, lastName: true } },
          decision: {
            include: {
              decidedBy: { select: { firstName: true, lastName: true } },
            },
          },
          evidence: {
            select: {
              id: true,
              category: true,
              fileName: true,
              mimeType: true,
              sizeBytes: true,
            },
          },
        },
      },
    },
  });

  if (!report) notFound();

  const isOwner = report.fuelRequest.requestedById === context.userId;
  const canViewAll =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, {
      organizationId,
    });

  // Never expose DRAFT content to verifiers / non-owners
  if (report.status === "DRAFT" && !isOwner) {
    notFound();
  }
  if (!isOwner && !canViewAll) {
    notFound();
  }

  const draftAttachments = isOwner
    ? await prisma.expenditureEvidence.findMany({
        where: {
          organizationId,
          entityType: "fuel_purchase_report",
          entityId: report.id,
          revisionId: null,
        },
        orderBy: { uploadedAt: "desc" },
        select: {
          id: true,
          category: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
        },
      })
    : [];

  const latestRevision = report.revisions[0] ?? null;
  const latestSnapshot =
    latestRevision &&
    typeof latestRevision.payloadSnapshot === "object" &&
    latestRevision.payloadSnapshot !== null &&
    !Array.isArray(latestRevision.payloadSnapshot)
      ? (latestRevision.payloadSnapshot as Record<string, unknown>)
      : null;

  const wf = await prisma.approvalWorkflowInstance.findFirst({
    where: {
      organizationId,
      entityType: "FUEL_REQUEST",
      entityId: report.fuelRequest.id,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  const verifierCheck =
    report.status === "SUBMITTED" && latestRevision && !latestRevision.decision
      ? await evaluateEvidenceVerifierEligibility({
          organizationId,
          userId: context.userId,
          userOrganizationId: context.organizationId,
          domain: "FUEL",
          submittedById: latestRevision.submittedById,
          originalRequesterId: report.fuelRequest.requestedById,
          workflowInstanceId: wf?.id ?? null,
        })
      : { allowed: false as const };

  const verificationReports = await getVerificationReportSummariesForParent({
    organizationId,
    domain: "FUEL_PURCHASE_REPORT",
    parentReportId: report.id,
  });

  const isEditableByOwner =
    isOwner && (report.status === "DRAFT" || report.status === "RETURNED");
  const success = val(query.success);
  const error = val(query.error);

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/transport/fuel/purchase-reports"
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            &larr; Back to Fuel Purchase Reports
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-950">
            Fuel Evidence &amp; Verification
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass(report.status)}`}>
              Report: {report.status}
            </span>
            <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass(report.verificationStatus)}`}>
              Verification: {report.verificationStatus}
            </span>
            <span className="text-xs text-slate-500">
              Request lifecycle: <strong>{report.fuelRequest.lifecycleStage ?? "LEGACY"}</strong>
            </span>
          </div>
        </div>
      </header>

      {success ? (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {success}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      ) : null}

      <VerificationReportsSummaryPanel
        lifecycleStage={report.fuelRequest.lifecycleStage}
        requestStatus={report.fuelRequest.status}
        reports={verificationReports}
      />

      {latestRevision?.decision &&
      (latestRevision.decision.action === "RETURN" ||
        latestRevision.decision.action === "REJECT") ? (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 text-sm ${
            latestRevision.decision.action === "RETURN"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <strong>
            Revision #{latestRevision.revisionNumber}{" "}
            {latestRevision.decision.action === "RETURN"
              ? "returned for correction"
              : "rejected"}
            :
          </strong>{" "}
          {latestRevision.decision.reason ?? "No reason recorded."}
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Original Approved Fuel Request
          </h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div><dt className="text-slate-500">Type</dt><dd className="font-medium">{report.fuelRequest.requestType}</dd></div>
            <div><dt className="text-slate-500">Vehicle</dt><dd className="font-medium">{report.vehicle.registrationNumber} ({report.vehicle.fuelType})</dd></div>
            <div><dt className="text-slate-500">Trip ID</dt><dd className="font-mono text-xs">{report.fuelRequest.tripId ?? "Daily operation"}</dd></div>
            <div><dt className="text-slate-500">Approved Status</dt><dd className="font-medium">{report.fuelRequest.status}</dd></div>
            <div><dt className="text-slate-500">Estimated Liters</dt><dd className="font-medium">{report.fuelRequest.estimatedLiters.toString()} L</dd></div>
            <div><dt className="text-slate-500">Approved Total Limit</dt><dd className="font-medium">{report.fuelRequest.estimatedTotalCost.toString()}</dd></div>
            <div><dt className="text-slate-500">Purpose</dt><dd>{report.fuelRequest.purpose}</dd></div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            {latestRevision && report.status !== "DRAFT"
              ? `Current Submitted Revision #${latestRevision.revisionNumber} (Immutable Snapshot)`
              : "Current Draft Preview"}
          </h2>

          {latestSnapshot && report.status !== "DRAFT" ? (
            <>
              <dl className="mt-3 space-y-2 text-sm">
                <div><dt className="text-slate-500">Actual Liters</dt><dd className="font-medium">{readSnapshotString(latestSnapshot, "actualLiters")} L</dd></div>
                <div><dt className="text-slate-500">Actual Unit Price</dt><dd className="font-medium">{readSnapshotString(latestSnapshot, "actualUnitPrice")}</dd></div>
                <div><dt className="text-slate-500">Actual Total Cost</dt><dd className="font-medium">{readSnapshotString(latestSnapshot, "actualTotalCost")}</dd></div>
                <div><dt className="text-slate-500">Transaction Date</dt><dd>{readSnapshotString(latestSnapshot, "transactionDate")}</dd></div>
                <div><dt className="text-slate-500">Supplier</dt><dd className="font-medium">{readSnapshotString(latestSnapshot, "stationProvider")} ({readSnapshotString(latestSnapshot, "supplierPhone")})</dd></div>
                <div><dt className="text-slate-500">Receipt / Payment Ref</dt><dd>{readSnapshotString(latestSnapshot, "receiptNumber")} / {readSnapshotString(latestSnapshot, "paymentReference")}</dd></div>
              </dl>

              {latestRevision && latestRevision.evidence.length > 0 ? (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">Revision Attachments</p>
                  <ul className="mt-2 space-y-1 text-xs text-slate-700">
                    {latestRevision.evidence.map((e) => (
                      <li key={e.id} className="flex items-center gap-2">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold">{e.category}</span>
                        <a
                          href={`/api/v1/transport/evidence/${e.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-blue-700 hover:underline"
                        >
                          {e.fileName}
                        </a>
                        <span className="text-slate-400">({Math.ceil(e.sizeBytes / 1024)} KB)</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              This report is in <strong>{report.status}</strong> status. Update your draft fields below, attach the required receipt, and submit to create an immutable revision.
            </p>
          )}
        </div>
      </section>

      {isEditableByOwner ? (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {report.status === "RETURNED"
              ? "Correct & Resubmit Fuel Evidence Draft"
              : "Edit Fuel Evidence Draft"}
          </h2>

          <form action={saveFuelDraftAction} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input type="hidden" name="reportId" value={report.id} />
            <input type="hidden" name="fuelRequestId" value={report.fuelRequest.id} />

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Actual Liters *</label>
              <input name="actualLiters" type="number" step="0.001" min="0.001" required defaultValue={report.actualLiters.toString()} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Actual Unit Price *</label>
              <input name="actualUnitPrice" type="number" step="0.0001" min="0" required defaultValue={report.actualUnitPrice.toString()} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Actual Total Cost *</label>
              <input name="actualTotalCost" type="number" step="0.01" min="0" required defaultValue={report.actualTotalCost.toString()} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Supplier / Station *</label>
              <input name="stationProvider" required defaultValue={report.stationProvider ?? ""} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Supplier Phone *</label>
              <input name="supplierPhone" required defaultValue={report.supplierPhone ?? ""} placeholder="+2519..." className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Transaction Date *</label>
              <input name="transactionDate" type="datetime-local" required defaultValue={report.transactionDate.toISOString().slice(0, 16)} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Actual Odometer</label>
              <input name="actualOdometer" type="number" step="0.01" min="0" defaultValue={report.actualOdometer?.toString() ?? ""} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Receipt #</label>
              <input name="receiptNumber" defaultValue={report.receiptNumber ?? ""} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Payment Ref</label>
              <input name="paymentReference" defaultValue={report.paymentReference ?? ""} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <button type="submit" className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                Save Draft Changes
              </button>
            </div>
          </form>

          <EvidenceUploadPanel
            entityType="fuel_purchase_report"
            entityId={report.id}
            allowedCategories={["RECEIPT", "SUPPORTING_DOCUMENT"]}
            requiredCategories={["RECEIPT"]}
            attachments={draftAttachments}
            canEdit={true}
          />

          {report.status === "DRAFT" ? (
            <form action={submitFuelDraftAction} className="flex justify-end">
              <input type="hidden" name="reportId" value={report.id} />
              <input type="hidden" name="idempotencyKey" value={`fuel-${report.id}-rev-${report.currentRevisionNumber + 1}`} />
              <button
                type="submit"
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Submit Draft as Revision #{report.currentRevisionNumber + 1}
              </button>
            </form>
          ) : null}
        </section>
      ) : null}

      {verifierCheck.allowed && latestRevision && !latestRevision.decision ? (
        <section className="rounded-lg border border-blue-200 bg-blue-50/40 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Verify Revision #{latestRevision.revisionNumber}
          </h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <form action={decideFuelRevisionAction} className="flex items-center gap-2">
              <input type="hidden" name="reportId" value={report.id} />
              <input type="hidden" name="revisionId" value={latestRevision.id} />
              <input type="hidden" name="action" value="VERIFY" />
              <input name="reason" placeholder="Optional comment" className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <button type="submit" className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800">
                Verify
              </button>
            </form>
            <form action={decideFuelRevisionAction} className="flex items-center gap-2">
              <input type="hidden" name="reportId" value={report.id} />
              <input type="hidden" name="revisionId" value={latestRevision.id} />
              <input type="hidden" name="action" value="RETURN" />
              <input name="reason" required placeholder="Return reason (required)" className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <button type="submit" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-900 hover:bg-amber-100">
                Return
              </button>
            </form>
            <form action={decideFuelRevisionAction} className="flex items-center gap-2">
              <input type="hidden" name="reportId" value={report.id} />
              <input type="hidden" name="revisionId" value={latestRevision.id} />
              <input type="hidden" name="action" value="REJECT" />
              <input name="reason" required placeholder="Rejection reason (required)" className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <button type="submit" className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-800 hover:bg-rose-100">
                Reject
              </button>
            </form>
          </div>
        </section>
      ) : null}

      {report.revisions.length > 0 ? (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Revision &amp; Decision History</h2>
          <div className="mt-3 divide-y divide-slate-100">
            {report.revisions.map((rev, idx) => {
              const snap =
                typeof rev.payloadSnapshot === "object" &&
                rev.payloadSnapshot !== null &&
                !Array.isArray(rev.payloadSnapshot)
                  ? (rev.payloadSnapshot as Record<string, unknown>)
                  : {};
              return (
                <div key={rev.id} className="py-3 text-sm space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900">
                      Revision #{rev.revisionNumber}
                    </p>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${idx === 0 ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-600"}`}>
                      {idx === 0 ? "Current" : "Historical"}
                    </span>
                    <span className="text-xs text-slate-500">
                      Submitted {rev.submittedAt.toLocaleString()} by {rev.submittedBy.firstName} {rev.submittedBy.lastName}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {readSnapshotString(snap, "actualLiters")} L &times; {readSnapshotString(snap, "actualUnitPrice")} ={" "}
                    <strong>{readSnapshotString(snap, "actualTotalCost")}</strong> &middot;{" "}
                    {readSnapshotString(snap, "stationProvider")} ({readSnapshotString(snap, "supplierPhone")})
                  </p>
                  {rev.evidence.length > 0 ? (
                    <p className="text-xs text-slate-600">
                      Attachments:{" "}
                      {rev.evidence.map((e, i) => (
                        <span key={e.id}>
                          {i > 0 ? ", " : ""}
                          <a href={`/api/v1/transport/evidence/${e.id}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
                            [{e.category}] {e.fileName}
                          </a>
                        </span>
                      ))}
                    </p>
                  ) : null}
                  {rev.decision ? (
                    <p className="text-xs text-slate-700">
                      Decision: <strong>{rev.decision.action}</strong> by {rev.decision.decidedBy.firstName}{" "}
                      {rev.decision.decidedBy.lastName} ({rev.decision.decidedAt.toLocaleString()})
                      {rev.decision.reason ? ` — Reason: ${rev.decision.reason}` : ""}
                    </p>
                  ) : (
                    <p className="text-xs text-amber-700">Awaiting verification decision</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </main>
  );
}
