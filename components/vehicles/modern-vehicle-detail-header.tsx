import Link from "next/link";
import type { VehicleStatus, VehicleAvailability, VehicleTrackingStatus } from "@prisma/client";

interface ModernVehicleDetailHeaderProps {
  vehicleId: string;
  registrationNumber: string;
  vehicleDescription: string;
  status: VehicleStatus;
  availability: VehicleAvailability;
  trackingStatus: VehicleTrackingStatus | null;
  statusStyles: Record<VehicleStatus, { bg: string; text: string; dot: string }>;
  availabilityStyles: Record<VehicleAvailability, { bg: string; text: string; dot: string }>;
  trackingBadgeStyles: Record<VehicleTrackingStatus, { bg: string; text: string; dot: string }>;
  canEdit: boolean;
  canViewGps: boolean;
  fromList: boolean;
}

export function ModernVehicleDetailHeader({
  vehicleId,
  registrationNumber,
  vehicleDescription,
  status,
  availability,
  trackingStatus,
  statusStyles,
  availabilityStyles,
  trackingBadgeStyles,
  canEdit,
  canViewGps,
  fromList,
}: ModernVehicleDetailHeaderProps) {
  const statusStyle = statusStyles[status];
  const availabilityStyle = availabilityStyles[availability];
  const trackingStyle = trackingStatus ? trackingBadgeStyles[trackingStatus] : null;

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 p-6 shadow-sm lg:p-8">
      {/* Back Navigation */}
      <Link
        href="/transport/vehicles"
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-blue-600"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Back to Vehicles
      </Link>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        {/* Left: Vehicle Info */}
        <div className="flex-1">
          <div className="flex items-start gap-4">
            {/* Vehicle Icon */}
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-blue-100">
              <svg className="h-8 w-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
              </svg>
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                {registrationNumber}
              </h1>
              <p className="mt-2 text-sm text-slate-600">{vehicleDescription}</p>

              {/* Status Badges */}
              <div className="mt-4 flex flex-wrap gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border ${statusStyle.bg} ${statusStyle.text} border-current/20 px-3 py-1 text-xs font-semibold`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                  {status.replaceAll("_", " ")}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border ${availabilityStyle.bg} ${availabilityStyle.text} border-current/20 px-3 py-1 text-xs font-semibold`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${availabilityStyle.dot}`} />
                  {availability.replaceAll("_", " ")}
                </span>

                {trackingStatus && trackingStyle && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border ${trackingStyle.bg} ${trackingStyle.text} border-current/20 px-3 py-1 text-xs font-semibold`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${trackingStyle.dot}`} />
                    GPS: {trackingStatus}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          {canViewGps && (
            <Link
              href={`/transport/tracking?vehicleId=${vehicleId}`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-500 hover:text-blue-600 hover:shadow-md"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span className="hidden sm:inline">Open Live Tracking</span>
              <span className="sm:hidden">Live Track</span>
            </Link>
          )}

          {canEdit && (
            <Link
              href={`/transport/vehicles/${vehicleId}/edit${fromList ? "?from=list" : ""}`}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-700 hover:shadow-xl hover:shadow-blue-600/30"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              <span className="hidden sm:inline">Edit Vehicle</span>
              <span className="sm:hidden">Edit</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
