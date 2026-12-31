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

type PriceRecord = {
  id: string;
  fuelType: string;
  pricePerLiter: number | string;
  currency: string;
  source: string | null;
  isCurrent: boolean;
  effectiveFrom: Date | string;
  createdAt: Date | string;
};

type MasterFuelPriceTableProps = {
  prices: PriceRecord[];
  canManage: boolean;
};

function formatCurrencyAmount(amount: unknown): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

export function MasterFuelPriceTable({ prices, canManage }: MasterFuelPriceTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [fuelTypeFilter, setFuelTypeFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'CURRENT' | 'HISTORICAL' | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Count by fuel type and status
  const counts = useMemo(() => {
    return prices.reduce(
      (acc, price) => {
        // Fuel type counts
        const type = price.fuelType as "PETROL" | "DIESEL";
        if (type in acc) {
          acc[type]++;
        }
        // Status counts
        if (price.isCurrent) {
          acc.CURRENT++;
        } else {
          acc.HISTORICAL++;
        }
        return acc;
      },
      { PETROL: 0, DIESEL: 0, CURRENT: 0, HISTORICAL: 0 }
    );
  }, [prices]);

  // Filter and search logic
  const filteredPrices = useMemo(() => {
    return prices.filter((price) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesSource = price.source?.toLowerCase().includes(query);
        const matchesFuelType = price.fuelType.toLowerCase().includes(query);
        if (!matchesSource && !matchesFuelType) return false;
      }

      // Fuel type filter
      if (fuelTypeFilter && price.fuelType !== fuelTypeFilter) return false;

      // Status filter
      if (statusFilter === 'CURRENT' && !price.isCurrent) return false;
      if (statusFilter === 'HISTORICAL' && price.isCurrent) return false;

      return true;
    });
  }, [prices, searchQuery, fuelTypeFilter, statusFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredPrices.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentPrices = filteredPrices.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, fuelTypeFilter, statusFilter]);

  return (
    <MasterTableWrapper
      title="Price History"
      description="Complete record of fuel price changes and market trends"
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by source or fuel type..."
        onSearchChange={setSearchQuery}
      >
        <FilterButton
          label="Petrol"
          count={counts.PETROL}
          active={fuelTypeFilter === "PETROL"}
          onClick={() => setFuelTypeFilter(fuelTypeFilter === "PETROL" ? null : "PETROL")}
        />
        <FilterButton
          label="Diesel"
          count={counts.DIESEL}
          active={fuelTypeFilter === "DIESEL"}
          onClick={() => setFuelTypeFilter(fuelTypeFilter === "DIESEL" ? null : "DIESEL")}
        />

        <div style={{ width: "1px", height: "24px", background: "rgba(255, 255, 255, 0.15)" }} />

        <FilterButton
          label="Current"
          count={counts.CURRENT}
          active={statusFilter === "CURRENT"}
          onClick={() => setStatusFilter(statusFilter === "CURRENT" ? null : "CURRENT")}
        />
        <FilterButton
          label="Historical"
          count={counts.HISTORICAL}
          active={statusFilter === "HISTORICAL"}
          onClick={() => setStatusFilter(statusFilter === "HISTORICAL" ? null : "HISTORICAL")}
        />

        {/* Clear Filters Button */}
        {(fuelTypeFilter !== null || statusFilter !== null || searchQuery) && (
          <>
            <div style={{ width: "1px", height: "24px", background: "rgba(255, 255, 255, 0.15)" }} />
            <button
              onClick={() => {
                setFuelTypeFilter(null);
                setStatusFilter(null);
                setSearchQuery("");
              }}
              style={{
                padding: "8px 16px",
                fontSize: "13px",
                fontWeight: "600",
                color: "rgba(255, 255, 255, 0.85)",
                background: "transparent",
                border: "1px solid rgba(255, 255, 255, 0.2)",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = "#4c97ff";
                e.currentTarget.style.borderColor = "#4c97ff";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = "rgba(255, 255, 255, 0.85)";
                e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.2)";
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
            <th className="master-table-th" style={{ width: "15%" }}>Fuel Type</th>
            <th className="master-table-th" style={{ width: "12%", textAlign: "right" }}>Price/Liter</th>
            <th className="master-table-th" style={{ width: "10%" }}>Currency</th>
            <th className="master-table-th" style={{ width: "15%" }}>Source</th>
            <th className="master-table-th" style={{ width: "12%", textAlign: "center" }}>Status</th>
            <th className="master-table-th" style={{ width: "12%" }}>Effective From</th>
            <th className="master-table-th" style={{ width: "12%" }}>Created</th>
            {canManage && (
              <th className="master-table-th" style={{ width: "12%", textAlign: "center" }}>Actions</th>
            )}
          </tr>
        </thead>

        <tbody className="master-table-body">
          {currentPrices.length === 0 ? (
            <tr>
              <td colSpan={canManage ? 8 : 7}>
                <EmptyState
                  title={
                    searchQuery || fuelTypeFilter || statusFilter
                      ? 'No price records match your filters'
                      : 'No price records found'
                  }
                  subtitle={
                    searchQuery || fuelTypeFilter || statusFilter
                      ? 'Try adjusting your search or filters'
                      : 'Price records will appear here when you add fuel prices'
                  }
                />
              </td>
            </tr>
          ) : (
              currentPrices.map((price) => (
                <tr 
                  key={price.id} 
                  className="master-table-row"
                  style={{ opacity: price.isCurrent ? 1 : 0.6 }}
                >
                  <td className="master-table-td">
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '4px 10px',
                        borderRadius: '12px',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        backgroundColor: 
                          price.fuelType === 'PETROL' ? 'rgba(239, 68, 68, 0.15)' :
                          'rgba(234, 179, 8, 0.15)',
                        color:
                          price.fuelType === 'PETROL' ? '#ef4444' : '#eab308',
                      }}
                    >
                      {price.fuelType === 'PETROL' ? '⛽' : '🛢'} {price.fuelType}
                    </span>
                  </td>
                  <td className="master-table-td" style={{ textAlign: 'right', fontWeight: 700, fontSize: '14px' }}>
                    {formatCurrencyAmount(price.pricePerLiter)}
                  </td>
                  <td className="master-table-td" style={{ fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.7)' }}>
                    {price.currency}
                  </td>
                  <td className="master-table-td">
                    {price.source || '—'}
                  </td>
                  <td className="master-table-td" style={{ textAlign: 'center' }}>
                    {price.isCurrent ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          backgroundColor: 'rgba(34, 197, 94, 0.15)',
                          color: '#22c55e',
                        }}
                      >
                        <span style={{ fontSize: '8px' }}>●</span>
                        Current
                      </span>
                    ) : (
                      <span style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: '12px' }}>Historical</span>
                    )}
                  </td>
                  <td className="master-table-td">
                    {formatDate(price.effectiveFrom)}
                  </td>
                  <td className="master-table-td" style={{ color: 'rgba(255, 255, 255, 0.7)' }}>
                    {formatDate(price.createdAt)}
                  </td>
                  {canManage && (
                    <td className="master-table-td" style={{ textAlign: 'center' }}>
                      {price.isCurrent ? (
                        <Link
                          href={`/transport/fuel/prices/${price.id}`}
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
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                          Edit
                        </Link>
                      ) : (
                        <span style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: '12px' }}>—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
      </TableContainer>

      {filteredPrices.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredPrices.length}
          itemsPerPage={itemsPerPage}
          startItem={startIndex + 1}
          endItem={Math.min(endIndex, filteredPrices.length)}
          onPageChange={setCurrentPage}
        />
      )}
    </MasterTableWrapper>
  );
}
