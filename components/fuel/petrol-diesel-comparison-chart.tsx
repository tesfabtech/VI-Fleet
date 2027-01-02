"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import "../../app/transport/fuel/fuel-pages.css";

type ComparisonData = {
  metric: string;
  petrol: number;
  diesel: number;
};

type PetrolDieselComparisonProps = {
  data: ComparisonData[];
};

export function PetrolDieselComparisonChart({ data }: PetrolDieselComparisonProps) {
  // Always use dark theme colors since chart background is always dark
  const tooltipStyle = {
    backgroundColor: '#0b203d',
    border: '1px solid #24466e',
    borderRadius: '8px',
    fontSize: '12px',
    padding: '12px',
  };

  const tooltipLabelStyle = { color: '#e8eefb', fontWeight: 600 };

  return (
    <div className="fuel-chart-container" style={{ minHeight: '340px' }}>
      <h3 className="fuel-chart-title" style={{ marginBottom: '20px' }}>
        Petrol vs Diesel Comparison
      </h3>
      
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#294363" opacity={0.5} />
          <XAxis
            dataKey="metric"
            tick={{ fill: '#8398b5', fontSize: 12, fontWeight: 600 }}
            axisLine={{ stroke: '#294363' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: '#8398b5', fontSize: 12, fontWeight: 600 }}
            axisLine={{ stroke: '#294363' }}
            tickLine={false}
            tickFormatter={(value) => `₱${value.toFixed(0)}`}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={tooltipLabelStyle}
            cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
            formatter={(value: number) => [`₱${value.toFixed(2)}`, ""]}
          />
          <Legend
            wrapperStyle={{ paddingTop: '20px', fontSize: '13px', fontWeight: 600, color: '#b8cbe3' }}
            iconType="circle"
          />
          <Bar
            dataKey="petrol"
            name="Petrol"
            fill="#60a5fa"
            radius={[10, 10, 0, 0]}
          />
          <Bar
            dataKey="diesel"
            name="Diesel"
            fill="#5eead4"
            radius={[10, 10, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
