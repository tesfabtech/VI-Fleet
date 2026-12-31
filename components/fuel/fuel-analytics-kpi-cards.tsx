'use client';

import type { FuelAnalyticsKPIs } from "@/lib/fuel/analytics-data";

type FuelAnalyticsKPICardsProps = {
  kpis: FuelAnalyticsKPIs;
  currency?: string;
};

export function FuelAnalyticsKPICards({ kpis, currency = "ETB" }: FuelAnalyticsKPICardsProps) {
  const formatCurrency = (value: number) => {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const formatChange = (change: number) => {
    const sign = change >= 0 ? '+' : '';
    return `${sign}${change.toFixed(1)}%`;
  };

  const cards = [
    {
      label: 'Total Fuel Expenditure',
      value: formatCurrency(kpis.totalExpenditure),
      unit: currency,
      description: `${kpis.purchaseCount} completed purchases`,
      change: kpis.expenditureChange,
      colorClass: 'fuel-kpi-icon-blue',
      valueClass: 'fuel-kpi-value-white',
    },
    {
      label: 'Total Fuel Purchased',
      value: formatCurrency(kpis.totalLiters),
      unit: 'Liters',
      description: `${kpis.purchaseCount} purchase records`,
      change: kpis.litersChange,
      colorClass: 'fuel-kpi-icon-teal',
      valueClass: 'fuel-kpi-value-teal',
    },
    {
      label: 'Petrol Expenditure',
      value: formatCurrency(kpis.petrolExpenditure),
      unit: currency,
      description: `${formatCurrency(kpis.petrolLiters)} liters purchased`,
      change: kpis.petrolChange,
      colorClass: 'fuel-kpi-icon-blue',
      valueClass: 'fuel-kpi-value-white',
    },
    {
      label: 'Diesel Expenditure',
      value: formatCurrency(kpis.dieselExpenditure),
      unit: currency,
      description: `${formatCurrency(kpis.dieselLiters)} liters purchased`,
      change: kpis.dieselChange,
      colorClass: 'fuel-kpi-icon-teal',
      valueClass: 'fuel-kpi-value-teal',
    },
  ];

  return (
    <div className="fuel-kpi-grid">
      {cards.map((card) => (
        <div
          key={card.label}
          className="fuel-kpi-card"
        >
          {/* Content - Centered */}
          <div className="fuel-kpi-content">
            <p className="fuel-kpi-label">{card.label}</p>
            <p className={`fuel-kpi-value ${card.valueClass}`}>{card.value}</p>
            <p className="fuel-kpi-subtitle">{card.unit}</p>
          </div>

          {/* Bottom Description */}
          <div className="fuel-kpi-footer">
            <div className="fuel-kpi-description">
              {card.description}
            </div>
            <div className={`fuel-kpi-change ${card.change >= 0 ? 'fuel-kpi-change-positive' : 'fuel-kpi-change-negative'}`}>
              {formatChange(card.change)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
