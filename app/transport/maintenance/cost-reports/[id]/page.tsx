import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EvidenceUploadPanel from "@/components/evidence/evidence-upload-panel";
import VerificationReportsSummaryPanel from "@/components/evidence/verification-reports-summary-panel";
import { getVerificationReportSummariesForParent } from "@/lib/evidence/verification-report-queries";
import MaintenancePartsEditor, {
  type PartRowDraft,
} from "@/components/evidence/maintenance-parts-editor";
import { prisma } from "@/lib/prisma";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { evaluateEvidenceVerifierEligibility } from "@/lib/operational-lifecycle/responsibilities";
import {
  decideMaintenanceRevisionAction,
  saveMaintenanceDraftAction,
  submitMaintenanceDraftAction,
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

function getVerificationBadgeClass(status: string): string {
  switch (status) {
    case "VERIFIED": return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "RETURNED": return "bg-amber-100 text-amber-800 border-amber-200";
    case "REJECTED": return "bg-red-100 text-red-800 border-red-200";
    default: return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function readSnapshotString(
  snapshot: Record<string, unknown>,
  key: string,
): string {
  const v = snapshot[key];
  return typeof v === "string" ? v : v === null || v === undefined ? "—" : String(v);
}

export default async function MaintenanceCostReportDetailPage({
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
  const report = await prisma.maintenanceCostReport.findFirst({
    where: { id, organizationId, deletedAt: null },
    include: {
      vehicle: { select: { registrationNumber: true } },
      maintenanceRequest: {
        select: {
          id: true,
          title: true,
          description: true,
          maintenanceType: true,
          status: true,
          executionStatus: true,
          lifecycleStage: true,
          estimatedCost: true,
          requestedById: true,
          preventiveOccurrence: {
            select: { id: true, workOrderNumber: true },
          },
        },
      },
      revisions: {
        orderBy: { revisionNumber: "desc" },
        include: {
          submittedBy: { select: { firstName: true, lastName: true } },
          parts: true,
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

  const isOwner = report.maintenanceRequest.requestedById === context.userId;
  const canViewAll =
    context.isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
      organizationId,
    });

  if (report.status === "DRAFT" && !isOwner) notFound();
  if (!isOwner && !canViewAll) notFound();

  const draftAttachments = isOwner
    ? await prisma.expenditureEvidence.findMany({
        where: {
          organizationId,
          entityType: "maintenance_cost_report",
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
      entityType: "MAINTENANCE_REQUEST",
      entityId: report.maintenanceRequest.id,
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
          domain: "MAINTENANCE",
          submittedById: latestRevision.submittedById,
          originalRequesterId: report.maintenanceRequest.requestedById,
          workflowInstanceId: wf?.id ?? null,
        })
      : { allowed: false as const };

  const initialParts: PartRowDraft[] = latestRevision
    ? latestRevision.parts.map((p) => ({
        partName: p.partName,
        partNumber: p.partNumber ?? "",
        quantity: p.quantity.toString(),
        unitPrice: p.unitPrice.toString(),
        notes: p.notes ?? "",
      }))
    : [];

  const verificationReports = await getVerificationReportSummariesForParent({
    organizationId,
    domain: "MAINTENANCE_COST_REPORT",
    parentReportId: report.id,
  });

  const isEditableByOwner =
    isOwner && (report.status === "DRAFT" || report.status === "RETURNED");
  const success = val(query.success);
  const error = val(query.error);

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header>
        <Link
          href="/transport/maintenance/cost-reports"
          className="text-sm font-medium text-blue-700 hover:underline"
        >
          &larr; Back to Maintenance Cost Reports
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Maintenance Evidence &amp; Verification
        </h1>
        <p className="text-sm text-slate-600">
          Report status: <strong>{report.status}</strong> &middot; Verification:{" "}
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${getVerificationBadgeClass(report.verificationStatus)}`}>
            {report.verificationStatus}
          </span>{" "}
          &middot; Request lifecycle:{" "}
          <strong>{report.maintenanceRequest.lifecycleStage ?? "LEGACY"}</strong>
        </p>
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
        lifecycleStage={report.maintenanceRequest.lifecycleStage}
        requestStatus={report.maintenanceRequest.status}
        executionStatus={report.maintenanceRequest.executionStatus}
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
            Original Approved Maintenance Request
          </h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div><dt className="text-slate-500">Classification</dt><dd className="font-medium">{report.maintenanceRequest.maintenanceType}</dd></div>
            <div><dt className="text-slate-500">Vehicle</dt><dd className="font-medium">{report.vehicle.registrationNumber}</dd></div>
            <div><dt className="text-slate-500">Title</dt><dd className="font-medium">{report.maintenanceRequest.title}</dd></div>
            <div><dt className="text-slate-500">Approved Scope</dt><dd>{report.maintenanceRequest.description ?? "—"}</dd></div>
            <div><dt className="text-slate-500">Approval / Execution</dt><dd>{report.maintenanceRequest.status} / {report.maintenanceRequest.executionStatus}</dd></div>
            <div><dt className="text-slate-500">Approved Cost Limit</dt><dd>{report.maintenanceRequest.estimatedCost?.toString() ?? "—"}</dd></div>
            {report.maintenanceRequest.preventiveOccurrence?.workOrderNumber ? (
              <div>
                <dt className="text-slate-500">Work Order</dt>
                <dd>
                  <Link
                    href={`/transport/maintenance/work-orders/${report.maintenanceRequest.preventiveOccurrence.id}`}
                    className="text-blue-700 hover:underline"
                  >
                    {report.maintenanceRequest.preventiveOccurrence.workOrderNumber}
                  </Link>
                </dd>
              </div>
            ) : null}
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
                <div><dt className="text-slate-500">Actual Total Cost</dt><dd className="font-medium">{readSnapshotString(latestSnapshot, "actualCost")}</dd></div>
                <div>
                  <dt className="text-slate-500">Parts / Labour / Other</dt>
                  <dd>
                    {readSnapshotString(latestSnapshot, "partsCost")} /{" "}
                    {readSnapshotString(latestSnapshot, "labourCost")} /{" "}
                    {readSnapshotString(latestSnapshot, "otherCharges")}
                  </dd>
                </div>
                <div><dt className="text-slate-500">Service Provider</dt><dd>{readSnapshotString(latestSnapshot, "serviceProvider")} ({readSnapshotString(latestSnapshot, "serviceProviderPhone")})</dd></div>
                <div><dt className="text-slate-500">Service Date</dt><dd>{readSnapshotString(latestSnapshot, "serviceDate")}</dd></div>
                <div><dt className="text-slate-500">Days in Garage</dt><dd>{readSnapshotString(latestSnapshot, "daysInGarage")}</dd></div>
                <div><dt className="text-slate-500">Work Report</dt><dd className="whitespace-pre-wrap">{readSnapshotString(latestSnapshot, "workReport")}</dd></div>
              </dl>

              {latestRevision && latestRevision.parts.length > 0 ? (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">Purchased Parts (Immutable)</p>
                  <ul className="mt-2 space-y-1 text-xs text-slate-700">
                    {latestRevision.parts.map((p) => (
                      <li key={p.id}>
                        {p.partName} {p.partNumber ? `(#${p.partNumber})` : ""} — {p.quantity.toString()} &times; {p.unitPrice.toString()} = <strong>{p.totalPrice.toString()}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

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
              Complete the draft details, itemized parts, work report, and required evidence attachments (Receipt, Before Image, After Image) below, then submit to create an immutable revision.
            </p>
          )}
        </div>
      </section>

      {isEditableByOwner ? (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {report.status === "RETURNED"
              ? "Correct & Resubmit Maintenance Evidence Draft"
              : "Complete Maintenance Evidence Draft"}
          </h2>

          <form className="space-y-4">
            <input type="hidden" name="reportId" value={report.id} />
            <input type="hidden" name="maintenanceRequestId" value={report.maintenanceRequest.id} />
            <input type="hidden" name="idempotencyKey" value={`maint-${report.id}-rev-${report.currentRevisionNumber + 1}`} />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Service Provider *</label>
                <input name="serviceProvider" required defaultValue={report.serviceProvider ?? ""} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Provider Phone *</label>
                <input name="serviceProviderPhone" required defaultValue={report.serviceProviderPhone ?? ""} placeholder="+2519..." className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Service Date *</label>
                <input name="serviceDate" type="datetime-local" required defaultValue={report.serviceDate.toISOString().slice(0, 16)} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Odometer</label>
                <input name="odometer" type="number" step="0.01" min="0" defaultValue={report.odometer?.toString() ?? ""} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Days in Garage *</label>
                <input name="daysInGarage" type="number" min="0" step="1" required defaultValue={report.daysInGarage ?? 0} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700">Written Work Report *</label>
                <textarea name="workReport" required rows={3} defaultValue={report.workReport ?? report.description ?? ""} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
            </div>

            <MaintenancePartsEditor
              initialParts={initialParts}
              initialLabourCost={report.labourCost?.toString() ?? "0"}
              initialOtherCharges={report.otherCharges?.toString() ?? "0"}
            />

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="submit"
                formAction={saveMaintenanceDraftAction}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Save Draft
              </button>
              <button
                type="submit"
                formAction={submitMaintenanceDraftAction}
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Submit Draft as Revision #{report.currentRevisionNumber + 1}
              </button>
            </div>
          </form>

          <EvidenceUploadPanel
            entityType="maintenance_cost_report"
            entityId={report.id}
            allowedCategories={[
              "RECEIPT",
              "BEFORE_IMAGE",
              "AFTER_IMAGE",
              "WORK_REPORT",
              "SUPPORTING_DOCUMENT",
            ]}
            requiredCategories={["RECEIPT", "BEFORE_IMAGE", "AFTER_IMAGE"]}
            attachments={draftAttachments}
            canEdit={true}
          />
        </section>
      ) : null}

      {verifierCheck.allowed && latestRevision && !latestRevision.decision ? (
        <section className="rounded-lg border border-blue-200 bg-blue-50/40 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Verify Revision #{latestRevision.revisionNumber}
          </h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <form action={decideMaintenanceRevisionAction} className="flex items-center gap-2">
              <input type="hidden" name="reportId" value={report.id} />
              <input type="hidden" name="revisionId" value={latestRevision.id} />
              <input type="hidden" name="action" value="VERIFY" />
              <input name="reason" placeholder="Optional comment" className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <button type="submit" className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800">
                Verify
              </button>
            </form>
            <form action={decideMaintenanceRevisionAction} className="flex items-center gap-2">
              <input type="hidden" name="reportId" value={report.id} />
              <input type="hidden" name="revisionId" value={latestRevision.id} />
              <input type="hidden" name="action" value="RETURN" />
              <input name="reason" required placeholder="Return reason (required)" className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <button type="submit" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-900 hover:bg-amber-100">
                Return
              </button>
            </form>
            <form action={decideMaintenanceRevisionAction} className="flex items-center gap-2">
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
                    Total: <strong>{readSnapshotString(snap, "actualCost")}</strong> (Parts {readSnapshotString(snap, "partsCost")} / Labour {readSnapshotString(snap, "labourCost")} / Other {readSnapshotString(snap, "otherCharges")}) &middot; {readSnapshotString(snap, "serviceProvider")} ({readSnapshotString(snap, "serviceProviderPhone")}) &middot; {readSnapshotString(snap, "daysInGarage")} day(s)
                  </p>
                  {rev.parts.length > 0 ? (
                    <p className="text-xs text-slate-600">
                      Parts: {rev.parts.map((p) => `${p.partName} (${p.quantity.toString()}×${p.unitPrice.toString()}=${p.totalPrice.toString()})`).join(", ")}
                    </p>
                  ) : null}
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
