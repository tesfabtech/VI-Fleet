'use client';

import '@/styles/kpi-cards-master.css';

type KPICardsProps = {
  liveTracking: number;
  movingNow: number;
  activeTrips: number;
  staleOrOffline: number;
};

// SVG Icon Components - 20x20px, currentColor for theming
const LocationIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="currentColor"/>
  </svg>
);

const TruckIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-9H17V12h4.46L19.5 9.5zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM20 8l3 4v5h-2c0 1.66-1.34 3-3 3s-3-1.34-3-3H9c0 1.66-1.34 3-3 3s-3-1.34-3-3H1V6c0-1.1.9-2 2-2h14v4h3z" fill="currentColor"/>
  </svg>
);

const RouteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" fill="currentColor"/>
  </svg>
);

const AlertIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" fill="currentColor"/>
  </svg>
);

/**
 * TrackingKPICards - Master Design Implementation
 * 
 * Structure: Label (top) → Value (middle) → Note (bottom) → Icon (top-right)
 * Follows KPI-MASTER-DESIGN-SPEC.md
 */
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
      note: 'Active GPS',
      icon: <LocationIcon />,
    },
    {
      label: 'Moving Now',
      value: movingNow,
      note: 'In motion',
      icon: <TruckIcon />,
    },
    {
      label: 'Active Trips',
      value: activeTrips,
      note: 'Ongoing journeys',
      icon: <RouteIcon />,
    },
    {
      label: 'Stale / Offline',
      value: staleOrOffline,
      note: 'Connection issues',
      icon: <AlertIcon />,
    },
  ];

  return (
    <div className="stats">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="kpi">
          <small>{kpi.label}</small>
          <b>{kpi.value.toLocaleString()}</b>
          <em>{kpi.note}</em>
          <i>
            <span className="icon">{kpi.icon}</span>
          </i>
        </div>
      ))}
    </div>
  );
}
