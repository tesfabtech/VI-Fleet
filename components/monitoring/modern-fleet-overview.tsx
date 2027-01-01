"use client";

import Link from "next/link";
import "./monitoring-master.css";

interface ModernFleetOverviewProps {
  totalVehicles: number;
  activeVehicles: number;
  idleVehicles: number;
  offlineVehicles: number;
  inactiveVehicles: number;
  openAlerts: number;
}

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
      title: "Active Vehicles",
      value: activeVehicles,
      description: "Currently operating or moving",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      ),
    },
    {
      title: "Idle Vehicles",
      value: idleVehicles,
      description: "Stationary with operation evidence",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
    },
    {
      title: "Offline Vehicles",
      value: offlineVehicles,
      description: "GPS communication unavailable",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="1" y1="1" x2="23" y2="23" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M16.72 11.06A10.94 10.94 0 0119 12.55M5 12.55a10.94 10.94 0 015.17-2.39M10.71 5.05A16 16 0 0119.07 10.5M12 12l.01.01M8 16H9a4 4 0 004-4V6" />
        </svg>
      ),
    },
    {
      title: "Inactive Vehicles",
      value: inactiveVehicles,
      description: "Prolonged non-operation",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
        </svg>
      ),
    },
  ];

  return (
    <div className="monitoring-kpi-grid">
      {cards.map((card) => (
        <div key={card.title} className="monitoring-kpi-card">
          <div className="monitoring-kpi-icon">
            {card.icon}
          </div>
          <div className="monitoring-kpi-content">
            <div className="monitoring-kpi-label">{card.title}</div>
            <div className="monitoring-kpi-value">{card.value}</div>
            <div className="monitoring-kpi-description">{card.description}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
