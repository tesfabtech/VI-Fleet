import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { getVehicleDetail } from "../../actions";
import "../../../transport-detail-pages.css";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PageProps = {
  params: Promise<{ vehicleId: string }>;
};

const stateColors = {
  ACTIVE: "bg-emerald-50 text-emerald-800 border-emerald-200",
  IDLE: "bg-amber-50 text-amber-800 border-amber-200",
  OFFLINE: "bg-rose-50 text-rose-800 border-rose-200",
  INACTIVE: "bg-slate-100 text-slate-600 border-slate-200",
  UNKNOWN: "bg-slate-100 text-slate-500 border-slate-300",
};

const confidenceColors = {
  HIGH: "text-emerald-700",
  MEDIUM: "text-amber-700",
  LOW: "text-rose-700",
};

const eventTypeLabels = {
  PROLONGED_IDLE: "Prolonged Idle",
  EXTENDED_INACTIVITY: "Extended Inactivity",
  UNUSUAL_STOP: "Unusual Stop",
  SPEED_THRESHOLD_VIOLATION: "Speed Violation",
  GPS_OFFLINE_ALERT: "GPS Offline",
};

const severityColors = {
  INFO: "border-blue-200 bg-blue-50 text-blue-800",
  LOW: "border-slate-300 bg-slate-100 text-slate-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-800",
  HIGH: "border-orange-200 bg-orange-50 text-orange-800",
  CRITICAL: "border-rose-200 bg-rose-50 text-rose-800",
};

export default async function VehicleMonitoringDetailPage({ params }: PageProps) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const authContext = await getAuthorizationContext();
  if (!authContext || !authContext.organizationId) notFound();

  if (!authContext.hasPermission("gps:view")) {
    notFound();
  }

  const { vehicleId } = await params;
  const result = await getVehicleDetail({ vehicleId });

  if (!result.success) {
    return (
      <main className="space-y-6">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5">
          <h2 className="font-semibold text-rose-900">Failed to load vehicle details</h2>
          <p className="mt-1 text-sm text-rose-700">{result.error}</p>
          <Link
            href="/transport/monitoring"
            className="mt-3 inline-block text-sm font-semibold text-blue-600 hover:underline"
          >
            ← Back to monitoring dashboard
          </Link>
        </div>
      </main>
    );
  }

  const { vehicle, currentState, recentEvents, statistics } = result.data;

  function formatDataAge(seconds: number | null): string {
    if (seconds === null) return "Unknown";
    
    if (seconds < 60) return `${seconds} seconds ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
    return `${Math.floor(seconds / 86400)} days ago`;
  }

  return (
    <main className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs font-semibold">
        <Link href="/transport/monitoring" className="text-blue-600 hover:underline">
          Monitoring Dashboard
        </Link>
        <span className="text-slate-400">→</span>
        <span className="text-slate-900">{vehicle.name}</span>
      </div>

      {/* Vehicle Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {vehicle.name}
              </h1>
              <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${stateColors[currentState.state]}`}>
                {currentState.state}
              </span>
            </div>
            
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              {vehicle.licensePlate && (
                <span className="font-medium">📋 {vehicle.licensePlate}</span>
              )}
              {vehicle.model && vehicle.year && (
                <span>🚗 {vehicle.model} ({vehicle.year})</span>
              )}
              {vehicle.departmentName && (
                <span>🏢 {vehicle.departmentName}</span>
              )}
            </div>

            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-600 uppercase">Current Status</p>
              <p className="mt-1 text-sm text-slate-900">{currentState.stateContext}</p>
              <div className="mt-2 flex items-center gap-3 text-xs">
                <span className={`font-semibold ${confidenceColors[currentState.confidence]}`}>
                  Confidence: {currentState.confidence}
                </span>
                {currentState.isMoving !== null && (
                  <span className={currentState.isMoving ? "font-semibold text-emerald-700" : "text-slate-600"}>
                    {currentState.isMoving ? "🚗 Moving" : "🅿️ Stationary"}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* GPS Data & Statistics Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* GPS Information */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">GPS Tracking Information</h2>
          <div className="mt-4 space-y-3">
            {/* Last Known Location */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Last Known Location</p>
              {currentState.lastKnownLocation ? (
                <div className="mt-1">
                  <p className="text-sm font-mono text-slate-900">
                    {currentState.lastKnownLocation.latitude.toFixed(6)}, {currentState.lastKnownLocation.longitude.toFixed(6)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Accuracy: ±{currentState.lastKnownLocation.accuracy}m •{" "}
                    {new Date(currentState.lastKnownLocation.timestamp).toLocaleString()}
                  </p>
                  {currentState.confidence === "LOW" && (
                    <div className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                      ⚠ Location data is stale. Do not treat as live position.
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-400">No GPS data available</p>
              )}
            </div>

            {/* Current Speed */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Current Speed</p>
              {currentState.currentSpeed !== null ? (
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {currentState.currentSpeed} <span className="text-base font-normal text-slate-600">km/h</span>
                </p>
              ) : (
                <p className="mt-1 text-sm text-slate-400">Speed unavailable</p>
              )}
            </div>

            {/* Last Update Time */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">Last GPS Update</p>
              {currentState.lastUpdateTime ? (
                <div className="mt-1">
                  <p className="text-sm font-medium text-slate-900">
                    {formatDataAge(currentState.dataAge)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(currentState.lastUpdateTime).toLocaleString()}
                  </p>
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-400">Never received GPS data</p>
              )}
            </div>
          </div>
        </div>

        {/* Event Statistics */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">Event Statistics</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold text-slate-600 uppercase">Active Events</p>
              <p className="mt-2 text-3xl font-bold text-amber-700">{statistics.activeEventsCount}</p>
              <p className="mt-1 text-xs text-slate-600">Requiring attention</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-600 uppercase">Last 30 Days</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">{statistics.totalEventsLast30Days}</p>
              <p className="mt-1 text-xs text-slate-600">Total events detected</p>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Events */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Recent Events</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Last 20 events detected for this vehicle
            </p>
          </div>
          <Link
            href={`/transport/monitoring/events?vehicleId=${vehicleId}`}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            View all events →
          </Link>
        </div>

        {recentEvents.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">No events detected</p>
            <p className="mt-1 text-xs text-slate-500">This vehicle has a clean monitoring record</p>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {recentEvents.map(event => (
              <div
                key={event.id}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        severityColors[event.severity as keyof typeof severityColors] || severityColors.LOW
                      }`}>
                        {event.severity}
                      </span>
                      <span className="text-xs font-semibold text-slate-900">
                        {eventTypeLabels[event.eventType as keyof typeof eventTypeLabels]}
                      </span>
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        event.status === "ACTIVE"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : event.status === "RESOLVED"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}>
                        {event.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Detected: {new Date(event.detectedAt).toLocaleString()}
                      {event.resolvedAt && ` • Resolved: ${new Date(event.resolvedAt).toLocaleString()}`}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Warning for Stale Data */}
      {currentState.confidence === "LOW" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex gap-3">
            <span className="text-2xl">⚠️</span>
            <div>
              <h3 className="font-semibold text-amber-900">Data Quality Warning</h3>
              <p className="mt-1 text-sm text-amber-800">
                The GPS data for this vehicle is stale or missing. The displayed location, speed, and state information
                may not reflect the current reality. Do not use this information for real-time tracking or dispatch decisions.
              </p>
              <p className="mt-2 text-xs text-amber-700">
                Last update: {currentState.lastUpdateTime ? new Date(currentState.lastUpdateTime).toLocaleString() : "Never"}
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
