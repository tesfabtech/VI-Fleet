'use client';

import '@/styles/kpi-cards-master.css';

type KPICardsProps = {
  readyToSchedule: number;
  scheduled: number;
  inProgress: number;
  interruptions: number;
  completed: number;
};

// SVG Icon Components - 20x20px, currentColor for theming
const ReadyToScheduleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z" fill="currentColor"/>
  </svg>
);

const ScheduledIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" fill="currentColor"/>
    <path d="M12.5 7H11v6l5.25 3.15.75-1.23-4.5-2.67z" fill="currentColor"/>
  </svg>
);

const InProgressIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-9H17V12h4.46L19.5 9.5zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM20 8l3 4v5h-2c0 1.66-1.34 3-3 3s-3-1.34-3-3H9c0 1.66-1.34 3-3 3s-3-1.34-3-3H1V6c0-1.1.9-2 2-2h14v4h3z" fill="currentColor"/>
  </svg>
);

const CompletedIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z" fill="currentColor"/>
  </svg>
);

/**
 * TripsKPICards - Master Design Implementation v2.1
 * 
 * Structure: Label (top) → Value (middle) → Note (bottom) → Icon (top-right)
 * Follows KPI-MASTER-DESIGN-SPEC.md v2.1 (Compact)
 */
export function TripsKPICards({
  readyToSchedule,
  scheduled,
  inProgress,
  interruptions,
  completed,
}: KPICardsProps) {
  const kpis = [
    {
      label: 'Ready to schedule',
      value: readyToSchedule,
      note: 'Awaiting assignment',
      icon: <ReadyToScheduleIcon />,
    },
    {
      label: 'Scheduled',
      value: scheduled,
      note: 'Awaiting departure',
      icon: <ScheduledIcon />,
    },
    {
      label: 'In progress',
      value: inProgress,
      note: 'On road',
      icon: <InProgressIcon />,
    },
    {
      label: 'Completed',
      value: completed,
      note: 'Closeout reports',
      icon: <CompletedIcon />,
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
