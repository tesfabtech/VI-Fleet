import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import FuelRequestTracker from "@/components/fuel/fuel-request-tracker";

export const dynamic = "force-dynamic";

export async function TrackDriverFuelRequestContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let authContext;
  try {
    authContext = await resolveAuthContext();
  } catch {
    redirect("/login");
  }

  if (!authContext.driver) redirect("/driver");
  const { id } = await params;

  const request = await prisma.fuelRequest.findFirst({
    where: {
      id,
      organizationId: authContext.organizationId,
      driverId: authContext.driver.id,
      deletedAt: null,
    },
    include: {
      vehicle: true,
      trip: { include: { transportationRequest: true } },
    },
  });
  if (!request) notFound();

  const isRejected = request.status === "REJECTED";
  const isPurchased =
    request.status === "PURCHASED" ||
    request.status === "FULFILLED" ||
    Boolean(request.purchaseActionAt);

  return (
    <main className="space-y-5">
      <Link
        href="/dashboard/fuel-requests"
        className="text-sm font-semibold text-blue-700"
      >
        ← Back to Fuel Requests
      </Link>
      <h1 className="text-xl font-black text-[#142B45]">
        Track Fuel Request {request.id.slice(0, 8).toUpperCase()}
      </h1>

      {/* Request summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <p>
            <strong>Vehicle:</strong> {request.vehicle.registrationNumber}
          </p>
          <p>
            <strong>Fuel Type:</strong> {request.fuelType}
          </p>
          <p>
            <strong>Requested Quantity:</strong>{" "}
            {request.estimatedLiters.toString()} liters
          </p>
          <p>
            <strong>Submitted:</strong> {request.createdAt.toLocaleString()}
          </p>
          <p>
            <strong>Status:</strong>
            <span
              className={`ml-2 font-semibold ${
                isRejected
                  ? "text-red-600"
                  : isPurchased
                    ? "text-emerald-600"
                    : "text-slate-600"
              }`}
            >
              {request.status}
            </span>
          </p>
          {request.approvedAt && (
            <p>
              <strong>Approval Date:</strong>{" "}
              {request.approvedAt.toLocaleString()}
            </p>
          )}
          {isRejected && request.rejectionReason && (
            <p className="text-red-600">
              <strong>Rejection Reason:</strong> {request.rejectionReason}
            </p>
          )}
          {request.trip && (
            <p className="sm:col-span-2">
              <strong>Trip:</strong>{" "}
              {request.trip.transportationRequest.origin} →{" "}
              {request.trip.transportationRequest.destination}
            </p>
          )}
          {isPurchased && request.purchaseActionAt && (
            <p>
              <strong>Purchase Confirmed:</strong>{" "}
              {request.purchaseActionAt.toLocaleString()}
            </p>
          )}
        </div>
      </section>

      {/* Tracking progress */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-500">
          Request Progress
        </h2>
        <FuelRequestTracker
          status={request.status}
          createdAt={request.createdAt}
          approvedAt={request.approvedAt}
          purchaseActionAt={request.purchaseActionAt}
          rejectionReason={request.rejectionReason}
          rejectedAt={isRejected ? request.approvedAt : null}
        />
      </section>
    </main>
  );
}

export default async function LegacyTrackDriverFuelRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/driver/fuel-requests/${id}`);
  return null;
}
