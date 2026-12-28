import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";

export const dynamic = "force-dynamic";

function isUuid(s: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function fmt(d: Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function fmtDate(d: Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(d);
}

function currency(v: { toString(): string } | null | undefined) {
  if (!v) return "—";
  const n = Number(v.toString());
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-1 text-sm text-slate-900">{children}</div>
    </div>
  );
}

export default async function DriverMaintenanceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  let auth;
  try {
    auth = await resolveAuthContext();
  } catch {
    redirect("/login");
  }
  if (!auth.driver) redirect("/dashboard/maintenance");

  const { id } = await params;
  if (!id || !isUuid(id)) notFound();

  // id is a cost report ID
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
          maintenanceType: true,
          title: true,
          description: true,
          linkedScheduleId: true,
          linkedRecordId: true,
        },
      },
      submittedBy: { select: { firstName: true, lastName: true } },
      verifiedBy: { select: { firstName: true, lastName: true } },
    },
  });
  if (!report) notFound();

  const verificationStatusLabel: Record<string, string> = {
    PENDING: "Awaiting Verification",
    VERIFIED: "Verified",
    RETURNED: "Returned for Correction",
    REJECTED: "Rejected",
  };
  const reportStatusLabel: Record<string, string> = {
    SUBMITTED: "Submitted",
    VERIFIED: "Verified",
    RETURNED: "Returned",
    REJECTED: "Rejected",
  };

  const isEditable =
    report.status === "SUBMITTED" &&
    (report.verificationStatus === "PENDING" || report.verificationStatus === "RETURNED");
  const isReturned = report.verificationStatus === "RETURNED";

  return (
    <main className="space-y-5">
      <Link href="/dashboard/maintenance" className="text-sm font-semibold text-blue-700">← Back to Maintenance</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-black text-[#142B45]">Maintenance Details</h1>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
          report.verificationStatus === "VERIFIED" ? "border-emerald-200 bg-emerald-50 text-emerald-700" :
          report.verificationStatus === "RETURNED" ? "border-orange-200 bg-orange-50 text-orange-700" :
          report.verificationStatus === "REJECTED" || report.status === "REJECTED" ? "border-red-200 bg-red-50 text-red-700" :
          "border-amber-200 bg-amber-50 text-amber-700"
        }`}>
          {verificationStatusLabel[report.verificationStatus] ?? report.verificationStatus}
        </span>
      </div>

      {/* Returned notice */}
      {isReturned && report.verificationNotes && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
          <p className="text-sm font-semibold text-orange-800">Returned for Correction</p>
          <p className="mt-1 text-sm text-orange-700">{report.verificationNotes}</p>
          {isEditable && (
            <Link href={`/dashboard/maintenance/${id}/edit`} className="mt-3 inline-flex items-center rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700">
              Edit &amp; Resubmit
            </Link>
          )}
        </div>
      )}

      {/* Vehicle */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Vehicle</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <InfoRow label="Registration">{report.vehicle.registrationNumber}</InfoRow>
          <InfoRow label="Make / Model">{[report.vehicle.make, report.vehicle.model].filter(Boolean).join(" ") || "—"}</InfoRow>
        </div>
      </section>

      {/* Maintenance */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Maintenance Information</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <InfoRow label="Type">{report.maintenanceRequest?.maintenanceType ?? "PREVENTIVE"}</InfoRow>
          <InfoRow label="Service Description">{report.maintenanceRequest?.title ?? "—"}</InfoRow>
          <InfoRow label="Service Date">{fmtDate(report.serviceDate)}</InfoRow>
          <InfoRow label="Odometer">{report.odometer ? `${currency(report.odometer)} km` : "—"}</InfoRow>
          <InfoRow label="Service Provider">{report.serviceProvider || "—"}</InfoRow>
          <InfoRow label="Submitted">{fmt(report.submittedAt)}</InfoRow>
        </div>
        {report.description && (
          <div className="mt-3 rounded-lg bg-slate-50 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Notes</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{report.description}</p>
          </div>
        )}
      </section>

      {/* Cost breakdown */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Cost Breakdown</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <InfoRow label="Parts Cost">ETB {currency(report.partsCost)}</InfoRow>
          <InfoRow label="Labour Cost">ETB {currency(report.labourCost)}</InfoRow>
          <InfoRow label="Other Charges">ETB {currency(report.otherCharges)}</InfoRow>
          <InfoRow label="Total Actual Cost"><span className="font-semibold">ETB {currency(report.actualCost)}</span></InfoRow>
        </div>
      </section>

      {/* Verification */}
      {report.verifiedAt && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-700">Verification</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <InfoRow label="Status">
              <span className={report.verificationStatus === "VERIFIED" ? "text-emerald-700 font-semibold" : "text-orange-700 font-semibold"}>
                {verificationStatusLabel[report.verificationStatus] ?? report.verificationStatus}
              </span>
            </InfoRow>
            <InfoRow label="Verified By">
              {report.verifiedBy ? `${report.verifiedBy.firstName ?? ""} ${report.verifiedBy.lastName ?? ""}`.trim() || "—" : "—"}
            </InfoRow>
            <InfoRow label="Verified At">{fmt(report.verifiedAt)}</InfoRow>
          </div>
          {report.verificationNotes && (
            <div className="mt-3 rounded-lg bg-slate-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Verification Notes</p>
              <p className="mt-1 text-sm text-slate-900">{report.verificationNotes}</p>
            </div>
          )}
        </section>
      )}

      {/* Edit action for editable reports */}
      {isEditable && !isReturned && (
        <div className="text-right">
          <Link href={`/dashboard/maintenance/${id}/edit`} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Edit Submission
          </Link>
        </div>
      )}
    </main>
  );
}
