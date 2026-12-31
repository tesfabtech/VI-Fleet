import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  ensureSystemDefaultWorkflow,
  FUEL_MAINTENANCE_CATEGORY_GROUP,
  TRANSPORTATION_CATEGORY_GROUP,
  TRANSPORTATION_REQUEST_CATEGORIES,
  TRANSPORTATION_REQUEST_CATEGORY_VALUES,
  type WorkflowCategoryGroup,
} from "@/lib/workflow";
import { WorkflowCategoryToggle } from "./workflow-category-toggle";
import {
  DuplicateWorkflowModal,
  OwnershipBadge,
  VersionStatusBadge,
  WorkflowLifecycleControls,
  WorkflowStatusBadge,
} from "./workflow-components";

type WorkflowsPageProps = {
  searchParams: Promise<{
    error?: string;
    success?: string;
    group?: string;
  }>;
};

const errorMessages: Record<string, string> = {
  unauthorized: "You do not have permission to manage approval workflows.",
  "organization-inactive":
    "Your organization is inactive. Workflow management is unavailable.",
  "workflow-not-found": "The requested approval workflow could not be found.",
  "creation-failed": "Could not create approval workflow. Please try again.",
};

const successMessages: Record<string, string> = {
  created: "Category workflow draft created.",
  duplicated: "Workflow duplicated into an independent category draft.",
  activated: "Workflow activated.",
  deactivated: "Workflow deactivated.",
  "workflow-trashed": "Workflow moved to Trash.",
  "workflow-restored": "Workflow restored from Trash.",
};

