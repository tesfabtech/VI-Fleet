'use client';

import { useState } from 'react';
import Link from "next/link";
import type {
  VehicleAvailability,
  VehicleStatus,
  VehiclePowertrainType,
} from "@prisma/client";
import '@/app/transport/vehicles/vehicles-page.css';

export type EnhancedVehicleListItem = {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  year: number | null;
  vehicleType: string | null;
  powertrainType: VehiclePowertrainType | null;
  status: VehicleStatus;
  availability: VehicleAvailability;
  currentOdometer: string | null;
  seatingCapacity: number | null;
  currentDriver?: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
};

const statusBadgeClasses: Record<VehicleStatus, string> = {
  ACTIVE: 'vehicles-badge vehicles-badge-active',
  INACTIVE: 'vehicles-badge vehicles-badge-inactive',
  MAINTENANCE: 'vehicles-badge vehicles-badge-maintenance',
};

const availabilityBadgeClasses: Record<VehicleAvailability, string> = {
  AVAILABLE: 'vehicles-badge vehicles-badge-available',
  ASSIGNED: 'vehicles-badge vehicles-badge-assigned',
  UNAVAILABLE: 'vehicles-badge vehicles-badge-unavailable',
};

function formatVehicleName(vehicle: EnhancedVehicleListItem): string {
  const parts = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : "—";
}

function formatPowertrainType(type: VehiclePowertrainType | null): string {
  if (!type) return "—";
  const mapping: Record<VehiclePowertrainType, string> = {
    PETROL: "Petrol",
    DIESEL: "Diesel",
    HYBRID: "Hybrid",
    ELECTRIC: "Electric",
    PLUGIN_HYBRID: "Plug-in Hybrid",
    CNG: "CNG",
    LPG: "LPG",
    HYDROGEN: "Hydrogen",
    OTHER: "Other",
  };
  return mapping[type] || type;
}

export function EnhancedVehicleTable({
  vehicles,
  canCreate = true,
}: {
  vehicles: EnhancedVehicleListItem[];
  canCreate?: boolean;
}) {
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  
  const totalPages = Math.ceil(vehicles.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentVehicles = vehicles.slice(startIndex, endIndex);
  
  const handlePrevPage = () => {
    setCurrentPage(prev => Math.max(1, prev - 1));
  };
  
  const handleNextPage = () => {
    setCurrentPage(prev => Math.min(totalPages, prev + 1));
  };

  if (!vehicles.length) {
    return (
      <div className="vehicles-empty-state">
        <div className="vehicles-empty-icon">▣</div>
        <h3 className="vehicles-empty-title">No vehicles found</h3>
        <p className="vehicles-empty-description">
          Try adjusting your search or filters, or register a new vehicle.
        </p>
        {canCreate && (
          <Link href="/transport/vehicles/new" className="vehicles-empty-action">
            Register Vehicle
          </Link>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="vehicles-table-container">
        <div className="vehicles-table-scroll">
          <table className="vehicles-table">
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Category</th>
                <th>Type</th>
                <th className="text-center">Capacity</th>
                <th>Current Driver</th>
                <th className="text-right">Mileage</th>
                <th className="text-center">Status</th>
                <th className="text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {currentVehicles.map((vehicle) => (
                <tr key={vehicle.id}>
                  <td>
                    <div>
                      <div className="vehicles-table-vehicle-name">
                        {vehicle.registrationNumber}
                      </div>
                      <div className="vehicles-table-vehicle-details">
                        {formatVehicleName(vehicle)}
                      </div>
                    </div>
                  </td>
                  <td>{vehicle.vehicleType || "—"}</td>
                  <td>{formatPowertrainType(vehicle.powertrainType)}</td>
                  <td className="text-center">
                    {vehicle.seatingCapacity ? `${vehicle.seatingCapacity} seats` : "—"}
                  </td>
                  <td>
                    {vehicle.currentDriver ? (
                      `${vehicle.currentDriver.firstName} ${vehicle.currentDriver.lastName}`
                    ) : (
                      <span className="vehicles-table-unassigned">Unassigned</span>
                    )}
                  </td>
                  <td className="text-right">
                    {vehicle.currentOdometer ? `${vehicle.currentOdometer} km` : "—"}
                  </td>
                  <td className="text-center">
                    <div className="vehicles-table-badges">
                      <span className={statusBadgeClasses[vehicle.status]}>
                        {vehicle.status.toLowerCase()}
                      </span>
                      <span className={availabilityBadgeClasses[vehicle.availability]}>
                        {vehicle.availability.toLowerCase()}
                      </span>
                    </div>
                  </td>
                  <td className="text-center">
                    <Link
                      href={`/transport/vehicles/${vehicle.id}`}
                      className="vehicles-table-action-btn"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {vehicles.length > itemsPerPage && (
          <div className="vehicles-table-footer">
            <div className="vehicles-results-count">
              Showing {startIndex + 1}-{Math.min(endIndex, vehicles.length)} of {vehicles.length}
            </div>
            <div className="vehicles-table-nav">
              <button
                onClick={handlePrevPage}
                disabled={currentPage === 1}
                className="vehicles-table-nav-btn"
                aria-label="Previous page"
              >
                ←
              </button>
              <span className="vehicles-table-nav-page">
                {currentPage} / {totalPages}
              </span>
              <button
                onClick={handleNextPage}
                disabled={currentPage === totalPages}
                className="vehicles-table-nav-btn"
                aria-label="Next page"
              >
                →
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
