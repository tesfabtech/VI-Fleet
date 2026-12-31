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

type PreventiveSchedule = {
  id: string;
  vehicleRegistration: string | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
  title: string;
  nextServiceDate: Date | string;
  remainingMileage: string | number | null;
  serviceStatus: string;
};

type MasterPreventiveTableProps = {
  schedules: PreventiveSchedule[];
  canComplete: boolean;
  canVerify: boolean;
};

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function formatDecimal(v: { toString(): string } | null | undefined): string {
  return v ? v.toString() : "—";
}

function cap(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

export function MasterPreventiveTable({ schedules, canComplete, canVerify }: MasterPreventiveTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Count by status
  const statusCounts = useMemo(() => {
    return schedules.reduce(
      (acc, schedule) => {
        const status = schedule.serviceStatus?.toUpperCase() as "UPCOMING" | "DUE" | "OVERDUE" | "COMPLETED" | "VERIFIED";
        if (status in acc) {
          acc[status]++;
        }
        return acc;
      },
      { UPCOMING: 0, DUE: 0, OVERDUE: 0, COMPLETED: 0, VERIFIED: 0 }
    );
  }, [schedules]);

  // Filter and search logic
  const filteredSchedules = useMemo(() => {
    return schedules.filter((schedule) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesVehicle = schedule.vehicleRegistration?.toLowerCase().includes(query);
        const matchesTitle = schedule.title.toLowerCase().includes(query);
        const matchesMake = schedule.vehicleMake?.toLowerCase().includes(query);
        const matchesModel = schedule.vehicleModel?.toLowerCase().includes(query);
        if (!matchesVehicle && !matchesTitle && !matchesMake && !matchesModel) return false;
      }

      // Status filter
      if (statusFilter && schedule.serviceStatus?.toUpperCase() !== statusFilter) return false;

      return true;
    });
  }, [schedules, searchQuery, statusFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredSchedules.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentSchedules = filteredSchedules.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const getStatusColor = (status: string) => {
    const upperStatus = status?.toUpperCase();
    switch (upperStatus) {
      case 'UPCOMING':
        return { bg: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6' };
      case 'DUE':
        return { bg: 'rgba(234, 179, 8, 0.15)', color: '#eab308' };
      case 'OVERDUE':
        return { bg: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' };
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
      title="Preventive Maintenance"
      description="Track scheduled maintenance activities, monitor service intervals, and review maintenance records."
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by vehicle, description..."
        onSearchChange={setSearchQuery}
      >
        <FilterButton
          label="Upcoming"
          count={statusCounts.UPCOMING}
          active={statusFilter === "UPCOMING"}
          onClick={() => setStatusFilter(statusFilter === "UPCOMING" ? null : "UPCOMING")}
        />
        <FilterButton
          label="Due"
          count={statusCounts.DUE}
          active={statusFilter === "DUE"}
          onClick={() => setStatusFilter(statusFilter === "DUE" ? null : "DUE")}
        />
        <FilterButton
          label="Overdue"
          count={statusCounts.OVERDUE}
          active={statusFilter === "OVERDUE"}
          onClick={() => setStatusFilter(statusFilter === "OVERDUE" ? null : "OVERDUE")}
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
              <th className="master-table-th" style={{ width: "12%" }}>Schedule #</th>
              <th className="master-table-th" style={{ width: "15%" }}>Vehicle</th>
              <th className="master-table-th" style={{ width: "20%" }}>Description</th>
              <th className="master-table-th" style={{ width: "12%", textAlign: "right" }}>Service Date</th>
              <th className="master-table-th" style={{ width: "12%", textAlign: "right" }}>Remaining KM</th>
              <th className="master-table-th" style={{ width: "12%", textAlign: "center" }}>Status</th>
              <th className="master-table-th" style={{ width: "12%", textAlign: "center" }}>Actions</th>
            </tr>
          </thead>

          <tbody className="master-table-body">
            {currentSchedules.length === 0 ? (
              <tr>
                <td colSpan={7} className="master-table-td">
                  <EmptyState
                    message={
                      searchQuery || statusFilter
                        ? 'No schedules match your filters'
                        : 'No active preventive maintenance schedules'
                    }
                  />
                </td>
              </tr>
            ) : (
              currentSchedules.map((schedule) => {
                const statusColors = getStatusColor(schedule.serviceStatus || 'UPCOMING');
                return (
                  <tr key={schedule.id} className="master-table-row">
                    <td className="master-table-td">{schedule.id.slice(0, 8).toUpperCase()}</td>
                    <td className="master-table-td">
                      <p style={{ fontWeight: 600, marginBottom: '4px' }}>{schedule.vehicleRegistration || "—"}</p>
                      {(schedule.vehicleMake || schedule.vehicleModel) && (
                        <p style={{ fontSize: '12px', color: '#64748B' }}>
                          {[schedule.vehicleMake, schedule.vehicleModel].filter(Boolean).join(" ")}
                        </p>
                      )}
                    </td>
                    <td className="master-table-td">
                      <p title={schedule.title}>{schedule.title || "—"}</p>
                    </td>
                    <td className="master-table-td" style={{ textAlign: 'right', color: '#94A3B8' }}>
                      {formatDate(schedule.nextServiceDate)}
                    </td>
                    <td className="master-table-td" style={{ textAlign: 'right', color: '#94A3B8' }}>
                      {schedule.remainingMileage != null ? `${formatDecimal(schedule.remainingMileage)} km` : "—"}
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
                        {schedule.serviceStatus ? cap(schedule.serviceStatus) : "Scheduled"}
                      </span>
                    </td>
                    <td className="master-table-td" style={{ textAlign: 'center' }}>
                      <Link
                        href={`/transport/maintenance/schedule/${schedule.id}`}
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

      {filteredSchedules.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredSchedules.length}
          itemsPerPage={itemsPerPage}
          startIndex={startIndex}
          endIndex={Math.min(endIndex, filteredSchedules.length)}
          onPageChange={setCurrentPage}
          itemLabel="schedules"
        />
      )}
    </MasterTableWrapper>
  );
}
