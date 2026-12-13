import { notFound, redirect } from "next/navigation";
import { resolveSystemAdminGpsSupportAccess } from "@/lib/gps/access";
import { recordDeviceAuditEvent } from "@/lib/gps/device-service";
import { getSystemAdminGpsDiagnostics } from "@/lib/gps/query-service";
import { prisma } from "@/lib/prisma";
import { selectGpsSupportOrganizationAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminGpsDiagnosticsPage() {
  const [access, organizations] = await Promise.all([
    resolveSystemAdminGpsSupportAccess(),
    prisma.organization.findMany({
      where: { status: "ACTIVE", deletedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);

  if (access.status === "unauthenticated") redirect("/login");
  if (access.status === "forbidden") notFound();

  if (access.status === "select-organization") {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            Platform Support Mode (Read-Only)
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">
            GPS Diagnostics &amp; Health
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Select a specific organization to inspect read-only GPS device connectivity and tracking health. Every support view is logged.
          </p>
        </header>

        <form
          action={selectGpsSupportOrganizationAction}
          className="max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Target Organization</span>
            <select
              name="organizationId"
              required
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
            >
              <option value="">Choose an organization...</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.code})
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Inspect Read-Only Diagnostics
          </button>
        </form>
      </main>
    );
  }

  const { context } = access;

  // Record mandatory read-only support audit event
  const [diagnostics] = await Promise.all([
    getSystemAdminGpsDiagnostics(context.organizationId),
    prisma.$transaction((tx) =>
      recordDeviceAuditEvent(tx, {
        organizationId: context.organizationId,
        actorId: context.userId,
        actorLabel: `${context.userName} (System Admin Support)`,
        action: "SUPPORT_DIAGNOSTIC_VIEWED",
        reason: "System Administrator opened read-only GPS diagnostics page",
      }),
    ),
  ]);

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            Read-Only Support Diagnostics • Audited
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">
            {context.organizationName} — GPS Health
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Device connectivity and tracking state overview. Configuration changes, manual overrides, and live operations remain restricted to organization Transport Managers.
          </p>
        </div>

        <form action={selectGpsSupportOrganizationAction}>
          <input type="hidden" name="organizationId" value="" />
          <button
            type="submit"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Switch Organization
          </button>
        </form>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Devices</p>
          <p className="mt-1 text-xl font-bold text-slate-950">
            {diagnostics.summary.totalDevices}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active Config</p>
          <p className="mt-1 text-xl font-bold text-slate-950">
            {diagnostics.summary.activeDevices}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Online Now</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            {diagnostics.summary.onlineDevices}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Stale Devices</p>
          <p className="mt-1 text-xl font-bold text-orange-700">
            {diagnostics.summary.staleDevices}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Locations (24h)</p>
          <p className="mt-1 text-xl font-bold text-blue-700">
            {diagnostics.summary.locationsLast24h}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-950">Registered GPS Devices</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 font-semibold">Identifier</th>
                <th className="px-3 py-2 font-semibold">Type</th>
                <th className="px-3 py-2 font-semibold">Vehicle</th>
                <th className="px-3 py-2 font-semibold">Freshness</th>
                <th className="px-3 py-2 font-semibold">Primary</th>
                <th className="px-3 py-2 font-semibold">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {diagnostics.devices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-slate-500">
                    No GPS devices registered in this organization.
                  </td>
                </tr>
              ) : (
                diagnostics.devices.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {d.deviceIdentifier}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{d.sourceType}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {d.vehicleRegistrationNumber ?? "Unbound"}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-800">
                      {d.effectiveConnectionStatus}
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {d.isPrimary ? "Yes" : "Backup"}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : "Never"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-950">Recent GPS Audit Events</h2>
        <ul className="mt-3 space-y-2 text-xs">
          {diagnostics.recentAudits.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-b-0"
            >
              <span>
                <strong className="text-slate-900">{a.action}</strong>
                {a.reason ? ` — ${a.reason}` : ""}
              </span>
              <span className="text-slate-500">
                {a.actorLabel} • {new Date(a.createdAt).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
