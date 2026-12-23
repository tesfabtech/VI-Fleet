import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { submitMaintenanceCompletionAction } from "../actions";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function sp(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return typeof v === "string" ? v : "";
}

function isUuid(s: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function fmt(d: Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(d);
}

function decimal(v: { toString(): string } | null | undefined) {
  return v ? v.toString() : "—";
}

export default async function DriverCompleteMaintenancePage({ searchParams }: { searchParams: SearchParams }) {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const params = await searchParams;
  const scheduleId = sp(params, "scheduleId");
  const error = sp(params, "error");

  if (!scheduleId || !isUuid(scheduleId)) notFound();

  const schedule = await prisma.maintenanceSchedule.findFirst({
    where: {
      id: scheduleId,
      organizationId: auth.organizationId,
      driverId: auth.driver.id,
      status: "SCHEDULED",
      maintenanceType: "PREVENTIVE",
      deletedAt: null,
    },
    include: {
      vehicle: {
        select: {
          registrationNumber: true,
          make: true,
          model: true,
          currentOdometer: true,
          serviceMileage: true,
          lastServiceOdometer: true,
          nextServiceOdometer: true,
          remainingMileage: true,
          remainingMileagePercentage: true,
        },
      },
    },
  });
  if (!schedule) notFound();

  // Check for existing submission
  const existing = await prisma.maintenanceRequest.findFirst({
    where: { linkedScheduleId: scheduleId, organizationId: auth.organizationId, deletedAt: null },
    select: { id: true },
  });
  if (existing) {
    return (
      <main className="space-y-5">
        <Link href="/dashboard/maintenance" className="text-sm font-semibold text-blue-700">← Back to Maintenance</Link>
        <h1 className="text-xl font-black text-[#142B45]">Complete Maintenance</h1>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Completion details have already been submitted for this schedule.{" "}
          <Link href="/dashboard/maintenance" className="font-semibold underline">View maintenance list</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="space-y-5">
      <Link href="/dashboard/maintenance" className="text-sm font-semibold text-blue-700">← Back to Maintenance</Link>
      <h1 className="text-xl font-black text-[#142B45]">Complete Maintenance</h1>
      <p className="text-sm text-slate-500">
        Submit your completion details for this scheduled preventive maintenance.
      </p>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {decodeURIComponent(error)}
        </div>
      )}

      {/* Schedule info (read-only) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Scheduled Service</h2>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vehicle</p>
            <p className="mt-0.5 font-medium text-slate-900">{schedule.vehicle.registrationNumber}</p>
            {(schedule.vehicle.make || schedule.vehicle.model) && (
              <p className="text-xs text-slate-400">{[schedule.vehicle.make, schedule.vehicle.model].filter(Boolean).join(" ")}</p>
            )}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Maintenance Type</p>
            <p className="mt-0.5 text-slate-700">Preventive Maintenance</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Service Description</p>
            <p className="mt-0.5 text-slate-700">{schedule.title}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Scheduled Date</p>
            <p className="mt-0.5 text-slate-700">{fmt(schedule.nextServiceDate)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current Odometer</p>
            <p className="mt-0.5 text-slate-700">{decimal(schedule.vehicle.currentOdometer)} km</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Next Service Odometer</p>
            <p className="mt-0.5 text-slate-700">{decimal(schedule.vehicle.nextServiceOdometer)} km</p>
          </div>
        </div>
      </section>

      {/* Completion form */}
      <form action={submitMaintenanceCompletionAction} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <input type="hidden" name="scheduleId" value={schedule.id} />
        <h2 className="text-sm font-semibold text-slate-700">Your Completion Details</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Actual Service Date *</label>
            <input
              name="completionDate"
              type="date"
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Actual Odometer Reading (km) *</label>
            <input
              name="actualOdometer"
              type="text"
              required
              inputMode="decimal"
              placeholder="e.g. 48500"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Work Performed *</label>
            <input
              name="workPerformed"
              required
              maxLength={200}
              placeholder="Describe the actual work done"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Service Provider / Workshop</label>
            <input
              name="serviceProvider"
              placeholder="e.g. City Auto Workshop"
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
              placeholder="Any additional notes about this service"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Link href="/dashboard/maintenance" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">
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
