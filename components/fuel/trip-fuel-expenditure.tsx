'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useEffect, useState } from 'react';
import type { TripFuelData } from '@/lib/fuel/analytics-data';

type TripFuelExpenditureProps = {
  data: TripFuelData;
  currency?: string;
};

export function TripFuelExpenditure({ data, currency = 'ETB' }: TripFuelExpenditureProps) {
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
    padding: '12px',
  };

  const { totalExpenditure, tripCount, averagePerTrip, topTrips } = data;

  const formatCurrency = (value: number) => {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const chartData = topTrips.map((trip, index) => ({
    name: `Trip ${index + 1}`,
    cost: trip.cost,
    route: trip.route,
    vehicle: trip.vehicle,
    fuelType: trip.fuelType,
    liters: trip.liters,
  }));

  return (
    <div className="chart-panel-navy">
      <div style={{ marginBottom: '20px' }}>
        <h3 className="chart-title-navy">
          Trip Fuel Expenditure
        </h3>
        <p className="chart-subtitle-navy">
          Understand how much the fleet spends on fuel for completed trips
        </p>
      </div>

      {/* Summary Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
        gap: '12px',
        marginBottom: '24px',
      }}>
        <div style={{
          padding: '16px',
          background: 'linear-gradient(135deg, rgba(76, 156, 255, 0.08) 0%, rgba(59, 130, 246, 0.04) 100%)',
          border: '1px solid rgba(76, 156, 255, 0.25)',
          borderRadius: '10px',
          boxShadow: '0 4px 12px rgba(76, 156, 255, 0.08)',
        }}>
          <div style={{ fontSize: '12px', color: '#b8d4ff', marginBottom: '6px', fontWeight: 600 }}>
            Total Trip Expenditure
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: '#6eb4ff', letterSpacing: '-0.02em' }}>
            {formatCurrency(totalExpenditure)}
          </div>
          <div style={{ fontSize: '11px', color: '#a0c8ff', marginTop: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {currency}
          </div>
        </div>
        <div style={{
          padding: '16px',
          background: 'linear-gradient(135deg, rgba(39, 205, 189, 0.08) 0%, rgba(20, 184, 166, 0.04) 100%)',
          border: '1px solid rgba(39, 205, 189, 0.25)',
          borderRadius: '10px',
          boxShadow: '0 4px 12px rgba(39, 205, 189, 0.08)',
        }}>
          <div style={{ fontSize: '12px', color: '#a3f0e8', marginBottom: '6px', fontWeight: 600 }}>
            Trips with Fuel Purchases
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: '#5eead4', letterSpacing: '-0.02em' }}>
            {tripCount}
          </div>
          <div style={{ fontSize: '11px', color: '#8de5d8', marginTop: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Trips
          </div>
        </div>
        <div style={{
          padding: '16px',
          background: 'linear-gradient(135deg, rgba(231, 163, 60, 0.08) 0%, rgba(251, 191, 36, 0.04) 100%)',
          border: '1px solid rgba(231, 163, 60, 0.25)',
          borderRadius: '10px',
          boxShadow: '0 4px 12px rgba(231, 163, 60, 0.08)',
        }}>
          <div style={{ fontSize: '12px', color: '#ffd699', marginBottom: '6px', fontWeight: 600 }}>
            Average per Trip
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: '#fbbf24', letterSpacing: '-0.02em' }}>
            {formatCurrency(averagePerTrip)}
          </div>
          <div style={{ fontSize: '11px', color: '#ffd699', marginTop: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {currency}
          </div>
        </div>
      </div>

      {/* Top Trips Chart */}
      {chartData.length > 0 && (
        <>
          <div style={{
            fontSize: '14px',
            fontWeight: 600,
            color: '#f4f8ff',
            marginBottom: '16px',
          }}>
            Top 5 Trip Fuel Expenditures
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData} layout="vertical" margin={{ top: 5, right: 20, left: 100, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} opacity={1} />
              <XAxis 
                type="number" 
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={{ stroke: axisLineColor }}
              />
              <YAxis 
                type="category" 
                dataKey="name" 
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={{ stroke: axisLineColor }}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                labelStyle={{ color: isDark ? '#f4f8ff' : '#152943', fontWeight: 600 } as any}
                itemStyle={{ color: isDark ? '#8398b5' : '#64748b' } as any}
                formatter={(value: number, name: string, props: any) => {
                  return [
                    <div key="tooltip" style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: isDark ? '#f4f8ff' : '#152943' }}>
                      <div><strong>Route:</strong> {props.payload.route}</div>
                      <div><strong>Vehicle:</strong> {props.payload.vehicle}</div>
                      <div><strong>Fuel:</strong> {props.payload.fuelType} - {props.payload.liters.toFixed(2)}L</div>
                      <div><strong>Cost:</strong> {formatCurrency(value)} {currency}</div>
                    </div>,
                    ''
                  ];
                }}
              />
              <Bar dataKey="cost" fill="#4c9cff" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
  );
}
