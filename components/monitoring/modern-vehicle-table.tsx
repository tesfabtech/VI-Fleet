"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import type { VehicleMonitoringState } from "@/lib/monitoring";
import "./modern-vehicle-table-redesign.css";

interface ModernVehicleTableProps {
  vehicles: VehicleMonitoringState[];
}

type StateFilter = "ALL" | "ACTIVE" | "IDLE" | "OFFLINE" | "INACTIVE" | "UNKNOWN";

const stateConfig = {
  ACTIVE: { label: "Active", color: "#36C995" },
  IDLE: { label: "Idle", color: "#EFAE48" },
  OFFLINE: { label: "Offline", color: "#94A6C6" },
  INACTIVE: { label: "Inactive", color: "#FF9B93" },
  UNKNOWN: { label: "Unknown", color: "#94A6C6" },
};

export function ModernVehicleTable({ vehicles }: ModernVehicleTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Filter and search logic
  const filteredVehicles = useMemo(() => {
    return vehicles.filter((vehicle) => {
      if (stateFilter !== "ALL" && vehicle.state !== stateFilter) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = vehicle.vehicleName.toLowerCase().includes(query);
        const matchesReg = vehicle.licensePlate?.toLowerCase().includes(query);
        return matchesName || matchesReg;
      }

      return true;
    });
  }, [vehicles, stateFilter, searchQuery]);

  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, stateFilter]);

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
    <div className="monitoring-section-wrapper">
      {/* Section Title and Description */}
      <div className="monitoring-section-header">
        <h2 className="monitoring-section-title">Vehicle Operational Status</h2>
        <p className="monitoring-section-description">
          Real-time monitoring of vehicle availability, operational status, and fleet assignments
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="monitoring-filter-container">
        <div className="monitoring-filter-search-row">
          <div className="monitoring-search-wrapper">
            <svg className="monitoring-search-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <circle cx="11" cy="11" r="8" />
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by vehicle name or registration..."
              className="monitoring-search-input"
            />
          </div>
        </div>

        <div className="monitoring-status-filters">
          {(["ALL", "ACTIVE", "IDLE", "OFFLINE", "INACTIVE", "UNKNOWN"] as StateFilter[]).map((state) => (
            <button
              key={state}
              onClick={() => setStateFilter(state)}
              className={`monitoring-status-filter-btn ${stateFilter === state ? 'active' : ''}`}
            >
              {state === "ALL" ? "All" : stateConfig[state as keyof typeof stateConfig].label}
              <span className="monitoring-filter-count">({stateCounts[state]})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Table Container */}
      <div className="monitoring-table-container">
        {paginatedVehicles.length === 0 ? (
          <div className="monitoring-empty-state-wrapper">
            <div className="monitoring-empty-icon-circle">
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
              </svg>
            </div>
            <p className="monitoring-empty-title-text">No vehicles found</p>
            <p className="monitoring-empty-subtitle-text">
              Try adjusting your filters or search query
            </p>
            {(stateFilter !== "ALL" || searchQuery) && (
              <button
                onClick={() => {
                  setStateFilter("ALL");
                  setSearchQuery("");
                }}
                className="monitoring-empty-clear-btn"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="monitoring-table-scroll">
              <table className="monitoring-fleet-table">
                <thead>
                  <tr>
                    <th>Vehicle</th>
                    <th>Assigned Driver</th>
                    <th>Status</th>
                    <th>Current Trip</th>
                    <th>Last Updated</th>
                    <th className="monitoring-table-action-col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedVehicles.map((vehicle) => {
                    const stateStyle = stateConfig[vehicle.state];

                    return (
                      <tr key={vehicle.vehicleId}>
                        <td>
                          <div className="monitoring-vehicle-cell">
                            <p className="monitoring-vehicle-name">{vehicle.vehicleName}</p>
                            <p className="monitoring-vehicle-plate">
                              {vehicle.licensePlate || "No registration"}
                            </p>
                          </div>
                        </td>

                        <td>
                          <span className="monitoring-driver-text">Unassigned</span>
                        </td>

                        <td>
                          <span
                            className="monitoring-status-badge-new"
                            style={{
                              backgroundColor: `${stateStyle.color}22`,
                              color: stateStyle.color,
                            }}
                          >
                            <span
                              className="monitoring-status-dot-new"
                              style={{ backgroundColor: stateStyle.color }}
                            />
                            {stateStyle.label}
                          </span>
                        </td>

                        <td>
                          {vehicle.activeTripId ? (
                            <Link href={`/transport/trips/${vehicle.activeTripId}`} className="monitoring-trip-link-new">
                              Active Trip
                            </Link>
                          ) : (
                            <span className="monitoring-no-trip-text">No Active Trip</span>
                          )}
                        </td>

                        <td>
                          <span className="monitoring-timestamp-text">
                            {formatLastUpdate(vehicle.lastUpdate)}
                          </span>
                        </td>

                        <td className="monitoring-table-action-col">
                          <Link href={`/transport/vehicles/${vehicle.vehicleId}`} className="monitoring-view-btn">
                            View Details
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="monitoring-pagination-wrapper">
                <p className="monitoring-pagination-info-text">
                  {(currentPage - 1) * itemsPerPage + 1}–
                  {Math.min(currentPage * itemsPerPage, filteredVehicles.length)} of{" "}
                  {filteredVehicles.length} vehicles
                </p>

                <div className="monitoring-pagination-controls">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="monitoring-pagination-btn"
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
                          <span className="monitoring-pagination-ellipsis-text">...</span>
                        )}
                        <button
                          onClick={() => setCurrentPage(page)}
                          className={`monitoring-pagination-btn ${currentPage === page ? 'active' : ''}`}
                        >
                          {page}
                        </button>
                      </React.Fragment>
                    ))}

                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="monitoring-pagination-btn"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
