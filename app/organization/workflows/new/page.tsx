import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  getSystemDefaultWorkflow,
  parseTransportationRequestCategory,
  TRANSPORTATION_REQUEST_CATEGORIES,
  TRANSPORTATION_REQUEST_CATEGORY_VALUES,
} from "@/lib/workflow";
import { createWorkflowAction } from "../actions";

type NewWorkflowPageProps = {
  searchParams: Promise<{
    error?: string;
    category?: string;
    template?: string;
  }>;
};

export default async function NewWorkflowPage({
  searchParams,
}: NewWorkflowPageProps) {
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

  const sysDefault = await getSystemDefaultWorkflow(organizationId);

  const existingOrgWorkflows = await prisma.approvalWorkflow.findMany({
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
  });

  const existingCats = new Set(
    existingOrgWorkflows.map((w) => w.category).filter(Boolean),
  );
  const normalWf = existingOrgWorkflows.find((w) => w.category === "NORMAL");
  const isNormalActive = Boolean(
    normalWf && normalWf.status === "ACTIVE" && normalWf.currentVersionId,
  );

  const availableCategories = TRANSPORTATION_REQUEST_CATEGORY_VALUES.filter(
    (cat) => !existingCats.has(cat) && (cat === "NORMAL" || isNormalActive),
  );

  const params = await searchParams;
  const requestedCategory = parseTransportationRequestCategory(params.category);
  const defaultCategory =
    requestedCategory && availableCategories.includes(requestedCategory)
      ? requestedCategory
      : availableCategories[0] ?? null;

  const errorMessage = params.error ? decodeURIComponent(params.error) : null;

  return (
    <main className="max-w-3xl space-y-6">
      <div>
        <Link
          href="/organization/workflows"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
        >
          ← Back to Approval Workflows
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
          Configure Category Approval Workflow
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Choose one of the {TRANSPORTATION_REQUEST_CATEGORY_VALUES.length} predefined operational request categories. Workflow names are automatically generated from the category to maintain consistency across the organization.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
        >
          {errorMessage}
        </div>
      )}

      {!isNormalActive && !existingCats.has("NORMAL") && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <strong>Primary Workflow Required:</strong> Create, publish, and activate the{" "}
          <strong>Normal Request</strong> workflow first. Additional categories (Emergency, Executive, Field Operation, Logistics, Fuel Request, Corrective Maintenance Request) unlock once Normal Request is active.
        </div>
      )}

      {availableCategories.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700 shadow-xs space-y-3">
          <p className="font-semibold text-slate-900">
            No additional categories are currently available to create.
          </p>
          <p className="text-xs text-slate-600">
            {existingCats.size >= TRANSPORTATION_REQUEST_CATEGORY_VALUES.length
              ? `All ${TRANSPORTATION_REQUEST_CATEGORY_VALUES.length} operational request categories are already configured for your organization.`
              : "Publish and activate your Normal Request workflow first to unlock additional category workflows."}
          </p>
          <Link
            href="/organization/workflows"
            className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Return to Approval Workflows
          </Link>
        </div>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <form action={createWorkflowAction} className="space-y-6">
            <div>
              <label
                htmlFor="category"
                className="mb-1 block text-sm font-semibold text-slate-900"
              >
                Operational Request Category <span className="text-red-600">*</span>
              </label>
              <select
                id="category"
                name="category"
                defaultValue={defaultCategory ?? availableCategories[0]}
                required
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
              >
                {availableCategories.map((cat) => {
                  const def = TRANSPORTATION_REQUEST_CATEGORIES[cat];
                  return (
                    <option key={cat} value={cat}>
                      {def.label} — {def.workflowName}
                    </option>
                  );
                })}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                Workflow name is automatically set to the canonical name for the selected category and cannot be customized.
              </p>
            </div>

            <div>
              <label
                htmlFor="description"
                className="mb-1 block text-sm font-semibold text-slate-900"
              >
                Description <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <textarea
                id="description"
                name="description"
                rows={3}
                maxLength={1000}
                placeholder="Document approval guidelines or SLA notes for this category..."
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
              />
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
              <input
                type="hidden"
                name="sourceSystemDefaultId"
                value={sysDefault?.id ?? ""}
              />
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-indigo-950">
                <input
                  type="checkbox"
                  name="useTemplate"
                  value="true"
                  defaultChecked={params.template === "default"}
                  className="mt-0.5 h-4 w-4 rounded border-indigo-300 text-indigo-600"
                />
                <span>
                  <strong className="block">
                    Copy stages & role structure from Protected VI-Fleet System Default
                  </strong>
                  Initializes Draft v1 with an independent copy of the System Default stages so you can adjust roles and policies without affecting the System Default.
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
              <Link
                href="/organization/workflows"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </Link>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
              >
                Create Draft Workflow
              </button>
            </div>
          </form>
        </section>
      )}
    </main>
  );
}
