"use client";

import Link from "next/link";

type AttentionData = {
  overdue: {
    count: number;
    items: Array<{ id: string; registration: string; kmOver: number; type: string }>;
  };
  approaching: {
    count: number;
    items: Array<{ id: string; registration: string; kmLeft: number; type: string }>;
  };
  pendingPreventive: {
    count: number;
    items: Array<{ id: string; reference: string; vehicleRegistration: string; title: string }>;
  };
  correctiveToVerify: {
    count: number;
    items: Array<{ id: string; reference: string; vehicleRegistration: string; cost: number }>;
  };
};

type AttentionCardProps = {
  data: AttentionData;
  currency: string;
};

export function AttentionCard({ data, currency }: AttentionCardProps) {
  const columns = [
    {
      title: "Overdue service",
      count: data.overdue.count,
      items: data.overdue.items.map(item => ({
        id: item.id,
        primary: item.registration,
        secondary: `${item.kmOver.toLocaleString()} km over • ${item.type}`,
        href: `/transport/vehicles/${item.id}`,
      })),
    },
    {
      title: "Approaching service",
      count: data.approaching.count,
      items: data.approaching.items.map(item => ({
        id: item.id,
        primary: item.registration,
        secondary: `${item.kmLeft.toLocaleString()} km left • ${item.type}`,
        href: `/transport/vehicles/${item.id}`,
      })),
    },
    {
      title: "Pending preventive",
      count: data.pendingPreventive.count,
      items: data.pendingPreventive.items.map(item => ({
        id: item.id,
        primary: item.reference,
        secondary: `${item.vehicleRegistration} • ${item.title}`,
        href: `/transport/maintenance/requests/${item.id}`,
      })),
    },
    {
      title: "Corrective to verify",
      count: data.correctiveToVerify.count,
      items: data.correctiveToVerify.items.map(item => ({
        id: item.id,
        primary: item.reference,
        secondary: `${item.vehicleRegistration} • ${currency} ${item.cost.toLocaleString()}`,
        href: `/transport/maintenance/cost-reports/${item.id}`,
      })),
    },
  ];

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
      gap: '12px',
    }}>
      {columns.map((column, colIndex) => (
        <div
          key={colIndex}
          style={{
            padding: '12px',
            backgroundColor: 'var(--bg)',
            borderRadius: '8px',
            border: '1px solid var(--border)',
          }}
        >
          {/* Header */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '8px',
            paddingBottom: '6px',
            borderBottom: '1px solid var(--border)',
          }}>
            <h4 style={{
              fontSize: '11px',
              fontWeight: 650,
              color: 'var(--text)',
            }}>
              {column.title}
            </h4>
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              color: 'var(--muted)',
            }}>
              {column.count}
            </span>
          </div>

          {/* Items */}
          {column.items.length === 0 ? (
            <div style={{
              padding: '16px 8px',
              textAlign: 'center',
              color: 'var(--muted)',
              fontSize: '10px',
            }}>
              Nothing waiting
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {column.items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: '6px 8px',
                    backgroundColor: 'var(--card)',
                    borderRadius: '5px',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{
                    fontWeight: 700,
                    fontSize: '10px',
                    color: 'var(--text)',
                    marginBottom: '2px',
                  }}>
                    {item.primary}
                  </div>
                  <div style={{
                    fontSize: '9px',
                    color: 'var(--muted)',
                    marginBottom: '5px',
                  }}>
                    {item.secondary}
                  </div>
                  <Link
                    href={item.href}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                      padding: '3px 6px',
                      backgroundColor: '#2b7ff015',
                      color: '#2b7ff0',
                      border: '1px solid #2b7ff030',
                      borderRadius: '4px',
                      fontSize: '9px',
                      fontWeight: 600,
                      textDecoration: 'none',
                      transition: 'all 0.2s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#2b7ff025';
                      e.currentTarget.style.borderColor = '#2b7ff060';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#2b7ff015';
                      e.currentTarget.style.borderColor = '#2b7ff030';
                    }}
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    View
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
