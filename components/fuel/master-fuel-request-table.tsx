"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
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

export type MasterFuelRequestListItem = {
  id: string;
  referenceNumber: string;
  requestedAt: Date;
  requestedBy: string;
  vehicleRegistration: string | null;
  fuelType: string;
  quantity: number;
  estimatedCost: number;
  status: string;
  approvedAt: Date | null;
  purchasedAt: Date | null;
  vehicleId: string | null;
};

const statusColors: Record<string, string> = {
  PENDING: "#EFAE48",
  APPROVED: "#36C995",
  PURCHASED: "#36C995",
  FULFILLED: "#36C995",
  REJECTED: "#FF9B93",
  CANCELLED: "#94A6C6",
};

function formatDate(date: Date | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function formatAmount(amount: number): string {
  return amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fuelUnit(fuelType: string): string {
  return fuelType?.toUpperCase() === "ELECTRICITY" ? "kWh" : "L";
}

interface MasterFuelRequestTableProps {
  requests: MasterFuelRequestListItem[];
  canCreate?: boolean;
  canApprove?: boolean;
}

export function MasterFuelRequestTable({
  requests,
  canCreate = true,
  canApprove = false,
}: MasterFuelRequestTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [fuelTypeFilter, setFuelTypeFilter] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Filter requests
  const filteredRequests = useMemo(() => {
    return requests.filter((request) => {
      // Status filter
      if (statusFilter !== null && request.status !== statusFilter)
        return false;

      // Fuel type filter
      if (fuelTypeFilter !== null && request.fuelType !== fuelTypeFilter)
        return false;

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const searchableText = [
          request.referenceNumber,
          request.requestedBy,
          request.vehicleRegistration,
          request.fuelType,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return searchableText.includes(query);
      }

      return true;
    });
  }, [requests, statusFilter, fuelTypeFilter, searchQuery]);

  // Reset page when filters change
  useMemo(() => {
    setCurrentPage(1);
  }, [statusFilter, fuelTypeFilter, searchQuery]);

  // Pagination
  const totalPages = Math.ceil(filteredRequests.length / itemsPerPage);
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, filteredRequests.length);
  const paginatedRequests = filteredRequests.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Count by status
  const statusCounts = {
    PENDING: requests.filter((r) => r.status === "PENDING").length,
    APPROVED: requests.filter((r) => r.status === "APPROVED").length,
    PURCHASED: requests.filter((r) => r.status === "PURCHASED" || r.status === "FULFILLED").length,
    REJECTED: requests.filter((r) => r.status === "REJECTED").length,
  };

  // Count by fuel type
  const fuelTypeCounts = {
    PETROL: requests.filter((r) => r.fuelType === "PETROL").length,
    DIESEL: requests.filter((r) => r.fuelType === "DIESEL").length,
    ELECTRICITY: requests.filter((r) => r.fuelType === "ELECTRICITY").length,
  };

  return (
    <MasterTableWrapper
      title="Fuel Request Management"
      description="Complete overview of fuel purchase requests with real-time status and approval workflows"
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by reference, vehicle, or requester..."
        onSearchChange={setSearchQuery}
      >
        {/* Status Filters */}
        <FilterButton
          label="Pending"
          count={statusCounts.PENDING}
          active={statusFilter === "PENDING"}
          onClick={() => setStatusFilter(statusFilter === "PENDING" ? null : "PENDING")}
        />
        <FilterButton
          label="Approved"
          count={statusCounts.APPROVED}
          active={statusFilter === "APPROVED"}
          onClick={() => setStatusFilter(statusFilter === "APPROVED" ? null : "APPROVED")}
        />
        <FilterButton
          label="Purchased"
          count={statusCounts.PURCHASED}
          active={statusFilter === "PURCHASED"}
          onClick={() => setStatusFilter(statusFilter === "PURCHASED" ? null : "PURCHASED")}
        />
        <FilterButton
          label="Rejected"
          count={statusCounts.REJECTED}
          active={statusFilter === "REJECTED"}
          onClick={() => setStatusFilter(statusFilter === "REJECTED" ? null : "REJECTED")}
        />

        {/* Divider */}
        <div style={{ width: "1px", height: "24px", background: "#263B55" }} />

        {/* Fuel Type Filters */}
        <FilterButton
          label="Petrol"
          count={fuelTypeCounts.PETROL}
          active={fuelTypeFilter === "PETROL"}
          onClick={() => setFuelTypeFilter(fuelTypeFilter === "PETROL" ? null : "PETROL")}
        />
        <FilterButton
          label="Diesel"
          count={fuelTypeCounts.DIESEL}
          active={fuelTypeFilter === "DIESEL"}
          onClick={() => setFuelTypeFilter(fuelTypeFilter === "DIESEL" ? null : "DIESEL")}
        />
        <FilterButton
          label="Electric"
          count={fuelTypeCounts.ELECTRICITY}
          active={fuelTypeFilter === "ELECTRICITY"}
          onClick={() => setFuelTypeFilter(fuelTypeFilter === "ELECTRICITY" ? null : "ELECTRICITY")}
        />

        {/* Clear Filters Button */}
        {(statusFilter !== null || fuelTypeFilter !== null || searchQuery) && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#263B55" }} />
            <button
              onClick={() => {
                setStatusFilter(null);
                setFuelTypeFilter(null);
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

      {paginatedRequests.length === 0 ? (
        <EmptyState
          title="No fuel requests found"
          subtitle="Try adjusting your search or filters, or create a new fuel request"
          actionLabel={canCreate ? "New Request" : undefined}
          onAction={
            canCreate
              ? () => (window.location.href = "/transport/fuel/requests/new")
              : undefined
          }
        />
      ) : (
        <>
          <TableContainer>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Vehicle</th>
                <th>Fuel Type</th>
                <th>Quantity</th>
                <th>Est. Cost</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedRequests.map((request) => (
                <tr key={request.id}>
                  <td>
                    <Link
                      href={`/transport/fuel/requests/${request.id}`}
                      className="master-table-link"
                    >
                      {request.referenceNumber}
                    </Link>
                    <p className="master-table-cell-secondary">
                      {formatDate(request.requestedAt)}
                    </p>
                  </td>

                  <td>
                    {request.vehicleRegistration ? (
                      <Link
                        href={`/transport/vehicles/${request.vehicleId}`}
                        className="master-table-link"
                      >
                        {request.vehicleRegistration}
                      </Link>
                    ) : (
                      <span className="master-table-cell-muted">—</span>
                    )}
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {request.fuelType}
                    </span>
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      {formatAmount(request.quantity)} {fuelUnit(request.fuelType)}
                    </span>
                  </td>

                  <td>
                    <span className="master-table-cell-muted">
                      ${formatAmount(request.estimatedCost)}
                    </span>
                  </td>

                  <td className="text-right">
                    <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                      <ActionButton
                        label={request.status === "PENDING" && canApprove ? "Verify" : "View"}
                        href={`/transport/fuel/requests/${request.id}`}
                      />
                      <ActionButton
                        label="Track"
                        href={`/transport/fuel/requests/${request.id}`}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableContainer>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredRequests.length}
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
