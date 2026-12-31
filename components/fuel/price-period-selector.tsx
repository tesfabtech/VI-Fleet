'use client';

export type PricePeriod = '7d' | '30d' | '90d' | '12m' | 'all';

interface PricePeriodSelectorProps {
  value: PricePeriod;
  onChange: (period: PricePeriod) => void;
}

const periods: { value: PricePeriod; label: string }[] = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
  { value: '12m', label: '12 Months' },
  { value: 'all', label: 'All Time' },
];

export function PricePeriodSelector({ value, onChange }: PricePeriodSelectorProps) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      {periods.map((period) => (
        <button
          key={period.value}
          onClick={() => onChange(period.value)}
          className={`
            rounded-md px-3 py-1.5 text-sm font-medium transition-colors
            ${
              value === period.value
                ? 'bg-teal-500 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100'
            }
          `}
        >
          {period.label}
        </button>
      ))}
    </div>
  );
}
