'use client';

import '@/styles/kpi-cards-master.css';

type KPICardsProps = {
  totalRecords: number;
  scheduled: number;
  upcoming: number;
  overdue: number;
  expenditure: string;
  currency: string;
};

// SVG Icon Components - 20x20px, currentColor for theming
const TotalRecordsIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z" fill="currentColor"/>
  </svg>
);

const ScheduledIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z" fill="currentColor"/>
  </svg>
);

const UpcomingIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" fill="currentColor"/>
    <path d="M12.5 7H11v6l5.25 3.15.75-1.23-4.5-2.67z" fill="currentColor"/>
  </svg>
);

const OverdueIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" fill="currentColor"/>
  </svg>
);

/**
 * MaintenanceKPICards - Master Design Implementation v2.1
 * 
 * Structure: Label (top) → Value (middle) → Note (bottom) → Icon (top-right)
 * Follows KPI-MASTER-DESIGN-SPEC.md v2.1 (Compact)
 */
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
      note: 'Selected period',
      icon: <TotalRecordsIcon />,
    },
    {
      label: 'Scheduled',
      value: scheduled.toLocaleString(),
      note: 'Preventive schedules',
      icon: <ScheduledIcon />,
    },
    {
      label: 'Upcoming',
      value: upcoming.toLocaleString(),
      note: 'Approaching service',
      icon: <UpcomingIcon />,
    },
    {
      label: 'Overdue',
      value: overdue.toLocaleString(),
      note: 'Past due',
      icon: <OverdueIcon />,
    },
  ];

  return (
    <div className="stats">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="kpi">
          <small>{kpi.label}</small>
          <b>{kpi.value}</b>
          <em>{kpi.note}</em>
          <i>
            <span className="icon">{kpi.icon}</span>
          </i>
        </div>
      ))}
    </div>
  );
}
