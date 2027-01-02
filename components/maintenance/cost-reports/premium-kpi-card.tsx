"use client";

import '@/styles/kpi-cards-master.css';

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

// SVG Icon Components - 20x20px, currentColor for theming
const PreventiveIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z" fill="currentColor"/>
  </svg>
);

const CorrectiveIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" fill="currentColor"/>
  </svg>
);

const TotalCostIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z" fill="currentColor"/>
  </svg>
);

const VerifiedRecordsIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" fill="currentColor"/>
  </svg>
);

/**
 * PremiumKPICard - Master Design Implementation v2.1
 * 
 * Structure: Label (top) → Value (middle) → Note (bottom) → Icon (top-right)
 * Follows KPI-MASTER-DESIGN-SPEC.md v2.1 (Compact)
 * Handles currency/unit separation for financial data
 */
export function PremiumKPICard({ label, value, note, icon, change }: PremiumKPICardProps) {
  // Format the note with change indicator if provided
  const formattedNote = change 
    ? `${note || ''} ${change.isPositive ? '↑' : '↓'} ${Math.abs(change.value).toFixed(1)}%`.trim()
    : note || '';

  // Split value and currency/unit (ETB, L, etc.)
  // Format is "ETB 12,345" or "12,345 L" - need to handle both
  const parts = value.trim().split(/\s+/);
  
  // Check if first part is currency (starts with letter) or last part is unit
  const firstPart = parts[0];
  const lastPart = parts[parts.length - 1];
  
  let numericValue: string;
  let unit: string;
  
  // If first part is non-numeric (like "ETB"), it's the currency
  if (isNaN(Number(firstPart.replace(/,/g, '')))) {
    unit = firstPart;
    numericValue = parts.slice(1).join(' ');
  } 
  // If last part is non-numeric (like "L"), it's the unit
  else if (parts.length > 1 && isNaN(Number(lastPart.replace(/,/g, '')))) {
    numericValue = parts.slice(0, -1).join(' ');
    unit = lastPart;
  }
  // Just a number, no unit
  else {
    numericValue = value;
    unit = '';
  }

  // Map label to icon
  const getIcon = () => {
    if (label.includes('Preventive')) return <PreventiveIcon />;
    if (label.includes('Corrective')) return <CorrectiveIcon />;
    if (label.includes('Total')) return <TotalCostIcon />;
    if (label.includes('Verified')) return <VerifiedRecordsIcon />;
    return icon;
  };

  return (
    <div className="kpi">
      <small>{label}</small>
      <b>
        {numericValue} <span style={{ fontSize: '14px', fontWeight: 400, opacity: 0.7 }}>{unit}</span>
      </b>
      <em>{formattedNote}</em>
      <i>
        <span className="icon">{getIcon()}</span>
      </i>
    </div>
  );
}
