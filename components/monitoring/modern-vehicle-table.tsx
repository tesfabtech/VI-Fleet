"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import type { VehicleMonitoringState } from "@/lib/monitoring";

interface ModernVehicleTableProps {
  vehicles: VehicleMonitoringState[];
}

type StateFilter = "ALL" | "ACTIVE" | "IDLE" | "OFFLINE" | "INACTIVE" | "UNKNOWN";
type GPSStatusFilter = "ALL" | "LIVE" | "DISCONNECTED" | "STALE" | "UNTRACKED";

const stateConfig = {
  ACTIVE: {
    label: "Active",
    bgColor: "bg-emerald-50",
    textColor: "text-emerald-700",
    borderColor: "border-emerald-200",
    dotColor: "bg-emerald-500",
  },
  IDLE: {
    label: "Idle",
    bgColor: "bg-amber-50",
    textColor: "text-amber-700",
    borderColor: "border-amber-200",
    dotColor: "bg-amber-500",
  },
  OFFLINE: {
    label: "Offline",
    bgColor: "bg-rose-50",
    textColor: "text-rose-700",
    borderColor: "border-rose-200",
    dotColor: "bg-rose-500",
  },
  INACTIVE: {
    label: "Inactive",
    bgColor: "bg-slate-50",
    textColor: "text-slate-600",
    borderColor: "border-slate-200",
    dotColor: "bg-slate-400",
  },
  UNKNOWN: {
    label: "Unknown",
    bgColor: "bg-gray-50",
    textColor: "text-gray-600",
    borderColor: "border-gray-200",
    dotColor: "bg-gray-400",
  },
};

const gpsStatusConfig = {
  LIVE: {
    label: "Online",
    bgColor: "bg-emerald-50",
    textColor: "text-emerald-700",
    borderColor: "border-emerald-200",
  },
  DISCONNECTED: {
    label: "Offline",
    bgColor: "bg-rose-50",
    textColor: "text-rose-700",
    borderColor: "border-rose-200",
  },
  STALE: {
    label: "Stale",
    bgColor: "bg-orange-50",
    textColor: "text-orange-700",
    borderColor: "border-orange-200",
  },
  UNTRACKED: {
    label: "Unavailable",
    bgColor: "bg-slate-50",
    textColor: "text-slate-600",
    borderColor: "border-slate-200",
  },
};

