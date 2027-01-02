'use client';

import '@/styles/kpi-cards-master.css';

type FuelRequestSummaryCardsProps = {
  total: number;
  pendingApproval: number;
  approved: number;
  purchased: number;
  rejected: number;
};

// SVG Icon Components - 20x20px, currentColor for theming
const TotalRequestsIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z" fill="currentColor"/>
  </svg>
);

const PendingApprovalIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" fill="currentColor"/>
    <path d="M12.5 7H11v6l5.25 3.15.75-1.23-4.5-2.67z" fill="currentColor"/>
  </svg>
);

const ApprovedIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" fill="currentColor"/>
  </svg>
);

const PurchasedIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z" fill="currentColor"/>
  </svg>
);

/**
 * FuelRequestSummaryCards - Master Design Implementation v2.1
 * 
 * Structure: Label (top) → Value (middle) → Note (bottom) → Icon (top-right)
 * Follows KPI-MASTER-DESIGN-SPEC.md v2.1 (Compact)
 */
export function FuelRequestSummaryCards({
  total,
  pendingApproval,
  approved,
  purchased,
}: FuelRequestSummaryCardsProps) {
  const cards = [
    {
      label: 'Total Requests',
      value: total,
      note: 'All requests',
      icon: <TotalRequestsIcon />,
    },
    {
      label: 'Pending Approval',
      value: pendingApproval,
      note: 'Awaiting review',
      icon: <PendingApprovalIcon />,
    },
    {
      label: 'Approved',
      value: approved,
      note: 'Ready purchase',
      icon: <ApprovedIcon />,
    },
    {
      label: 'Purchased',
      value: purchased,
      note: 'Fuel acquired',
      icon: <PurchasedIcon />,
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
