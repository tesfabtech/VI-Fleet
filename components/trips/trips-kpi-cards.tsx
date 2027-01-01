'use client';

import '@/app/transport/trips/trips-page.css';

type KPICardsProps = {
  readyToSchedule: number;
  scheduled: number;
  inProgress: number;
  interruptions: number;
  completed: number;
};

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
      description: 'Awaiting vehicle and driver',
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
      label: 'Scheduled',
      value: scheduled,
      description: 'Awaiting departure',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <polyline points="12 6 12 12 16 14"/>
        </svg>
      ),
    },
    {
      label: 'In progress',
      value: inProgress,
      description: 'On the road',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="1" y="3" width="15" height="13"/>
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
          <circle cx="5.5" cy="18.5" r="2.5"/>
          <circle cx="18.5" cy="18.5" r="2.5"/>
        </svg>
      ),
    },
    {
      label: 'Completed',
      value: completed,
      description: 'Closeout reports',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      ),
    },
  ];

  return (
    <section className="trips-kpi-section">
      <div className="trips-kpi-strip">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="trips-kpi-card">
            <div className="trips-kpi-icon">
              {kpi.icon}
            </div>
            <div className="trips-kpi-content">
              <div className="trips-kpi-label">{kpi.label}</div>
              <div className="trips-kpi-value">{kpi.value}</div>
              <div className="trips-kpi-description">{kpi.description}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
