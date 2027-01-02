'use client';

import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from 'recharts';
import type { FuelTypeComparison } from '@/lib/fuel/analytics-data';

type FuelTypeComparisonProps = {
  data: FuelTypeComparison;
  currency?: string;
};

export function FuelTypeComparisonChart({ data, currency = 'ETB' }: FuelTypeComparisonProps) {
  // Always use dark theme colors since chart background is always dark
  const tooltipStyle = {
    backgroundColor: '#0b203d',
    border: '1px solid #24466e',
    borderRadius: '8px',
    fontSize: '12px',
    padding: '12px',
  };

  const tooltipLabelStyle = { color: '#e8eefb', fontWeight: 600 };
  const formatCurrency = (value: number) => {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const chartData = [
    { name: 'Petrol', value: data.petrolCost, liters: data.petrolLiters, percentage: data.petrolPercentage },
    { name: 'Diesel', value: data.dieselCost, liters: data.dieselLiters, percentage: data.dieselPercentage },
  ].filter(item => item.value > 0);

  const COLORS = ['#4c9cff', '#27cdbd'];

  if (chartData.length === 0) {
    return (
      <div className="chart-panel-navy chart-min-height">
        <div className="chart-empty-icon">⊙</div>
        <div className="chart-empty-title">
          No fuel type data
        </div>
        <div className="chart-empty-subtitle">
          No fuel purchases to compare
        </div>
      </div>
    );
  }

  return (
    <div className="chart-panel-navy chart-min-height chart-flex-col">
      <div className="chart-header">
        <h3 className="chart-title-navy">
          Fuel Type Comparison
        </h3>
        <p className="chart-subtitle-navy">
          Breakdown of petrol and diesel purchases by expenditure
        </p>
      </div>

      <div className="chart-content-flex">
        {/* Donut Chart */}
        <div className="chart-donut-container">
          <ResponsiveContainer width={180} height={180}>
            <PieChart>
              <Pie
                data={chartData}
                cx={90}
                cy={90}
                innerRadius={55}
                outerRadius={80}
                paddingAngle={2}
                dataKey="value"
              >
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={tooltipStyle}
                labelStyle={tooltipLabelStyle}
                formatter={(value: number, name: string, props: any) => {
                  return [
                    <div key="tooltip" style={{ color: '#e8eefb' }}>
                      <div><strong>Cost:</strong> {formatCurrency(value)} {currency}</div>
                      <div><strong>Liters:</strong> {formatCurrency(props.payload.liters)}</div>
                      <div><strong>Share:</strong> {props.payload.percentage.toFixed(1)}%</div>
                    </div>,
                    name
                  ];
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Legend and Stats */}
        <div className="chart-legend-container">
          {chartData.map((item, index) => (
            <div key={item.name} className="chart-legend-item">
              <div className="chart-legend-dot" style={{ backgroundColor: COLORS[index] }} />
              <div className="chart-legend-text">
                <div className="chart-legend-name">
                  {item.name}
                </div>
                <div className="chart-legend-liters">
                  {formatCurrency(item.liters)} liters
                </div>
              </div>
              <div className="chart-legend-value">
                <div className="chart-legend-amount" style={{ color: COLORS[index] }}>
                  {formatCurrency(item.value)}
                </div>
                <div className="chart-legend-percentage">
                  {item.percentage.toFixed(1)}%
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
