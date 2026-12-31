"use client";

import { ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";

type MonthlyData = {
  month: string;
  monthName: string;
  totalCost: number;
  preventiveCost: number;
  correctiveCost: number;
};

type ExpenditureTrendChartProps = {
  data: MonthlyData[];
  currency: string;
};

// Empty state component with visual line chart structure
function EmptyTrendChart() {
  // Create placeholder data showing recognizable line chart structure
  const placeholderData = [
    { month: '', value: 60 },
    { month: '', value: 45 },
    { month: '', value: 70 },
    { month: '', value: 55 },
    { month: '', value: 65 },
    { month: '', value: 50 },
  ];

  return (
    <div style={{ position: 'relative', width: '100%', height: 300 }}>
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={placeholderData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="0" stroke="#294363" vertical={false} opacity={0.3} />
          <XAxis
            tick={{ fill: '#8398b5', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: '#8398b5', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke="rgba(76, 156, 255, 0.2)"
            strokeWidth={3}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <div style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        color: '#94a6c6',
        fontSize: '13px',
        textAlign: 'center',
        pointerEvents: 'none',
      }}>
        No verified expenditure data for this period
      </div>
    </div>
  );
}

export function ExpenditureTrendChart({ data, currency }: ExpenditureTrendChartProps) {
  if (data.length === 0) {
    return <EmptyTrendChart />;
  }

  const formatCurrency = (value: number) => {
    return `${currency} ${value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  };

  const tooltipStyle = {
    backgroundColor: '#0b203d',
    border: '1px solid #24466e',
    borderRadius: '8px',
    padding: '12px',
  };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="totalGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#4c9cff" stopOpacity={0.15} />
            <stop offset="95%" stopColor="#4c9cff" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="preventiveGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#27cdbd" stopOpacity={0.15} />
            <stop offset="95%" stopColor="#27cdbd" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="correctiveGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#91c8f8" stopOpacity={0.15} />
            <stop offset="95%" stopColor="#91c8f8" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="0" stroke="#294363" vertical={false} />
        <XAxis
          dataKey="monthName"
          tick={{ fill: '#8398b5', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: '#8398b5', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(value) => `${(value / 1000).toFixed(0)}k`}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: '#f4f8ff', fontWeight: 600, marginBottom: '8px' }}
          formatter={(value: number, name: string) => [
            formatCurrency(value),
            name === 'totalCost' ? 'Total' : name === 'preventiveCost' ? 'Preventive' : 'Corrective'
          ]}
          cursor={{ fill: 'rgba(76, 156, 255, 0.1)' }}
        />
        <Legend
          wrapperStyle={{ paddingTop: '20px' }}
          iconType="circle"
          formatter={(value) => {
            const labels: Record<string, string> = {
              totalCost: 'Total',
              preventiveCost: 'Preventive',
              correctiveCost: 'Corrective',
            };
            return <span style={{ color: '#b8cbe3', fontSize: '12px' }}>{labels[value] || value}</span>;
          }}
        />
        
        {/* Areas */}
        <Area
          type="monotone"
          dataKey="totalCost"
          fill="url(#totalGradient)"
          stroke="none"
        />
        <Area
          type="monotone"
          dataKey="preventiveCost"
          fill="url(#preventiveGradient)"
          stroke="none"
        />
        <Area
          type="monotone"
          dataKey="correctiveCost"
          fill="url(#correctiveGradient)"
          stroke="none"
        />
        
        {/* Lines */}
        <Line
          type="monotone"
          dataKey="totalCost"
          stroke="#4c9cff"
          strokeWidth={4}
          dot={{ fill: '#4c9cff', r: 4 }}
          activeDot={{ r: 6 }}
        />
        <Line
          type="monotone"
          dataKey="preventiveCost"
          stroke="#27cdbd"
          strokeWidth={2}
          dot={{ fill: '#27cdbd', r: 3 }}
          activeDot={{ r: 5 }}
        />
        <Line
          type="monotone"
          dataKey="correctiveCost"
          stroke="#91c8f8"
          strokeWidth={2}
          dot={{ fill: '#91c8f8', r: 3 }}
          activeDot={{ r: 5 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
