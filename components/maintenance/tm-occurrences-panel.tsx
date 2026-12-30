import Link from "next/link";
import { prisma } from "@/lib/prisma";
import {
  authorizePreventiveOccurrenceAction,
  confirmMaintenanceEventAction,
  deferPreventiveOccurrenceAction,
  rejectMaintenanceEventAction,
} from "@/app/transport/maintenance/occurrences/actions";

export async function TmOccurrencesPanel({
  organizationId,
}: {
  organizationId: string;
}) {
  const [occurrences, pendingEvents] = await Promise.all([
    prisma.maintenanceScheduleOccurrence.findMany({
      where: {
        organizationId,
        status: {
          in: ["DUE", "AWAITING_AUTHORIZATION", "AUTHORIZED", "IN_EXECUTION", "DEFERRED"],
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 30,
      select: {
        id: true,
        cycleKey: true,
        cycleSequence: true,
        status: true,
        dueDate: true,
        dueOdometer: true,
        driverResolutionStatus: true,
        driverResolutionNote: true,
        deferredReason: true,
        workOrderNumber: true,
        schedule: { select: { title: true, maintenanceType: true } },
        vehicle: { select: { registrationNumber: true, make: true, model: true } },
        resolvedDriver: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.maintenanceExecutionEvent.findMany({
      where: {
        organizationId,
        confirmationStatus: "PENDING_CONFIRMATION",
      },
      orderBy: [{ reportedAt: "desc" }],
      take: 30,
      select: {
        id: true,
        eventType: true,
        reportedAt: true,
        odometer: true,
        notes: true,
        reportedBy: { select: { firstName: true, lastName: true } },
        maintenanceRequest: {
          select: {
            id: true,
            title: true,
            maintenanceType: true,
            vehicle: { select: { registrationNumber: true } },
          },
        },
      },
    }),
  ]);

  if (occurrences.length === 0 && pendingEvents.length === 0) {
    return (
      <section className="mb-6 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Preventive Authorization &amp; Execution Confirmation
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          No preventive occurrences or execution events are currently awaiting action.
        </p>
      </section>
    );
  }

  return (
    <div className="mb-6 space-y-6">
      {occurrences.length > 0 ? (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Preventive Maintenance Occurrences
          </h2>
          <div className="mt-4 divide-y divide-slate-100">
            {occurrences.map((occ) => (
              <div
                key={occ.id}
                className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {occ.vehicle.registrationNumber}
                    </span>
                    <span className="text-sm text-slate-700">
                      {occ.schedule.title}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {occ.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Cycle {occ.cycleSequence} &middot; Due date:{" "}
                    {occ.dueDate ? occ.dueDate.toISOString().slice(0, 10) : "—"} &middot; Due odometer:{" "}
                    {occ.dueOdometer ? `${occ.dueOdometer.toString()} km` : "—"}
                  </p>
                  <p className="text-xs text-slate-600">
                    Driver:{" "}
                    {occ.resolvedDriver
                      ? `${occ.resolvedDriver.firstName} ${occ.resolvedDriver.lastName}`
                      : `Unassigned (${occ.driverResolutionStatus ?? "UNRESOLVED"})`}
                  </p>
                  {occ.deferredReason ? (
                    <p className="text-xs text-amber-700">
                      Deferred reason: {occ.deferredReason}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {occ.workOrderNumber ? (
                    <Link
                      href={`/transport/maintenance/work-orders/${occ.id}`}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Work Order ({occ.workOrderNumber})
                    </Link>
                  ) : null}

                  {occ.status === "AWAITING_AUTHORIZATION" ? (
                    <>
                      <form action={authorizePreventiveOccurrenceAction} className="flex items-center gap-2">
                        <input type="hidden" name="occurrenceId" value={occ.id} />
                        <button
                          type="submit"
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Authorize &amp; Issue Work Order
                        </button>
                      </form>
                      <form action={deferPreventiveOccurrenceAction} className="flex items-center gap-2">
                        <input type="hidden" name="occurrenceId" value={occ.id} />
                        <input
                          type="text"
                          name="reason"
                          required
                          placeholder="Deferral reason"
                          className="w-40 rounded-md border border-slate-300 px-2 py-1 text-xs"
                        />
                        <button
                          type="submit"
                          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          Defer
                        </button>
                      </form>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {pendingEvents.length > 0 ? (
        <section className="rounded-lg border border-amber-200 bg-amber-50/40 p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Execution Events Awaiting Confirmation
          </h2>
          <div className="mt-4 divide-y divide-amber-100">
            {pendingEvents.map((evt) => (
              <div
                key={evt.id}
                className="flex flex-col gap-3 py-3 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {evt.maintenanceRequest.vehicle.registrationNumber} &mdash;{" "}
                    {evt.eventType === "STARTED" ? "Maintenance Started" : "Maintenance Finished"}
                  </p>
                  <p className="text-xs text-slate-600">
                    {evt.maintenanceRequest.title} ({evt.maintenanceRequest.maintenanceType}) &middot; Reported by{" "}
                    {evt.reportedBy.firstName} {evt.reportedBy.lastName}
                    {evt.odometer ? ` · Odometer: ${evt.odometer.toString()} km` : ""}
                  </p>
                  {evt.notes ? (
                    <p className="text-xs text-slate-500">Notes: {evt.notes}</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={confirmMaintenanceEventAction}>
                    <input type="hidden" name="eventId" value={evt.id} />
                    <button
                      type="submit"
                      className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Confirm
                    </button>
                  </form>
                  <form action={rejectMaintenanceEventAction} className="flex items-center gap-2">
                    <input type="hidden" name="eventId" value={evt.id} />
                    <input
                      type="text"
                      name="reason"
                      required
                      placeholder="Rejection reason"
                      className="w-40 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      Reject
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
