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

type PurchaseRecord = {
  id: string;
  driverName: string | null;
  requestedByName: string | null;
  vehicleRegistration: string | null;
  fuelType: string;
  estimatedLiters: string | number;
  estimatedTotalCost: string | number;
  purchaseDate: Date | null;
};

type MasterPurchaseReportTableProps = {
  records: PurchaseRecord[];
  totalRecords: number;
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
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(parsed);
}

function fuelUnit(fuelType: string): string {
  return fuelType.toUpperCase() === "ELECTRICITY" ? "kWh" : "L";
}

export function MasterPurchaseReportTable({ records, totalRecords }: MasterPurchaseReportTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [fuelTypeFilter, setFuelTypeFilter] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Count by fuel type
  const fuelTypeCounts = useMemo(() => {
    return records.reduce(
      (acc, record) => {
        const type = record.fuelType as "PETROL" | "DIESEL" | "ELECTRICITY";
        if (type in acc) {
          acc[type]++;
        }
        return acc;
      },
      { PETROL: 0, DIESEL: 0, ELECTRICITY: 0 }
    );
  }, [records]);

  // Filter and search logic
  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesDriver = record.driverName?.toLowerCase().includes(query);
        const matchesRequester = record.requestedByName?.toLowerCase().includes(query);
        const matchesVehicle = record.vehicleRegistration?.toLowerCase().includes(query);
        if (!matchesDriver && !matchesRequester && !matchesVehicle) return false;
      }

      // Fuel type filter
      if (fuelTypeFilter && record.fuelType !== fuelTypeFilter) return false;

      return true;
    });
  }, [records, searchQuery, fuelTypeFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredRecords.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentRecords = filteredRecords.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, fuelTypeFilter]);

  return (
    <MasterTableWrapper
      title="Purchase Records"
      description="Review completed fuel purchases with cost and consumption details"
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search driver, requester, or vehicle..."
        onSearchChange={setSearchQuery}
      >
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
        {(fuelTypeFilter !== null || searchQuery) && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#263B55" }} />
            <button
              onClick={() => {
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

      <TableContainer>
        <thead className="master-table-header">
          <tr>
            <th className="master-table-th" style={{ width: "12%" }}>Purchase Date</th>
            <th className="master-table-th" style={{ width: "15%" }}>Vehicle</th>
            <th className="master-table-th" style={{ width: "15%" }}>Driver</th>
            <th className="master-table-th" style={{ width: "12%" }}>Fuel Type</th>
            <th className="master-table-th" style={{ width: "13%", textAlign: "right" }}>Quantity</th>
            <th className="master-table-th" style={{ width: "13%", textAlign: "right" }}>Est. Cost</th>
            <th className="master-table-th" style={{ width: "10%", textAlign: "center" }}>Actions</th>
          </tr>
        </thead>

        <tbody className="master-table-body">
          {currentRecords.length === 0 ? (
            <tr>
              <td colSpan={7}>
                <EmptyState
                  title={searchQuery || fuelTypeFilter ? 'No purchase records match your filters' : 'No purchase records found'}
                  subtitle={searchQuery || fuelTypeFilter ? 'Try adjusting your search or filters' : 'Purchase records will appear here once fuel requests are fulfilled'}
                />
              </td>
            </tr>
          ) : (
            currentRecords.map((record) => (
              <tr key={record.id} className="master-table-row">
                <td className="master-table-td">{formatDate(record.purchaseDate)}</td>
                <td className="master-table-td" style={{ fontWeight: 600 }}>
                  {record.vehicleRegistration || '—'}
                </td>
                <td className="master-table-td">
                  {record.driverName || record.requestedByName || '—'}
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
                        record.fuelType === 'PETROL' ? 'rgba(239, 68, 68, 0.15)' :
                        record.fuelType === 'DIESEL' ? 'rgba(234, 179, 8, 0.15)' :
                        'rgba(34, 197, 94, 0.15)',
                      color:
                        record.fuelType === 'PETROL' ? '#ef4444' :
                        record.fuelType === 'DIESEL' ? '#eab308' :
                        '#22c55e',
                    }}
                  >
                    {record.fuelType}
                  </span>
                </td>
                <td className="master-table-td" style={{ textAlign: 'right', fontWeight: 600 }}>
                  {Number(record.estimatedLiters).toLocaleString('en-US', {
                    maximumFractionDigits: 2,
                  })}{' '}
                  {fuelUnit(record.fuelType)}
                </td>
                <td className="master-table-td" style={{ textAlign: 'right', fontWeight: 500 }}>
                  {formatCurrencyAmount(record.estimatedTotalCost)}
                </td>
                <td className="master-table-td" style={{ textAlign: 'center' }}>
                  <Link
                    href={`/transport/fuel/requests/${record.id}`}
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
            ))
          )}
        </tbody>
      </TableContainer>

      {filteredRecords.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredRecords.length}
          itemsPerPage={itemsPerPage}
          startItem={startIndex + 1}
          endItem={Math.min(endIndex, filteredRecords.length)}
          onPageChange={setCurrentPage}
        />
      )}
    </MasterTableWrapper>
  );
}
