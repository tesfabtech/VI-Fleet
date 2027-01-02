'use client';

import '@/styles/kpi-cards-master.css';

type VehicleKPICardsProps = {
  total: number;
  available: number;
  assigned: number;
  maintenance: number;
};

// SVG Icon Components - 20x20px, currentColor for theming
const TotalVehiclesIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M4 15.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14v-2H7.5c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14H16c2.21 0 4-1.79 4-4s-1.79-4-4-4H8.77l-2-2H4.5v.5L6 6H4c-1.1 0-2 .9-2 2v5c0 1.1.9 2 2 2h6.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5H4z" fill="currentColor"/>
  </svg>
);

const AvailableVehiclesIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-9H17V12h4.46L19.5 9.5zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM20 8l3 4v5h-2c0 1.66-1.34 3-3 3s-3-1.34-3-3H9c0 1.66-1.34 3-3 3s-3-1.34-3-3H1V6c0-1.1.9-2 2-2h14v4h3z" fill="currentColor"/>
    <circle cx="12" cy="9" r="2" fill="currentColor" opacity="0.5"/>
  </svg>
);

const AssignedVehiclesIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" fill="currentColor"/>
  </svg>
);

const MaintenanceIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z" fill="currentColor"/>
  </svg>
);

/**
 * VehicleKPICards - Master Design Implementation v2.1
 * 
 * Structure: Label (top) → Value (middle) → Note (bottom) → Icon (top-right)
 * Follows KPI-MASTER-DESIGN-SPEC.md v2.1 (Compact)
 */
export function VehicleKPICards({
  total,
  available,
  assigned,
  maintenance,
}: VehicleKPICardsProps) {
  const kpis = [
    {
      label: 'Total Vehicles',
      value: total,
      note: 'All registered',
      icon: <TotalVehiclesIcon />,
    },
    {
      label: 'Available',
      value: available,
      note: 'Ready now',
      icon: <AvailableVehiclesIcon />,
    },
    {
      label: 'Assigned',
      value: assigned,
      note: 'On trips',
      icon: <AssignedVehiclesIcon />,
    },
    {
      label: 'Maintenance',
      value: maintenance,
      note: 'Under service',
      icon: <MaintenanceIcon />,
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
