'use client';

import './maintenance-kpi-cards.css';

type KPICardsProps = {
  totalRecords: number;
  scheduled: number;
  upcoming: number;
  overdue: number;
  expenditure: string;
  currency: string;
};

export function MaintenanceKPICards({
  totalRecords,
  scheduled,
  upcoming,
  overdue,
  expenditure,
  currency,
}: KPICardsProps) {
  const kpis = [
    {
      label: 'Total Records',
      value: totalRecords.toLocaleString(),
      description: 'Records in selected period',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/>
          <line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
      ),
    },
    {
      label: 'Scheduled',
      value: scheduled.toLocaleString(),
      description: 'Preventive schedules',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
          <line x1="16" y1="2" x2="16" y2="6"/>
          <line x1="8" y1="2" x2="8" y2="6"/>
          <line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
      ),
    },
    {
      label: 'Upcoming',
      value: upcoming.toLocaleString(),
      description: 'Vehicles approaching service',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <polyline points="12 6 12 12 16 14"/>
        </svg>
      ),
    },
    {
      label: 'Overdue',
      value: overdue.toLocaleString(),
      description: 'Vehicles past service date',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      ),
    },
  ];

  return (
    <section className="maintenance-kpi-section">
      <div className="maintenance-kpi-grid">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="maintenance-kpi-card">
            <div className="maintenance-kpi-icon">
              {kpi.icon}
            </div>
            <div className="maintenance-kpi-content">
              <div className="maintenance-kpi-label">{kpi.label}</div>
              <div className="maintenance-kpi-value">{kpi.value}</div>
              <div className="maintenance-kpi-description">{kpi.description}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
