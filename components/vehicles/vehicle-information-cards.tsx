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
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">General Information</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Basic vehicle details and registration information</p>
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
          <div className="mt-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-4">
            <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Notes</dt>
            <dd className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{vehicle.notes}</dd>
          </div>
        )}
      </section>

      {/* Vehicle Specifications */}
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Vehicle Specifications</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Technical details and vehicle characteristics</p>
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
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Fuel & Maintenance</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Odometer readings and service schedule tracking</p>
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
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">GPS Tracking Information</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Real-time location and movement tracking for {vehicle.registrationNumber}</p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border ${trackingStyle.bg} ${trackingStyle.text} border-current/20 px-3 py-1.5 text-xs font-semibold`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${trackingStyle.dot}`} />
              {computedTracking.trackingStatus}
            </span>
          </div>

          {lastLat === null || lastLon === null ? (
            <div className="flex items-center gap-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/40 p-6">
              <svg className="h-6 w-6 text-slate-400 dark:text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm text-slate-600 dark:text-slate-400">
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
                <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Last Update Time</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatDate(trackingState?.lastRecordedAt)}
                  <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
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
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Driver & Trip Information</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Current assignments and trip scheduling status</p>
        </div>

        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Current Driver</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {currentDriver 
                ? `${currentDriver.firstName} ${currentDriver.lastName}` 
                : "No driver assigned"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Active Trip</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeTrip ? (
                <Link
                  href={`/transport/trips/${activeTrip.id}`}
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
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
