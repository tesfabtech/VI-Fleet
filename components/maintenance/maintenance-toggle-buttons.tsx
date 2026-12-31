'use client';

import Link from 'next/link';

type MaintenanceToggleButtonsProps = {
  tab: 'preventive' | 'corrective';
  preventiveHref: string;
  correctiveHref: string;
};

export function MaintenanceToggleButtons({ tab, preventiveHref, correctiveHref }: MaintenanceToggleButtonsProps) {
  return (
    <div
      role="tablist"
      aria-label="Maintenance category"
      style={{
        display: 'flex',
        gap: '16px',
        marginTop: '40px',
        marginBottom: '40px',
      }}
    >
      {/* Preventive tab */}
      <Link
        href={preventiveHref}
        role="tab"
        aria-selected={tab === 'preventive'}
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '12px 24px',
          fontSize: '14px',
          fontWeight: tab === 'preventive' ? 700 : 600,
          color: tab === 'preventive' ? '#1E40AF' : '#94A3B8',
          background: tab === 'preventive' ? '#3B82F6' : 'transparent',
          border: `2px solid ${tab === 'preventive' ? '#3B82F6' : '#334155'}`,
          borderRadius: '8px',
          textDecoration: 'none',
          transition: 'all 0.2s',
          cursor: 'pointer',
          outline: 'none',
          boxShadow: tab === 'preventive' ? '0 2px 8px rgba(59, 130, 246, 0.4)' : 'none',
        }}
        onFocus={(e) => {
          e.currentTarget.style.boxShadow = tab === 'preventive' 
            ? '0 2px 8px rgba(59, 130, 246, 0.4), 0 0 0 3px rgba(59, 130, 246, 0.3)' 
            : '0 0 0 3px rgba(59, 130, 246, 0.3)';
        }}
        onBlur={(e) => {
          e.currentTarget.style.boxShadow = tab === 'preventive' ? '0 2px 8px rgba(59, 130, 246, 0.4)' : 'none';
        }}
      >
        <svg
          style={{ 
            width: '18px', 
            height: '18px', 
            flexShrink: 0,
            color: tab === 'preventive' ? '#FFFFFF' : 'currentColor',
          }}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.9 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
        <span style={{ color: tab === 'preventive' ? '#FFFFFF' : 'currentColor' }}>
          Preventive Maintenance
        </span>
      </Link>

      {/* Corrective tab */}
      <Link
        href={correctiveHref}
        role="tab"
        aria-selected={tab === 'corrective'}
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '12px 24px',
          fontSize: '14px',
          fontWeight: tab === 'corrective' ? 700 : 600,
          color: tab === 'corrective' ? '#1E40AF' : '#94A3B8',
          background: tab === 'corrective' ? '#3B82F6' : 'transparent',
          border: `2px solid ${tab === 'corrective' ? '#3B82F6' : '#334155'}`,
          borderRadius: '8px',
          textDecoration: 'none',
          transition: 'all 0.2s',
          cursor: 'pointer',
          outline: 'none',
          boxShadow: tab === 'corrective' ? '0 2px 8px rgba(59, 130, 246, 0.4)' : 'none',
        }}
        onFocus={(e) => {
          e.currentTarget.style.boxShadow = tab === 'corrective' 
            ? '0 2px 8px rgba(59, 130, 246, 0.4), 0 0 0 3px rgba(59, 130, 246, 0.3)' 
            : '0 0 0 3px rgba(59, 130, 246, 0.3)';
        }}
        onBlur={(e) => {
          e.currentTarget.style.boxShadow = tab === 'corrective' ? '0 2px 8px rgba(59, 130, 246, 0.4)' : 'none';
        }}
      >
        <svg
          style={{ 
            width: '18px', 
            height: '18px', 
            flexShrink: 0,
            color: tab === 'corrective' ? '#FFFFFF' : 'currentColor',
          }}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M10.3 4.2 3.1 17a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4M12 17h.01" />
        </svg>
        <span style={{ color: tab === 'corrective' ? '#FFFFFF' : 'currentColor' }}>
          Corrective Maintenance
        </span>
      </Link>
    </div>
  );
}
