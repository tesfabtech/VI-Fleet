'use client';

import Link from "next/link";
import { useEffect, useState } from "react";
import "../../app/transport/fuel/fuel-pages.css";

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

type PriceHistoryTableProps = {
  prices: PriceRecord[];
  canManage: boolean;
};

// Inline styles for price history table rows
const priceHistoryRowStyles = `
  .price-history-row {
    border-bottom: 1px solid var(--border);
    transition: background-color 0.2s ease;
    background-color: transparent;
  }
  .price-history-row.last-row {
    border-bottom: none;
  }
`;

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

export function PriceHistoryTable({ prices, canManage }: PriceHistoryTableProps) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const checkTheme = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    checkTheme();
    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  if (prices.length === 0) {
    return (
      <div style={{
        padding: '60px 24px',
        textAlign: 'center',
      }}>
        <div style={{
          fontSize: '52px',
          marginBottom: '16px',
          opacity: 0.12,
        }}>
          📊
        </div>
        <div style={{
          fontSize: '16px',
          fontWeight: 700,
          color: 'var(--text)',
          marginBottom: '8px',
        }}>
          No price records found
        </div>
        <div style={{
          fontSize: '13px',
          color: 'var(--muted)',
        }}>
          Try adjusting your filters or add a new fuel price
        </div>
      </div>
    );
  }

  return (
    <div className="fuel-price-table-wrapper">
      <table className="fuel-price-table">
        <thead>
          <tr>
            <th>Fuel Type</th>
            <th style={{ textAlign: 'right' }}>Price per Liter</th>
            <th>Currency</th>
            <th>Source</th>
            <th style={{ textAlign: 'center' }}>Status</th>
            <th>Effective From</th>
            <th>Created</th>
            {canManage && (
              <th style={{ textAlign: 'right' }}>Actions</th>
            )}
          </tr>
        </thead>
        <tbody>
          {prices.map((p) => (
            <tr 
              key={p.id}
              className={!p.isCurrent ? 'fuel-price-row-outdated' : ''}
            >
              <td>
                <div className={`fuel-type-badge fuel-type-badge-${p.fuelType.toLowerCase()}`}>
                  {p.fuelType === 'PETROL' ? '⛽' : '🛢'} {p.fuelType}
                </div>
              </td>
              <td style={{ 
                textAlign: 'right',
                fontWeight: 700,
                fontSize: '15px',
                color: 'var(--text)',
              }}>
                {formatCurrencyAmount(p.pricePerLiter)}
              </td>
              <td style={{ 
                color: 'var(--muted)',
                fontSize: '12px',
                fontWeight: 600,
              }}>
                {p.currency}
              </td>
              <td style={{ color: 'var(--text)' }}>
                {p.source || "—"}
              </td>
              <td style={{ textAlign: 'center' }}>
                {p.isCurrent ? (
                  <div className="fuel-status-badge fuel-status-current">
                    <span style={{ fontSize: '8px' }}>●</span>
                    Current
                  </div>
                ) : (
                  <span style={{ 
                    color: 'var(--muted)',
                    fontSize: '12px',
                  }}>
                    —
                  </span>
                )}
              </td>
              <td style={{ color: 'var(--text)' }}>
                {formatDate(p.effectiveFrom)}
              </td>
              <td style={{ color: 'var(--muted)' }}>
                {formatDate(p.createdAt)}
              </td>
              {canManage && (
                <td style={{ textAlign: 'right' }}>
                  {p.isCurrent ? (
                    <Link
                      href={`/transport/fuel/prices/${p.id}`}
                      className="fuel-btn-secondary"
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
                    <span style={{ 
                      color: '#94a6c6',
                      fontSize: '12px',
                    }}>
                      —
                    </span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
