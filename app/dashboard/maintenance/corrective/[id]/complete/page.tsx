import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { submitCorrectiveCompletionAction } from "../../../actions";

export const dynamic = "force-dynamic";

function isUuid(s: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function fmtDate(d: Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

export default async function DriverCorrectiveCompletePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const errorParam = typeof sp.error === "string" ? sp.error : "";

  if (!id || !isUuid(id)) notFound();

  const request = await prisma.maintenanceRequest.findFirst({
    where: {
      id,
      organizationId: auth.organizationId,
      requestedById: auth.userId,
      maintenanceType: "CORRECTIVE",
      status: "APPROVED",
      deletedAt: null,
    },
    include: {
      vehicle: {
        select: {
          registrationNumber: true,
          make: true,
          model: true,
          currentOdometer: true,
        },
      },
      approvedBy: { select: { firstName: true, lastName: true } },
    },
  });
  if (!request) notFound();

  // Prevent duplicate
  const existing = await prisma.maintenanceCostReport.findFirst({
    where: { maintenanceRequestId: id, organizationId: auth.organizationId, deletedAt: null },
    select: { id: true },
  });
  if (existing) {
    return (
      <main className="space-y-5">
        <Link href="/dashboard/maintenance?tab=corrective" className="text-sm font-semibold text-blue-700">← Back to Maintenance</Link>
        <h1 className="text-xl font-black text-[#142B45]">Complete Maintenance</h1>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Completion has already been submitted for this request.{" "}
          <Link href="/dashboard/maintenance?tab=corrective" className="font-semibold underline">Back to list</Link>
        </div>
      </main>
    );
  }

  const approverName = request.approvedBy
    ? `${request.approvedBy.firstName ?? ""} ${request.approvedBy.lastName ?? ""}`.trim() || "Transport Manager"
    : "Transport Manager";

  return (
    <main className="space-y-5">
      <Link href="/dashboard/maintenance?tab=corrective" className="text-sm font-semibold text-blue-700">← Back to Maintenance</Link>
      <h1 className="text-xl font-black text-[#142B45]">Submit Completion — Corrective Maintenance</h1>
      <p className="text-sm text-slate-500">Record the actual maintenance work completed for your approved request.</p>

      {errorParam && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {decodeURIComponent(errorParam)}
        </div>
      )}

      {/* Original request (read-only) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Approved Request</h2>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vehicle</p>
            <p className="mt-0.5 font-medium text-slate-900">{request.vehicle.registrationNumber}</p>
            {(request.vehicle.make || request.vehicle.model) && (
              <p className="text-xs text-slate-400">{[request.vehicle.make, request.vehicle.model].filter(Boolean).join(" ")}</p>
            )}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Problem</p>
            <p className="mt-0.5 text-slate-700">{request.title}</p>
          </div>
          {request.issueCategory && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Issue Category</p>
              <p className="mt-0.5 text-slate-700">{request.issueCategory}</p>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Approved By</p>
            <p className="mt-0.5 text-slate-700">{approverName}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Approval Date</p>
            <p className="mt-0.5 text-slate-700">{fmtDate(request.approvedAt)}</p>
          </div>
        </div>
        {request.description && (
          <div className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Original Description</p>
            <p className="mt-0.5 text-sm text-slate-700">{request.description}</p>
          </div>
        )}
      </section>

      {/* Completion form */}
      <form action={submitCorrectiveCompletionAction} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <input type="hidden" name="requestId" value={id} />
        <h2 className="text-sm font-semibold text-slate-700">Completion Details</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Completion Date *</label>
            <input
              name="completionDate"
              type="date"
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Actual Odometer (km) *</label>
            <input
              name="actualOdometer"
              type="text"
              required
              inputMode="decimal"
              defaultValue={request.vehicle.currentOdometer?.toString() ?? ""}
              placeholder="Current reading"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Work Performed *</label>
            <input
              name="workPerformed"
              required
              maxLength={200}
              placeholder="Describe what was repaired or replaced"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Service Provider / Workshop</label>
            <input
              name="serviceProvider"
              placeholder="e.g. City Auto Garage"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Parts Cost (ETB)</label>
            <input name="partsCost" type="text" inputMode="decimal" placeholder="0.00" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Labour Cost (ETB)</label>
            <input name="labourCost" type="text" inputMode="decimal" placeholder="0.00" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Other Charges (ETB)</label>
            <input name="otherCharges" type="text" inputMode="decimal" placeholder="0.00" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Completion Notes</label>
            <textarea
              name="completionNotes"
              rows={3}
              placeholder="Additional notes about this maintenance"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Link href="/dashboard/maintenance?tab=corrective" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </Link>
          <button type="submit" className="rounded-lg bg-[#142B45] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]">
            Submit Completion
          </button>
        </div>
      </form>
    </main>
  );
}
