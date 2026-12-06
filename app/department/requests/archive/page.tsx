import Link from "next/link";
import type { Prisma, TransportationRequestStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  decodeSpecialRequirements,
  formatAddisDateTime,
  isUuid,
  requireDepartmentUserContext,
} from "@/lib/department-auth";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getRequestDeletionEligibilityMap } from "@/lib/requests/request-deletion";
import { PermanentDeleteButton, RestoreRequestButton } from "../request-form";

export const dynamic = "force-dynamic";

const STATUSES: TransportationRequestStatus[] = [
  "PENDING",
  "CHANGES_REQUESTED",
  "APPROVED",
  "UNFULFILLABLE",
  "REJECTED",
  "CANCELLED",
];

const statusStyles: Record<TransportationRequestStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  CHANGES_REQUESTED: "bg-amber-100 text-amber-900 border-amber-300",
  APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  UNFULFILLABLE: "bg-orange-50 text-orange-800 border-orange-200",
  REJECTED: "bg-rose-50 text-rose-800 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
};

type PageProps = {
  searchParams: Promise<{
    q?: string;
    status?: string;
    archived?: string;
    trashed?: string;
    departmentId?: string;
  }>;
};

export default async function DepartmentRequestsArchivePage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  const requestedDeptId =
    params.departmentId && isUuid(params.departmentId)
      ? params.departmentId
      : null;

  const ctx = await requireDepartmentUserContext(
    PERMISSIONS.REQUESTS_VIEW,
    requestedDeptId,
  );
  const authContext = await getAuthorizationContext();

  const deptScope = {
    organizationId: ctx.organizationId,
    departmentId: ctx.departmentId,
  };
  const canDeleteDepartmentRequests = Boolean(
    authContext?.hasPermission(PERMISSIONS.REQUESTS_DELETE, deptScope),
  );
  const canDeleteOwnRequests =
    canDeleteDepartmentRequests ||
    Boolean(authContext?.hasPermission(PERMISSIONS.REQUESTS_CANCEL, deptScope));
  const canRestoreOwnRequests = Boolean(
    authContext?.hasPermission(PERMISSIONS.REQUESTS_CREATE, deptScope),
  );

  const query = (params.q ?? "").trim();
  const statusFilter = STATUSES.includes(
    params.status as TransportationRequestStatus,
  )
    ? (params.status as TransportationRequestStatus)
    : undefined;

  const where: Prisma.TransportationRequestWhereInput = {
    organizationId: ctx.organizationId,
    departmentId: ctx.departmentId,
    ...(canDeleteDepartmentRequests ? {} : { requestedById: ctx.userId }),
    deletedAt: { not: null },
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(query
      ? {
          OR: [
            { purpose: { contains: query, mode: "insensitive" } },
            { origin: { contains: query, mode: "insensitive" } },
            { destination: { contains: query, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [archivedRequests, authorizedDepartments] = await Promise.all([
    prisma.transportationRequest.findMany({
      where,
      orderBy: { deletedAt: "desc" },
      include: {
        requestedBy: {
          select: {
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
          },
        },
        trip: {
          select: {
            id: true,
            status: true,
            vehicle: { select: { registrationNumber: true } },
          },
        },
      },
    }),
    prisma.department.findMany({
      where: {
        organizationId: ctx.organizationId,
        status: "ACTIVE",
        deletedAt: null,
        ...(ctx.authorizedDepartmentIds === "ALL" || !ctx.authorizedDepartmentIds
          ? ctx.authorizedDepartmentIds === "ALL"
            ? {}
            : { id: ctx.departmentId }
          : { id: { in: ctx.authorizedDepartmentIds } }),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const eligibilityMap = await getRequestDeletionEligibilityMap(
    ctx.organizationId,
    archivedRequests.map((r) => ({
      id: r.id,
      deletedAt: r.deletedAt,
      status: r.status,
      reviewedById: r.reviewedById,
      reviewedAt: r.reviewedAt,
      trip: r.trip ? { id: r.trip.id } : null,
    })),
  );

  let eligibleDeleteCount = 0;
  let auditRetainedCount = 0;
  for (const req of archivedRequests) {
    const elig = eligibilityMap.get(req.id);
    if (elig?.eligible) {
      eligibleDeleteCount++;
    } else {
      auditRetainedCount++;
    }
  }

  const justArchived = params.archived === "1" || params.trashed === "1";

  const buildArchiveHref = (next: {
    status?: string;
    q?: string;
    departmentId?: string;
  }) => {
    const sp = new URLSearchParams();
    const st = next.status !== undefined ? next.status : (statusFilter ?? "");
    const qv = next.q !== undefined ? next.q : query;
    const dept = next.departmentId ?? ctx.departmentId;
    if (st) sp.set("status", st);
    if (qv) sp.set("q", qv);
    if (authorizedDepartments.length > 1 && dept) {
      sp.set("departmentId", dept);
    }
    const qs = sp.toString();
    return `/department/requests/archive${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link
            href="/department/requests"
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            ← Back to Active Transportation Requests
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Archive — Archived Requests
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {canDeleteDepartmentRequests
              ? `Manage archived transportation requests in ${ctx.departmentName}. Requests without approver actions may be permanently deleted.`
              : "Restore your archived requests or permanently delete requests that have no recorded approver actions."}
          </p>
        </div>

        {authorizedDepartments.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {authorizedDepartments.map((dept) => (
              <Link
                key={dept.id}
                href={buildArchiveHref({ departmentId: dept.id })}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  dept.id === ctx.departmentId
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {dept.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      {justArchived && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900"
        >
          Request moved to Archive. You can restore it back to your active list below.
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">
            Total in Archive
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {archivedRequests.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">
            Eligible for Permanent Delete
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">
            {eligibleDeleteCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500 uppercase">
            Audit History Retained
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-700">
            {auditRetainedCount}
          </p>
        </div>
      </div>

      {/* Filters + Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-2">
            <Link
              href={buildArchiveHref({ status: "" })}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                !statusFilter
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              All Statuses
            </Link>
            {STATUSES.map((st) => (
              <Link
                key={st}
                href={buildArchiveHref({ status: st })}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  statusFilter === st
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {st}
              </Link>
            ))}
          </div>

          <form
            action="/department/requests/archive"
            method="GET"
            className="flex gap-2"
          >
            {statusFilter && (
              <input type="hidden" name="status" value={statusFilter} />
            )}
            {authorizedDepartments.length > 1 && (
              <input
                type="hidden"
                name="departmentId"
                value={ctx.departmentId}
              />
            )}
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search archived requests..."
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-900 sm:w-64"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Search
            </button>
          </form>
        </div>

        {archivedRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Archive is empty for {ctx.departmentName}.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Requests moved to the Archive appear here. Requests with recorded approver actions remain protected for organizational audit history.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead>
                <tr className="text-xs font-semibold text-slate-500 uppercase">
                  <th className="py-3 pr-4">Purpose & Route</th>
                  {canDeleteDepartmentRequests && (
                    <th className="px-4 py-3">Requester</th>
                  )}
                  <th className="px-4 py-3">Original Schedule (EAT)</th>
                  <th className="px-4 py-3">Archived On</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="py-3 pl-4 text-right">Archive Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {archivedRequests.map((req) => {
                  const meta = decodeSpecialRequirements(req.specialRequirements);
                  const isOwner = req.requestedById === ctx.userId;
                  const canRestoreRow = isOwner && canRestoreOwnRequests;
                  const canDeleteRow =
                    canDeleteDepartmentRequests ||
                    (isOwner && canDeleteOwnRequests);
                  const eligibility = eligibilityMap.get(req.id) ?? {
                    eligible: false,
                    blockerReason:
                      "Retention status unavailable; deletion blocked.",
                  };
                  const requesterName =
                    [
                      req.requestedBy.firstName,
                      req.requestedBy.middleName,
                      req.requestedBy.lastName,
                    ]
                      .filter(Boolean)
                      .join(" ")
                      .trim() ||
                    req.requestedBy.email ||
                    "Department User";

                  return (
                    <tr key={req.id} className="hover:bg-slate-50">
                      <td className="py-3.5 pr-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/department/requests/${req.id}`}
                            className="font-semibold text-slate-900 hover:text-blue-600"
                          >
                            {req.purpose}
                          </Link>
                          {meta.priority === "URGENT" && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                              URGENT
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {req.origin} → {req.destination} ({req.passengerCount}{" "}
                          pax)
                        </p>
                      </td>

                      {canDeleteDepartmentRequests && (
                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          {requesterName}
                          {isOwner && (
                            <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                              You
                            </span>
                          )}
                        </td>
                      )}

                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        <div>{formatAddisDateTime(req.requestedStart)}</div>
                        <div className="text-slate-400">
                          to {formatAddisDateTime(req.requestedEnd)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-xs text-rose-700 font-medium">
                        {req.deletedAt
                          ? formatAddisDateTime(req.deletedAt)
                          : "—"}
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusStyles[req.status]}`}
                        >
                          {req.status}
                        </span>
                      </td>

                      <td className="py-3.5 pl-4 text-right">
                        <div className="inline-flex flex-wrap items-start justify-end gap-2">
                          <Link
                            href={`/department/requests/${req.id}`}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            View
                          </Link>
                          {canRestoreRow && (
                            <RestoreRequestButton requestId={req.id} compact />
                          )}
                          {canDeleteRow && (
                            <PermanentDeleteButton
                              requestId={req.id}
                              requestLabel={req.purpose}
                              eligible={eligibility.eligible}
                              blockedReason={eligibility.blockerReason}
                              compact
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
