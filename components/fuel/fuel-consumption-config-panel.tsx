"use client";

import Link from "next/link";
import "../../app/transport/fuel/fuel-pages.css";

// SVG Icon Components
function CarIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <path d="M9 17h6" />
      <circle cx="17" cy="17" r="2" />
    </svg>
  );
}

function BusIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d="M8 6v6" />
      <path d="M15 6v6" />
      <path d="M2 12h19.6" />
      <path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="16" cy="18" r="2" />
    </svg>
  );
}

function BatteryIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <rect width="16" height="10" x="2" y="7" rx="2" ry="2" />
      <line x1="22" x2="22" y1="11" y2="13" />
      <line x1="6" x2="6" y1="11" y2="13" />
      <line x1="10" x2="10" y1="11" y2="13" />
      <line x1="14" x2="14" y1="11" y2="13" />
    </svg>
  );
}

function EditIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

type FuelConsumptionConfigData = {
  smallVehicleConsumptionLPer100Km: number | null;
  largeVehicleConsumptionLPer100Km: number | null;
  fuelReservePercent: number | null;
  updatedAt: Date | null;
  updatedByName: string | null;
};

type FuelConsumptionConfigPanelProps = {
  config: FuelConsumptionConfigData;
  canEdit: boolean;
  organizationId: string;
};

export function FuelConsumptionConfigPanel({ config, canEdit, organizationId }: FuelConsumptionConfigPanelProps) {
  const formatDate = (date: Date | null) => {
    if (!date) return "Never";
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  };

  const configurations = [
    {
      icon: <CarIcon style={{ color: '#4388e8' }} />,
      iconBg: '#4388e815',
      iconColor: '#4388e8',
      label: 'Small Vehicle Consumption',
      value: config.smallVehicleConsumptionLPer100Km,
      unit: 'L/100 km',
      description: 'Applied to vehicles with fewer than 20 seats',
    },
    {
      icon: <BusIcon style={{ color: '#27a58f' }} />,
      iconBg: '#27a58f15',
      iconColor: '#27a58f',
      label: 'Large Vehicle Consumption',
      value: config.largeVehicleConsumptionLPer100Km,
      unit: 'L/100 km',
      description: 'Applied to vehicles with 20 or more seats',
    },
    {
      icon: <BatteryIcon style={{ color: '#f59e0b' }} />,
      iconBg: '#f59e0b15',
      iconColor: '#f59e0b',
      label: 'Reserve Allowance',
      value: config.fuelReservePercent,
      unit: '%',
      description: 'Additional allowance over calculated base fuel quantity',
    },
  ];

  return (
    <section className="fuel-price-history-container">
      <div className="fuel-config-header">
        <div>
          <h2 className="fuel-price-history-title fuel-config-title">
            Fuel Consumption Configuration
          </h2>
          <p className="fuel-chart-subtitle">
            Default fuel consumption rates and reserve allowance for trip fuel calculations
          </p>
        </div>

        {canEdit && (
          <Link
            href={`/transport/fuel/prices/config?organizationId=${organizationId}`}
            className="fuel-btn-primary"
          >
            <EditIcon />
            Edit Configuration
          </Link>
        )}
      </div>

      <div className="fuel-config-grid">
        {configurations.map((item, index) => (
          <div
            key={index}
            className="fuel-config-card"
          >
            <div className="fuel-config-card-content">
              <div
                className="fuel-price-icon-container"
                style={{
                  backgroundColor: item.iconBg,
                }}
              >
                {item.icon}
              </div>
              <div className="fuel-config-card-text">
                <div className="fuel-price-label fuel-config-label">
                  {item.label}
                </div>
                <div className={`fuel-config-value-large`} style={{ color: item.iconColor }}>
                  {item.value !== null ? item.value.toFixed(2) : '—'}
                  <span className="fuel-price-unit fuel-config-unit">
                    {item.unit}
                  </span>
                </div>
                <div className="fuel-config-description">
                  {item.description}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {config.updatedAt && (
        <div className="fuel-config-footer">
          <span>
            Last updated: <strong className="fuel-config-strong">{formatDate(config.updatedAt)}</strong>
          </span>
          {config.updatedByName && (
            <>
              <span>•</span>
              <span>
                by <strong className="fuel-config-strong">{config.updatedByName}</strong>
              </span>
            </>
          )}
        </div>
      )}
    </section>
  );
}
