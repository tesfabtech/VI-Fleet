"use client";

import { useMemo, useState } from "react";
import type { VehicleMovementStatus, VehicleTrackingStatus } from "@prisma/client";
import type { LiveVehicleDTO } from "@/lib/gps/types";
import { formatCoordinatePair, formatSpeedDisplay, formatRelativeAge } from "@/lib/gps/live-map-helpers";
import "./tracking-vehicle-cards.css";

interface TrackingVehicleCardsProps {
  vehicles: LiveVehicleDTO[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
}

const CARDS_PER_PAGE = 6;

export function TrackingVehicleCards({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
}: TrackingVehicleCardsProps) {
  const [currentPage, setCurrentPage] = useState(0);

  const totalPages = Math.ceil(vehicles.length / CARDS_PER_PAGE);
  const paginatedVehicles = useMemo(() => {
    const start = currentPage * CARDS_PER_PAGE;
    return vehicles.slice(start, start + CARDS_PER_PAGE);
  }, [vehicles, currentPage]);

  // Ensure current page is valid when vehicles array changes
  if (currentPage >= totalPages && totalPages > 0) {
    setCurrentPage(0);
  }

  const getStatusBadgeClass = (status: VehicleTrackingStatus): string => {
    switch (status) {
      case "LIVE":
        return "vehicle-card-status-live";
      case "STALE":
        return "vehicle-card-status-stale";
      case "DISCONNECTED":
        return "vehicle-card-status-disconnected";
      case "UNTRACKED":
        return "vehicle-card-status-untracked";
      default:
        return "vehicle-card-status-untracked";
    }
  };

  const getMovementBadgeClass = (status: VehicleMovementStatus): string => {
    switch (status) {
      case "MOVING":
        return "vehicle-card-movement-moving";
      case "STATIONARY":
        return "vehicle-card-movement-stationary";
      case "UNKNOWN":
        return "vehicle-card-movement-unknown";
      default:
        return "vehicle-card-movement-unknown";
    }
  };

  if (vehicles.length === 0) {
    return (
      <div 
        className="tracking-vehicle-cards-container"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          height: '100%',
          background: '#0A1426',
          borderRadius: '12px',
          padding: '16px'
        }}
      >
        <div 
          className="tracking-vehicle-cards-empty"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            padding: '32px',
            color: '#94A6C6',
            fontSize: '14px',
            textAlign: 'center',
            background: '#111F38',
            border: '1px dashed #2B4261',
            borderRadius: '12px'
          }}
        >
          <p>No vehicles match the active filters.</p>
        </div>
      </div>
    );
  }

  return (
    <div 
      className="tracking-vehicle-cards-container"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        height: '100%',
        background: '#0A1426',
        borderRadius: '12px',
        padding: '16px'
      }}
    >
      {/* Navigation tabs */}
      {totalPages > 1 && (
        <div 
          className="tracking-vehicle-cards-nav"
          style={{
            display: 'flex',
            gap: '8px',
            padding: '8px',
            background: '#111F38',
            borderRadius: '10px',
            border: '1px solid #2B4261'
          }}
        >
          {Array.from({ length: totalPages }, (_, i) => {
            const start = i * CARDS_PER_PAGE + 1;
            const end = Math.min((i + 1) * CARDS_PER_PAGE, vehicles.length);
            return (
              <button
                key={i}
                type="button"
                onClick={() => setCurrentPage(i)}
                style={{
                  flex: 1,
                  padding: '10px 16px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: currentPage === i ? '#FFFFFF' : '#94A6C6',
                  background: currentPage === i ? '#4C97FF' : 'transparent',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  whiteSpace: 'nowrap',
                  boxShadow: currentPage === i ? '0 2px 8px rgba(76, 151, 255, 0.3)' : 'none'
                }}
                className={`tracking-vehicle-cards-nav-btn ${
                  currentPage === i ? "tracking-vehicle-cards-nav-btn-active" : ""
                }`}
              >
                Vehicles {start}–{end}
              </button>
            );
          })}
        </div>
      )}

      {/* Vehicle cards grid */}
      <div 
        className="tracking-vehicle-cards-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: '14px',
          flex: 1,
          overflowY: 'auto',
          padding: '4px'
        }}
      >
        {paginatedVehicles.map((vehicle) => {
          const isSelected = selectedVehicleId === vehicle.vehicleId;
          return (
            <button
              key={vehicle.vehicleId}
              type="button"
              onClick={() => onSelectVehicle(vehicle.vehicleId)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                padding: '14px',
                background: isSelected ? '#1D3250' : '#172844',
                border: isSelected ? '1px solid #4C97FF' : '1px solid #2B4261',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                textAlign: 'left',
                minHeight: '200px',
                boxShadow: isSelected ? '0 0 0 2px rgba(76, 151, 255, 0.3)' : 'none'
              }}
              className={`tracking-vehicle-card ${
                isSelected ? "tracking-vehicle-card-selected" : ""
              }`}
            >
              {/* Card header with vehicle name and badges */}
              <div 
                className="tracking-vehicle-card-header"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '8px',
                  paddingBottom: '10px',
                  borderBottom: '1px solid #2B4261'
                }}
              >
                <h3 
                  className="tracking-vehicle-card-title"
                  style={{
                    fontSize: '15px',
                    fontWeight: 700,
                    color: '#E8EEFB',
                    lineHeight: 1.3,
                    margin: 0
                  }}
                >
                  {vehicle.registrationNumber}
                </h3>
                <div 
                  className="tracking-vehicle-card-badges"
                  style={{
                    display: 'flex',
                    gap: '6px',
                    flexWrap: 'wrap'
                  }}
                >
                  <span 
                    className={`tracking-vehicle-card-badge ${getStatusBadgeClass(vehicle.trackingStatus)}`}
                    style={{
                      padding: '4px 10px',
                      fontSize: '10px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.3px',
                      borderRadius: '6px',
                      whiteSpace: 'nowrap',
                      background: vehicle.trackingStatus === 'LIVE' ? 'rgba(16, 185, 129, 0.15)' : 
                                 vehicle.trackingStatus === 'STALE' ? 'rgba(251, 191, 36, 0.15)' :
                                 vehicle.trackingStatus === 'DISCONNECTED' ? 'rgba(239, 68, 68, 0.15)' :
                                 'rgba(148, 166, 198, 0.15)',
                      color: vehicle.trackingStatus === 'LIVE' ? '#34D399' : 
                            vehicle.trackingStatus === 'STALE' ? '#FBBF24' :
                            vehicle.trackingStatus === 'DISCONNECTED' ? '#F87171' :
                            '#94A6C6'
                    }}
                  >
                    {vehicle.trackingStatus}
                  </span>
                </div>
              </div>

              {/* Vehicle subtitle */}
              <p 
                className="tracking-vehicle-card-subtitle"
                style={{
                  fontSize: '12px',
                  color: '#94A6C6',
                  lineHeight: 1.4,
                  margin: 0
                }}
              >
                {[
                  vehicle.year,
                  vehicle.make,
                  vehicle.model,
                  vehicle.vehicleType,
                ]
                  .filter(Boolean)
                  .join(" ") || "Vehicle"}
              </p>

              {/* Movement status */}
              <div 
                className="tracking-vehicle-card-info-row"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  lineHeight: 1.5
                }}
              >
                <span 
                  className="tracking-vehicle-card-info-label"
                  style={{
                    color: '#94A6C6',
                    fontWeight: 500
                  }}
                >
                  Movement:
                </span>
                <span 
                  className={`tracking-vehicle-card-movement-badge ${getMovementBadgeClass(vehicle.movementStatus)}`}
                  style={{
                    padding: '3px 8px',
                    fontSize: '11px',
                    fontWeight: 700,
                    borderRadius: '5px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.2px',
                    background: vehicle.movementStatus === 'MOVING' ? 'rgba(16, 185, 129, 0.15)' :
                               vehicle.movementStatus === 'STATIONARY' ? 'rgba(96, 165, 250, 0.15)' :
                               'rgba(148, 166, 198, 0.15)',
                    color: vehicle.movementStatus === 'MOVING' ? '#34D399' :
                          vehicle.movementStatus === 'STATIONARY' ? '#60A5FA' :
                          '#94A6C6'
                  }}
                >
                  {vehicle.movementStatus}
                </span>
              </div>

              {/* Location */}
              <div 
                className="tracking-vehicle-card-info-row"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  lineHeight: 1.5
                }}
              >
                <span 
                  className="tracking-vehicle-card-info-label"
                  style={{ color: '#94A6C6', fontWeight: 500 }}
                >
                  Location:
                </span>
                <span 
                  className="tracking-vehicle-card-info-value tracking-vehicle-card-info-mono"
                  style={{
                    color: '#E8EEFB',
                    fontWeight: 600,
                    textAlign: 'right',
                    fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
                    fontSize: '11px'
                  }}
                >
                  {formatCoordinatePair(vehicle.latitude, vehicle.longitude)}
                </span>
              </div>

              {/* Speed */}
              <div 
                className="tracking-vehicle-card-info-row"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  lineHeight: 1.5
                }}
              >
                <span 
                  className="tracking-vehicle-card-info-label"
                  style={{ color: '#94A6C6', fontWeight: 500 }}
                >
                  Speed:
                </span>
                <span 
                  className="tracking-vehicle-card-info-value"
                  style={{
                    color: '#E8EEFB',
                    fontWeight: 600,
                    textAlign: 'right'
                  }}
                >
                  {formatSpeedDisplay(vehicle.speedKmh)}
                </span>
              </div>

              {/* Last update */}
              <div 
                className="tracking-vehicle-card-info-row"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  lineHeight: 1.5
                }}
              >
                <span 
                  className="tracking-vehicle-card-info-label"
                  style={{ color: '#94A6C6', fontWeight: 500 }}
                >
                  Last Fix:
                </span>
                <span 
                  className="tracking-vehicle-card-info-value"
                  style={{
                    color: '#E8EEFB',
                    fontWeight: 600,
                    textAlign: 'right'
                  }}
                >
                  {formatRelativeAge(vehicle.lastRecordedAt)}
                </span>
              </div>

              {/* Active trip indicator */}
              {vehicle.activeTrip && (
                <div 
                  className="tracking-vehicle-card-trip-indicator"
                  style={{
                    marginTop: '4px',
                    padding: '8px 10px',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#60A5FA',
                    background: 'rgba(96, 165, 250, 0.1)',
                    border: '1px solid rgba(96, 165, 250, 0.2)',
                    borderRadius: '8px',
                    lineHeight: 1.4
                  }}
                >
                  On Trip: {vehicle.activeTrip.purpose}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
