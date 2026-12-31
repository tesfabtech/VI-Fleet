'use client';

import '@/app/transport/fuel/fuel-pages.css';

type FuelRequestSummaryCardsProps = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
};

export function FuelRequestSummaryCards({
  total,
  pending,
  approved,
  rejected,
}: FuelRequestSummaryCardsProps) {
  const cards = [
    {
      label: 'Total Requests',
      value: total,
      description: 'All fuel requests',
      colorClass: 'fuel-kpi-value-white',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="9" y1="15" x2="15" y2="15" />
          <line x1="9" y1="11" x2="15" y2="11" />
        </svg>
      ),
    },
    {
      label: 'Pending Approval',
      value: pending,
      description: 'Awaiting review',
      colorClass: 'fuel-kpi-value-amber',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
    },
    {
      label: 'Approved',
      value: approved,
      description: 'Ready for purchase',
      colorClass: 'fuel-kpi-value-teal',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      ),
    },
    {
      label: 'Rejected',
      value: rejected,
      description: 'Not approved',
      colorClass: 'fuel-kpi-value-white',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="15" y1="9" x2="9" y2="15" />
          <line x1="9" y1="9" x2="15" y2="15" />
        </svg>
      ),
    },
  ];

  return (
    <div className="fuel-kpi-grid">
      {cards.map((card) => (
        <div key={card.label} className="fuel-kpi-card">
          {/* Small blue outline icon at top-left - VI-Fleet master standard */}
          <div className="fuel-kpi-icon">{card.icon}</div>
          
          {/* KPI content below icon - full width */}
          <div className="fuel-kpi-content">
            <p className="fuel-kpi-label">{card.label}</p>
            <p className={`fuel-kpi-value ${card.colorClass}`}>{card.value}</p>
            <p className="fuel-kpi-subtitle">{card.description}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
