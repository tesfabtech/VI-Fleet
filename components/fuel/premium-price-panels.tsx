'use client';

import Link from "next/link";
import type { CurrentPriceData } from "@/lib/fuel/price-analytics-data";
import "../../app/transport/fuel/fuel-pages.css";

type PremiumPricePanelsProps = {
  petrolData: CurrentPriceData | null;
  dieselData: CurrentPriceData | null;
  canManage: boolean;
};

export function PremiumPricePanels({ petrolData, dieselData, canManage }: PremiumPricePanelsProps) {
  const formatPrice = (price: number) => {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  };

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(date);
  };

  const renderPricePanel = (
    data: CurrentPriceData | null,
    type: 'petrol' | 'diesel',
    color: string,
    icon: string
  ) => {
    if (!data) {
      return (
        <div className="fuel-price-panel-empty">
          <div style={{
            fontSize: '48px',
            opacity: 0.15,
            marginBottom: '12px',
          }}>
            {icon}
          </div>
          <div style={{
            fontSize: '15px',
            fontWeight: 700,
            color: 'var(--text)',
            marginBottom: '6px',
          }}>
            No {type === 'petrol' ? 'Petrol' : 'Diesel'} Price
          </div>
          <div style={{
            fontSize: '12px',
            color: 'var(--muted)',
            marginBottom: '16px',
            textAlign: 'center',
          }}>
            No current price configured
          </div>
          {canManage && (
            <Link
              href="/transport/fuel/prices/new"
              className="fuel-btn-primary"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add Price
            </Link>
          )}
        </div>
      );
    }

    return (
      <div className={`fuel-price-panel fuel-price-panel-${type}`}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          marginBottom: '16px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className={`fuel-price-icon-container fuel-price-icon-${type}`}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                {type === 'petrol' ? (
                  <path d="M19.77 7.23l.01-.01-3.72-3.72L15 4.56l2.11 2.11c-.94.36-1.61 1.26-1.61 2.33 0 1.38 1.12 2.5 2.5 2.5.36 0 .69-.08 1-.21v7.21c0 .55-.45 1-1 1s-1-.45-1-1V14c0-1.1-.9-2-2-2h-1V5c0-1.1-.9-2-2-2H6c-1.1 0-2 .9-2 2v16h10v-7.5h1.5v5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V9c0-.69-.28-1.32-.73-1.77zM12 10H6V5h6v5zm6 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z"/>
                ) : (
                  <path d="M19.77 7.23l.01-.01-3.72-3.72L15 4.56l2.11 2.11c-.94.36-1.61 1.26-1.61 2.33 0 1.38 1.12 2.5 2.5 2.5.36 0 .69-.08 1-.21v7.21c0 .55-.45 1-1 1s-1-.45-1-1V14c0-1.1-.9-2-2-2h-1V5c0-1.1-.9-2-2-2H6c-1.1 0-2 .9-2 2v16h10v-7.5h1.5v5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V9c0-.69-.28-1.32-.73-1.77zM12 10H6V5h6v5zm6 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z">
                    <circle cx="9" cy="7.5" r="1.2" fill="currentColor"/>
                  </path>
                )}
              </svg>
            </div>
            <div>
              <div className="fuel-price-label">
                {type === 'petrol' ? 'PETROL' : 'DIESEL'}
              </div>
              <div className="fuel-price-sublabel">
                Current Price
              </div>
            </div>
          </div>
          {canManage && (
            <Link
              href={`/transport/fuel/prices/new`}
              className="fuel-btn-secondary"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              Update
            </Link>
          )}
        </div>

        {/* Price Display */}
        <div style={{ marginBottom: '12px', flex: 1 }}>
          <div className={`fuel-price-value-large fuel-price-value-${type}`} style={{ fontSize: '42px', fontWeight: 700, lineHeight: 1 }}>
            {formatPrice(data.currentPrice)}
          </div>
          <div className="fuel-price-unit" style={{ fontSize: '13px', marginTop: '4px' }}>
            {data.currency} / LITER
          </div>
        </div>

        {/* Bottom Section */}
        <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', gap: '12px', width: '100%' }}>
          {/* Effective Date */}
          <div className="fuel-price-effective-date" style={{ fontSize: '12px' }}>
            Effective {formatDate(data.effectiveDate)}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fuel-price-panels-container">
      {renderPricePanel(petrolData, 'petrol', '#4388e8', '⛽')}
      {renderPricePanel(dieselData, 'diesel', '#27a58f', '⛽')}
    </div>
  );
}
