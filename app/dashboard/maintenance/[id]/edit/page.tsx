import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { editMaintenanceCompletionAction } from "../../actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function isUuid(s: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function toDateInput(d: Date | null | undefined) {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

export default async function DriverEditMaintenancePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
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

  const report = await prisma.maintenanceCostReport.findFirst({
    where: {
      id,
      organizationId: auth.organizationId,
      submittedById: auth.userId,
      deletedAt: null,
    },
    include: {
      vehicle: { select: { registrationNumber: true, make: true, model: true } },
      maintenanceRequest: {
        select: {
          id: true,
          title: true,
          linkedScheduleId: true,
        },
      },
    },
  });
  if (!report) notFound();

  // Guard: only editable when SUBMITTED and PENDING or RETURNED
  const editable =
    report.status === "SUBMITTED" &&
    (report.verificationStatus === "PENDING" ||
      report.verificationStatus === "RETURNED");
  if (!editable) {
    return (
      <main className="space-y-5">
        <Link href={`/dashboard/maintenance/${id}`} className="text-sm font-semibold text-blue-700">← Back to Details</Link>
        <h1 className="text-xl font-black text-[#142B45]">Edit Completion</h1>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          This submission can no longer be edited (current status: {report.verificationStatus}).
        </div>
      </main>
    );
  }

  const isReturned = report.verificationStatus === "RETURNED";

  return (
    <main className="space-y-5">
      <Link href={`/dashboard/maintenance/${id}`} className="text-sm font-semibold text-blue-700">← Back to Details</Link>
      <h1 className="text-xl font-black text-[#142B45]">
        {isReturned ? "Edit & Resubmit" : "Edit Completion"}
      </h1>
      {isReturned && report.verificationNotes && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-800">
          <strong>Correction required:</strong> {report.verificationNotes}
        </div>
      )}

      {errorParam && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {decodeURIComponent(errorParam)}
        </div>
      )}

      {/* Schedule reference (read-only) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Vehicle</h2>
        <p className="text-sm font-medium text-slate-900">{report.vehicle.registrationNumber}</p>
        {(report.vehicle.make || report.vehicle.model) && (
          <p className="text-xs text-slate-400">{[report.vehicle.make, report.vehicle.model].filter(Boolean).join(" ")}</p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          Scheduled service: <span className="font-medium text-slate-700">{report.maintenanceRequest?.title ?? "—"}</span>
        </p>
      </section>

      {/* Edit form */}
      <form action={editMaintenanceCompletionAction} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <input type="hidden" name="costReportId" value={id} />
        <input type="hidden" name="scheduleId" value={report.maintenanceRequest?.linkedScheduleId ?? ""} />
        <h2 className="text-sm font-semibold text-slate-700">Update Completion Details</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Actual Service Date *</label>
            <input
              name="completionDate"
              type="date"
              required
              defaultValue={toDateInput(report.serviceDate)}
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
              defaultValue={report.odometer?.toString() ?? ""}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Work Performed *</label>
            <input
              name="workPerformed"
              required
              maxLength={200}
              defaultValue={report.maintenanceRequest?.title ?? ""}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Service Provider</label>
            <input
              name="serviceProvider"
              defaultValue={report.serviceProvider ?? ""}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Parts Cost (ETB)</label>
            <input name="partsCost" type="text" inputMode="decimal" defaultValue={report.partsCost?.toString() ?? "0"} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Labour Cost (ETB)</label>
            <input name="labourCost" type="text" inputMode="decimal" defaultValue={report.labourCost?.toString() ?? "0"} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Other Charges (ETB)</label>
            <input name="otherCharges" type="text" inputMode="decimal" defaultValue={report.otherCharges?.toString() ?? "0"} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
            <textarea
              name="completionNotes"
              rows={3}
              defaultValue={report.description ?? ""}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Link href={`/dashboard/maintenance/${id}`} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </Link>
          <button type="submit" className="rounded-lg bg-[#142B45] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]">
            {isReturned ? "Resubmit" : "Save Changes"}
          </button>
        </div>
      </form>
    </main>
  );
}
