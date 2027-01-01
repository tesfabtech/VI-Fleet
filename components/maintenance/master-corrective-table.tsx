'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  MasterTableWrapper,
  SearchAndFilters,
  FilterButton,
  EmptyState,
  Pagination,
  TableContainer,
} from '@/components/shared/master-table-wrapper';

type CorrectiveRequest = {
  id: string;
  vehicleRegistration: string | null;
  title: string;
  issueCategory: string | null;
  urgency: string;
  requestedDate: Date | string;
  requestedByName: string | null;
  status: string;
  estimatedCost?: number | string | null;
};

type MasterCorrectiveTableProps = {
  requests: CorrectiveRequest[];
  canApprove: boolean;
  canReject: boolean;
  canCancel: boolean;
  canVerify: boolean;
  canComplete: boolean;
};

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function cap(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

export function MasterCorrectiveTable({
  requests,
  canApprove,
  canReject,
  canCancel,
  canVerify,
  canComplete,
}: MasterCorrectiveTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Count by status (exclude REJECTED and CANCELLED from counts)
  const statusCounts = useMemo(() => {
    return requests
      .filter((r) => r.status !== 'REJECTED' && r.status !== 'CANCELLED')
      .reduce(
        (acc, request) => {
          const status = request.status?.toUpperCase() as "PENDING" | "APPROVED" | "COMPLETED";
          if (status in acc) {
            acc[status]++;
          }
          return acc;
        },
        { PENDING: 0, APPROVED: 0, COMPLETED: 0 }
      );
  }, [requests]);

  // Filter and search logic
  const filteredRequests = useMemo(() => {
    return requests.filter((request) => {
      // Exclude REJECTED and CANCELLED unless specifically filtered
      if (!statusFilter && (request.status === 'REJECTED' || request.status === 'CANCELLED')) {
        return false;
      }

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesVehicle = request.vehicleRegistration?.toLowerCase().includes(query);
        const matchesTitle = request.title.toLowerCase().includes(query);
        const matchesCategory = request.issueCategory?.toLowerCase().includes(query);
        const matchesRequestedBy = request.requestedByName?.toLowerCase().includes(query);
        if (!matchesVehicle && !matchesTitle && !matchesCategory && !matchesRequestedBy) return false;
      }

      // Status filter
      if (statusFilter && request.status?.toUpperCase() !== statusFilter) return false;

      return true;
    });
  }, [requests, searchQuery, statusFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredRequests.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentRequests = filteredRequests.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const getStatusColor = (status: string) => {
    const upperStatus = status?.toUpperCase();
    switch (upperStatus) {
      case 'PENDING':
        return { bg: 'rgba(234, 179, 8, 0.15)', color: '#eab308' };
      case 'APPROVED':
        return { bg: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6' };
      case 'COMPLETED':
        return { bg: 'rgba(34, 197, 94, 0.15)', color: '#22c55e' };
      case 'REJECTED':
        return { bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' };
      case 'CANCELLED':
        return { bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8' };
      default:
        return { bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8' };
    }
  };

  const getUrgencyColor = (urgency: string) => {
    const upperUrgency = urgency?.toUpperCase();
    switch (upperUrgency) {
      case 'HIGH':
        return { bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' };
      case 'MEDIUM':
        return { bg: 'rgba(234, 179, 8, 0.15)', color: '#eab308' };
      case 'LOW':
        return { bg: 'rgba(34, 197, 94, 0.15)', color: '#22c55e' };
      default:
        return { bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8' };
    }
  };

  return (
    <MasterTableWrapper
      title="Corrective Maintenance"
      description="Manage unscheduled repairs, breakdowns, and issue-driven maintenance requests."
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by vehicle, problem, category..."
        onSearchChange={setSearchQuery}
      >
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
          label="Completed"
          count={statusCounts.COMPLETED}
          active={statusFilter === "COMPLETED"}
          onClick={() => setStatusFilter(statusFilter === "COMPLETED" ? null : "COMPLETED")}
        />

        {/* Clear Filters Button */}
        {(statusFilter !== null || searchQuery) && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#263B55" }} />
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

      <TableContainer>
        <>
          <thead className="master-table-header">
            <tr>
              <th className="master-table-th" style={{ width: "10%" }}>Request #</th>
              <th className="master-table-th" style={{ width: "12%" }}>Vehicle</th>
              <th className="master-table-th" style={{ width: "25%" }}>Problem</th>
              <th className="master-table-th" style={{ width: "10%", textAlign: "center" }}>Priority</th>
              <th className="master-table-th" style={{ width: "12%", textAlign: "right" }}>Requested</th>
              <th className="master-table-th" style={{ width: "13%" }}>Requested By</th>
              <th className="master-table-th" style={{ width: "10%", textAlign: "center" }}>Status</th>
              <th className="master-table-th" style={{ width: "10%", textAlign: "center" }}>Actions</th>
            </tr>
          </thead>

          <tbody className="master-table-body">
            {currentRequests.length === 0 ? (
              <tr>
                <td colSpan={8} className="master-table-td">
                  <EmptyState
                    message={
                      searchQuery || statusFilter
                        ? 'No requests match your filters'
                        : 'No corrective maintenance requests'
                    }
                  />
                </td>
              </tr>
            ) : (
              currentRequests.map((request) => {
                const statusColors = getStatusColor(request.status || 'PENDING');
                const urgencyColors = getUrgencyColor(request.urgency || 'MEDIUM');
                return (
                  <tr key={request.id} className="master-table-row">
                    <td className="master-table-td">{request.id.slice(0, 8).toUpperCase()}</td>
                    <td className="master-table-td">
                      <p style={{ fontWeight: 600 }}>{request.vehicleRegistration || "—"}</p>
                    </td>
                    <td className="master-table-td">
                      <p style={{ fontWeight: 500, marginBottom: '4px' }} title={request.title}>
                        {request.title || "—"}
                      </p>
                      {request.issueCategory && (
                        <p style={{ fontSize: '12px', color: '#64748B' }}>
                          {request.issueCategory}
                        </p>
                      )}
                    </td>
                    <td className="master-table-td" style={{ textAlign: 'center' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          backgroundColor: urgencyColors.bg,
                          color: urgencyColors.color,
                        }}
                      >
                        {request.urgency ? cap(request.urgency) : "Medium"}
                      </span>
                    </td>
                    <td className="master-table-td" style={{ textAlign: 'right', color: '#94A3B8' }}>
                      {formatDate(request.requestedDate)}
                    </td>
                    <td className="master-table-td" style={{ color: '#94A3B8' }}>
                      {request.requestedByName || "—"}
                    </td>
                    <td className="master-table-td" style={{ textAlign: 'center' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          backgroundColor: statusColors.bg,
                          color: statusColors.color,
                        }}
                      >
                        {request.status ? cap(request.status) : "Pending"}
                      </span>
                    </td>
                    <td className="master-table-td" style={{ textAlign: 'center' }}>
                      <Link
                        href={`/transport/maintenance/requests/${request.id}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          fontSize: '12px',
                          fontWeight: 600,
                          color: '#60A5FA',
                          backgroundColor: 'rgba(59, 130, 246, 0.1)',
                          border: '1px solid rgba(59, 130, 246, 0.2)',
                          borderRadius: '6px',
                          textDecoration: 'none',
                          transition: 'all 0.2s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = 'rgba(59, 130, 246, 0.15)';
                          e.currentTarget.style.borderColor = 'rgba(59, 130, 246, 0.3)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'rgba(59, 130, 246, 0.1)';
                          e.currentTarget.style.borderColor = 'rgba(59, 130, 246, 0.2)';
                        }}
                      >
                        <svg
                          width="14"
                          height="14"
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
                );
              })
            )}
          </tbody>
        </>
      </TableContainer>

      {filteredRequests.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredRequests.length}
          itemsPerPage={itemsPerPage}
          startIndex={startIndex}
          endIndex={Math.min(endIndex, filteredRequests.length)}
          onPageChange={setCurrentPage}
          itemLabel="requests"
        />
      )}
    </MasterTableWrapper>
  );
}
