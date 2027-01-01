"use client";

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useEffect, useState } from "react";

type ActivityData = {
  month: string;
  preventiveCount: number;
  correctiveCount: number;
};

type ActivityChartProps = {
  data: ActivityData[];
};

export function ActivityChart({ data }: ActivityChartProps) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const checkTheme = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    checkTheme();
    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  if (data.length === 0) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '280px',
        color: 'var(--muted)',
        fontSize: '14px',
      }}>
        No maintenance activity in this period
      </div>
    );
  }

  // Format month labels
  const chartData = data.map(item => {
    const [year, month] = item.month.split('-');
    const date = new Date(parseInt(year), parseInt(month) - 1);
    const monthName = date.toLocaleDateString('en', { month: data.length > 8 ? 'narrow' : 'short' });
    const showYear = data.some(d => !d.month.startsWith(year));
    
    return {
      month: showYear ? `${monthName} ${year}` : monthName,
      Preventive: item.preventiveCount,
      Corrective: item.correctiveCount,
    };
  });

  // Calculate max for Y axis (round up to even number)
  const maxValue = Math.max(
    ...data.map(d => Math.max(d.preventiveCount, d.correctiveCount))
  );
  const yMax = Math.ceil(maxValue / 2) * 2;

  const tooltipStyle = isDark
    ? {
        backgroundColor: '#172844',
        border: '1px solid #223658',
        borderRadius: '6px',
        fontSize: '13px',
        padding: '8px 12px',
      }
    : {
        backgroundColor: '#ffffff',
        border: '1px solid #e5e9ef',
        borderRadius: '6px',
        fontSize: '13px',
        padding: '8px 12px',
      };

  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
        <CartesianGrid 
          strokeDasharray="0" 
          stroke="var(--border)" 
          vertical={false}
          horizontalPoints={[0, yMax / 2, yMax]}
        />
        <XAxis
          dataKey="month"
          tick={{ fill: 'var(--muted)', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          domain={[0, yMax]}
          ticks={[0, yMax / 2, yMax]}
          tick={{ fill: 'var(--muted)', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={{ color: isDark ? '#e8eefb' : '#152943', fontWeight: 600, marginBottom: '4px' }}
          formatter={(value: number, name: string) => [
            `${value} records`,
            name
          ]}
          cursor={{ fill: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)' }}
        />
        <Legend
          wrapperStyle={{ paddingTop: '16px', fontSize: '12px' }}
          iconType="circle"
          formatter={(value: string) => (
            <span style={{ color: 'var(--muted)' }}>{value}</span>
          )}
        />
        <Bar
          dataKey="Preventive"
          fill="#2b7ff0"
          radius={[2, 2, 0, 0]}
          maxBarSize={24}
        />
        <Bar
          dataKey="Corrective"
          fill="#e7a33c"
          radius={[2, 2, 0, 0]}
          maxBarSize={24}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
