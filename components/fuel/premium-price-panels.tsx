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
          marginBottom: '20px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className={`fuel-price-icon-container fuel-price-icon-${type}`}>
              {icon}
            </div>
            <div>
              <div className="fuel-price-label">
                {type === 'petrol' ? 'Petrol' : 'Diesel'}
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
        <div style={{ marginBottom: '16px', flex: 1 }}>
          <div className={`fuel-price-value-large fuel-price-value-${type}`}>
            {formatPrice(data.currentPrice)}
          </div>
          <div className="fuel-price-unit">
            {data.currency} / Liter
          </div>
        </div>

        {/* Bottom Section */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          {/* Price Movement */}
          {data.priceMovement !== null && (
            <div className={`fuel-price-movement-badge ${data.priceMovement >= 0 ? 'fuel-price-movement-up' : 'fuel-price-movement-down'}`}>
              <span style={{ fontSize: '14px' }}>
                {data.priceMovement >= 0 ? '↑' : '↓'}
              </span>
              <span>
                {Math.abs(data.priceMovement).toFixed(2)}%
              </span>
            </div>
          )}

          {/* Effective Date */}
          <div className="fuel-price-effective-date">
            Effective {formatDate(data.effectiveDate)}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fuel-price-panels-container">
      {renderPricePanel(petrolData, 'petrol', '#4388e8', '⛽')}
      {renderPricePanel(dieselData, 'diesel', '#27a58f', '🛢')}
    </div>
  );
}
