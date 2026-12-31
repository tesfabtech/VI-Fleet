"use client";

type PremiumKPICardProps = {
  label: string;
  value: string;
  note?: string;
  icon: React.ReactNode;
  change?: {
    value: number;
    isPositive: boolean;
  };
};

export function PremiumKPICard({ label, value, note, icon, change }: PremiumKPICardProps) {
  // Split currency from number (e.g., "ETB 50,000" -> ["ETB", "50,000"])
  const valueParts = value.split(' ');
  const currency = valueParts[0];
  const amount = valueParts.slice(1).join(' ');
  
  return (
    <div className="fuel-kpi-card">
      {/* Icon at top-left */}
      <div className="fuel-kpi-icon">{icon}</div>
      
      {/* Content below icon */}
      <div className="fuel-kpi-content">
        <p className="fuel-kpi-label">{label}</p>
        <div className="fuel-kpi-value">
          <span className="fuel-kpi-amount">{amount || value}</span>
          <span className="fuel-kpi-currency">{currency}</span>
        </div>
        {note && <p className="fuel-kpi-subtitle">{note}</p>}
        {change && (
          <div className={`fuel-kpi-change ${change.isPositive ? 'positive' : 'negative'}`}>
            {change.isPositive ? '↑' : '↓'} {Math.abs(change.value).toFixed(1)}%
          </div>
        )}
      </div>
    </div>
  );
}
