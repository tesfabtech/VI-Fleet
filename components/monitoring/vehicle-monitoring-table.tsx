"use client";

import { useState } from "react";
import Link from "next/link";
import type { VehicleMonitoringState } from "@/lib/monitoring";

interface VehicleMonitoringTableProps {
  vehicles: VehicleMonitoringState[];
}

type StateFilter = "ALL" | "ACTIVE" | "IDLE" | "OFFLINE" | "INACTIVE" | "UNKNOWN";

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
  LOW: "text-slate-500",
};

export function VehicleMonitoringTable({ vehicles }: VehicleMonitoringTableProps) {
  const [stateFilter, setStateFilter] = useState<StateFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Apply filters
  const filteredVehicles = vehicles.filter(vehicle => {
    // State filter
    if (stateFilter !== "ALL" && vehicle.state !== stateFilter) {
      return false;
    }

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const matchesName = vehicle.vehicleName.toLowerCase().includes(query);
      const matchesPlate = vehicle.licensePlate?.toLowerCase().includes(query);
      const matchesDept = vehicle.departmentName?.toLowerCase().includes(query);
      
      if (!matchesName && !matchesPlate && !matchesDept) {
        return false;
      }
    }

    return true;
  });

  // Calculate state counts for filter pills
  const stateCounts = {
    ALL: vehicles.length,
    ACTIVE: vehicles.filter(v => v.state === "ACTIVE").length,
    IDLE: vehicles.filter(v => v.state === "IDLE").length,
    OFFLINE: vehicles.filter(v => v.state === "OFFLINE").length,
    INACTIVE: vehicles.filter(v => v.state === "INACTIVE").length,
    UNKNOWN: vehicles.filter(v => v.state === "UNKNOWN").length,
  };

  function formatDataAge(seconds: number | null): string {
    if (seconds === null) return "Unknown";
    
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* State Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "ACTIVE", "IDLE", "OFFLINE", "INACTIVE", "UNKNOWN"] as StateFilter[]).map(state => (
            <button
              key={state}
              onClick={() => setStateFilter(state)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                stateFilter === state
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {state} ({stateCounts[state]})
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="flex gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search vehicle, plate, department..."
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 sm:w-56"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="grid gap-3 md:hidden">
        {filteredVehicles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">No vehicles match the current filters</p>
            <button
              onClick={() => {
                setStateFilter("ALL");
                setSearchQuery("");
              }}
              className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          filteredVehicles.map(vehicle => (
            <Link
              key={vehicle.vehicleId}
              href={`/admin/monitoring/vehicles/${vehicle.vehicleId}`}
              className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-blue-300"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-semibold text-slate-900">{vehicle.vehicleName}</h3>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${stateColors[vehicle.state]}`}>
                      {vehicle.state}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {vehicle.licensePlate ?? "No plate"}
                    {vehicle.departmentName && ` • ${vehicle.departmentName}`}
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-slate-500">Speed</p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {vehicle.currentSpeed !== null ? `${vehicle.currentSpeed} km/h` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Last Update</p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {formatDataAge(vehicle.dataAge)}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-slate-500">Status</p>
                  <p className="mt-0.5 text-[11px] text-slate-700">
                    {vehicle.stateContext}
                  </p>
                </div>
              </div>

              {vehicle.confidence === "LOW" && (
                <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                  ⚠ Stale or missing GPS data
                </div>
              )}
            </Link>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
        {filteredVehicles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">No vehicles match the current filters</p>
            <button
              onClick={() => {
                setStateFilter("ALL");
                setSearchQuery("");
              }}
              className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
            >
              Clear all filters
            </button>
          </div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead>
              <tr className="text-xs font-semibold text-slate-500 uppercase">
                <th className="py-3 pr-4">Vehicle</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Speed</th>
                <th className="px-4 py-3">Last Update</th>
                <th className="px-4 py-3">Data Quality</th>
                <th className="py-3 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVehicles.map(vehicle => (
                <tr key={vehicle.vehicleId} className="hover:bg-slate-50">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{vehicle.vehicleName}</p>
                        <p className="text-xs text-slate-500">{vehicle.licensePlate ?? "No plate"}</p>
                      </div>
                      {vehicle.isMoving && (
                        <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          MOVING
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {vehicle.departmentName ?? <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${stateColors[vehicle.state]}`}>
                      {vehicle.state}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {vehicle.currentSpeed !== null ? (
                      `${vehicle.currentSpeed} km/h`
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {vehicle.lastUpdateTime ? (
                      <div>
                        <div>{formatDataAge(vehicle.dataAge)}</div>
                        <div className="text-[11px] text-slate-400">
                          {new Date(vehicle.lastUpdateTime).toLocaleTimeString()}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">Never</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold ${confidenceColors[vehicle.confidence]}`}>
                      {vehicle.confidence}
                    </span>
                    {vehicle.confidence === "LOW" && (
                      <div className="mt-0.5 text-[10px] text-slate-500">Stale/missing data</div>
                    )}
                  </td>
                  <td className="py-3 pl-4 text-right">
                    <Link
                      href={`/admin/monitoring/vehicles/${vehicle.vehicleId}`}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Details →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Results count */}
      {filteredVehicles.length > 0 && filteredVehicles.length < vehicles.length && (
        <p className="text-center text-xs text-slate-500">
          Showing {filteredVehicles.length} of {vehicles.length} vehicles
        </p>
      )}
    </div>
  );
}
