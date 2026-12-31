import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import type { PreventiveWorkOrderSnapshot } from "@/lib/maintenance/work-order";
import { PrintWorkOrderButton } from "./print-button";

export const dynamic = "force-dynamic";

export default async function WorkOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    redirect("/login");
  }

  if (!context.organizationId) {
    notFound();
  }

  const occurrence = await prisma.maintenanceScheduleOccurrence.findFirst({
    where: {
      id,
      organizationId: context.organizationId,
      workOrderNumber: { not: null },
    },
    select: {
      id: true,
      workOrderNumber: true,
      workOrderSnapshot: true,
      resolvedDriver: { select: { userId: true } },
      maintenanceRequest: {
        select: { requestedById: true, assignedPersonnelId: true },
      },
    },
  });

  if (!occurrence || !occurrence.workOrderSnapshot) {
    notFound();
  }

  const canViewAll = context.hasPermission(PERMISSIONS.MAINTENANCE_VIEW, {
    organizationId: context.organizationId,
  });
  const isInvolved =
    occurrence.resolvedDriver?.userId === context.userId ||
    occurrence.maintenanceRequest?.requestedById === context.userId ||
    occurrence.maintenanceRequest?.assignedPersonnelId === context.userId;

  if (!canViewAll && !isInvolved) {
    notFound();
  }

  // Strictly render from immutable snapshot — never reconstruct from mutable schedule/vehicle rows
  const snapshot = occurrence.workOrderSnapshot as unknown as PreventiveWorkOrderSnapshot;

  return (
    <main className="mx-auto max-w-3xl px-6 py-8 print:max-w-none print:p-0">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link
          href="/transport/maintenance/scheduled"
          className="text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          &larr; Back to Scheduled Maintenance
        </Link>
        <PrintWorkOrderButton />
      </div>

      <article className="rounded-lg border border-slate-200 bg-white p-8 shadow-sm print:border-0 print:shadow-none">
        <header className="mb-6 border-b border-slate-200 pb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {snapshot.organization.name}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Preventive Maintenance Work Order
          </h1>
          <p className="mt-1 font-mono text-sm text-slate-700">
            Reference: {snapshot.workOrderNumber}
          </p>
        </header>

        <section className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Vehicle
            </h2>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {snapshot.vehicle.registrationNumber}
            </p>
            <p className="text-sm text-slate-600">
              {[snapshot.vehicle.make, snapshot.vehicle.model, snapshot.vehicle.year]
                .filter(Boolean)
                .join(" ") || "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Odometer at authorization: {snapshot.vehicle.currentOdometer ?? "—"} km
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Schedule &amp; Occurrence
            </h2>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {snapshot.schedule.title}
            </p>
            <p className="text-xs text-slate-600">
              Classification: {snapshot.schedule.maintenanceType}
            </p>
            <p className="text-xs text-slate-600">
              Cycle: {snapshot.occurrence.cycleSequence} ({snapshot.occurrence.cycleKey})
            </p>
            <p className="text-xs text-slate-600">
              Due date: {snapshot.occurrence.dueDate ?? "—"} | Due odometer:{" "}
              {snapshot.occurrence.dueOdometer ?? "—"} km
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Authorization
            </h2>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {snapshot.authorization.authorizedByName}
            </p>
            <p className="text-xs text-slate-600">
              Role: {snapshot.authorization.authorizedByRoleName}
            </p>
            <p className="text-xs text-slate-600">
              Authorized at: {new Date(snapshot.authorization.authorizedAt).toLocaleString()}
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Assigned Executor
            </h2>
            <p className="mt-1 text-sm text-slate-900">
              Driver: {snapshot.assignedExecutor.driverName ?? "Unassigned"}
            </p>
            <p className="text-xs text-slate-600">
              Resolution: {snapshot.assignedExecutor.driverResolutionStatus ?? "—"}
            </p>
            {snapshot.assignedExecutor.personnelName ? (
              <p className="text-sm text-slate-900">
                Personnel: {snapshot.assignedExecutor.personnelName}
              </p>
            ) : null}
          </div>
        </section>

        <section className="mt-6 border-t border-slate-200 pt-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Planned Scope &amp; Instructions
          </h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
            {snapshot.instructions || snapshot.schedule.description || "No additional instructions provided."}
          </p>
        </section>

        <footer className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500">
          Immutable work-order snapshot generated at authorization. Work Order{" "}
          {snapshot.workOrderNumber} | Request ID: {snapshot.maintenanceRequestId}
        </footer>
      </article>
    </main>
  );
}
