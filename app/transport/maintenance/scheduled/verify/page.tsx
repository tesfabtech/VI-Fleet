import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { verifyMaintenanceScheduleAction } from "./actions";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(value: string | undefined): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}

function formatDate(date: Date | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function formatDecimal(value: import("@prisma/client").Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toString();
}

function formatCurrencyAmount(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default async function VerifyMaintenancePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, context] = await Promise.all([
    searchParams,
    requireAuthorizationContext(),
  ]);

  if (!context.organizationId) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">
          Verify Maintenance
        </h1>
        <p className="text-sm text-slate-600">
          Organization context is required to verify maintenance.
        </p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  const hasPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, {
      organizationId,
    });

  if (!hasPermission) {
    notFound();
  }

  const scheduleId = value(params.scheduleId);

  if (!scheduleId || !isValidUuid(scheduleId)) {
    notFound();
  }

  // Fetch the schedule with linked cost report
  const schedule = await prisma.maintenanceSchedule.findFirst({
    where: {
      id: scheduleId,
      organizationId,
      deletedAt: null,
      status: "SCHEDULED",
      maintenanceType: "PREVENTIVE",
    },
    include: {
      vehicle: {
        select: {
          registrationNumber: true,
          make: true,
          model: true,
        },
      },
      maintenanceRequests: {
        where: { deletedAt: null },
        include: {
          costReport: {
            include: {
              submittedBy: {
                select: { firstName: true, lastName: true },
              },
            },
          },
        },
      },
    },
  });

  if (!schedule) {
    notFound();
  }

  const costReport = schedule.maintenanceRequests[0]?.costReport;
  if (!costReport) {
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
        <Link
          href="/transport/maintenance/scheduled"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Active Scheduled Maintenance
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Verify Maintenance
        </h1>
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">
            No cost report has been submitted for this schedule yet.
          </p>
        </section>
      </main>
    );
  }

  if (costReport.verificationStatus !== "PENDING") {
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
        <Link
          href="/transport/maintenance/scheduled"
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          ← Back to Active Scheduled Maintenance
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          Verify Maintenance
        </h1>
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm text-slate-600">
            This cost report has already been{" "}
            <span className="font-semibold">
              {costReport.verificationStatus.charAt(0) +
                costReport.verificationStatus.slice(1).toLowerCase()}
            </span>
            .
          </p>
        </section>
      </main>
    );
  }

  const canVerify =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, {
      organizationId,
    });

  // Requester cannot verify their own report
  const isRequester = costReport.submittedById === context.userId;

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <Link
        href="/transport/maintenance/scheduled"
        className="text-sm font-semibold text-blue-700 hover:underline"
      >
        ← Back to Active Scheduled Maintenance
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-950">
        Verify Maintenance
      </h1>

      {/* Schedule & Vehicle Info */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Schedule Information
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Schedule Number
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {schedule.id.slice(0, 8)}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Vehicle
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {[schedule.vehicle.make, schedule.vehicle.model]
                .filter(Boolean)
                .join(" ") ||
                schedule.vehicle.registrationNumber}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Registration Number
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {schedule.vehicle.registrationNumber}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Title
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {schedule.title}
            </p>
          </div>
        </div>
      </section>

      {/* Cost Report Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Cost Report Details
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Service Provider
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {costReport.serviceProvider || "—"}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Service Date
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {formatDate(costReport.serviceDate)}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Odometer Reading
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {formatDecimal(costReport.odometer)} km
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Actual Cost
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {formatCurrencyAmount(costReport.actualCost.toString())}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Parts Cost
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {formatCurrencyAmount(costReport.partsCost?.toString())}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Labour Cost
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {formatCurrencyAmount(costReport.labourCost?.toString())}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Other Charges
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {formatCurrencyAmount(costReport.otherCharges?.toString())}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Submitted By
            </p>
            <p className="mt-1 text-sm text-slate-900">
              {costReport.submittedBy
                ? `${costReport.submittedBy.firstName ?? ""} ${costReport.submittedBy.lastName ?? ""}`.trim() ||
                  "Unknown"
                : "Unknown"}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Description
            </p>
            <p className="mt-1 text-sm text-slate-900 whitespace-pre-wrap">
              {costReport.description || "—"}
            </p>
          </div>
        </div>
      </section>

      {/* Verification Actions */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Verification Decision
        </h2>
        <p className="mb-4 text-sm text-slate-600">
          Review the submitted cost report and decide whether to verify, return,
          or reject it.
        </p>

        <form
          action={verifyMaintenanceScheduleAction}
          className="space-y-3"
        >
          <input type="hidden" name="scheduleId" value={schedule.id} />

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Verification Notes
            </label>
            <textarea
              name="verificationNotes"
              rows={3}
              placeholder="Optional notes about your verification decision"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            {canVerify && !isRequester && (
              <button
                type="submit"
                name="action"
                value="VERIFY"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Verify
              </button>
            )}
            {canVerify && !isRequester && (
              <button
                type="submit"
                name="action"
                value="RETURN"
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
              >
                Return
              </button>
            )}
            {canVerify && !isRequester && (
              <button
                type="submit"
                name="action"
                value="REJECT"
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Reject
              </button>
            )}
            {!canVerify && (
              <p className="text-sm text-slate-500">
                You do not have permission to verify this cost report.
              </p>
            )}
            {isRequester && (
              <p className="text-sm text-slate-500">
                You cannot verify a cost report you submitted.
              </p>
            )}
          </div>

          <div className="mt-4 flex items-end">
            <Link
              href="/transport/maintenance/scheduled"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}
