'use client';

export type CostReportPeriod = '7d' | '30d' | '90d' | '12m' | 'all';

interface PeriodSelectorProps {
  value: CostReportPeriod;
  onChange: (period: CostReportPeriod) => void;
}

const periods: { value: CostReportPeriod; label: string }[] = [
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: '12m', label: 'Last 12 Months' },
  { value: 'all', label: 'All Time' },
];

export function PeriodSelector({ value, onChange }: PeriodSelectorProps) {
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
                ? 'bg-indigo-500 text-white shadow-sm'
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
