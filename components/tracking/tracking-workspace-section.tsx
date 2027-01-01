"use client";

import { useState, useMemo } from "react";
import type { LiveVehicleDTO } from "@/lib/gps/types";
import type { VehicleTrackingStatus, VehicleMovementStatus, GPSSourceType } from "@prisma/client";
import { formatRelativeAge, formatSpeedDisplay } from "@/lib/gps/live-map-helpers";
import "./tracking-workspace-section.css";

interface TrackingWorkspaceSectionProps {
  vehicles: LiveVehicleDTO[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  trackingStatusFilter: VehicleTrackingStatus | "ALL";
  onTrackingStatusChange: (value: VehicleTrackingStatus | "ALL") => void;
  movementFilter: VehicleMovementStatus | "ALL";
  onMovementChange: (value: VehicleMovementStatus | "ALL") => void;
  tripFilter: "ALL" | "ACTIVE" | "NONE";
  onTripFilterChange: (value: "ALL" | "ACTIVE" | "NONE") => void;
  sourceTypeFilter: GPSSourceType | "ALL";
  onSourceTypeChange: (value: GPSSourceType | "ALL") => void;
  listCollapsed: boolean;
  onToggleList: () => void;
  mapComponent: React.ReactNode;
}

const VEHICLES_PER_PAGE = 6;

export function TrackingWorkspaceSection({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
  searchQuery,
  onSearchChange,
  trackingStatusFilter,
  onTrackingStatusChange,
  movementFilter,
  onMovementChange,
  tripFilter,
  onTripFilterChange,
  sourceTypeFilter,
  onSourceTypeChange,
  listCollapsed,
  onToggleList,
  mapComponent,
}: TrackingWorkspaceSectionProps) {
  const [currentPage, setCurrentPage] = useState(1);

  // Count by tracking status
  const trackingCounts = useMemo(() => ({
    LIVE: vehicles.filter((v) => v.trackingStatus === "LIVE").length,
    STALE: vehicles.filter((v) => v.trackingStatus === "STALE").length,
    DISCONNECTED: vehicles.filter((v) => v.trackingStatus === "DISCONNECTED").length,
    UNTRACKED: vehicles.filter((v) => v.trackingStatus === "UNTRACKED").length,
  }), [vehicles]);

  // Count by movement
  const movementCounts = useMemo(() => ({
    MOVING: vehicles.filter((v) => v.movementStatus === "MOVING").length,
    STATIONARY: vehicles.filter((v) => v.movementStatus === "STATIONARY").length,
  }), [vehicles]);

  // Reset page when filters change
  useMemo(() => {
    setCurrentPage(1);
  }, [searchQuery, trackingStatusFilter, movementFilter, tripFilter, sourceTypeFilter]);

  // Pagination
  const totalPages = Math.ceil(vehicles.length / VEHICLES_PER_PAGE);
  const startItem = (currentPage - 1) * VEHICLES_PER_PAGE;
  const endItem = Math.min(currentPage * VEHICLES_PER_PAGE, vehicles.length);
  const paginatedVehicles = vehicles.slice(startItem, endItem);

  const handlePrevPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const getStatusBadgeClass = (status: VehicleTrackingStatus): string => {
    switch (status) {
      case "LIVE":
        return "tracking-workspace-status-live";
      case "STALE":
        return "tracking-workspace-status-stale";
      case "DISCONNECTED":
        return "tracking-workspace-status-disconnected";
      case "UNTRACKED":
        return "tracking-workspace-status-untracked";
      default:
        return "tracking-workspace-status-untracked";
    }
  };

  const hasActiveFilters = trackingStatusFilter !== "ALL" || movementFilter !== "ALL" || 
                          tripFilter !== "ALL" || sourceTypeFilter !== "ALL" || searchQuery;

  const clearAllFilters = () => {
    onTrackingStatusChange("ALL");
    onMovementChange("ALL");
    onTripFilterChange("ALL");
    onSourceTypeChange("ALL");
    onSearchChange("");
  };

  return (
    <div className="tracking-workspace-section">
      {/* Section Header */}
      <div className="tracking-workspace-header">
        <h2 className="tracking-workspace-title">Live Vehicle Tracking</h2>
        <p className="tracking-workspace-description">
          Real-time GPS monitoring with comprehensive vehicle status, movement tracking, and trip coordination across your entire fleet
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="tracking-workspace-filters">
        <div className="tracking-workspace-filter-row">
          <div className="tracking-workspace-search-wrapper">
            <svg
              className="tracking-workspace-search-icon"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <circle cx="11" cy="11" r="8" />
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search plate, make, model, driver..."
              className="tracking-workspace-search-input"
            />
          </div>
        </div>

        {/* Dynamic Filter Buttons */}
        <div className="tracking-workspace-filter-group">
          {/* Tracking Status Filters */}
          <button
            onClick={() => onTrackingStatusChange(trackingStatusFilter === "LIVE" ? "ALL" : "LIVE")}
            className={`tracking-workspace-filter-btn ${trackingStatusFilter === "LIVE" ? "active" : ""}`}
          >
            Live
            <span className="tracking-workspace-filter-count">({trackingCounts.LIVE})</span>
          </button>
          <button
            onClick={() => onTrackingStatusChange(trackingStatusFilter === "STALE" ? "ALL" : "STALE")}
            className={`tracking-workspace-filter-btn ${trackingStatusFilter === "STALE" ? "active" : ""}`}
          >
            Stale
            <span className="tracking-workspace-filter-count">({trackingCounts.STALE})</span>
          </button>
          <button
            onClick={() => onTrackingStatusChange(trackingStatusFilter === "DISCONNECTED" ? "ALL" : "DISCONNECTED")}
            className={`tracking-workspace-filter-btn ${trackingStatusFilter === "DISCONNECTED" ? "active" : ""}`}
          >
            Disconnected
            <span className="tracking-workspace-filter-count">({trackingCounts.DISCONNECTED})</span>
          </button>

          {/* Divider */}
          <div className="tracking-workspace-filter-divider" />

          {/* Movement Filters */}
          <button
            onClick={() => onMovementChange(movementFilter === "MOVING" ? "ALL" : "MOVING")}
            className={`tracking-workspace-filter-btn ${movementFilter === "MOVING" ? "active" : ""}`}
          >
            Moving
            <span className="tracking-workspace-filter-count">({movementCounts.MOVING})</span>
          </button>
          <button
            onClick={() => onMovementChange(movementFilter === "STATIONARY" ? "ALL" : "STATIONARY")}
            className={`tracking-workspace-filter-btn ${movementFilter === "STATIONARY" ? "active" : ""}`}
          >
            Stationary
            <span className="tracking-workspace-filter-count">({movementCounts.STATIONARY})</span>
          </button>

          {/* Divider */}
          <div className="tracking-workspace-filter-divider" />

          {/* Show/Hide Toggle */}
          <button
            type="button"
            onClick={onToggleList}
            className="tracking-workspace-toggle-btn"
          >
            {listCollapsed ? "Show Fleet List" : "Hide Fleet List"}
          </button>

          {/* Clear All Filters */}
          {hasActiveFilters && (
            <>
              <div className="tracking-workspace-filter-divider" />
              <button
                onClick={clearAllFilters}
                className="tracking-workspace-clear-btn"
              >
                Clear Filters
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content: Vehicle List + Map */}
      {!listCollapsed && (
        <div className="tracking-workspace-content">
          {/* Left: Vehicle List */}
          <div className="tracking-workspace-vehicle-panel">
            <div className="tracking-workspace-vehicle-header">
              <span className="tracking-workspace-vehicle-count">
                Showing {vehicles.length === 0 ? 0 : startItem + 1}–{endItem} of {vehicles.length} vehicles
              </span>
            </div>

            <div className="tracking-workspace-vehicle-list">
              {vehicles.length === 0 ? (
                <div className="tracking-workspace-empty-state">
                  <p>No vehicles match the active filters.</p>
                </div>
              ) : (
                paginatedVehicles.map((vehicle) => {
                  const isSelected = selectedVehicleId === vehicle.vehicleId;
                  const isActive = vehicle.trackingStatus === "LIVE";

                  return (
                    <button
                      key={vehicle.vehicleId}
                      type="button"
                      onClick={() => onSelectVehicle(vehicle.vehicleId)}
                      className={`tracking-workspace-vehicle-row ${
                        isSelected ? "tracking-workspace-vehicle-row-selected" : ""
                      } ${!isActive ? "tracking-workspace-vehicle-row-inactive" : ""}`}
                    >
                      <div className="tracking-workspace-vehicle-row-main">
                        <div className="tracking-workspace-vehicle-row-left">
                          <span className="tracking-workspace-vehicle-registration">
                            {vehicle.registrationNumber}
                          </span>
                          <span className="tracking-workspace-vehicle-model">
                            {[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Vehicle"}
                          </span>
                        </div>

                        <div className="tracking-workspace-vehicle-row-right">
                          <span className={`tracking-workspace-status-badge ${getStatusBadgeClass(vehicle.trackingStatus)}`}>
                            {vehicle.trackingStatus}
                          </span>
                          <span className="tracking-workspace-vehicle-speed">
                            {formatSpeedDisplay(vehicle.speedKmh)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Pagination */}
            {vehicles.length > VEHICLES_PER_PAGE && (
              <div className="tracking-workspace-pagination">
                <button
                  type="button"
                  onClick={handlePrevPage}
                  disabled={currentPage === 1}
                  className="tracking-workspace-pagination-btn"
                >
                  Previous
                </button>
                <span className="tracking-workspace-pagination-info">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={handleNextPage}
                  disabled={currentPage === totalPages}
                  className="tracking-workspace-pagination-btn"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* Right: Map */}
          <div className="tracking-workspace-map-container">
            {mapComponent}
          </div>
        </div>
      )}

      {/* Collapsed: Map Only */}
      {listCollapsed && (
        <div className="tracking-workspace-map-full">
          {mapComponent}
        </div>
      )}
    </div>
  );
}
