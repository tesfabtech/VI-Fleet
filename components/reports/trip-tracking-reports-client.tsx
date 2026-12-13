"use client";

import { useMemo, useState } from "react";

export interface TripTrackingReportItem {
  id: string;
  tripId: string;
  pointCount: number;
  firstRecordedAt: string | null;
  lastRecordedAt: string | null;
  startLatitude: number | null;
  startLongitude: number | null;
  endLatitude: number | null;
  endLongitude: number | null;
  gpsDistanceKm: number | null;
  maxSpeedKmh: number | null;
  avgSpeedKmh: number | null;
  movingDurationSeconds: number;
  stationaryDurationSeconds: number;
  routeGeometry: unknown;
  sourceTypesUsed: string[];
  finalizedAt: string | null;
  expiresAt: string | null;
  trip: {
    id: string;
    status: string;
    scheduledStart: string;
    scheduledEnd: string;
    actualStart: string | null;
    actualEnd: string | null;
    odometerDistanceKm: number | null;
    vehicle: {
      id: string;
      registrationNumber: string;
      make: string | null;
      model: string | null;
    };
    driver: {
      id: string;
      firstName: string;
      lastName: string;
    };
    purpose: string;
    origin: string;
    destination: string;
    departmentName: string;
  };
}

interface TripTrackingReportsClientProps {
  organizationName: string;
  initialData: {
    total: number;
    stats: {
      totalSummaries: number;
      totalGpsDistanceKm: number;
      totalPointsRecorded: number;
      totalMovingMinutes: number;
    };
    summaries: TripTrackingReportItem[];
  };
}

function extractCoordinates(geometry: unknown): Array<[number, number]> {
  if (!geometry || typeof geometry !== "object" || Array.isArray(geometry)) {
    return [];
  }
  const g = geometry as { type?: string; coordinates?: unknown };
  if (g.type !== "LineString" || !Array.isArray(g.coordinates)) {
    return [];
  }
  const pts: Array<[number, number]> = [];
  for (const item of g.coordinates) {
    if (
      Array.isArray(item) &&
      item.length >= 2 &&
      typeof item[0] === "number" &&
      Number.isFinite(item[0]) &&
      typeof item[1] === "number" &&
      Number.isFinite(item[1])
    ) {
      pts.push([item[0], item[1]]);
    }
  }
  return pts;
}

function RouteGeometryPreview({ geometry }: { geometry: unknown }) {
  const coords = useMemo(() => extractCoordinates(geometry), [geometry]);

  if (coords.length < 2) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
        Insufficient GPS coordinates stored to plot route line.
      </div>
    );
  }

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of coords) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const width = 460;
  const height = 220;
  const pad = 24;
  const lonSpan = Math.max(maxLon - minLon, 0.0005);
  const latSpan = Math.max(maxLat - minLat, 0.0005);

  const svgPoints = coords
    .map(([lon, lat]) => {
      const x = pad + ((lon - minLon) / lonSpan) * (width - pad * 2);
      const y = height - pad - ((lat - minLat) / latSpan) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const first = coords[0];
  const last = coords[coords.length - 1];
  const startX = pad + ((first[0] - minLon) / lonSpan) * (width - pad * 2);
  const startY = height - pad - ((first[1] - minLat) / latSpan) * (height - pad * 2);
  const endX = pad + ((last[0] - minLon) / lonSpan) * (width - pad * 2);
  const endY = height - pad - ((last[1] - minLat) / latSpan) * (height - pad * 2);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-52 w-full rounded-lg bg-white"
        role="img"
        aria-label="Simplified GPS route trace"
      >
        <polyline
          fill="none"
          stroke="#2563eb"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={svgPoints}
        />
        <circle cx={startX} cy={startY} r="5" fill="#059669" />
        <circle cx={endX} cy={endY} r="5" fill="#dc2626" />
      </svg>
      <p className="mt-2 text-[11px] text-slate-500">
        Start (green): {first[1].toFixed(5)}, {first[0].toFixed(5)} → End (red):{" "}
        {last[1].toFixed(5)}, {last[0].toFixed(5)} ({coords.length} simplified vertices)
      </p>
    </div>
  );
}

