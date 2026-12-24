import Link from "next/link";
import type { Vehicle, Organization, VehicleTrackingState, GPSDevice, Trip, VehicleTrackingStatus } from "@prisma/client";

type VehicleWithRelations = Vehicle & {
  organization: Pick<Organization, "name" | "code">;
  trackingState: VehicleTrackingState | null;
};

interface VehicleInformationCardsProps {
  vehicle: VehicleWithRelations;
  trackingState: VehicleTrackingState | null;
  activeDeviceRow: GPSDevice | null;
  computedTracking: { trackingStatus: VehicleTrackingStatus };
  lastLat: number | null;
  lastLon: number | null;
  lastSpeed: number | null;
  lastHeading: number | null;
  currentDriver: { firstName: string; lastName: string } | null;
  activeTrip: Trip | null;
  scheduledTrips: Trip[];
  recentTrips: Trip[];
  canViewGps: boolean;
  formatDate: (date: Date | null | undefined) => string;
  formatCoordinatePair: (lat: number, lon: number) => string;
  formatRelativeAge: (date: string | null) => string;
  formatSpeedDisplay: (speed: number | null) => string;
  formatHeadingDisplay: (heading: number | null) => string;
  trackingBadgeStyles: Record<VehicleTrackingStatus, { bg: string; text: string; dot: string }>;
}

function InfoItem({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm font-semibold text-slate-900">{value}</dd>
    </div>
  );
}

export function VehicleInformationCards({
  vehicle,
  trackingState,
  activeDeviceRow,
  computedTracking,
  lastLat,
  lastLon,
  lastSpeed,
  lastHeading,
  currentDriver,
  activeTrip,
  scheduledTrips,
  recentTrips,
  canViewGps,
  formatDate,
  formatCoordinatePair,
  formatRelativeAge,
  formatSpeedDisplay,
  formatHeadingDisplay,
  trackingBadgeStyles,
}: VehicleInformationCardsProps) {
  const trackingStyle = trackingBadgeStyles[computedTracking.trackingStatus];

  return (
    <div className="space-y-6">
      {/* General Information */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
            <svg className="h-5 w-5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-slate-900">General Information</h2>
        </div>

        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem label="Registration Number" value={vehicle.registrationNumber} />
          <InfoItem label="Organization" value={vehicle.organization.name} />
          <InfoItem label="VIN" value={vehicle.vin ?? "—"} />
          <InfoItem label="Color" value={vehicle.color ?? "—"} />
          <InfoItem label="Vehicle Type" value={vehicle.vehicleType ?? "—"} />
          <InfoItem label="Operational Status" value={vehicle.status.replaceAll("_", " ")} />
          <InfoItem label="Availability" value={vehicle.availability.replaceAll("_", " ")} />
          <InfoItem label="Created" value={formatDate(vehicle.createdAt)} />
          <InfoItem label="Last Updated" value={formatDate(vehicle.updatedAt)} />
        </dl>

        {vehicle.notes && (
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">Notes</dt>
            <dd className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{vehicle.notes}</dd>
          </div>
        )}
      </section>

      {/* Vehicle Specifications */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-100">
            <svg className="h-5 w-5 text-violet-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-slate-900">Vehicle Specifications</h2>
        </div>

        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem label="Make" value={vehicle.make ?? "—"} />
          <InfoItem label="Model" value={vehicle.model ?? "—"} />
          <InfoItem label="Year" value={vehicle.year?.toString() ?? "—"} />
          <InfoItem label="Fuel Type" value={vehicle.fuelType ?? "—"} />
          <InfoItem label="Seating Capacity" value={vehicle.seatingCapacity?.toString() ?? "—"} />
        </dl>
      </section>

      {/* Fuel and Maintenance Information */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100">
            <svg className="h-5 w-5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-slate-900">Fuel & Maintenance</h2>
        </div>

        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem 
            label="Current Odometer" 
            value={vehicle.currentOdometer ? `${vehicle.currentOdometer.toString()} km` : "Not recorded"} 
          />
          <InfoItem 
            label="Last Service Odometer" 
            value={vehicle.lastServiceOdometer ? `${vehicle.lastServiceOdometer.toString()} km` : "Not recorded"} 
          />
          <InfoItem 
            label="Service Interval" 
            value={vehicle.serviceMileage ? `${vehicle.serviceMileage.toString()} km` : "Not set"} 
          />
          <InfoItem 
            label="Next Service Odometer" 
            value={vehicle.nextServiceOdometer ? `${vehicle.nextServiceOdometer.toString()} km` : "Not recorded"} 
          />
          <InfoItem 
            label="Remaining Mileage" 
            value={vehicle.remainingMileage ? `${vehicle.remainingMileage.toString()} km` : "Not recorded"} 
          />
          <InfoItem 
            label="Remaining Mileage %" 
            value={vehicle.remainingMileagePercentage ? `${vehicle.remainingMileagePercentage.toString()}%` : "Not recorded"} 
          />
        </dl>
      </section>

      {/* GPS Tracking Information */}
      {canViewGps && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100">
                <svg className="h-5 w-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">GPS Tracking Information</h2>
                <p className="text-xs text-slate-600">Latest GPS state for {vehicle.registrationNumber}</p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border ${trackingStyle.bg} ${trackingStyle.text} border-current/20 px-3 py-1.5 text-xs font-semibold`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${trackingStyle.dot}`} />
              {computedTracking.trackingStatus}
            </span>
          </div>

          {lastLat === null || lastLon === null ? (
            <div className="flex items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6">
              <svg className="h-6 w-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm text-slate-600">
                No GPS data received for this vehicle yet
              </p>
            </div>
          ) : (
            <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <InfoItem 
                label="Last Coordinates" 
                value={formatCoordinatePair(lastLat, lastLon)} 
              />
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">Last Update Time</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">
                  {formatDate(trackingState?.lastRecordedAt)}
                  <span className="ml-2 text-xs text-slate-500">
                    ({formatRelativeAge(trackingState?.lastRecordedAt?.toISOString() ?? null)})
                  </span>
                </dd>
              </div>
              <InfoItem 
                label="GPS Source" 
                value={
                  trackingState?.activeSourceType 
                    ? `${trackingState.activeSourceType}${activeDeviceRow ? ` (${activeDeviceRow.deviceIdentifier})` : ""}`
                    : "None"
                } 
              />
              <InfoItem label="Speed" value={formatSpeedDisplay(lastSpeed)} />
              <InfoItem label="Heading" value={formatHeadingDisplay(lastHeading)} />
              <InfoItem label="Movement Status" value={trackingState?.movementStatus ?? "UNKNOWN"} />
            </dl>
          )}
        </section>
      )}

      {/* Driver and Trip Information */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-100">
            <svg className="h-5 w-5 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-slate-900">Driver & Trip Information</h2>
        </div>

        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">Current Driver</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900">
              {currentDriver 
                ? `${currentDriver.firstName} ${currentDriver.lastName}` 
                : "No driver assigned"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">Active Trip</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900">
              {activeTrip ? (
                <Link
                  href={`/transport/trips/${activeTrip.id}`}
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                >
                  View Trip
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              ) : (
                "No active trip"
              )}
            </dd>
          </div>
          <InfoItem label="Scheduled Trips" value={scheduledTrips.length.toString()} />
        </dl>
      </section>
    </div>
  );
}
