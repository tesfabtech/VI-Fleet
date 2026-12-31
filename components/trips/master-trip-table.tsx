"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type { TripStatus } from "@prisma/client";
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

export type MasterTripListItem = {
  id: string;
  reference: string;
  purpose: string;
  origin: string;
  destination: string;
  scheduledDate: Date;
  status: TripStatus;
  departmentName?: string | null;
  vehicleRegistration?: string | null;
  driverName?: string | null;
};

const statusColors: Record<TripStatus, string> = {
  SCHEDULED: "#4C97FF",
  IN_PROGRESS: "#36C995",
  COMPLETED: "#94A6C6",
  CANCELLED: "#FF9B93",
};

const statusLabels: Record<TripStatus, string> = {
  SCHEDULED: "Scheduled",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

function formatTripDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

interface MasterTripTableProps {
  trips: MasterTripListItem[];
  canDispatch?: boolean;
  canView?: boolean;
}

export function MasterTripTable({
  trips,
  canDispatch = false,
  canView = true,
}: MasterTripTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<TripStatus | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10; // Master design requirement: 10 rows per page

  // Filter trips
  const filteredTrips = useMemo(() => {
    return trips.filter((trip) => {
      // Status filter
      if (statusFilter !== null && trip.status !== statusFilter) return false;

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const searchableText = [
          trip.reference,
          trip.purpose,
          trip.origin,
          trip.destination,
          trip.departmentName,
          trip.vehicleRegistration,
          trip.driverName,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return searchableText.includes(query);
      }

      return true;
    });
  }, [trips, statusFilter, searchQuery]);

  // Reset page when filters change
  useMemo(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery]);

  // Pagination
  const totalPages = Math.ceil(filteredTrips.length / itemsPerPage);
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, filteredTrips.length);
  const paginatedTrips = filteredTrips.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Count by status
  const statusCounts = {
    SCHEDULED: trips.filter((t) => t.status === "SCHEDULED").length,
    IN_PROGRESS: trips.filter((t) => t.status === "IN_PROGRESS").length,
    COMPLETED: trips.filter((t) => t.status === "COMPLETED").length,
    CANCELLED: trips.filter((t) => t.status === "CANCELLED").length,
  };

  return (
    <MasterTableWrapper
      title="Trip Management"
      description="Complete overview of all scheduled trips, assignments, and operational status"
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by reference, purpose, origin, destination, or department..."
        onSearchChange={setSearchQuery}
      >
        {/* Status Filters */}
        <FilterButton
          label="Scheduled"
          count={statusCounts.SCHEDULED}
          active={statusFilter === "SCHEDULED"}
          onClick={() =>
            setStatusFilter(statusFilter === "SCHEDULED" ? null : "SCHEDULED")
          }
        />
        <FilterButton
          label="In Progress"
          count={statusCounts.IN_PROGRESS}
          active={statusFilter === "IN_PROGRESS"}
          onClick={() =>
            setStatusFilter(statusFilter === "IN_PROGRESS" ? null : "IN_PROGRESS")
          }
        />
        <FilterButton
          label="Completed"
          count={statusCounts.COMPLETED}
          active={statusFilter === "COMPLETED"}
          onClick={() =>
            setStatusFilter(statusFilter === "COMPLETED" ? null : "COMPLETED")
          }
        />
        <FilterButton
          label="Cancelled"
          count={statusCounts.CANCELLED}
          active={statusFilter === "CANCELLED"}
          onClick={() =>
            setStatusFilter(statusFilter === "CANCELLED" ? null : "CANCELLED")
          }
        />

        {/* Clear Filters Button */}
        {(statusFilter !== null || searchQuery) && (
          <>
            <div
              style={{ width: "1px", height: "24px", background: "#263B55" }}
            />
            <button
              onClick={() => {
                setStatusFilter(null);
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

      {paginatedTrips.length === 0 ? (
        <EmptyState
          title="No trips found"
          subtitle="Try adjusting your search or filters"
        />
      ) : (
        <>
          <TableContainer>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Purpose</th>
                <th>Route</th>
                <th>Scheduled Date</th>
                <th>Vehicle</th>
                <th>Driver</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedTrips.map((trip) => (
                <tr key={trip.id}>
                  <td>
                    <p className="master-table-cell-primary">{trip.reference}</p>
                    {trip.departmentName && (
                      <p className="master-table-cell-secondary">
                        {trip.departmentName}
                      </p>
                    )}
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {trip.purpose.length > 40
                        ? `${trip.purpose.substring(0, 40)}...`
                        : trip.purpose}
                    </span>
                  </td>

                  <td>
                    <p className="master-table-cell-primary">{trip.origin}</p>
                    <p className="master-table-cell-secondary">→ {trip.destination}</p>
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {formatTripDate(trip.scheduledDate)}
                    </span>
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {trip.vehicleRegistration || "—"}
                    </span>
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {trip.driverName || "—"}
                    </span>
                  </td>

                  <td>
                    <StatusBadge
                      label={statusLabels[trip.status]}
                      color={statusColors[trip.status]}
                    />
                  </td>

                  <td className="text-right">
                    <div
                      style={{
                        display: "flex",
                        gap: "8px",
                        justifyContent: "flex-end",
                      }}
                    >
                      {canView && (
                        <ActionButton
                          label="View"
                          href={`/transport/trips/${trip.id}`}
                        />
                      )}
                      {canDispatch && trip.status === "SCHEDULED" && (
                        <ActionButton
                          label="Manage"
                          href={`/transport/trips/${trip.id}/dispatch`}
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
            totalItems={filteredTrips.length}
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
