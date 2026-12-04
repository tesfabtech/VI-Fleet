import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { TRANSPORTATION_REQUEST_CATEGORIES } from "@/lib/workflow";
import { restoreStageAction, restoreWorkflowAction } from "../actions";
import { TrashHardDeleteModal } from "../workflow-components";

type TrashPageProps = {
  searchParams: Promise<{
    q?: string;
    filter?: string;
    page?: string;
    error?: string;
    success?: string;
  }>;
};

const PAGE_SIZE = 10;

const successMessages: Record<string, string> = {
  "workflow-hard-deleted": "Workflow permanently deleted.",
  "stage-restored": "Draft stage restored and re-sequenced.",
  "stage-hard-deleted": "Draft stage permanently deleted.",
};

function formatDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Addis_Ababa",
  }).format(date);
}

export default async function WorkflowTrashPage({ searchParams }: TrashPageProps) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const organizationId = session.user.organizationId;
  if (!organizationId) {
    notFound();
  }

  const authContext = await getAuthorizationContext();
  if (!authContext || !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE)) {
    notFound();
  }

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const filter =
    params.filter === "workflows" || params.filter === "stages"
      ? params.filter
      : "all";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const [trashedWorkflows, trashedStages] = await Promise.all([
    filter === "stages"
      ? Promise.resolve([])
      : prisma.approvalWorkflow.findMany({
          where: {
            organizationId,
            ownershipType: "ORGANIZATION",
            deletedAt: { not: null },
            ...(query
              ? {
                  name: { contains: query, mode: "insensitive" },
                }
              : {}),
          },
          orderBy: { deletedAt: "desc" },
          include: {
            _count: {
              select: {
                instances: true,
              },
            },
            versions: {
              select: {
                id: true,
                status: true,
                _count: {
                  select: { instances: true },
                },
              },
            },
          },
        }),
    filter === "workflows"
      ? Promise.resolve([])
      : prisma.approvalWorkflowStage.findMany({
          where: {
            organizationId,
            deletedAt: { not: null },
            version: {
              workflow: {
                ownershipType: "ORGANIZATION",
              },
            },
            ...(query
              ? {
                  name: { contains: query, mode: "insensitive" },
                }
              : {}),
          },
          orderBy: { deletedAt: "desc" },
          include: {
            version: {
              select: {
                id: true,
                versionNumber: true,
                status: true,
                workflow: {
                  select: {
                    id: true,
                    name: true,
                    deletedAt: true,
                  },
                },
              },
            },
            _count: {
              select: { stageInstances: true },
            },
          },
        }),
  ]);

  type TrashEntry =
    | {
        kind: "workflow";
        id: string;
        deletedAt: Date;
        item: (typeof trashedWorkflows)[number];
      }
    | {
        kind: "stage";
        id: string;
        deletedAt: Date;
        item: (typeof trashedStages)[number];
      };

  const combined: TrashEntry[] = [
    ...trashedWorkflows.map((item) => ({
      kind: "workflow" as const,
      id: item.id,
      deletedAt: item.deletedAt ?? item.updatedAt,
      item,
    })),
    ...trashedStages.map((item) => ({
      kind: "stage" as const,
      id: item.id,
      deletedAt: item.deletedAt ?? item.updatedAt,
      item,
    })),
  ].sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime());

  const totalItems = combined.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedEntries = combined.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const errorMessage = params.error ? decodeURIComponent(params.error) : null;
  const successMessage = params.success
    ? successMessages[params.success] || decodeURIComponent(params.success)
    : null;

  return (
    <main className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/organization/workflows"
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            ← Back to Approval Workflows
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Workflow &amp; Stage Trash
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Separate from Organization Entity Archive. Restore soft-deleted category workflows or draft stages, or permanently purge items that have zero historical execution records.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
        >
          {errorMessage}
        </div>
      )}
      {successMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      {/* Search & Filter */}
      <form className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <input
          type="text"
          name="q"
          defaultValue={query}
          placeholder="Search trashed workflow or stage name..."
          className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        />
        <select
          name="filter"
          defaultValue={filter}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">All Trashed Items</option>
          <option value="workflows">Workflows Only</option>
          <option value="stages">Draft Stages Only</option>
        </select>
        <button
          type="submit"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Filter
        </button>
      </form>

      {pagedEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
          No soft-deleted workflows or stages match your filter.
        </div>
      ) : (
        <div className="space-y-3">
          {pagedEntries.map((entry) => {
            if (entry.kind === "workflow") {
              const wf = entry.item;
              const catLabel = wf.category
                ? TRANSPORTATION_REQUEST_CATEGORIES[wf.category].label
                : wf.workflowType;
              const hasHistory =
                wf._count.instances > 0 ||
                wf.versions.some((v) => v._count.instances > 0);
              const blockedReason = hasHistory
                ? "Permanent deletion is blocked because this workflow has historical workflow instances."
                : null;

              return (
                <div
                  key={`wf-${wf.id}`}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                        Workflow
                      </span>
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-800">
                        {catLabel}
                      </span>
                      <span className="text-xs text-slate-400">
                        Trashed {formatDate(wf.deletedAt)}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-slate-900">
                      {wf.name}
                    </h2>
                    <p className="text-xs text-slate-600">
                      Versions: {wf.versions.length} • Historical request instances: {wf._count.instances}
                      {blockedReason ? ` • ${blockedReason}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <form action={restoreWorkflowAction}>
                      <input type="hidden" name="workflowId" value={wf.id} />
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Restore (Inactive)
                      </button>
                    </form>
                    <TrashHardDeleteModal
                      kind="workflow"
                      targetId={wf.id}
                      itemName={wf.name}
                      disabled={hasHistory}
                      blockedReason={blockedReason}
                    />
                  </div>
                </div>
              );
            }

            const stg = entry.item;
            const workflowInTrash = stg.version.workflow.deletedAt !== null;
            const versionLocked = stg.version.status !== "DRAFT";
            const hasHistory = stg._count.stageInstances > 0;
            const blockedReason = hasHistory
              ? "Blocked: stage has historical stage execution records."
              : versionLocked
                ? "Blocked: parent version is not a DRAFT."
                : workflowInTrash
                  ? "Restore the parent workflow first."
                  : null;

            return (
              <div
                key={`stg-${stg.id}`}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-800">
                      Draft Stage
                    </span>
                    <span className="text-xs text-slate-500">
                      {stg.version.workflow.name} (v{stg.version.versionNumber})
                    </span>
                    <span className="text-xs text-slate-400">
                      Trashed {formatDate(stg.deletedAt)}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900">
                    {stg.name}
                  </h2>
                  <p className="text-xs text-slate-600">
                    Policy: {stg.approvalPolicy} • Historical stage instances: {stg._count.stageInstances}
                    {blockedReason ? ` • ${blockedReason}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <form action={restoreStageAction}>
                    <input type="hidden" name="stageId" value={stg.id} />
                    <button
                      type="submit"
                      disabled={versionLocked || workflowInTrash}
                      title={
                        workflowInTrash
                          ? "Restore the parent workflow first"
                          : versionLocked
                            ? "Version is no longer a draft"
                            : "Restore stage to draft"
                      }
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45"
                    >
                      Restore to Draft
                    </button>
                  </form>
                  <TrashHardDeleteModal
                    kind="stage"
                    targetId={stg.id}
                    itemName={stg.name}
                    disabled={hasHistory || versionLocked}
                    blockedReason={blockedReason}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Showing page {safePage} of {totalPages} ({totalItems} items)
          </span>
          <div className="flex gap-2">
            {safePage > 1 && (
              <Link
                href={`/organization/workflows/trash?q=${encodeURIComponent(query)}&filter=${filter}&page=${safePage - 1}`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold hover:bg-slate-50"
              >
                Previous
              </Link>
            )}
            {safePage < totalPages && (
              <Link
                href={`/organization/workflows/trash?q=${encodeURIComponent(query)}&filter=${filter}&page=${safePage + 1}`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold hover:bg-slate-50"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