export function ModernVehicleTable({ vehicles }: ModernVehicleTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>("ALL");
  const [gpsFilter, setGpsFilter] = useState<GPSStatusFilter>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Filter and search logic
  const filteredVehicles = useMemo(() => {
    return vehicles.filter((vehicle) => {
      // State filter
      if (stateFilter !== "ALL" && vehicle.state !== stateFilter) return false;

      // GPS status filter
      if (gpsFilter !== "ALL" && vehicle.trackingStatus !== gpsFilter) return false;

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = vehicle.vehicleName.toLowerCase().includes(query);
        const matchesReg = vehicle.licensePlate?.toLowerCase().includes(query);
        return matchesName || matchesReg;
      }

      return true;
    });
  }, [vehicles, stateFilter, gpsFilter, searchQuery]);

  // Pagination
  const totalPages = Math.ceil(filteredVehicles.length / itemsPerPage);
  const paginatedVehicles = filteredVehicles.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // State counts
  const stateCounts = {
    ALL: vehicles.length,
    ACTIVE: vehicles.filter((v) => v.state === "ACTIVE").length,
    IDLE: vehicles.filter((v) => v.state === "IDLE").length,
    OFFLINE: vehicles.filter((v) => v.state === "OFFLINE").length,
    INACTIVE: vehicles.filter((v) => v.state === "INACTIVE").length,
    UNKNOWN: vehicles.filter((v) => v.state === "UNKNOWN").length,
  };

  const formatLastUpdate = (lastUpdate: Date | null) => {
    if (!lastUpdate) return "Never";
    
    const now = new Date();
    const diff = Math.floor((now.getTime() - new Date(lastUpdate).getTime()) / 1000);
    
    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Table Header */}
      <div className="border-b border-slate-200 p-6">
        <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Vehicle Operational Status</h2>
            <p className="mt-1 text-sm text-slate-600">
              Real-time monitoring of all fleet vehicles
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2">
            <svg className="h-4 w-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
            </svg>
            <span className="text-sm font-semibold text-slate-700">
              {filteredVehicles.length} of {vehicles.length} vehicles
            </span>
          </div>
        </div>

        {/* Filters */}
        <div className="space-y-4">
          {/* Search */}
          <div className="relative">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <circle cx="11" cy="11" r="8" />
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by vehicle name or registration number..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-500 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          {/* State Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Status:</span>
            {(["ALL", "ACTIVE", "IDLE", "OFFLINE", "INACTIVE", "UNKNOWN"] as StateFilter[]).map((state) => (
              <button
                key={state}
                onClick={() => {
                  setStateFilter(state);
                  setCurrentPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  stateFilter === state
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {state} ({stateCounts[state]})
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table Content */}
      <div className="overflow-x-auto">
        {paginatedVehicles.length === 0 ? (
          <div className="p-12 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
              <svg className="h-8 w-8 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-slate-700">No vehicles found</p>
            <p className="mt-1 text-xs text-slate-500">Try adjusting your filters or search query</p>
            {(stateFilter !== "ALL" || gpsFilter !== "ALL" || searchQuery) && (
              <button
                onClick={() => {
                  setStateFilter("ALL");
                  setGpsFilter("ALL");
                  setSearchQuery("");
                  setCurrentPage(1);
                }}
                className="mt-4 text-xs font-semibold text-blue-600 hover:underline"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-6 py-4">Vehicle</th>
                <th className="px-6 py-4">Assigned Driver</th>
                <th className="px-6 py-4">Vehicle Status</th>
                <th className="px-6 py-4">GPS Status</th>
                <th className="px-6 py-4">Current Trip</th>
                <th className="px-6 py-4">Last Updated</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedVehicles.map((vehicle) => {
                const stateStyle = stateConfig[vehicle.state];
                const gpsStyle = gpsStatusConfig[vehicle.trackingStatus];

                return (
                  <tr
                    key={vehicle.vehicleId}
                    className="transition hover:bg-slate-50"
                  >
                    {/* Vehicle */}
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
                          <svg className="h-5 w-5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
                          </svg>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">{vehicle.vehicleName}</p>
                          <p className="text-xs text-slate-500">{vehicle.licensePlate || "No registration"}</p>
                        </div>
                      </div>
                    </td>

                    {/* Assigned Driver */}
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-sm text-slate-700">
                        <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                        <span>Unassigned</span>
                      </div>
                    </td>

                    {/* Vehicle Status */}
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${stateStyle.borderColor} ${stateStyle.bgColor} ${stateStyle.textColor}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${stateStyle.dotColor}`} />
                        {stateStyle.label}
                      </span>
                    </td>

                    {/* GPS Status */}
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${gpsStyle.borderColor} ${gpsStyle.bgColor} ${gpsStyle.textColor}`}
                      >
                        {gpsStyle.label}
                      </span>
                    </td>

                    {/* Current Trip */}
                    <td className="px-6 py-4">
                      {vehicle.activeTripId ? (
                        <Link
                          href={`/transport/trips/${vehicle.activeTripId}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                        >
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                          Active Trip
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-500">No Active Trip</span>
                      )}
                    </td>

                    {/* Last Updated */}
                    <td className="px-6 py-4">
                      <p className="text-xs text-slate-600">
                        {formatLastUpdate(vehicle.lastUpdate)}
                      </p>
                    </td>

                    {/* Action */}
                    <td className="px-6 py-4 text-right">
                      <Link
                        href={`/transport/vehicles/${vehicle.vehicleId}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-500 hover:text-blue-600"
                      >
                        View Details
                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4">
          <p className="text-xs text-slate-600">
            Showing {(currentPage - 1) * itemsPerPage + 1} to{" "}
            {Math.min(currentPage * itemsPerPage, filteredVehicles.length)} of{" "}
            {filteredVehicles.length} results
          </p>

          <div className="flex gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Previous
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(
                (page) =>
                  page === 1 ||
                  page === totalPages ||
                  Math.abs(page - currentPage) <= 1
              )
              .map((page, idx, arr) => (
                <React.Fragment key={page}>
                  {idx > 0 && arr[idx - 1] !== page - 1 && (
                    <span className="px-2 py-1.5 text-xs text-slate-400">
                      ...
                    </span>
                  )}
                  <button
                    onClick={() => setCurrentPage(page)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      currentPage === page
                        ? "bg-blue-600 text-white"
                        : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {page}
                  </button>
                </React.Fragment>
              ))}

            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
