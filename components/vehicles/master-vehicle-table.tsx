"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type {
  VehicleAvailability,
  VehicleStatus,
  VehiclePowertrainType,
} from "@prisma/client";
import {
  MasterTableWrapper,
  SearchAndFilters,
  FilterButton,
  StatusBadge,
  ActionButton,
  EmptyState,
  Pagination,
  TableContainer,
} from "@/components/shared/master-table-wrapper";

export type MasterVehicleListItem = {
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

const statusColors: Record<VehicleStatus, string> = {
  ACTIVE: "#36C995",
  INACTIVE: "#94A6C6",
  MAINTENANCE: "#EFAE48",
};

const availabilityColors: Record<VehicleAvailability, string> = {
  AVAILABLE: "#36C995",
  ASSIGNED: "#4C97FF",
  UNAVAILABLE: "#FF9B93",
};

function formatVehicleName(vehicle: MasterVehicleListItem): string {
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

interface MasterVehicleTableProps {
  vehicles: MasterVehicleListItem[];
  canCreate?: boolean;
  canEdit?: boolean;
}

export function MasterVehicleTable({
  vehicles,
  canCreate = true,
  canEdit = true,
}: MasterVehicleTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<VehicleStatus | null>(null); // null = show all
  const [availabilityFilter, setAvailabilityFilter] = useState<
    VehicleAvailability | null
  >(null); // null = show all
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10; // Master design requirement: 10 rows per page

  // Filter vehicles
  const filteredVehicles = useMemo(() => {
    return vehicles.filter((vehicle) => {
      // Status filter
      if (statusFilter !== null && vehicle.status !== statusFilter)
        return false;

      // Availability filter
      if (
        availabilityFilter !== null &&
        vehicle.availability !== availabilityFilter
      )
        return false;

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const searchableText = [
          vehicle.registrationNumber,
          vehicle.make,
          vehicle.model,
          vehicle.year?.toString(),
          vehicle.vehicleType,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return searchableText.includes(query);
      }

      return true;
    });
  }, [vehicles, statusFilter, availabilityFilter, searchQuery]);

  // Reset page when filters change
  useMemo(() => {
    setCurrentPage(1);
  }, [statusFilter, availabilityFilter, searchQuery]);

  // Pagination
  const totalPages = Math.ceil(filteredVehicles.length / itemsPerPage);
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, filteredVehicles.length);
  const paginatedVehicles = filteredVehicles.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Count by status
  const statusCounts = {
    ALL: vehicles.length,
    ACTIVE: vehicles.filter((v) => v.status === "ACTIVE").length,
    INACTIVE: vehicles.filter((v) => v.status === "INACTIVE").length,
    MAINTENANCE: vehicles.filter((v) => v.status === "MAINTENANCE").length,
  };

  // Count by availability
  const availabilityCounts = {
    ALL: vehicles.length,
    AVAILABLE: vehicles.filter((v) => v.availability === "AVAILABLE").length,
    ASSIGNED: vehicles.filter((v) => v.availability === "ASSIGNED").length,
    UNAVAILABLE: vehicles.filter((v) => v.availability === "UNAVAILABLE")
      .length,
  };

  return (
    <MasterTableWrapper
      title="Vehicle Fleet Management"
      description="Complete overview of your vehicle fleet with real-time status, assignments, and operational details"
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by registration, make, model, or type..."
        onSearchChange={setSearchQuery}
      >
        {/* Status Filters */}
        <FilterButton
          label="Active"
          count={statusCounts.ACTIVE}
          active={statusFilter === "ACTIVE"}
          onClick={() => setStatusFilter(statusFilter === "ACTIVE" ? null : "ACTIVE")}
        />
        <FilterButton
          label="Maintenance"
          count={statusCounts.MAINTENANCE}
          active={statusFilter === "MAINTENANCE"}
          onClick={() => setStatusFilter(statusFilter === "MAINTENANCE" ? null : "MAINTENANCE")}
        />
        <FilterButton
          label="Inactive"
          count={statusCounts.INACTIVE}
          active={statusFilter === "INACTIVE"}
          onClick={() => setStatusFilter(statusFilter === "INACTIVE" ? null : "INACTIVE")}
        />

        {/* Divider */}
        <div style={{ width: "1px", height: "24px", background: "#263B55" }} />

        {/* Availability Filters */}
        <FilterButton
          label="Available"
          count={availabilityCounts.AVAILABLE}
          active={availabilityFilter === "AVAILABLE"}
          onClick={() => setAvailabilityFilter(availabilityFilter === "AVAILABLE" ? null : "AVAILABLE")}
        />
        <FilterButton
          label="Assigned"
          count={availabilityCounts.ASSIGNED}
          active={availabilityFilter === "ASSIGNED"}
          onClick={() => setAvailabilityFilter(availabilityFilter === "ASSIGNED" ? null : "ASSIGNED")}
        />
        <FilterButton
          label="Unavailable"
          count={availabilityCounts.UNAVAILABLE}
          active={availabilityFilter === "UNAVAILABLE"}
          onClick={() => setAvailabilityFilter(availabilityFilter === "UNAVAILABLE" ? null : "UNAVAILABLE")}
        />

        {/* Clear Filters Button (shown when any filter is active) */}
        {(statusFilter !== null || availabilityFilter !== null || searchQuery) && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#263B55" }} />
            <button
              onClick={() => {
                setStatusFilter(null);
                setAvailabilityFilter(null);
                setSearchQuery("");
              }}
              style={{
                padding: "8px 16px",
                fontSize: "13px",
                fontWeight: "600",
                color: "#94A3B8",
                background: "transparent",
                border: "1px solid #263B55",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = "#3B82F6";
                e.currentTarget.style.borderColor = "#3B82F6";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = "#94A3B8";
                e.currentTarget.style.borderColor = "#263B55";
              }}
            >
              Clear All
            </button>
          </>
        )}
      </SearchAndFilters>

      {paginatedVehicles.length === 0 ? (
        <EmptyState
          title="No vehicles found"
          subtitle="Try adjusting your search or filters, or register a new vehicle"
          actionLabel={canCreate ? "Register Vehicle" : undefined}
          onAction={
            canCreate
              ? () => (window.location.href = "/transport/vehicles/new")
              : undefined
          }
        />
      ) : (
        <>
          <TableContainer>
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Category</th>
                <th>Current Driver</th>
                <th>Mileage</th>
                <th>Status</th>
                <th>Availability</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedVehicles.map((vehicle) => (
                <tr key={vehicle.id}>
                  <td>
                    <p className="master-table-cell-primary">
                      {vehicle.registrationNumber}
                    </p>
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {vehicle.vehicleType || "—"}
                    </span>
                  </td>

                  <td>
                    {vehicle.currentDriver ? (
                      <Link
                        href={`/transport/drivers/${vehicle.currentDriver.id}`}
                        className="master-table-link"
                      >
                        {vehicle.currentDriver.firstName}{" "}
                        {vehicle.currentDriver.lastName}
                      </Link>
                    ) : (
                      <span className="master-table-cell-muted">Unassigned</span>
                    )}
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {vehicle.currentOdometer
                        ? `${vehicle.currentOdometer} km`
                        : "—"}
                    </span>
                  </td>

                  <td>
                    <StatusBadge
                      label={vehicle.status}
                      color={statusColors[vehicle.status]}
                    />
                  </td>

                  <td>
                    <StatusBadge
                      label={vehicle.availability}
                      color={availabilityColors[vehicle.availability]}
                    />
                  </td>

                  <td className="text-right">
                    <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                      <ActionButton
                        label="View"
                        href={`/transport/vehicles/${vehicle.id}`}
                      />
                      {canEdit && (
                        <ActionButton
                          label="Edit"
                          href={`/transport/vehicles/${vehicle.id}/edit`}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableContainer>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredVehicles.length}
            itemsPerPage={itemsPerPage}
            startItem={startItem}
            endItem={endItem}
            onPageChange={setCurrentPage}
          />
        </>
      )}
    </MasterTableWrapper>
  );
}