export default function TripTrackingReportsClient({
  organizationName,
  initialData,
}: TripTrackingReportsClientProps) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TripTrackingReportItem | null>(
    initialData.summaries[0] ?? null,
  );
  const [loading, setLoading] = useState(false);

  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(
        `/api/v1/organization/reports/tracking?limit=25&search=${encodeURIComponent(search.trim())}`,
        { cache: "no-store" },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        setData({
          total: json.data.total,
          stats: json.data.stats,
          summaries: json.data.summaries,
        });
        setSelected(json.data.summaries?.[0] ?? null);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Historical Fleet Analytics (Read-Only)
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">
            Trip GPS Tracking Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Retained 70-day trip distance, speed, and simplified GPS route summaries for{" "}
            <span className="font-medium text-slate-800">{organizationName}</span>.
          </p>
        </div>

        <form onSubmit={runSearch} className="flex items-center gap-2 text-xs">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by plate, purpose, destination..."
            className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-900"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Search"}
          </button>
        </form>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Tracked Trips</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">
            {data.stats.totalSummaries}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total GPS Distance</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {data.stats.totalGpsDistanceKm.toFixed(1)} km
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">GPS Fixes Summarized</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">
            {data.stats.totalPointsRecorded}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active Moving Time</p>
          <p className="mt-1 text-2xl font-bold text-blue-700">
            {data.stats.totalMovingMinutes} min
          </p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-12">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white lg:col-span-7">
          {data.summaries.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No finalized trip GPS summaries recorded yet.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Vehicle / Trip</th>
                  <th className="px-4 py-3 font-semibold">Department</th>
                  <th className="px-4 py-3 font-semibold">GPS Dist</th>
                  <th className="px-4 py-3 font-semibold">Odometer</th>
                  <th className="px-4 py-3 font-semibold">Max Speed</th>
                  <th className="px-4 py-3 font-semibold">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.summaries.map((item) => {
                  const isSel = selected?.id === item.id;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelected(item)}
                      className={`cursor-pointer ${
                        isSel ? "bg-blue-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-950">
                          {item.trip.vehicle.registrationNumber} • {item.trip.status}
                        </p>
                        <p className="text-slate-600">
                          {item.trip.driver.firstName} {item.trip.driver.lastName} →{" "}
                          {item.trip.destination}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.trip.departmentName}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.gpsDistanceKm !== null
                          ? `${item.gpsDistanceKm.toFixed(2)} km`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.trip.odometerDistanceKm !== null
                          ? `${item.trip.odometerDistanceKm.toFixed(1)} km`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.maxSpeedKmh !== null
                          ? `${item.maxSpeedKmh.toFixed(1)} km/h`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.pointCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5">
          {selected ? (
            <div className="space-y-3 text-xs">
              <div>
                <h2 className="text-sm font-bold text-slate-950">
                  {selected.trip.vehicle.registrationNumber} — {selected.trip.purpose}
                </h2>
                <p className="mt-0.5 text-slate-600">
                  {selected.trip.origin} → {selected.trip.destination}
                </p>
              </div>

              <RouteGeometryPreview geometry={selected.routeGeometry} />

              <dl className="grid grid-cols-2 gap-2.5">
                <div>
                  <dt className="text-slate-500">Avg Speed</dt>
                  <dd className="font-semibold text-slate-900">
                    {selected.avgSpeedKmh !== null
                      ? `${selected.avgSpeedKmh.toFixed(1)} km/h`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Sources Used</dt>
                  <dd className="font-semibold text-slate-900">
                    {selected.sourceTypesUsed.length > 0
                      ? selected.sourceTypesUsed.join(", ")
                      : "None"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Moving / Stationary</dt>
                  <dd className="font-semibold text-slate-900">
                    {Math.round(selected.movingDurationSeconds / 60)}m /{" "}
                    {Math.round(selected.stationaryDurationSeconds / 60)}m
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Summary Retention Until</dt>
                  <dd className="font-semibold text-slate-900">
                    {selected.expiresAt
                      ? new Date(selected.expiresAt).toLocaleDateString()
                      : "70 days"}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Select a trip summary row to inspect route telemetry.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
