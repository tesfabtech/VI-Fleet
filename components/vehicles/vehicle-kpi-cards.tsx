'use client';

import '@/app/transport/vehicles/vehicles-page.css';

type VehicleKPICardsProps = {
  total: number;
  available: number;
  assigned: number;
  maintenance: number;
};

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
      description: 'All registered vehicles',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="1" y="3" width="15" height="13" />
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
          <circle cx="5.5" cy="18.5" r="2.5" />
          <circle cx="18.5" cy="18.5" r="2.5" />
        </svg>
      ),
    },
    {
      label: 'Available',
      value: available,
      description: 'Ready for assignment',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      ),
    },
    {
      label: 'Assigned',
      value: assigned,
      description: 'Currently on trips',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
    },
    {
      label: 'Maintenance',
      value: maintenance,
      description: 'Under service',
      icon: (
        <svg className="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="#EFAE48" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="vehicles-kpi-grid">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="vehicles-kpi-card">
          {/* Icon - top left */}
          <div className="vehicles-kpi-icon">{kpi.icon}</div>
          
          {/* Content */}
          <div className="vehicles-kpi-content">
            <div className="vehicles-kpi-label">{kpi.label}</div>
            <div className="vehicles-kpi-value">{kpi.value}</div>
            <div className="vehicles-kpi-description">{kpi.description}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
