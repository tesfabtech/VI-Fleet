import Link from "next/link";
import { prisma } from "@/lib/prisma";
import {
  reportMaintenanceFinishAction,
  reportMaintenanceStartAction,
} from "@/app/dashboard/maintenance/execution-actions";

export async function DriverExecutionPanel({
  organizationId,
  userId,
  driverId,
}: {
  organizationId: string;
  userId: string;
  driverId: string | null;
}) {
  const requests = await prisma.maintenanceRequest.findMany({
    where: {
      organizationId,
      deletedAt: null,
      status: "APPROVED",
      executionStatus: { in: ["APPROVED", "SCHEDULED", "IN_PROGRESS"] },
      OR: [
        { requestedById: userId },
        { assignedPersonnelId: userId },
        ...(driverId ? [{ driverId }] : []),
      ],
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 20,
    select: {
      id: true,
      title: true,
      maintenanceType: true,
      executionStatus: true,
      vehicle: { select: { registrationNumber: true } },
      preventiveOccurrence: {
        select: { id: true, workOrderNumber: true },
      },
      executionEvents: {
        orderBy: [{ createdAt: "desc" }],
        take: 1,
        select: {
          id: true,
          eventType: true,
          confirmationStatus: true,
          rejectionReason: true,
        },
      },
    },
  });

  if (requests.length === 0) return null;

  return (
    <section className="mb-6 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">
        Authorized Maintenance Work Orders
      </h2>
      <div className="mt-4 divide-y divide-slate-100">
        {requests.map((req) => {
          const latestEvent = req.executionEvents[0] ?? null;
          const hasPending =
            latestEvent?.confirmationStatus === "PENDING_CONFIRMATION";
          const canStart =
            (req.executionStatus === "APPROVED" ||
              req.executionStatus === "SCHEDULED") &&
            !hasPending;
          const canFinish = req.executionStatus === "IN_PROGRESS" && !hasPending;

          return (
            <div
              key={req.id}
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  {req.vehicle.registrationNumber} &mdash; {req.title}
                </p>
                <p className="text-xs text-slate-600">
                  Type: {req.maintenanceType} &middot; Execution:{" "}
                  {req.executionStatus.replace(/_/g, " ")}
                </p>
                {latestEvent ? (
                  <p className="text-xs text-slate-600">
                    Latest event: {latestEvent.eventType} (
                    {latestEvent.confirmationStatus.replace(/_/g, " ")})
                    {latestEvent.rejectionReason
                      ? ` — Reason: ${latestEvent.rejectionReason}`
                      : ""}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {req.preventiveOccurrence?.workOrderNumber ? (
                  <Link
                    href={`/transport/maintenance/work-orders/${req.preventiveOccurrence.id}`}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Work Order ({req.preventiveOccurrence.workOrderNumber})
                  </Link>
                ) : null}

                {canStart ? (
                  <form action={reportMaintenanceStartAction}>
                    <input type="hidden" name="maintenanceRequestId" value={req.id} />
                    <button
                      type="submit"
                      className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Maintenance Started
                    </button>
                  </form>
                ) : null}

                {canFinish ? (
                  <form action={reportMaintenanceFinishAction}>
                    <input type="hidden" name="maintenanceRequestId" value={req.id} />
                    <button
                      type="submit"
                      className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Maintenance Finished
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
