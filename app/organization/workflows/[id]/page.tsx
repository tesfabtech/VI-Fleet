import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  ensureSystemDefaultWorkflow,
  isFinalResponsibilityEligibleCategory,
  TRANSPORTATION_REQUEST_CATEGORIES,
  TRANSPORTATION_REQUEST_CATEGORY_VALUES,
  validateWorkflowDraft,
} from "@/lib/workflow";
import {
  AddStageModal,
  ApprovalPolicyBadge,
  CreateDraftModal,
  DeleteStageModal,
  DuplicateWorkflowModal,
  EditStageModal,
  EditWorkflowMetadataModal,
  FinalResponsibleRoleEditor,
  InitiatingRolesEditor,
  OwnershipBadge,
  PublishWorkflowModal,
  StageReorderButtons,
  VersionStatusBadge,
  WorkflowLifecycleControls,
  WorkflowStatusBadge,
} from "../workflow-components";

type WorkflowDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    v?: string;
    error?: string;
    success?: string;
  }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const successMessages: Record<string, string> = {
  created: "Category workflow draft created.",
  duplicated: "Workflow duplicated into an independent category draft.",
  "metadata-updated": "Workflow description updated.",
  "initiating-roles-updated": "Initiating role settings saved.",
  "final-responsible-role-updated": "Final responsible role updated.",
  "stage-added": "Approval stage added to draft.",
  "stage-updated": "Approval stage updated.",
  "stage-trashed": "Stage moved to Workflow Trash and remaining stages re-sequenced.",
  "stage-moved": "Stage sequence updated.",
  published: "Workflow version published successfully.",
  "draft-created": "New draft version created.",
  activated: "Workflow activated.",
  deactivated: "Workflow deactivated.",
  "workflow-restored": "Workflow restored from Trash.",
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

export default async function WorkflowDetailPage({
  params,
  searchParams,
}: WorkflowDetailPageProps) {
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

  const { id: workflowId } = await params;
  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    notFound();
  }

  await ensureSystemDefaultWorkflow(organizationId);
  const search = await searchParams;

  const [workflow, availableRolesRaw, allOrgWorkflows, auditEvents] =
    await Promise.all([
      prisma.approvalWorkflow.findFirst({
        where: {
          id: workflowId,
          organizationId,
          deletedAt: null,
        },
        include: {
          createdBy: {
            select: { firstName: true, lastName: true, email: true },
          },
          currentVersion: {
            include: {
              initiatingRoles: {
                include: {
                  role: { select: { id: true, name: true, slug: true } },
                },
              },
              stages: {
                where: { deletedAt: null },
                orderBy: { stageOrder: "asc" },
                include: {
                  approvers: {
                    include: {
                      role: {
                        select: {
                          id: true,
                          name: true,
                          slug: true,
                          scopeAllowed: true,
                        },
                      },
                      user: {
                        select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                          email: true,
                        },
                      },
                    },
                  },
                },
              },
              publishedBy: {
                select: { firstName: true, lastName: true, email: true },
              },
            },
          },
          versions: {
            orderBy: { versionNumber: "desc" },
            include: {
              initiatingRoles: {
                include: {
                  role: { select: { id: true, name: true, slug: true } },
                },
              },
              stages: {
                where: { deletedAt: null },
                orderBy: { stageOrder: "asc" },
                include: {
                  approvers: {
                    include: {
                      role: {
                        select: {
                          id: true,
                          name: true,
                          slug: true,
                          scopeAllowed: true,
                        },
                      },
                      user: {
                        select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                          email: true,
                        },
                      },
                    },
                  },
                },
              },
              publishedBy: {
                select: { firstName: true, lastName: true, email: true },
              },
            },
          },
          _count: {
            select: { instances: true },
          },
        },
      }),
      prisma.organizationRole.findMany({
        where: {
          organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
        orderBy: [{ roleType: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          slug: true,
          roleType: true,
          scopeAllowed: true,
          description: true,
          _count: {
            select: {
              userAssignments: {
                where: {
                  status: "ACTIVE",
                  user: { status: "ACTIVE", deletedAt: null },
                },
              },
            },
          },
        },
      }),
      prisma.approvalWorkflow.findMany({
        where: {
          organizationId,
          ownershipType: "ORGANIZATION",
          deletedAt: null,
        },
        select: {
          id: true,
          category: true,
          status: true,
          currentVersionId: true,
        },
      }),
      prisma.workflowConfigAuditEvent.findMany({
        where: {
          organizationId,
          workflowId,
        },
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          actor: { select: { firstName: true, lastName: true, email: true } },
        },
      }),
    ]);

  if (!workflow) {
    notFound();
  }

  const isSystemDefault = workflow.ownershipType === "SYSTEM_DEFAULT";
  const categoryDef = workflow.category
    ? TRANSPORTATION_REQUEST_CATEGORIES[workflow.category]
    : null;

  const existingCats = new Set(
    allOrgWorkflows.map((w) => w.category).filter(Boolean),
  );
  const normalWf = allOrgWorkflows.find((w) => w.category === "NORMAL");
  const isNormalActive = Boolean(
    normalWf && normalWf.status === "ACTIVE" && normalWf.currentVersionId,
  );
  const duplicateTargetCategories = TRANSPORTATION_REQUEST_CATEGORY_VALUES.filter(
    (cat) => !existingCats.has(cat) && (cat === "NORMAL" || isNormalActive),
  ).map((cat) => ({
    category: cat,
    label: TRANSPORTATION_REQUEST_CATEGORIES[cat].label,
  }));

  const availableRoles = availableRolesRaw.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    roleType: r.roleType,
    scopeAllowed: r.scopeAllowed,
    description: r.description,
    activeUserCount: r._count.userAssignments,
  }));

  const existingDraft = workflow.versions.find((v) => v.status === "DRAFT");
  const requestedVersion = search.v
    ? workflow.versions.find((v) => v.id === search.v)
    : null;
  const activeVersion =
    requestedVersion ??
    existingDraft ??
    workflow.currentVersion ??
    workflow.versions[0] ??
    null;

  const isEditableDraft =
    !isSystemDefault && activeVersion?.status === "DRAFT";

  const draftValidation = isEditableDraft && activeVersion
    ? await validateWorkflowDraft({
      organizationId,
      versionId: activeVersion.id,
    })
    : { valid: true, errors: [] };

  const trashedStagesInDraft =
    !isSystemDefault && activeVersion
      ? await prisma.approvalWorkflowStage.count({
        where: {
          organizationId,
          versionId: activeVersion.id,
          deletedAt: { not: null },
        },
      })
      : 0;

  const errorMessage = search.error ? decodeURIComponent(search.error) : null;
  const successMessage = search.success
    ? successMessages[search.success] || decodeURIComponent(search.success)
    : null;

  return (
    <main className="space-y-8">
      {/* Top Breadcrumb & Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={
              isFinalResponsibilityEligibleCategory(workflow.category)
                ? "/organization/workflows?group=fuel-maintenance"
                : "/organization/workflows?group=transportation"
            }
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            ← Back to Approval Workflows
          </Link>
          <Link
            href="/organization/workflows/trash"
            className="text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            Open Workflow Trash
            {trashedStagesInDraft > 0
              ? ` (${trashedStagesInDraft} trashed in this version)`
              : ""}
          </Link>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {workflow.name}
              </h1>
              <OwnershipBadge ownershipType={workflow.ownershipType} />
              <WorkflowStatusBadge status={workflow.status} />
              {categoryDef && (
                <span
                  className={`rounded-md border px-2.5 py-0.5 text-xs font-bold ${categoryDef.badgeClass}`}
                >
                  {categoryDef.label}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600">
              {workflow.description ||
                categoryDef?.description ||
                "Category approval workflow definition."}
            </p>
            <p className="text-xs text-slate-400">
              Historical requests governed: {workflow._count.instances}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSystemDefault ? (
              <DuplicateWorkflowModal
                sourceWorkflowId={workflow.id}
                sourceWorkflowName={workflow.name}
                availableTargetCategories={duplicateTargetCategories}
                returnTo={`/organization/workflows/${workflow.id}`}
                buttonLabel="Duplicate System Default to Draft"
              />
            ) : (
              <>
                <EditWorkflowMetadataModal workflow={workflow} />
                <DuplicateWorkflowModal
                  sourceWorkflowId={workflow.id}
                  sourceWorkflowName={workflow.name}
                  availableTargetCategories={duplicateTargetCategories}
                  returnTo={`/organization/workflows/${workflow.id}`}
                  buttonLabel="Duplicate to Category"
                />
                <WorkflowLifecycleControls
                  workflowId={workflow.id}
                  status={workflow.status}
                  hasPublishedVersion={Boolean(workflow.currentVersionId)}
                  returnTo={`/organization/workflows/${workflow.id}`}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {isSystemDefault && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <strong>Protected VI-Fleet System Default:</strong> This baseline workflow is read-only. You cannot edit its stages, deactivate it, or move it to Trash. Use{" "}
          <strong>Duplicate System Default to Draft</strong> to create an editable organization workflow starting from this structure.
        </div>
      )}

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

      {/* Version Selector Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Workflow Versions
            </h2>
            <p className="text-xs text-slate-500">
              Published versions are immutable. In-flight requests remain pinned to the version they started on.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeVersion &&
              !isSystemDefault &&
              activeVersion.status !== "DRAFT" && (
                <CreateDraftModal
                  workflowId={workflow.id}
                  fromVersionId={activeVersion.id}
                  fromVersionNumber={activeVersion.versionNumber}
                  hasExistingDraft={Boolean(existingDraft)}
                />
              )}
            {isEditableDraft && activeVersion && (
              <PublishWorkflowModal
                workflowId={workflow.id}
                versionId={activeVersion.id}
                versionNumber={activeVersion.versionNumber}
                canPublish={draftValidation.valid}
                validationErrors={draftValidation.errors}
                isAdditionalCategoryAndNormalInactive={
                  workflow.category !== null &&
                  workflow.category !== "NORMAL" &&
                  !isNormalActive
                }
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {workflow.versions.map((ver) => {
            const isSelected = activeVersion?.id === ver.id;
            return (
              <Link
                key={ver.id}
                href={`/organization/workflows/${workflow.id}?v=${ver.id}`}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${isSelected
                    ? "border-blue-600 bg-blue-50 text-blue-900"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
              >
                <span>v{ver.versionNumber}</span>
                <VersionStatusBadge status={ver.status} />
                {workflow.currentVersionId === ver.id && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    Current
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        {isEditableDraft && !draftValidation.valid && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
            <div className="font-bold">Publication Validation Checklist</div>
            <ul className="list-disc space-y-0.5 pl-4">
              {draftValidation.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Selected Version Details */}
      {activeVersion && (
        <div className="space-y-6">
          <InitiatingRolesEditor
            workflowId={workflow.id}
            versionId={activeVersion.id}
            initialRestrict={activeVersion.restrictToInitiatingRoles}
            initialRoleIds={activeVersion.initiatingRoles.map((ir) => ir.roleId)}
            availableRoles={availableRoles}
            readOnly={!isEditableDraft}
          />

          {/* Ordered Approval Stages */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Approval Stages — Version {activeVersion.versionNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  {isFinalResponsibilityEligibleCategory(workflow.category)
                    ? "Ordered sequential intermediate approval gates. Each stage assigns 1–3 roles (ANY_ONE or ALL). If a final responsible role is configured below, the request proceeds to that role after all stages approve."
                    : "Ordered sequential approval gates. Each stage assigns 1–3 roles (ANY_ONE or ALL). After the final stage approves, requests always transfer to the Transport Manager."}
                </p>
              </div>
              {isEditableDraft && (
                <AddStageModal
                  workflowId={workflow.id}
                  versionId={activeVersion.id}
                  availableRoles={availableRoles}
                  nextOrder={activeVersion.stages.length + 1}
                />
              )}
            </div>

            {activeVersion.stages.length === 0 ? (
              isFinalResponsibilityEligibleCategory(workflow.category) ? (
                <div className="rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 p-6 text-center text-sm text-indigo-900">
                  No intermediate approval stages configured in Version {activeVersion.versionNumber}. Requests will proceed directly to the configured <strong>Final Responsible Role</strong> after automatic validation.
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
                  No approval stages configured in Version {activeVersion.versionNumber}. Add at least 1 stage before publishing.
                </div>
              )
            ) : (
              <div className="space-y-3">
                {activeVersion.stages.map((stage, idx) => (
                  <div
                    key={stage.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                            {stage.stageOrder}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900">
                            {stage.name}
                          </h3>
                          <ApprovalPolicyBadge policy={stage.approvalPolicy} />
                          {stage.isOptional && (
                            <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                              Optional
                            </span>
                          )}
                        </div>
                        {stage.description && (
                          <p className="text-xs text-slate-600">
                            {stage.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-xs font-semibold text-slate-500">
                            Assigned Roles:
                          </span>
                          {stage.approvers.map((app) => (
                            <span
                              key={app.id}
                              className="rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-xs font-medium text-indigo-900"
                            >
                              {app.role?.name ?? app.roleId ?? app.approverType}
                              {app.role?.scopeAllowed
                                ? ` (${app.role.scopeAllowed})`
                                : ""}
                            </span>
                          ))}
                        </div>
                      </div>

                      {isEditableDraft && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <StageReorderButtons
                            workflowId={workflow.id}
                            versionId={activeVersion.id}
                            stageId={stage.id}
                            isFirst={idx === 0}
                            isLast={idx === activeVersion.stages.length - 1}
                          />
                          <EditStageModal
                            workflowId={workflow.id}
                            versionId={activeVersion.id}
                            stage={stage}
                            availableRoles={availableRoles}
                          />
                          <DeleteStageModal
                            workflowId={workflow.id}
                            versionId={activeVersion.id}
                            stage={stage}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {!isFinalResponsibilityEligibleCategory(workflow.category) && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-950">
                    <strong>Fixed Operational Handover:</strong> Upon final stage approval, the request becomes <strong>APPROVED</strong> and is routed to the organization&apos;s{" "}
                    <strong>Transport Manager</strong> for vehicle &amp; driver dispatch.
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Final Responsible Role — ONLY for FUEL_REQUEST and MAINTENANCE_REQUEST (never Transportation or System Default) */}
          {!isSystemDefault &&
            isFinalResponsibilityEligibleCategory(workflow.category) && (
              <FinalResponsibleRoleEditor
                workflowId={workflow.id}
                versionId={activeVersion.id}
                category={workflow.category}
                initialRoleId={activeVersion.finalResponsibleRoleId ?? null}
                availableRoles={availableRoles}
                readOnly={!isEditableDraft}
              />
            )}
        </div>
      )}

      {/* Configuration & Lifecycle Audit Trail */}
      {auditEvents.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Workflow Lifecycle Audit Trail
          </h2>
          <div className="divide-y divide-slate-100 text-xs">
            {auditEvents.map((ev) => {
              const actorName = ev.actor
                ? [ev.actor.firstName, ev.actor.lastName].filter(Boolean).join(" ") ||
                ev.actor.email
                : ev.actorLabel;
              return (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                      {ev.action}
                    </span>
                    <span className="ml-2 font-medium text-slate-700">
                      by {actorName}
                    </span>
                    {ev.reason && (
                      <span className="ml-2 text-slate-500">— {ev.reason}</span>
                    )}
                  </div>
                  <span className="text-slate-400">
                    {formatDate(ev.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
