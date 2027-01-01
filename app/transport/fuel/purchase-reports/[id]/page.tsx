import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { formatCurrencyAmount } from "@/components/energy/energy-badges";
import "../../../transport-detail-pages.css";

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

export default async function FuelPurchaseReportDetailPage({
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
    const hasViewPermission = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, { organizationId });
    if (hasViewPermission) {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/fuel/purchase-reports/${id}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        report = await res.json();
      } else if (res.status === 404) {
        notFound();
      } else {
        const err = await res.json().catch(() => ({}));
        fetchError = err.error || `Failed to load purchase report (${res.status}).`;
      }
    } else {
      fetchError = "You do not have permission to view this purchase report.";
    }
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Failed to load purchase report.";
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
        <h1 className="text-2xl font-bold text-slate-950">Purchase Report</h1>
        {fetchError && <p className="text-sm text-red-600">{fetchError}</p>}
      </main>
    );
  }

  const canVerify = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY, { organizationId });
  const isSubmitted = report.status === "SUBMITTED";
  const isOwnReport = report.submittedById === userId;

  const submitterName = [report.submittedBy?.firstName, report.submittedBy?.lastName].filter(Boolean).join(" ") || report.submittedBy?.email || "—";
  const verifierName = report.verifiedBy ? [report.verifiedBy.firstName, report.verifiedBy.lastName].filter(Boolean).join(" ") || report.verifiedBy.email : "—";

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
          Purchase report verified.
        </p>
      )}
      {success === "returned" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Purchase report returned for correction.
        </p>
      )}
      {success === "rejected" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Purchase report rejected.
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
            href="/transport/fuel/purchase-reports"
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Purchase Reports
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-950">
              Fuel Purchase Report · {report.vehicleRegistration || "Unknown Vehicle"}
            </h1>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${reportStatusStyles(report.status)}`}
            >
              {report.status}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Station: {report.stationProvider || "—"} · Receipt: {report.receiptNumber || "—"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/transport/fuel/purchase-reports"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to List
          </Link>
        </div>
      </header>

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{fetchError}</p>
        </div>
      )}

      {/* Report Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">Purchase Report Details</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vehicle</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {report.vehicleRegistration || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fuel Request</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.fuelRequestId || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Station Provider</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.stationProvider || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Receipt Number</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.receiptNumber || "—"}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Transaction Date</p>
            <p className="mt-1 text-sm text-slate-700">
              {formatDate(report.transactionDate)}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actual Liters</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {Number(report.actualLiters).toLocaleString("en-US", { maximumFractionDigits: 3 })} L
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actual Unit Price</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatCurrencyAmount(report.actualUnitPrice)} /L
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actual Total Cost</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {formatCurrencyAmount(report.actualTotalCost)}
            </p>
          </div>
          {report.actualOdometer !== null && report.actualOdometer !== undefined && (
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Odometer</p>
              <p className="mt-1 text-sm text-slate-700">
                {Number(report.actualOdometer).toLocaleString("en-US", { maximumFractionDigits: 2 })} km
              </p>
            </div>
          )}
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Submitted By</p>
            <p className="mt-1 text-sm text-slate-700">
              {submitterName}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Submitted At</p>
            <p className="mt-1 text-sm text-slate-700">
              {formatDateTime(report.submittedAt)}
            </p>
          </div>
        </div>

        {/* Variance Section */}
        {report.estimatedLiters !== null && report.estimatedTotalCost !== null && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Estimate vs Actual</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="bg-slate-50 p-3 rounded">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Est. Liters</p>
                <p className="text-sm text-slate-700">
                  {Number(report.estimatedLiters).toLocaleString("en-US", { maximumFractionDigits: 3 })} L
                </p>
              </div>
              <div className="bg-slate-50 p-3 rounded">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actual Liters</p>
                <p className="text-sm text-slate-700">
                  {Number(report.actualLiters).toLocaleString("en-US", { maximumFractionDigits: 3 })} L
                </p>
              </div>
              <div className="bg-slate-50 p-3 rounded">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Liters Variance</p>
                <p className={`text-sm font-medium ${Number(report.litersVariance) >= 0 ? "text-amber-700" : "text-emerald-700"}`}>
                  {(Number(report.litersVariance) >= 0 ? "+" : "") + Number(report.litersVariance).toFixed(3)} L
                </p>
              </div>
              <div className="bg-slate-50 p-3 rounded">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cost Variance</p>
                <p className={`text-sm font-medium ${Number(report.costVariance) >= 0 ? "text-amber-700" : "text-emerald-700"}`}>
                  {(Number(report.costVariance) >= 0 ? "+" : "") + formatCurrencyAmount(report.costVariance)}
                </p>
              </div>
            </div>
          </div>
        )}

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
          <div className="mt-4 bg-slate-50 rounded-lg p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verification Notes</p>
            <p className="mt-1 text-sm text-slate-700">
              {report.verificationNotes}
            </p>
          </div>
        )}
      </section>

      {/* Verification Actions */}
      {isSubmitted && canVerify && !isOwnReport && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Verification</h2>
          <p className="mb-4 text-sm text-slate-600">
            Review the actual purchase values against the original estimate. You cannot verify
            a report you submitted yourself.
          </p>
          <div className="flex flex-wrap gap-3">
            <form
              action={async () => {
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/fuel/purchase-reports/${id}/verify`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "VERIFY" }),
                  },
                );
                if (res.ok) {
                  return redirect(`/transport/fuel/purchase-reports/${id}?success=verified`);
                }
                const err = await res.json().catch(() => ({}));
                return redirect(`/transport/fuel/purchase-reports/${id}?error=${encodeURIComponent(err.error || "Failed to verify.")}`);
              }}
              className="inline-block"
            >
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Verify Report
              </button>
            </form>
            <form
              action={async (formData: FormData) => {
                const notes = formData.get("verificationNotes") as string;
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/fuel/purchase-reports/${id}/verify`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "RETURN", notes: notes || null }),
                  },
                );
                if (res.ok) {
                  return redirect(`/transport/fuel/purchase-reports/${id}?success=returned`);
                }
                const err = await res.json().catch(() => ({}));
                return redirect(`/transport/fuel/purchase-reports/${id}?error=${encodeURIComponent(err.error || "Failed to return report.")}`);
              }}
              className="inline-block"
            >
              <div className="flex items-center gap-2">
                <input
                  name="verificationNotes"
                  type="text"
                  placeholder="Return notes (optional)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-64"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-orange-700 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-800"
                >
                  Return for Correction
                </button>
              </div>
            </form>
            <form
              action={async (formData: FormData) => {
                const notes = formData.get("verificationNotes") as string;
                const res = await fetch(
                  `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/fuel/purchase-reports/${id}/verify`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "REJECT", notes: notes || null }),
                  },
                );
                if (res.ok) {
                  return redirect(`/transport/fuel/purchase-reports/${id}?success=rejected`);
                }
                const err = await res.json().catch(() => ({}));
                return redirect(`/transport/fuel/purchase-reports/${id}?error=${encodeURIComponent(err.error || "Failed to reject report.")}`);
              }}
              className="inline-block"
            >
              <div className="flex items-center gap-2">
                <input
                  name="verificationNotes"
                  type="text"
                  placeholder="Rejection reason"
                  required
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-64"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                >
                  Reject Report
                </button>
              </div>
            </form>
          </div>
          {isOwnReport && (
            <p className="mt-3 text-xs text-slate-500">
              You submitted this report and cannot verify it. An independent reviewer must
              complete verification.
            </p>
          )}
        </section>
      )}

      {isSubmitted && !canVerify && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-6 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 text-blue-700 font-semibold">ℹ</span>
            <div>
              <p className="text-sm text-blue-900 font-medium">Pending Independent Verification</p>
              <p className="mt-1 text-sm text-blue-700">
                This report awaits verification by an authorized reviewer. You will be
                notified when the review is complete.
              </p>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
