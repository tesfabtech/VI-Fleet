'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

export type MaintenancePeriod = 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'CUSTOM';

const periods: { value: MaintenancePeriod; label: string }[] = [
  { value: 'MONTHLY',   label: 'Month'   },
  { value: 'QUARTERLY', label: 'Quarter' },
  { value: 'YEARLY',    label: 'Year'    },
];

function PeriodSelectorInner() {
  const searchParams = useSearchParams();
  const current = (searchParams.get('period') ?? 'YEARLY').toUpperCase() as MaintenancePeriod;

  return (
    <div style={{
      display: 'inline-flex',
      gap: '4px',
      padding: '4px',
      borderRadius: '10px',
      background: 'rgba(43,127,240,0.08)',
      border: '1px solid rgba(43,127,240,0.18)',
    }}>
      {periods.map((p) => {
        const isActive = current === p.value;
        const params = new URLSearchParams(searchParams.toString());
        params.set('period', p.value);
        return (
          <Link
            key={p.value}
            href={`/transport/maintenance?${params.toString()}`}
            style={{
              padding: '5px 14px',
              fontSize: '12px',
              fontWeight: 600,
              borderRadius: '7px',
              textDecoration: 'none',
              transition: 'all 0.15s',
              background: isActive ? '#2b7ff0' : 'transparent',
              color: isActive ? '#ffffff' : '#8398b5',
            }}
          >
            {p.label}
          </Link>
        );
      })}
    </div>
  );
}

export function PeriodSelector() {
  return (
    <Suspense fallback={<div style={{ height: '32px' }} />}>
      <PeriodSelectorInner />
    </Suspense>
  );
}
