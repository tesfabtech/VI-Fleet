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

type MaintenanceRecord = {
  id: string;
  vehicleRegistration: string | null;
  maintenanceType: string;
  title: string;
  status: string;
  requestedDate: Date | string;
  estimatedCost: number | string | null;
  requestedByName: string | null;
};

type MasterMaintenanceTableProps = {
  records: MaintenanceRecord[];
  currency: string;
};

function formatCurrencyAmount(amount: unknown): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

export function MasterMaintenanceTable({ records, currency }: MasterMaintenanceTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Count by type and status
  const counts = useMemo(() => {
    return records.reduce(
      (acc, record) => {
        // Type counts
        const type = record.maintenanceType as "PREVENTIVE" | "CORRECTIVE";
        if (type in acc) {
          acc[type]++;
        }
        // Status counts
        const status = record.status as "PENDING" | "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "VERIFIED";
        if (status in acc) {
          acc[status]++;
        }
        return acc;
      },
      { 
        PREVENTIVE: 0, 
        CORRECTIVE: 0, 
        PENDING: 0, 
        SCHEDULED: 0, 
        IN_PROGRESS: 0, 
        COMPLETED: 0, 
        VERIFIED: 0 
      }
    );
  }, [records]);

  // Filter and search logic
  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesVehicle = record.vehicleRegistration?.toLowerCase().includes(query);
        const matchesTitle = record.title.toLowerCase().includes(query);
        const matchesRequester = record.requestedByName?.toLowerCase().includes(query);
        if (!matchesVehicle && !matchesTitle && !matchesRequester) return false;
      }

      // Type filter
      if (typeFilter && record.maintenanceType !== typeFilter) return false;

      // Status filter
      if (statusFilter && record.status !== statusFilter) return false;

      return true;
    });
  }, [records, searchQuery, typeFilter, statusFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredRecords.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentRecords = filteredRecords.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, typeFilter, statusFilter]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PENDING':
        return { bg: 'rgba(234, 179, 8, 0.15)', color: '#eab308' };
      case 'SCHEDULED':
        return { bg: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6' };
      case 'IN_PROGRESS':
        return { bg: 'rgba(249, 115, 22, 0.15)', color: '#f97316' };
      case 'COMPLETED':
        return { bg: 'rgba(34, 197, 94, 0.15)', color: '#22c55e' };
      case 'VERIFIED':
        return { bg: 'rgba(16, 185, 129, 0.15)', color: '#10b981' };
      default:
        return { bg: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8' };
    }
  };

  return (
    <MasterTableWrapper
      title="Recent Maintenance Records"
      description="Review recent preventive and corrective maintenance activities across your fleet"
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by vehicle, title, or requester..."
        onSearchChange={setSearchQuery}
      >
        <FilterButton
          label="Preventive"
          count={counts.PREVENTIVE}
          active={typeFilter === "PREVENTIVE"}
          onClick={() => setTypeFilter(typeFilter === "PREVENTIVE" ? null : "PREVENTIVE")}
        />
        <FilterButton
          label="Corrective"
          count={counts.CORRECTIVE}
          active={typeFilter === "CORRECTIVE"}
          onClick={() => setTypeFilter(typeFilter === "CORRECTIVE" ? null : "CORRECTIVE")}
        />

        <div style={{ width: "1px", height: "24px", background: "#263B55" }} />

        <FilterButton
          label="Pending"
          count={counts.PENDING}
          active={statusFilter === "PENDING"}
          onClick={() => setStatusFilter(statusFilter === "PENDING" ? null : "PENDING")}
        />
        <FilterButton
          label="Scheduled"
          count={counts.SCHEDULED}
          active={statusFilter === "SCHEDULED"}
          onClick={() => setStatusFilter(statusFilter === "SCHEDULED" ? null : "SCHEDULED")}
        />
        <FilterButton
          label="In Progress"
          count={counts.IN_PROGRESS}
          active={statusFilter === "IN_PROGRESS"}
          onClick={() => setStatusFilter(statusFilter === "IN_PROGRESS" ? null : "IN_PROGRESS")}
        />
        <FilterButton
          label="Completed"
          count={counts.COMPLETED}
          active={statusFilter === "COMPLETED"}
          onClick={() => setStatusFilter(statusFilter === "COMPLETED" ? null : "COMPLETED")}
        />

        {/* Clear Filters Button */}
        {(typeFilter !== null || statusFilter !== null || searchQuery) && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#263B55" }} />
            <button
              onClick={() => {
                setTypeFilter(null);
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
              <th className="master-table-th" style={{ width: "15%" }}>Vehicle</th>
              <th className="master-table-th" style={{ width: "15%" }}>Type</th>
              <th className="master-table-th" style={{ width: "15%", textAlign: "center" }}>Status</th>
              <th className="master-table-th" style={{ width: "15%" }}>Requested Date</th>
              <th className="master-table-th" style={{ width: "15%", textAlign: "right" }}>Est. Cost</th>
              <th className="master-table-th" style={{ width: "15%" }}>Requested By</th>
              <th className="master-table-th" style={{ width: "10%", textAlign: "center" }}>Actions</th>
            </tr>
          </thead>

          <tbody className="master-table-body">
            {currentRecords.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    message={
                      searchQuery || typeFilter || statusFilter
                        ? 'No maintenance records match your filters'
                        : 'No maintenance records found'
                    }
                  />
                </td>
              </tr>
            ) : (
              currentRecords.map((record) => {
                const statusColors = getStatusColor(record.status);
                return (
                  <tr key={record.id} className="master-table-row">
                    <td className="master-table-td" style={{ fontWeight: 600 }}>
                      {record.vehicleRegistration || '—'}
                    </td>
                    <td className="master-table-td">
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          backgroundColor: 
                            record.maintenanceType === 'PREVENTIVE' 
                              ? 'rgba(59, 130, 246, 0.15)' 
                              : 'rgba(239, 68, 68, 0.15)',
                          color: record.maintenanceType === 'PREVENTIVE' ? '#3b82f6' : '#ef4444',
                        }}
                      >
                        {record.maintenanceType === 'PREVENTIVE' ? '🔧' : '⚠️'} {record.maintenanceType}
                      </span>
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
                        {record.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="master-table-td">{formatDate(record.requestedDate)}</td>
                    <td className="master-table-td" style={{ textAlign: 'right', fontWeight: 500 }}>
                      {record.estimatedCost ? `${currency} ${formatCurrencyAmount(record.estimatedCost)}` : '—'}
                    </td>
                    <td className="master-table-td">{record.requestedByName || '—'}</td>
                    <td className="master-table-td" style={{ textAlign: 'center' }}>
                      <Link
                        href={`/transport/maintenance/requests/${record.id}`}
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

      {filteredRecords.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredRecords.length}
          itemsPerPage={itemsPerPage}
          startIndex={startIndex}
          endIndex={Math.min(endIndex, filteredRecords.length)}
          onPageChange={setCurrentPage}
          itemLabel="records"
        />
      )}
    </MasterTableWrapper>
  );
}
