'use client';

import './tracking-kpi-cards.css';

type KPICardsProps = {
  liveTracking: number;
  movingNow: number;
  activeTrips: number;
  staleOrOffline: number;
};

export function TrackingKPICards({
  liveTracking,
  movingNow,
  activeTrips,
  staleOrOffline,
}: KPICardsProps) {
  const kpis = [
    {
      label: 'Live Tracking',
      value: liveTracking,
      description: 'Vehicles with active GPS',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="10" r="3"/>
          <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 7 8 11.7z"/>
        </svg>
      ),
    },
    {
      label: 'Moving Now',
      value: movingNow,
      description: 'Vehicles in motion',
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
      label: 'Active Trips',
      value: activeTrips,
      description: 'On assigned journeys',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/>
          <polyline points="17 6 23 6 23 12"/>
        </svg>
      ),
    },
    {
      label: 'Stale / Offline',
      value: staleOrOffline,
      description: 'GPS connection issues',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
        </svg>
      ),
    },
  ];

  return (
    <section className="tracking-kpi-section">
      <div className="tracking-kpi-grid">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="tracking-kpi-card">
            <div className="tracking-kpi-icon">
              {kpi.icon}
            </div>
            <div className="tracking-kpi-content">
              <div className="tracking-kpi-label">{kpi.label}</div>
              <div className="tracking-kpi-value">{kpi.value.toLocaleString()}</div>
              <div className="tracking-kpi-description">{kpi.description}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
