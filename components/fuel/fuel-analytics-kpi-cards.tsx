'use client';

import '@/styles/kpi-cards-master.css';
import type { FuelAnalyticsKPIs } from "@/lib/fuel/analytics-data";

type FuelAnalyticsKPICardsProps = {
  kpis: FuelAnalyticsKPIs;
  currency?: string;
};

// SVG Icon Components - 20x20px, currentColor for theming
const TotalExpenditureIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z" fill="currentColor"/>
  </svg>
);

const TotalLitersIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2c-5.33 4.55-8 8.48-8 11.8 0 4.98 3.8 8.2 8 8.2s8-3.22 8-8.2c0-3.32-2.67-7.25-8-11.8zm0 18c-3.35 0-6-2.57-6-6.2 0-2.34 1.95-5.44 6-9.14 4.05 3.7 6 6.79 6 9.14 0 3.63-2.65 6.2-6 6.2z" fill="currentColor"/>
  </svg>
);

const PetrolIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M19.77 7.23l.01-.01-3.72-3.72L15 4.56l2.11 2.11c-.94.36-1.61 1.26-1.61 2.33 0 1.38 1.12 2.5 2.5 2.5.36 0 .69-.08 1-.21v7.21c0 .55-.45 1-1 1s-1-.45-1-1V14c0-1.1-.9-2-2-2h-1V5c0-1.1-.9-2-2-2H6c-1.1 0-2 .9-2 2v16h10v-7.5h1.5v5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V9c0-.69-.28-1.32-.73-1.77zM12 10H6V5h6v5zm6 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z" fill="currentColor"/>
  </svg>
);

const DieselIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M19.77 7.23l.01-.01-3.72-3.72L15 4.56l2.11 2.11c-.94.36-1.61 1.26-1.61 2.33 0 1.38 1.12 2.5 2.5 2.5.36 0 .69-.08 1-.21v7.21c0 .55-.45 1-1 1s-1-.45-1-1V14c0-1.1-.9-2-2-2h-1V5c0-1.1-.9-2-2-2H6c-1.1 0-2 .9-2 2v16h10v-7.5h1.5v5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V9c0-.69-.28-1.32-.73-1.77zM12 10H6V5h6v5zm6 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z" fill="currentColor"/>
    <circle cx="9" cy="7.5" r="1.5" fill="currentColor"/>
  </svg>
);

/**
 * FuelAnalyticsKPICards - Master Design Implementation v2.1
 * 
 * Structure: Label (top) → Value (middle) → Note (bottom) → Icon (top-right)
 * Follows KPI-MASTER-DESIGN-SPEC.md v2.1 (Compact)
 * Note: Values may contain currency symbols and longer text - font scaling handled by master CSS
 */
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
      amount: formatCurrency(kpis.totalExpenditure),
      unit: currency,
      note: `${kpis.purchaseCount} purchases, ${formatChange(kpis.expenditureChange)}`,
      icon: <TotalExpenditureIcon />,
    },
    {
      label: 'Total Fuel Purchased',
      amount: formatCurrency(kpis.totalLiters),
      unit: 'L',
      note: `${kpis.purchaseCount} records, ${formatChange(kpis.litersChange)}`,
      icon: <TotalLitersIcon />,
    },
    {
      label: 'Petrol Expenditure',
      amount: formatCurrency(kpis.petrolExpenditure),
      unit: currency,
      note: `${formatCurrency(kpis.petrolLiters)} liters, ${formatChange(kpis.petrolChange)}`,
      icon: <PetrolIcon />,
    },
    {
      label: 'Diesel Expenditure',
      amount: formatCurrency(kpis.dieselExpenditure),
      unit: currency,
      note: `${formatCurrency(kpis.dieselLiters)} liters, ${formatChange(kpis.dieselChange)}`,
      icon: <DieselIcon />,
    },
  ];

  return (
    <div className="stats">
      {cards.map((card) => (
        <div key={card.label} className="kpi">
          <small>{card.label}</small>
          <b>
            {card.amount} <span style={{ fontSize: '14px', fontWeight: 400, opacity: 0.7 }}>{card.unit}</span>
          </b>
          <em>{card.note}</em>
          <i>
            <span className="icon">{card.icon}</span>
          </i>
        </div>
      ))}
    </div>
  );
}
