"use client";

import '@/styles/kpi-cards-master.css';

interface ModernFleetOverviewProps {
  totalVehicles: number;
  activeVehicles: number;
  idleVehicles: number;
  offlineVehicles: number;
  inactiveVehicles: number;
  openAlerts: number;
}

// SVG Icon Components - 20x20px, currentColor for theming
const ActiveVehicleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-9H17V12h4.46L19.5 9.5zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM20 8l3 4v5h-2c0 1.66-1.34 3-3 3s-3-1.34-3-3H9c0 1.66-1.34 3-3 3s-3-1.34-3-3H1V6c0-1.1.9-2 2-2h14v4h3z" fill="currentColor"/>
  </svg>
);

const IdleVehicleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" fill="currentColor"/>
    <circle cx="12" cy="12" r="3" fill="currentColor"/>
  </svg>
);

const OfflineVehicleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" fill="currentColor"/>
  </svg>
);

const InactiveVehicleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 11H7v-2h10v2z" fill="currentColor"/>
  </svg>
);

export function ModernFleetOverview({
  totalVehicles,
  activeVehicles,
  idleVehicles,
  offlineVehicles,
  inactiveVehicles,
  openAlerts,
}: ModernFleetOverviewProps) {
  const cards = [
    {
      label: "Active Vehicles",
      value: activeVehicles,
      note: "Currently operating",
      icon: <ActiveVehicleIcon />,
    },
    {
      label: "Idle Vehicles",
      value: idleVehicles,
      note: "Stationary operation",
      icon: <IdleVehicleIcon />,
    },
    {
      label: "Offline Vehicles",
      value: offlineVehicles,
      note: "GPS unavailable",
      icon: <OfflineVehicleIcon />,
    },
    {
      label: "Inactive Vehicles",
      value: inactiveVehicles,
      note: "Prolonged non-operation",
      icon: <InactiveVehicleIcon />,
    },
  ];

  return (
    <div className="stats">
      {cards.map((card) => (
        <div key={card.label} className="kpi">
          <small>{card.label}</small>
          <b>{card.value}</b>
          <em>{card.note}</em>
          <i>
            <span className="icon">{card.icon}</span>
          </i>
        </div>
      ))}
    </div>
  );
}
