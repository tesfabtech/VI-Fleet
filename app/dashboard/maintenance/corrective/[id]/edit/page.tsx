import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { editCorrectiveRequestAction } from "../../../actions";

export const dynamic = "force-dynamic";

function isUuid(s: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

export default async function DriverCorrectiveEditPage({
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
      status: "PENDING",
      deletedAt: null,
    },
    include: {
      vehicle: { select: { registrationNumber: true } },
    },
  });
  if (!request) {
    return (
      <main className="space-y-5">
        <Link href="/dashboard/maintenance?tab=corrective" className="text-sm font-semibold text-blue-700">← Back</Link>
        <h1 className="text-xl font-black text-[#142B45]">Edit Request</h1>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          This request cannot be edited (it may have already been approved or is not yours).
        </div>
      </main>
    );
  }

  return (
    <main className="space-y-5">
      <Link href="/dashboard/maintenance?tab=corrective" className="text-sm font-semibold text-blue-700">← Back to Maintenance</Link>
      <h1 className="text-xl font-black text-[#142B45]">Edit Corrective Request</h1>
      <p className="text-sm text-slate-500">Update your request before it is reviewed by the Transport Manager.</p>

      {errorParam && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {decodeURIComponent(errorParam)}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
        <span className="font-semibold text-slate-700">Vehicle:</span>{" "}
        <span className="text-slate-900">{request.vehicle.registrationNumber}</span>
      </div>

      <form action={editCorrectiveRequestAction} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <input type="hidden" name="requestId" value={id} />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Problem Title *</label>
            <input
              name="title"
              required
              minLength={3}
              maxLength={200}
              defaultValue={request.title}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Issue Category</label>
            <input
              name="issueCategory"
              defaultValue={request.issueCategory ?? ""}
              placeholder="e.g. Brakes, Engine, Tyres"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Priority</label>
            <select
              name="urgency"
              defaultValue={request.urgency}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea
              name="description"
              rows={3}
              defaultValue={request.description ?? ""}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Preferred Service Date</label>
            <input
              name="preferredServiceDate"
              type="datetime-local"
              defaultValue={
                request.preferredServiceDate
                  ? new Date(request.preferredServiceDate).toISOString().slice(0, 16)
                  : ""
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Link href="/dashboard/maintenance?tab=corrective" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </Link>
          <button type="submit" className="rounded-lg bg-[#142B45] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1a3658]">
            Save Changes
          </button>
        </div>
      </form>
    </main>
  );
}
