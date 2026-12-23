import Link from "next/link";
import { redirect } from "next/navigation";
import { decodeSpecialRequirements } from "@/lib/department-auth";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { getDriverDashboardData } from "@/lib/driver-trip/driver-trip-query-service";
import {
  serializeActiveTripCardData,
  serializeTripListItem,
} from "@/lib/driver-trip/serializer";
import { ActiveTripCard } from "@/components/driver/active-trip-card";
import { TripCard } from "@/components/driver/trip-card";

export async function DriverDashboardContent() {
  let dashboardData;
  try {
    dashboardData = await getDriverDashboardData(await resolveAuthContext());
  } catch {
    redirect("/login");
  }

  const { driver, activeTrip, nextScheduledTrip, counts, scheduledTrips } = dashboardData;
  const { pendingFuelRequests = 0, approvedFuelRequests = 0 } = counts;
  const prominentTrip = activeTrip || nextScheduledTrip;
  const otherScheduledTrips = prominentTrip
    ? scheduledTrips.filter((trip) => trip.id !== prominentTrip.id)
    : scheduledTrips;

  let contactName = "";
  let contactPhone = "";
  let isUrgent = false;
  if (prominentTrip) {
    const request = prominentTrip.transportationRequest;
    const meta = decodeSpecialRequirements(request.specialRequirements);
    contactName =
      meta.contactName ||
      [request.requestedBy?.firstName, request.requestedBy?.lastName]
        .filter(Boolean)
        .join(" ")
        .trim() ||
      "Passenger Contact";
    contactPhone = meta.contactPhone || request.requestedBy?.phone || "";
    isUrgent = meta.priority === "URGENT";
  }

  const serializedProminentTrip = prominentTrip
    ? serializeActiveTripCardData(prominentTrip)
    : null;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[#245B85] border border-blue-200">
                License #{driver.licenseNumber}
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-200">
                {driver.status}
              </span>
            </div>
            <h1 className="mt-1.5 text-xl sm:text-2xl font-black text-[#142B45] tracking-tight">
              Welcome back, {driver.firstName}!
            </h1>
            <p className="text-xs text-slate-500">
              Manage your active driving duties, record odometers, and view your schedule.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <div className="rounded-xl bg-[#F4F6F8] px-3 py-2 text-center">
              <span className="text-[10px] text-slate-400 block font-medium uppercase">Active</span>
              <span className="text-base font-black text-[#142B45]">{counts.inProgress}</span>
            </div>
            <div className="rounded-xl bg-[#F4F6F8] px-3 py-2 text-center">
              <span className="text-[10px] text-slate-400 block font-medium uppercase">Upcoming</span>
              <span className="text-base font-black text-[#245B85]">{counts.scheduled}</span>
            </div>
            <div className="rounded-xl bg-[#F4F6F8] px-3 py-2 text-center">
              <span className="text-[10px] text-slate-400 block font-medium uppercase">Done</span>
              <span className="text-base font-black text-emerald-700">{counts.completed}</span>
            </div>
            <div className="rounded-xl bg-[#F4F6F8] px-3 py-2 text-center">
              <span className="text-[10px] text-slate-400 block font-medium uppercase">Pending Fuel</span>
              <span className="text-base font-black text-[#245B85]">{pendingFuelRequests}</span>
            </div>
            <div className="rounded-xl bg-[#F4F6F8] px-3 py-2 text-center">
              <span className="text-[10px] text-slate-400 block font-medium uppercase">Approved Fuel</span>
              <span className="text-base font-black text-emerald-700">{approvedFuelRequests}</span>
            </div>
          </div>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          {activeTrip ? "Current Active Trip" : "Next Scheduled Assignment"}
        </h2>
        {serializedProminentTrip ? (
          <ActiveTripCard
            trip={serializedProminentTrip}
            contactName={contactName}
            contactPhone={contactPhone}
            isUrgent={isUrgent}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
            <h3 className="text-sm font-bold text-slate-800">No Active or Upcoming Trips</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              You currently have no scheduled driving duties. When your Transport Manager assigns you to a trip, it will appear here.
            </p>
          </div>
        )}
      </section>

      {otherScheduledTrips.length > 0 && (
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Other Upcoming Trips ({otherScheduledTrips.length})
            </h2>
            <Link href="/dashboard/trips" className="text-xs font-bold text-[#245B85] hover:underline">
              View All →
            </Link>
          </div>
          <div className="space-y-2.5">
            {otherScheduledTrips.slice(0, 3).map((trip) => (
              <TripCard key={trip.id} trip={serializeTripListItem(trip)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default async function LegacyDriverPage() {
  redirect("/dashboard");
}
