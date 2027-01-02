'use client';

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import type { PriceHistoryPoint } from '@/lib/fuel/price-analytics-data';
import "../../app/transport/fuel/fuel-pages.css";

type FuelPriceTrendsChartProps = {
  data: PriceHistoryPoint[];
  currency?: string;
};

export function FuelPriceTrendsChart({ data, currency = 'ETB' }: FuelPriceTrendsChartProps) {
  // Always use dark theme colors since chart background is always dark
  const tooltipStyle = {
    backgroundColor: '#172844',
    border: '1px solid #223658',
    borderRadius: '8px',
    fontSize: '12px',
    padding: '12px',
    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
  };

  const tooltipLabelStyle = { color: '#e8eefb', fontWeight: 600, marginBottom: '8px', display: 'block' };

  const tooltipItemStyle = { color: '#94a6c6' };

  if (!data || data.length === 0) {
    return (
      <div className="fuel-chart-container" style={{
        minHeight: '380px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '12px',
      }}>
        <div style={{ fontSize: '52px', opacity: 0.12 }}>📈</div>
        <div className="fuel-chart-title" style={{ fontSize: '16px' }}>
          No price history data
        </div>
        <div className="fuel-chart-subtitle">
          No historical fuel prices recorded for this period
        </div>
      </div>
    );
  }

  const chartData = data.map((point) => ({
    date: new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(point.date),
    fullDate: new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(point.date),
    petrol: point.petrolPrice,
    diesel: point.dieselPrice,
  }));

  return (
    <div className="fuel-chart-container">
      <div style={{ marginBottom: '24px' }}>
        <h3 className="fuel-chart-title">
          Fuel Price Trends
        </h3>
        <p className="fuel-chart-subtitle">
          Historical petrol and diesel price movements over time
        </p>
      </div>

      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="petrolGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2b7ff0" stopOpacity={0.15}/>
              <stop offset="95%" stopColor="#2b7ff0" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="dieselGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0f9d8a" stopOpacity={0.15}/>
              <stop offset="95%" stopColor="#0f9d8a" stopOpacity={0}/>
            </linearGradient>
          </defs>
          
          <CartesianGrid strokeDasharray="3 3" stroke="#294363" opacity={0.5} />
          
          <XAxis 
            dataKey="date" 
            tick={{ fill: '#8398b5', fontSize: 12, fontWeight: 600 }}
            axisLine={{ stroke: '#294363' }}
            tickLine={{ stroke: '#294363' }}
          />
          
          <YAxis 
            tick={{ fill: '#8398b5', fontSize: 12, fontWeight: 600 }}
            axisLine={{ stroke: '#294363' }}
            tickLine={{ stroke: '#294363' }}
            tickFormatter={(value) => value.toFixed(2)}
          />
          
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={tooltipLabelStyle}
            itemStyle={tooltipItemStyle}
            cursor={{ stroke: '#223658', strokeWidth: 1 }}
            formatter={(value: number | null, name: string) => {
              if (value === null) return ['—', name === 'petrol' ? 'Petrol' : 'Diesel'];
              const label = name === 'petrol' ? 'Petrol' : 'Diesel';
              return [
                `${value.toFixed(4)} ${currency}/L`,
                label
              ];
            }}
            labelFormatter={(label: string, payload: any[]) => {
              if (payload && payload.length > 0) {
                return payload[0].payload.fullDate;
              }
              return label;
            }}
          />
          
          <Legend 
            wrapperStyle={{ fontSize: '13px', paddingTop: '20px', fontWeight: 600 }}
            formatter={(value: string) => {
              return value === 'petrol' ? 'Petrol' : 'Diesel';
            }}
            iconType="line"
          />
          
          <Line 
            type="stepAfter"
            dataKey="petrol" 
            stroke="#2b7ff0" 
            strokeWidth={3}
            dot={{ fill: '#2b7ff0', r: 5, strokeWidth: 2, stroke: '#ffffff' }}
            activeDot={{ r: 7, fill: '#2b7ff0', strokeWidth: 2, stroke: '#ffffff' }}
            connectNulls={false}
          />
          
          <Line 
            type="stepAfter"
            dataKey="diesel" 
            stroke="#0f9d8a" 
            strokeWidth={3}
            dot={{ fill: '#0f9d8a', r: 5, strokeWidth: 2, stroke: '#ffffff' }}
            activeDot={{ r: 7, fill: '#0f9d8a', strokeWidth: 2, stroke: '#ffffff' }}
            connectNulls={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
