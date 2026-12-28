import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { formatCurrencyAmount } from "@/components/energy/energy-badges";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function formatDateTime(date: string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function reportStatusStyles(status: string): string {
  switch (status) {
    case "SUBMITTED": return "bg-amber-100 text-amber-800 border-amber-200";
    case "VERIFIED": return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "RETURNED": return "bg-orange-100 text-orange-800 border-orange-200";
    case "REJECTED": return "bg-red-100 text-red-800 border-red-200";
    default: return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function verificationStatusStyles(status: string): string {
  switch (status) {
    case "PENDING": return "bg-amber-100 text-amber-800 border-amber-200";
    case "VERIFIED": return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "RETURNED": return "bg-orange-100 text-orange-800 border-orange-200";
    case "REJECTED": return "bg-red-100 text-red-800 border-red-200";
    default: return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export default async function MaintenanceCostReportDetailPage({
  params,
  searchParams,
}: Props) {
  const [{ id }, query, context] = await Promise.all([
    params,
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId || !isValidUuid(id)) {
    notFound();
  }

  const { organizationId, userId, isSystemAdministrator } = context;

  const success = value(query.success);
  const error = value(query.error);

  let report: any = null;
  let fetchError: string | null = null;

  try {
    const hasViewPermission =
      isSystemAdministrator ||
      context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
        organizationId,
      });
    if (hasViewPermission) {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports/${id}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        report = await res.json();
      } else if (res.status === 404) {
        notFound();
      } else {
        const err = await res.json().catch(() => ({}));
        fetchError = err.error || `Failed to load cost report (${res.status}).`;
      }
    } else {
      fetchError = "You do not have permission to view this cost report.";
    }
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Failed to load cost report.";
  }

  if (!report) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <EnergyContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={organizationId}
          organizationName={undefined}
          organizations={[]}
        />
        <h1 className="text-2xl font-bold text-slate-950">Maintenance Cost Report</h1>
        {fetchError && <p className="text-sm text-red-600">{fetchError}</p>}
      </main>
    );
  }

  const canVerify =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, {
      organizationId,
    });

  const isSubmitted = report.status === "SUBMITTED";
  const isVerified = report.status === "VERIFIED";
  const isReturned = report.status === "RETURNED";
  const isRejected = report.status === "REJECTED";

  const requesterName =
    [report.submittedBy?.firstName, report.submittedBy?.lastName]
      .filter(Boolean)
      .join(" ") || report.submittedBy?.email || "—";
  const verifierName =
    report.verifiedBy?.firstName || report.verifiedBy?.lastName
      ? [report.verifiedBy.firstName, report.verifiedBy.lastName]
          .filter(Boolean)
          .join(" ") || report.verifiedBy.email
      : "—";

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      {success === "verified" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Cost report verified.
        </p>
      )}
      {success === "returned" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Cost report returned for revision.
        </p>
      )}
      {success === "rejected" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Cost report rejected.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <Link
            href="/transport/maintenance/cost-reports"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Cost Reports
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-950">
              {report.vehicleRegistration || "Unknown Vehicle"} · Cost Report
            </h1>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${reportStatusStyles(report.status)}`}
            >
              {report.status}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {report.description || "No description provided."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/transport/maintenance/cost-reports"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to List
          </Link>
          {report.maintenanceRequestId && (
            <Link
              href={`/transport/maintenance/requests/${report.maintenanceRequestId}`}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              View Maintenance Request
            </Link>
          )}
        </div>
      </header>

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{fetchError}</p>
        </div>
      )}

      {/* Report Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">Report Details</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vehicle</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {report.vehicleRegistration || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Maintenance Request</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.maintenanceRequestId || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Maintenance Record</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.maintenanceRecordId || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actual Cost</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatCurrencyAmount(report.actualCost)}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimated Cost</p>
            <p className="mt-1 text-sm text-slate-700">
              {formatCurrencyAmount(report.estimatedCost)}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cost Variance</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {report.costVariance !== null
                ? (Number(report.costVariance) >= 0 ? "+" : "") +
                  formatCurrencyAmount(report.costVariance)
                : "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Service Provider</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.serviceProvider || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Odometer</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.odometer !== null ? Number(report.odometer).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Service Date</p>
            <p className="mt-1 text-sm text-slate-700">
              {formatDate(report.serviceDate)}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Submitted By</p>
            <p className="mt-1 text-sm text-slate-700">
              {requesterName}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Submitted At</p>
            <p className="mt-1 text-sm text-slate-700">
              {formatDateTime(report.submittedAt)}
            </p>
          </div>
        </div>

        {report.verifiedAt && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verified By</p>
              <p className="mt-1 text-sm text-slate-700">
                {verifierName}
              </p>
            </div>
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verified At</p>
              <p className="mt-1 text-sm text-slate-700">
                {formatDateTime(report.verifiedAt)}
              </p>
            </div>
          </div>
        )}

        {report.verificationNotes && (
          <div className="mt-4 bg-blue-50 border border-blue-200 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Verification Notes</p>
            <p className="mt-1 text-sm text-blue-900">
              {report.verificationNotes}
            </p>
          </div>
        )}
      </section>

      {/* Actions */}
      {isSubmitted && canVerify && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Verification Actions</h2>
          <p className="text-sm text-slate-600 mb-4">
            You cannot verify a cost report you submitted yourself.
          </p>
          <div className="flex flex-wrap gap-3">
            <form
              action={async (formData: FormData) => {
                const notes = (formData.get("verificationNotes") as string) || undefined;
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports/${id}/verify`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "VERIFY", notes }),
                  },
                );
                if (res.ok) {
                  return redirect(`/transport/maintenance/cost-reports/${id}?success=verified`);
                }
                const err = await res.json().catch(() => ({}));
                return redirect(`/transport/maintenance/cost-reports/${id}?error=${encodeURIComponent(err.error || "Failed to verify.")}`);
              }}
              className="inline-block"
            >
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Verify
              </button>
            </form>
            <form
              action={async (formData: FormData) => {
                const notes = (formData.get("verificationNotes") as string) || undefined;
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports/${id}/verify`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "RETURN", notes }),
                  },
                );
                if (res.ok) {
                  return redirect(`/transport/maintenance/cost-reports/${id}?success=returned`);
                }
                const err = await res.json().catch(() => ({}));
                return redirect(`/transport/maintenance/cost-reports/${id}?error=${encodeURIComponent(err.error || "Failed to return.")}`);
              }}
              className="inline-block"
            >
              <div className="flex items-center gap-2">
                <input
                  name="verificationNotes"
                  type="text"
                  placeholder="Notes (optional)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-64"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-orange-700 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-800"
                >
                  Return
                </button>
              </div>
            </form>
            <form
              action={async (formData: FormData) => {
                const notes = (formData.get("verificationNotes") as string) || undefined;
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/cost-reports/${id}/verify`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "REJECT", notes }),
                  },
                );
                if (res.ok) {
                  return redirect(`/transport/maintenance/cost-reports/${id}?success=rejected`);
                }
                const err = await res.json().catch(() => ({}));
                return redirect(`/transport/maintenance/cost-reports/${id}?error=${encodeURIComponent(err.error || "Failed to reject.")}`);
              }}
              className="inline-block"
            >
              <div className="flex items-center gap-2">
                <input
                  name="verificationNotes"
                  type="text"
                  placeholder="Reason (min 3 chars)"
                  required
                  minLength={3}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-64"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                >
                  Reject
                </button>
              </div>
            </form>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Verification is an independent review. The requester cannot verify
            their own cost report.
          </p>
        </section>
      )}
    </main>
  );
}
