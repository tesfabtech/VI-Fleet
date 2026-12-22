import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  canUserPermanentlyDeleteTransportationRequest,
  canUserRestoreTransportationRequest,
  evaluateRequestPermanentDeletionEligibility,
} from "@/lib/requests/request-deletion";
import { getCategoryDefinition } from "@/lib/workflow";
import {
  canCancelTransportationRequest,
  canEditTransportationRequest,
  canSoftDeleteTransportationRequest,
  decodeSpecialRequirements,
  formatAddisDateTime,
  isUuid,
  requireDepartmentUserContext,
  toAddisDateTimeLocalValue,
} from "@/lib/department-auth";
import RequestForm, {
  CancelRequestCard,
  PermanentDeleteButton,
  RestoreRequestButton,
  SoftDeleteButton,
} from "../request-form";

const statusBadge: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  CHANGES_REQUESTED: "bg-amber-100 text-amber-900 border-amber-300",
  APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  UNFULFILLABLE: "bg-orange-50 text-orange-800 border-orange-200",
  REJECTED: "bg-rose-50 text-rose-800 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-700 border-slate-300",
};

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ submitted?: string; updated?: string; edit?: string }>;
};

export default async function DepartmentRequestDetailPage({
  params,
  searchParams,
}: PageProps) {
  const ctx = await requireDepartmentUserContext();
  const { id } = await params;
  const query = await searchParams;

  if (!isUuid(id)) notFound();

  const [request, maxVeh, workflowInstance, authContext] = await Promise.all([
    prisma.transportationRequest.findFirst({
      where: {
        id,
        organizationId: ctx.organizationId,
      },
      include: {
        department: { select: { id: true, name: true } },
        requestedBy: { select: { firstName: true, middleName: true, lastName: true, email: true } },
        reviewedBy: { select: { firstName: true, middleName: true, lastName: true, email: true } },
        trip: {
          include: {
            vehicle: {
              select: {
                registrationNumber: true,
                make: true,
                model: true,
                vehicleType: true,
                seatingCapacity: true,
              },
            },
            driver: { select: { firstName: true, lastName: true, phone: true } },
          },
        },
      },
    }),
    prisma.vehicle.aggregate({
      where: { organizationId: ctx.organizationId, status: "ACTIVE", deletedAt: null },
      _max: { seatingCapacity: true },
    }),
    prisma.approvalWorkflowInstance.findFirst({
      where: {
        organizationId: ctx.organizationId,
        entityType: "TRANSPORTATION_REQUEST",
        entityId: id,
      },
      include: {
        workflow: { select: { id: true, name: true, workflowType: true, ownershipType: true } },
        workflowVersion: {
          select: {
            versionNumber: true,
            stages: {
              where: { deletedAt: null },
              orderBy: { stageOrder: "asc" },
              include: {
                approvers: {
                  include: { role: { select: { id: true, name: true } } },
                },
              },
            },
          },
        },
        cycles: {
          orderBy: { cycleNumber: "asc" },
          include: {
            stageInstances: {
              orderBy: [{ stageOrder: "asc" }],
              include: {
                stage: true,
                decisions: {
                  orderBy: { decidedAt: "asc" },
                  include: {
                    approver: {
                      select: { firstName: true, middleName: true, lastName: true, email: true },
                    },
                    matchedRole: { select: { id: true, name: true } },
                  },
                },
              },
            },
          },
        },
        stageInstances: {
          orderBy: [{ cycleNumber: "asc" }, { stageOrder: "asc" }, { iteration: "asc" }],
          include: {
            stage: true,
            decisions: {
              orderBy: { decidedAt: "asc" },
              include: {
                approver: {
                  select: { firstName: true, middleName: true, lastName: true, email: true },
                },
                matchedRole: { select: { id: true, name: true } },
              },
            },
          },
        },
        events: {
          where: { eventType: "CHANGES_REQUESTED" },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            createdAt: true,
            details: true,
            actor: {
              select: { firstName: true, lastName: true, email: true },
            },
          },
        },
      },
    }),
    getAuthorizationContext(),
  ]);

  if (!request) notFound();

  const isOwner = request.requestedById === ctx.userId;
  const hasDeptAccess =
    ctx.authorizedDepartmentIds === "ALL" ||
    (Array.isArray(ctx.authorizedDepartmentIds) &&
      ctx.authorizedDepartmentIds.includes(request.departmentId)) ||
    request.departmentId === ctx.departmentId;
  if (!isOwner && !hasDeptAccess) notFound();

  const reqTarget = {
    organizationId: request.organizationId,
    departmentId: request.departmentId,
    requestedById: request.requestedById,
  };
  const canDeleteDeptRequests = Boolean(
    authContext?.hasPermission(PERMISSIONS.REQUESTS_DELETE, {
      organizationId: request.organizationId,
      departmentId: request.departmentId,
    }),
  );
  // Soft-deleted requests are visible to owner or authorized department-deletion personnel
  if (request.deletedAt && !isOwner && !canDeleteDeptRequests) notFound();

  const canRestoreArchived =
    Boolean(request.deletedAt) &&
    canUserRestoreTransportationRequest(authContext, reqTarget);
  const canPermanentDeleteArchived =
    Boolean(request.deletedAt) &&
    canUserPermanentlyDeleteTransportationRequest(authContext, reqTarget);
  const deletionEligibility =
    request.deletedAt && canPermanentDeleteArchived
      ? await evaluateRequestPermanentDeletionEligibility(
          ctx.organizationId,
          request.id,
        )
      : null;

  const categoryLabel = getCategoryDefinition(request.category).label;
  const maxVehicleCapacity = maxVeh._max.seatingCapacity ?? 0;
  const meta = decodeSpecialRequirements(request.specialRequirements);
  const reqPermissionScope = {
    organizationId: request.organizationId,
    departmentId: request.departmentId,
  };
  const canCreate = Boolean(
    authContext?.hasPermission(PERMISSIONS.REQUESTS_CREATE, reqPermissionScope),
  );
  const canCancelPerm = Boolean(
    authContext?.hasPermission(PERMISSIONS.REQUESTS_CANCEL, reqPermissionScope),
  );
  const canEdit =
    isOwner &&
    canCreate &&
    canEditTransportationRequest(
      request.status,
      request.deletedAt,
      Boolean(workflowInstance),
    );
  const canCancel =
    isOwner &&
    canCancelPerm &&
    canCancelTransportationRequest(request.status, request.trip?.status, request.deletedAt);
  const canSoftDelete =
    isOwner &&
    canCancelPerm &&
    canSoftDeleteTransportationRequest(request.status, request.trip?.status, request.deletedAt);
  const isEditing = canEdit && query.edit === "1";

  const requesterName =
    [request.requestedBy.firstName, request.requestedBy.middleName, request.requestedBy.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    request.requestedBy.email ||
    "Department User";

  const reviewerName = request.reviewedBy
    ? [request.reviewedBy.firstName, request.reviewedBy.middleName, request.reviewedBy.lastName]
        .filter(Boolean)
        .join(" ")
        .trim() || request.reviewedBy.email
    : null;

  let latestChangeRequestReason: string | null = null;
  if (request.status === "CHANGES_REQUESTED") {
    if (meta.transportChangeReason) {
      latestChangeRequestReason = meta.transportChangeReason;
    } else if (workflowInstance) {
      const tmChangeEvent = workflowInstance.events.find((ev) => {
        const details = ev.details as Record<string, unknown> | null;
        return details && typeof details.reason === "string";
      });
      if (tmChangeEvent) {
        const details = tmChangeEvent.details as Record<string, unknown>;
        latestChangeRequestReason = String(details.reason ?? "");
      }
      if (!latestChangeRequestReason) {
        for (const si of workflowInstance.stageInstances) {
          for (const dec of si.decisions) {
            if (dec.decisionType === "REQUEST_CHANGES" && dec.comment) {
              latestChangeRequestReason = dec.comment;
            }
          }
        }
      }
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            href={request.deletedAt ? "/department/requests/archive" : "/department/requests"}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            ← Back to {request.deletedAt ? "Archive" : "Transportation Requests"}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">{request.purpose}</h1>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
              #{request.id.slice(0, 8).toUpperCase()}
            </span>
            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
              {categoryLabel}
            </span>
            <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${statusBadge[request.status]}`}>
              {request.status}
            </span>
            {request.deletedAt && (
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
                In Archive
              </span>
            )}
            {meta.priority === "URGENT" && (
              <span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">URGENT</span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Requested by {requesterName} on {formatAddisDateTime(request.createdAt)} • {request.department.name}
          </p>
        </div>

        {isOwner && !request.deletedAt && (
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <Link
                href={
                  isEditing
                    ? `/department/requests/${request.id}`
                    : `/department/requests/${request.id}?edit=1#edit-request-form`
                }
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-2xs ${
                  request.status === "CHANGES_REQUESTED"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-amber-500 hover:bg-amber-600"
                }`}
              >
                {isEditing
                  ? "View Read-Only Summary"
                  : request.status === "CHANGES_REQUESTED"
                    ? "Edit & Resubmit Request"
                    : "Edit Request"}
              </Link>
            )}
            {canCreate && (
              <Link
                href={`/department/requests/new?cloneFrom=${request.id}`}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clone / Request Again
              </Link>
            )}
            {canSoftDelete && <SoftDeleteButton requestId={request.id} redirectAfter />}
          </div>
        )}
      </div>

      {/* Archive Banner */}
      {request.deletedAt && (isOwner || canPermanentDeleteArchived) && (
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-rose-300 bg-rose-50 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-bold text-rose-950">
              {isOwner
                ? "This request is in your Archive"
                : "This department request is in the Archive"}
            </h2>
            <p className="mt-1 text-xs text-rose-800">
              Moved to Archive on {formatAddisDateTime(request.deletedAt)}.
              {canRestoreArchived
                ? " Restore it to return it to your active requests list."
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-2.5">
            {canRestoreArchived && <RestoreRequestButton requestId={request.id} />}
            {canPermanentDeleteArchived && deletionEligibility && (
              <PermanentDeleteButton
                requestId={request.id}
                requestLabel={request.purpose}
                eligible={deletionEligibility.eligible}
                blockedReason={deletionEligibility.blockerReason}
                redirectAfter
              />
            )}
          </div>
        </section>
      )}

      {query.submitted === "1" && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          Your transportation request was submitted ({categoryLabel}) and entered approval review.
        </div>
      )}

      {query.updated === "1" && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          Your updates have been recorded and submitted for approval.
        </div>
      )}

      {/* Track My Request: Cycle-by-Cycle Workflow Timeline */}
      {workflowInstance ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Track My Request — Approval Workflow Progress
              </h2>
              <p className="text-xs text-slate-500">
                {workflowInstance.workflow.name} (v{workflowInstance.workflowVersion.versionNumber}) • Category: {categoryLabel} • Cycle #{workflowInstance.currentCycleNumber}
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                statusBadge[request.status] ?? "bg-slate-100 text-slate-700"
              }`}
            >
              {request.status}
            </span>
          </div>

          {(() => {
            const cyclesToRender =
              workflowInstance.cycles.length > 0
                ? workflowInstance.cycles
                : [
                    {
                      id: "legacy-cycle-1",
                      cycleNumber: workflowInstance.currentCycleNumber,
                      status: workflowInstance.status,
                      startedAt: workflowInstance.startedAt,
                      completedAt: workflowInstance.completedAt,
                      resubmissionComment: null as string | null,
                      stageInstances: workflowInstance.stageInstances,
                    },
                  ];

            const latestCycleNumber =
              cyclesToRender[cyclesToRender.length - 1]?.cycleNumber ?? 1;

            return [...cyclesToRender]
              .sort((a, b) => b.cycleNumber - a.cycleNumber)
              .map((cycle) => {
                const isLatestCycle = cycle.cycleNumber === latestCycleNumber;
                return (
                  <div
                    key={cycle.id}
                    className={`rounded-xl border p-4 space-y-3 ${
                      isLatestCycle
                        ? "border-slate-200 bg-white"
                        : "border-slate-200/80 bg-slate-50/70"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                          Approval Cycle #{cycle.cycleNumber}
                        </span>
                        {cycle.cycleNumber > 1 && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Resubmission
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500">
                        Started {formatAddisDateTime(cycle.startedAt)} • Status: <strong>{cycle.status}</strong>
                      </span>
                    </div>

                    {cycle.resubmissionComment && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                        <span className="font-semibold">Requester Resubmission Note:</span> {cycle.resubmissionComment}
                      </div>
                    )}

                    <div className="space-y-3">
                      {workflowInstance.workflowVersion.stages.map((stg) => {
                        const si = cycle.stageInstances.find(
                          (item) => item.stageId === stg.id,
                        );
                        const stgStatus =
                          si?.status ??
                          (isLatestCycle && workflowInstance.status === "IN_PROGRESS"
                            ? "PENDING"
                            : "NOT_REACHED");
                        const isCurrent = si?.status === "IN_PROGRESS";

                        return (
                          <div
                            key={`${cycle.id}-${stg.id}`}
                            className={`rounded-xl border p-3.5 transition ${
                              isCurrent
                                ? "border-blue-300 bg-blue-50/40"
                                : stgStatus === "APPROVED"
                                  ? "border-emerald-200 bg-emerald-50/30"
                                  : stgStatus === "CHANGES_REQUESTED"
                                    ? "border-amber-300 bg-amber-50/40"
                                    : stgStatus === "REJECTED"
                                      ? "border-rose-200 bg-rose-50/30"
                                      : "border-slate-200 bg-slate-50/50"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white border border-slate-300 text-xs font-bold text-slate-700">
                                  {stg.stageOrder}
                                </span>
                                <span className="text-sm font-bold text-slate-900">
                                  {stg.name}
                                </span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                  {stg.approvalPolicy === "ALL"
                                    ? "All roles required"
                                    : "Any eligible role"}
                                </span>
                                {stg.isOptional && (
                                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                                    Optional
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                                    stgStatus === "APPROVED"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : stgStatus === "IN_PROGRESS"
                                        ? "bg-blue-100 text-blue-800"
                                        : stgStatus === "CHANGES_REQUESTED"
                                          ? "bg-amber-100 text-amber-800"
                                          : stgStatus === "REJECTED"
                                            ? "bg-rose-100 text-rose-800"
                                            : stgStatus === "SKIPPED"
                                              ? "bg-slate-200 text-slate-700"
                                              : "bg-slate-100 text-slate-500"
                                  }`}
                                >
                                  {stgStatus === "IN_PROGRESS"
                                    ? "In Progress"
                                    : stgStatus === "CHANGES_REQUESTED"
                                      ? "Changes Requested"
                                      : stgStatus === "NOT_REACHED"
                                        ? "Not Reached"
                                        : stgStatus}
                                </span>
                                {si?.enteredAt && (
                                  <span className="text-[11px] text-slate-400">
                                    {formatAddisDateTime(si.enteredAt)}
                                  </span>
                                )}
                              </div>
                            </div>

                            {stg.approvers.length > 0 && (
                              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span>Stage Roles:</span>
                                {stg.approvers.map((app) => (
                                  <span
                                    key={app.id}
                                    className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700"
                                  >
                                    {app.role?.name ?? app.roleId ?? app.approverType}
                                  </span>
                                ))}
                              </div>
                            )}

                            {si && si.decisions.length > 0 && (
                              <div className="mt-2.5 space-y-1.5">
                                {si.decisions.map((dec) => {
                                  const approverName =
                                    [dec.approver.firstName, dec.approver.middleName, dec.approver.lastName]
                                      .filter(Boolean)
                                      .join(" ") ||
                                    dec.approver.email ||
                                    "Approver";

                                  return (
                                    <div
                                      key={dec.id}
                                      className="rounded-lg bg-white p-2.5 text-xs border border-slate-200/80"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                          <span className="font-semibold text-slate-800">
                                            {approverName}
                                          </span>
                                          {dec.matchedRole?.name && (
                                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                                              {dec.matchedRole.name}
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold uppercase ${
                                              dec.decisionType === "APPROVE"
                                                ? "bg-emerald-100 text-emerald-800"
                                                : dec.decisionType === "REJECT"
                                                  ? "bg-rose-100 text-rose-800"
                                                  : dec.decisionType === "REQUEST_CHANGES"
                                                    ? "bg-amber-100 text-amber-800"
                                                    : "bg-slate-100 text-slate-700"
                                            }`}
                                          >
                                            {dec.decisionType}
                                          </span>
                                          <span className="text-[11px] text-slate-400">
                                            {formatAddisDateTime(dec.decidedAt)}
                                          </span>
                                        </div>
                                      </div>
                                      {dec.comment && (
                                        <p className="mt-1 text-slate-600 italic">
                                          &ldquo;{dec.comment}&rdquo;
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              });
          })()}

          {/* Fixed Operational Handover Stage */}
          <div
            className={`rounded-xl border p-4 text-xs ${
              request.status === "APPROVED"
                ? "border-emerald-300 bg-emerald-50/50 text-emerald-950"
                : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">
                Operational Handover: Transport Manager Dispatch & Execution
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold border border-slate-200">
                {request.trip
                  ? `Trip ${request.trip.status}`
                  : request.status === "APPROVED"
                    ? "Awaiting Transport Dispatch"
                    : "Pending Final Workflow Approval"}
              </span>
            </div>
            {request.status === "APPROVED" && !request.trip && (
              <p className="mt-1 text-emerald-800">
                All approval stages are complete. The Transport Manager can now assign a vehicle and driver and dispatch the trip.
              </p>
            )}
          </div>
        </section>
      ) : (
        /* 4-Step Timeline for Legacy Requests */
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">Status Timeline (Legacy)</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
              <p className="font-bold text-emerald-900">1. Submitted</p>
              <p className="mt-1 text-emerald-700">{formatAddisDateTime(request.createdAt)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-bold text-slate-900">2. Manager Review</p>
              <p className="mt-1 text-slate-600">
                {request.reviewedAt ? `${request.status} (${formatAddisDateTime(request.reviewedAt)})` : "Pending decision"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-bold text-slate-900">3. Vehicle Dispatch</p>
              <p className="mt-1 text-slate-600">
                {request.trip ? `${request.trip.vehicle.registrationNumber} (${request.trip.status})` : "Not assigned yet"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-bold text-slate-900">
                4. {request.status === "CANCELLED" ? "Cancelled" : "Completion"}
              </p>
              <p className="mt-1 text-slate-600">
                {request.status === "CANCELLED"
                  ? formatAddisDateTime(request.updatedAt)
                  : request.trip?.actualEnd
                    ? formatAddisDateTime(request.trip.actualEnd)
                    : "Scheduled"}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Changes Requested Revision Banner */}
      {request.status === "CHANGES_REQUESTED" && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-amber-900">
                {meta.transportChangeReason
                  ? "Changes Requested by Transport Manager"
                  : "Changes Requested by Approver"}
              </p>
              <p className="mt-1 text-amber-800">
                {latestChangeRequestReason ||
                  "Revisions have been requested for this transportation request. Please edit and resubmit with the requested updates."}
              </p>
            </div>
            {canEdit && (
              <Link
                href={`/department/requests/${request.id}?edit=1#edit-request-form`}
                className="shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-amber-700"
              >
                Edit & Resubmit Request →
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Unfulfillable Banner */}
      {request.status === "UNFULFILLABLE" && (
        <section className="rounded-2xl border border-orange-300 bg-orange-50 p-5 text-xs text-orange-950">
          <p className="text-sm font-bold text-orange-900">
            Request Marked Unfulfillable by Transport Manager
          </p>
          <p className="mt-2 rounded-lg bg-white p-3 font-medium text-orange-950">
            Reason:{" "}
            {meta.transportFlagReason ||
              "No suitable vehicle or driver was available to fulfil this request."}
          </p>
          <p className="mt-2 text-orange-800">
            You can cancel this request below or clone it to submit a new request with adjusted dates or passenger requirements.
          </p>
        </section>
      )}

      {/* Decision Banners */}
      {request.status === "REJECTED" && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-900">
          <p className="text-sm font-bold">Request Rejected {reviewerName ? `by ${reviewerName}` : ""}</p>
          {isOwner && (
            <p className="mt-2 rounded-lg bg-white p-3 font-medium">
              Reason: {request.rejectionReason || "No specific rejection reason recorded."}
            </p>
          )}
        </section>
      )}

      {request.status === "CANCELLED" && (
        <section className="rounded-2xl border border-slate-300 bg-slate-100 p-5 text-xs text-slate-800">
          <p className="text-sm font-bold">Request Cancelled</p>
          {isOwner && (
            <p className="mt-2 rounded-lg bg-white p-3 font-medium">
              Reason: {request.cancellationReason || "Cancelled by requester."}
            </p>
          )}
        </section>
      )}

      {request.status === "APPROVED" && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
          <p className="text-sm font-bold text-emerald-950">
            Request Approved {reviewerName ? `by ${reviewerName}` : ""}
          </p>
          {request.trip ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-white p-3.5">
                <p className="font-semibold text-slate-500 uppercase">Assigned Vehicle</p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {request.trip.vehicle.registrationNumber} — {[request.trip.vehicle.make, request.trip.vehicle.model].filter(Boolean).join(" ")}
                </p>
                <p className="text-slate-600">Capacity: {request.trip.vehicle.seatingCapacity ?? "N/A"} seats</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white p-3.5">
                <p className="font-semibold text-slate-500 uppercase">Assigned Driver</p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {request.trip.driver.firstName} {request.trip.driver.lastName}
                </p>
                <p className="text-slate-600">Phone: {request.trip.driver.phone || "Contact Transport Office"}</p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-emerald-900">
              Approved — vehicle and driver details will appear once assigned by the Transport Manager.
            </p>
          )}
        </section>
      )}

      {/* Itinerary Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">Itinerary & Specifications</h2>
          <div className="flex gap-2 text-xs font-semibold">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
              {meta.tripType === "ONE_WAY" ? "One-Way" : "Round-Trip"}
            </span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
              Vehicle Pref: {meta.vehiclePreference}
            </span>
          </div>
        </div>

        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Origin / Pickup</dt>
            <dd className="font-semibold text-slate-900">{request.origin}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Destination</dt>
            <dd className="font-semibold text-slate-900">{request.destination}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Departure (EAT)</dt>
            <dd className="text-slate-900">{formatAddisDateTime(request.requestedStart)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Return / End (EAT)</dt>
            <dd className="text-slate-900">{formatAddisDateTime(request.requestedEnd)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Passenger Count</dt>
            <dd className="font-semibold text-slate-900">{request.passengerCount} passenger(s)</dd>
          </div>
          {isOwner && (
            <>
              <div>
                <dt className="text-xs text-slate-500">On-Site Pickup Contact</dt>
                <dd className="text-slate-900">
                  {meta.contactName || ctx.userName} {meta.contactPhone ? `(${meta.contactPhone})` : ""}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Trip Description</dt>
                <dd className="mt-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-800 whitespace-pre-line">
                  {request.description}
                </dd>
              </div>
              {meta.cargoDetails && (
                <div>
                  <dt className="text-xs text-slate-500">Cargo / Luggage</dt>
                  <dd className="text-xs text-slate-800">{meta.cargoDetails}</dd>
                </div>
              )}
              {meta.extraRequirements && (
                <div>
                  <dt className="text-xs text-slate-500">Special Requirements</dt>
                  <dd className="text-xs text-slate-800">{meta.extraRequirements}</dd>
                </div>
              )}
              {request.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Additional Notes</dt>
                  <dd className="text-xs text-slate-800">{request.notes}</dd>
                </div>
              )}
            </>
          )}
        </dl>
      </section>

      {isOwner && canEdit && (
        <section id="edit-request-form" className="space-y-3 scroll-mt-24">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {request.status === "CHANGES_REQUESTED"
                  ? "Edit & Resubmit Request"
                  : "Edit Pending Request"}
              </h2>
              <p className="text-xs text-slate-500">
                {request.status === "CHANGES_REQUESTED"
                  ? "Update your request with the requested changes and submit for approval."
                  : "Update any field below while this request remains in PENDING status."}
              </p>
            </div>
          </div>
          <RequestForm
            mode={request.status === "CHANGES_REQUESTED" ? "resubmit" : "edit"}
            changesReason={latestChangeRequestReason}
            lockedCategoryLabel={categoryLabel}
            initialValues={{
              requestId: request.id,
              purpose: request.purpose,
              description: request.description,
              origin: request.origin,
              destination: request.destination,
              passengerCount: request.passengerCount,
              requestedStart: toAddisDateTimeLocalValue(request.requestedStart),
              requestedEnd: toAddisDateTimeLocalValue(request.requestedEnd),
              tripType: meta.tripType,
              priority: meta.priority,
              vehiclePreference: meta.vehiclePreference,
              contactName: meta.contactName,
              contactPhone: meta.contactPhone,
              cargoDetails: meta.cargoDetails,
              extraRequirements: meta.extraRequirements,
              notes: request.notes ?? "",
            }}
            maxVehicleCapacity={maxVehicleCapacity}
            departmentName={request.department.name}
            organizationName={ctx.organizationName}
          />
        </section>
      )}

      {isOwner && !canEdit && !request.deletedAt && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          {!canCreate
            ? "You have read-only access to this request."
            : workflowInstance && request.status === "PENDING"
              ? "Editing is locked once the approval workflow has started."
              : (
                <>
                  Editing is locked because this request is <strong>{request.status}</strong>.
                </>
              )}
        </div>
      )}

      {canCancel && (
        <CancelRequestCard
          requestId={request.id}
          currentStatus={
            request.status as
              | "PENDING"
              | "CHANGES_REQUESTED"
              | "APPROVED"
              | "UNFULFILLABLE"
          }
          hasScheduledTrip={Boolean(request.trip && request.trip.status === "SCHEDULED")}
        />
      )}
    </div>
  );
}