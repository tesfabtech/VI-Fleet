import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { confirmPurchaseDriverAction } from "./actions";

export const dynamic = "force-dynamic";

export async function DriverFuelRequestsContent() {
  let authContext;
  try {
    authContext = await resolveAuthContext();
  } catch {
    redirect("/login");
  }

  if (!authContext.driver) redirect("/driver");

  const requests = await prisma.fuelRequest.findMany({
    where: {
      organizationId: authContext.organizationId,
      driverId: authContext.driver.id,
      deletedAt: null,
    },
    orderBy: { createdAt: "desc" },
    include: {
      vehicle: { select: { registrationNumber: true, make: true, model: true } },
      trip: { select: { transportationRequest: { select: { origin: true, destination: true } } } },
    },
  });
  const approved = requests.find(
    (request) => request.status === "APPROVED" && !request.purchaseActionAt,
  );

  return (
    <main className="space-y-5">
      <div className="flex gap-3">
        <Link href="/dashboard/fuel-requests/new" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
          Make Request
        </Link>
        <Link href={requests[0] ? `/dashboard/fuel-requests/${requests[0].id}` : "/dashboard/fuel-requests"} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
          Track Request
        </Link>
      </div>

      {approved ? (
        <section className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-5">
          <p className="text-base font-black text-emerald-950">Your fuel request has been approved.</p>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <p><strong>Reference:</strong> {approved.id.slice(0, 8).toUpperCase()}</p>
            <p><strong>Vehicle:</strong> {approved.vehicle.registrationNumber}</p>
            <p><strong>Fuel Type:</strong> {approved.fuelType}</p>
            <p><strong>Approved Quantity:</strong> {approved.estimatedLiters.toString()}</p>
            <p><strong>Approval Date:</strong> {approved.approvedAt?.toLocaleString() ?? "—"}</p>
            <p><strong>Status:</strong> {approved.status}</p>
            {approved.trip && (
              <p className="sm:col-span-2"><strong>Trip:</strong> {approved.trip.transportationRequest.origin} → {approved.trip.transportationRequest.destination}</p>
            )}
          </div>
          <form action={confirmPurchaseDriverAction} className="mt-4">
            <input type="hidden" name="requestId" value={approved.id} />
            <button type="submit" className="rounded-lg bg-emerald-700 px-5 py-3 text-sm font-bold text-white">
              Purchased
            </button>
          </form>
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          {requests.some((request) => request.status === "APPROVED")
            ? "No pending approved request action."
            : "No pending fuel requests."}
        </p>
      )}

      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b text-xs uppercase text-slate-500">
            <tr><th className="p-3">Request Reference</th><th className="p-3">Trip</th><th className="p-3">Vehicle</th><th className="p-3">Fuel Type</th><th className="p-3">Quantity</th><th className="p-3">Submitted</th><th className="p-3">Approval</th><th className="p-3">Purchase</th><th className="p-3">Action</th></tr>
          </thead>
          <tbody>
            {requests.map((request) => (
              <tr key={request.id} className="border-t">
                <td className="p-3 font-semibold">{request.id.slice(0, 8).toUpperCase()}</td>
                <td className="p-3">{request.trip ? `${request.trip.transportationRequest.origin} → ${request.trip.transportationRequest.destination}` : "—"}</td>
                <td className="p-3">{request.vehicle.registrationNumber}</td>
                <td className="p-3">{request.fuelType}</td>
                <td className="p-3">{request.estimatedLiters.toString()}</td>
                <td className="p-3">{request.createdAt.toLocaleDateString()}</td>
                <td className="p-3">{request.status}</td>
                <td className="p-3">{request.purchaseActionAt ? request.purchaseActionAt.toLocaleDateString() : "Pending"}</td>
                <td className="p-3"><Link href={`/dashboard/fuel-requests/${request.id}`} className="font-semibold text-blue-700">Track</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        {requests.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No fuel request records.</p>}
      </section>
    </main>
  );
}

export default async function LegacyDriverFuelRequestsPage() {
  redirect("/dashboard/fuel-requests");
  return null;
}