export default async function WorkflowsDirectoryPage({
  searchParams,
}: WorkflowsPageProps) {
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

  await ensureSystemDefaultWorkflow(organizationId);

  const [allWorkflows, trashedWorkflowCount, trashedStageCount] =
    await Promise.all([
      prisma.approvalWorkflow.findMany({
        where: {
          organizationId,
          deletedAt: null,
        },
        include: {
          currentVersion: {
            include: {
              initiatingRoles: { include: { role: { select: { name: true } } } },
              stages: {
                where: { deletedAt: null },
                orderBy: { stageOrder: "asc" },
              },
            },
          },
          versions: {
            orderBy: { versionNumber: "desc" },
            include: {
              stages: {
                where: { deletedAt: null },
                orderBy: { stageOrder: "asc" },
              },
            },
          },
          _count: {
            select: { instances: true },
          },
        },
      }),
      prisma.approvalWorkflow.count({
        where: {
          organizationId,
          ownershipType: "ORGANIZATION",
          deletedAt: { not: null },
        },
      }),
      prisma.approvalWorkflowStage.count({
        where: {
          organizationId,
          deletedAt: { not: null },
          version: {
            status: "DRAFT",
            workflow: {
              ownershipType: "ORGANIZATION",
            },
          },
        },
      }),
    ]);

  const systemDefaultWorkflow =
    allWorkflows.find((w) => w.ownershipType === "SYSTEM_DEFAULT") ?? null;

  const orgWorkflowsByCategory = new Map(
    allWorkflows
      .filter((w) => w.ownershipType === "ORGANIZATION" && w.category !== null)
      .map((w) => [w.category!, w]),
  );

  const normalWorkflow = orgWorkflowsByCategory.get("NORMAL") ?? null;
  const isNormalActive = Boolean(
    normalWorkflow &&
      normalWorkflow.status === "ACTIVE" &&
      normalWorkflow.currentVersionId,
  );
  const activeAdditionalCount = TRANSPORTATION_REQUEST_CATEGORY_VALUES.filter(
    (cat) => {
      if (cat === "NORMAL") return false;
      const wf = orgWorkflowsByCategory.get(cat);
      return Boolean(wf && wf.status === "ACTIVE" && wf.currentVersionId);
    },
  ).length;

  const unconfiguredCategories = TRANSPORTATION_REQUEST_CATEGORY_VALUES.filter(
    (cat) =>
      !orgWorkflowsByCategory.has(cat) &&
      (cat === "NORMAL" || isNormalActive),
  ).map((cat) => ({
    category: cat,
    label: TRANSPORTATION_REQUEST_CATEGORIES[cat].label,
  }));

  const params = await searchParams;
  const activeGroup: WorkflowCategoryGroup =
    params.group === "fuel-maintenance" ? "fuel-maintenance" : "transportation";
  const visibleCategories =
    activeGroup === "fuel-maintenance"
      ? FUEL_MAINTENANCE_CATEGORY_GROUP
      : TRANSPORTATION_CATEGORY_GROUP;
  const errorMessage = params.error
    ? errorMessages[params.error] || decodeURIComponent(params.error)
    : null;
  const successMessage = params.success
    ? successMessages[params.success] || decodeURIComponent(params.success)
    : null;

  const trashTotalCount = trashedWorkflowCount + trashedStageCount;

  return (
    <main className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Approval Workflows
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure category-based approval workflows for transportation requests (up to 5 categories) or duplicate from the protected VI-Fleet System Default.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/organization/workflows/trash"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Workflow Trash
            {trashTotalCount > 0 && (
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800">
                {trashTotalCount}
              </span>
            )}
          </Link>

          {unconfiguredCategories.length > 0 && (
            <Link
              href="/organization/workflows/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              + Configure Category Workflow
            </Link>
          )}
        </div>
      </div>

      {/* Banners */}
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

      {/* Resolution State Summary Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Active Request Routing Mode
            </h2>
            {!isNormalActive ? (
              <p className="mt-1 text-xs text-slate-600">
                Using the <strong>Protected VI-Fleet System Default Workflow</strong>. Publish and activate your{" "}
                <strong>Normal Request</strong> workflow first before creating or activating additional categories.
              </p>
            ) : activeAdditionalCount === 0 ? (
              <p className="mt-1 text-xs text-slate-600">
                Using your custom <strong>Normal Request</strong> workflow for all department requests (no category selector shown until at least one additional category is published and active).
              </p>
            ) : (
              <p className="mt-1 text-xs text-emerald-800">
                Category selector is <strong>visible to eligible requesters</strong> (Normal Request default + {activeAdditionalCount} active additional{" "}
                {activeAdditionalCount === 1 ? "category" : "categories"}).
              </p>
            )}
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-center border border-slate-200">
              <div className="font-bold text-slate-900 text-base">
                {orgWorkflowsByCategory.size} / {TRANSPORTATION_REQUEST_CATEGORY_VALUES.length}
              </div>
              <div className="text-slate-500">Categories Configured</div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-center border border-slate-200">
              <div className="font-bold text-emerald-700 text-base">
                {(isNormalActive ? 1 : 0) + activeAdditionalCount}
              </div>
              <div className="text-slate-500">Active Custom</div>
            </div>
          </div>
        </div>
      </section>

      {/* Protected System Default Workflow Section */}
      {systemDefaultWorkflow && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {systemDefaultWorkflow.name}
                </h2>
                <OwnershipBadge ownershipType="SYSTEM_DEFAULT" />
                <WorkflowStatusBadge status={systemDefaultWorkflow.status} />
              </div>
              <p className="text-xs text-slate-600">
                {systemDefaultWorkflow.description ||
                  "Maintained by VI-Fleet as the protected baseline workflow across all organizations. Cannot be edited, deactivated, or deleted."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href={`/organization/workflows/${systemDefaultWorkflow.id}`}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                View Stages
              </Link>
              <DuplicateWorkflowModal
                sourceWorkflowId={systemDefaultWorkflow.id}
                sourceWorkflowName={systemDefaultWorkflow.name}
                availableTargetCategories={unconfiguredCategories}
                returnTo="/organization/workflows"
                buttonLabel="Duplicate to Category Draft"
              />
            </div>
          </div>

          {systemDefaultWorkflow.currentVersion && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-700">
                Default Stages ({systemDefaultWorkflow.currentVersion.stages.length}):
              </span>
              {systemDefaultWorkflow.currentVersion.stages.map((s) => (
                <span
                  key={s.id}
                  className="rounded-md border border-amber-200 bg-white px-2.5 py-1 font-medium text-slate-800"
                >
                  {s.stageOrder}. {s.name}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Predefined Operational Request Category Slots (Two-Group Toggle) */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {activeGroup === "fuel-maintenance"
                ? "Fuel & Maintenance Workflows"
                : "Transportation Request Workflows"}
            </h2>
            <p className="text-xs text-slate-500">
              {activeGroup === "fuel-maintenance"
                ? "Dedicated operational workflows with optional configurable final responsible role."
                : "Transportation request workflows retain their fixed Transport Manager handover."}
            </p>
          </div>
          <span className="text-xs text-slate-500">
            Categories and workflow names are centrally controlled by VI-Fleet
          </span>
        </div>

        <WorkflowCategoryToggle
          activeGroup={activeGroup}
          transportationCount={TRANSPORTATION_CATEGORY_GROUP.length}
          fuelMaintenanceCount={FUEL_MAINTENANCE_CATEGORY_GROUP.length}
        />

        <div
          role="tabpanel"
          aria-label={
            activeGroup === "fuel-maintenance"
              ? "Fuel & Maintenance categories"
              : "Transportation categories"
          }
          className="grid gap-4"
        >
          {visibleCategories.map((cat) => {
            const def = TRANSPORTATION_REQUEST_CATEGORIES[cat];
            const wf = orgWorkflowsByCategory.get(cat) ?? null;
            const latestDraft = wf?.versions.find((v) => v.status === "DRAFT");
            const displayVersion = wf?.currentVersion ?? latestDraft ?? null;
            const canCreateAdditional = cat === "NORMAL" || isNormalActive;

            return (
              <div
                key={cat}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2.5 py-0.5 text-xs font-bold ${def.badgeClass}`}
                      >
                        {def.label}
                      </span>
                      {wf ? (
                        <>
                          <WorkflowStatusBadge status={wf.status} />
                          {wf.currentVersion && (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              Published v{wf.currentVersion.versionNumber}
                            </span>
                          )}
                          {latestDraft && (
                            <VersionStatusBadge status="DRAFT" />
                          )}
                        </>
                      ) : (
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                          Not Configured
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-slate-900">
                      {wf ? wf.name : def.workflowName}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {wf?.description || def.description}
                    </p>

                    {wf && displayVersion && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
                        <span className="font-semibold text-slate-700">
                          Stages ({displayVersion.stages.length}):
                        </span>
                        {displayVersion.stages.length === 0 ? (
                          <span className="text-amber-700">
                            No stages configured yet
                          </span>
                        ) : (
                          displayVersion.stages.map((stg) => (
                            <span
                              key={stg.id}
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700"
                            >
                              {stg.stageOrder}. {stg.name} ({stg.approvalPolicy})
                            </span>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {wf ? (
                      <>
                        <Link
                          href={`/organization/workflows/${wf.id}`}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Configure Stages
                        </Link>
                        <WorkflowLifecycleControls
                          workflowId={wf.id}
                          status={wf.status}
                          hasPublishedVersion={Boolean(wf.currentVersionId)}
                          returnTo="/organization/workflows"
                        />
                      </>
                    ) : canCreateAdditional ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/organization/workflows/new?category=${cat}`}
                          className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          Create Draft
                        </Link>
                        {systemDefaultWorkflow && (
                          <Link
                            href={`/organization/workflows/new?category=${cat}&template=default`}
                            className="rounded-lg border border-indigo-300 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                          >
                            Copy System Default
                          </Link>
                        )}
                      </div>
                    ) : (
                      <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500">
                        Activate Normal workflow first
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
