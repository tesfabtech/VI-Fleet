'use client';

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useEffect, useState } from 'react';
import type { MonthlyExpenditureData } from '@/lib/fuel/analytics-data';

type MonthlyExpenditureChartProps = {
  data: MonthlyExpenditureData[];
  currency?: string;
};

export function MonthlyExpenditureChart({ data, currency = 'ETB' }: MonthlyExpenditureChartProps) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const checkTheme = () => {
      const theme = document.documentElement.getAttribute('data-vi-theme');
      setIsDark(theme === 'dark');
    };
    
    checkTheme();
    
    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-vi-theme', 'class'] });
    
    return () => observer.disconnect();
  }, []);

  const axisColor = isDark ? '#8398b5' : '#64748b';
  const gridColor = isDark ? '#294363' : 'rgba(100, 116, 139, 0.2)';
  const axisLineColor = isDark ? '#294363' : '#cbd5e1';
  
  const tooltipStyle = {
    backgroundColor: isDark ? '#0b203d' : 'rgba(255, 255, 255, 0.98)',
    border: isDark ? '1px solid #24466e' : '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '12px',
    padding: '8px 12px',
  };
  
  const tooltipLabelStyle = {
    color: isDark ? '#f4f8ff' : '#152943',
    fontWeight: 600,
    marginBottom: '4px'
  };
  
  const tooltipItemStyle = {
    color: isDark ? '#8398b5' : '#64748b'
  };

  if (!data || data.length === 0) {
    return (
      <div className="chart-panel-navy">
        <div style={{ fontSize: '48px', opacity: 0.3 }}>⌁</div>
        <div style={{ fontSize: '16px', fontWeight: 600, color: isDark ? '#f4f8ff' : '#152943' }}>
          No expenditure data
        </div>
        <div style={{ fontSize: '13px', color: isDark ? '#8398b5' : '#64748b' }}>
          No fuel purchases recorded for this period
        </div>
      </div>
    );
  }

  return (
    <div className="chart-panel-navy">
      <div style={{ marginBottom: '20px' }}>
        <h3 className="chart-title-navy">
          Monthly Fuel Expenditure
        </h3>
        <p className="chart-subtitle-navy">
          Compare total fuel expenditure with petrol and diesel purchase costs over time
        </p>
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#4c9cff" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="#4c9cff" stopOpacity={0.05}/>
            </linearGradient>
            <linearGradient id="colorPetrol" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#91c8f8" stopOpacity={0.25}/>
              <stop offset="95%" stopColor="#91c8f8" stopOpacity={0.05}/>
            </linearGradient>
            <linearGradient id="colorDiesel" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#27cdbd" stopOpacity={0.25}/>
              <stop offset="95%" stopColor="#27cdbd" stopOpacity={0.05}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} opacity={1} />
          <XAxis 
            dataKey="month" 
            tick={{ fill: axisColor, fontSize: 11 }}
            axisLine={{ stroke: axisLineColor }}
          />
          <YAxis 
            tick={{ fill: axisColor, fontSize: 11 }}
            axisLine={{ stroke: axisLineColor }}
            tickFormatter={(value) => `${(value / 1000).toFixed(0)}k`}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={tooltipLabelStyle as any}
            itemStyle={tooltipItemStyle as any}
            formatter={(value: number, name: string) => {
              const label = name === 'total' ? 'Total' : name === 'petrol' ? 'Petrol' : 'Diesel';
              return [`${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`, label];
            }}
          />
          <Legend 
            wrapperStyle={{ fontSize: '12px', paddingTop: '16px' }}
            formatter={(value: string) => {
              const label = value === 'total' ? 'Total Expenditure' : value === 'petrol' ? 'Petrol' : 'Diesel';
              return <span style={{ color: '#b8cbe3' }}>{label}</span>;
            }}
          />
          <Area 
            type="monotone" 
            dataKey="total" 
            stroke="#4c9cff" 
            strokeWidth={2.5}
            fill="url(#colorTotal)" 
          />
          <Area 
            type="monotone" 
            dataKey="petrol" 
            stroke="#91c8f8" 
            strokeWidth={2}
            fill="url(#colorPetrol)" 
          />
          <Area 
            type="monotone" 
            dataKey="diesel" 
            stroke="#27cdbd" 
            strokeWidth={2}
            fill="url(#colorDiesel)" 
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
