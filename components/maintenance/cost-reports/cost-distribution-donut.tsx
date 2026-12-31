"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";

type DistributionData = {
  type: string;
  cost: number;
  percentage: number;
};

type CostDistributionDonutProps = {
  preventiveCost: number;
  correctiveCost: number;
  currency: string;
};

// Empty donut chart component showing recognizable structure
function EmptyDonutChart() {
  return (
    <div className="premium-donut-container">
      <ResponsiveContainer width="100%" height={170}>
        <PieChart>
          <Pie
            data={[
              { value: 40, color: 'rgba(39, 205, 189, 0.2)' },
              { value: 60, color: 'rgba(76, 156, 255, 0.2)' },
            ]}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={79}
            startAngle={90}
            endAngle={-270}
            dataKey="value"
            stroke="none"
          >
            {[0, 1].map((index) => (
              <Cell
                key={`cell-${index}`}
                fill={index === 0 ? 'rgba(39, 205, 189, 0.15)' : 'rgba(76, 156, 255, 0.15)'}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      
      {/* Center message */}
      <div className="premium-donut-center">
        <div style={{ color: '#94a6c6', fontSize: '12px', textAlign: 'center', maxWidth: '100px' }}>
          No verified expenditure
        </div>
      </div>
    </div>
  );
}

export function CostDistributionDonut({ preventiveCost, correctiveCost, currency }: CostDistributionDonutProps) {
  const total = preventiveCost + correctiveCost;

  if (total === 0) {
    return <EmptyDonutChart />;
  }

  const data = [
    {
      name: 'Preventive',
      value: preventiveCost,
      percentage: (preventiveCost / total) * 100,
      color: '#27cdbd',
    },
    {
      name: 'Corrective',
      value: correctiveCost,
      percentage: (correctiveCost / total) * 100,
      color: '#4c9cff',
    },
  ].filter(item => item.value > 0);

  const formatCurrency = (value: number) => {
    return `${currency} ${value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  };

  const tooltipStyle = {
    backgroundColor: '#0b203d',
    border: '1px solid #24466e',
    borderRadius: '8px',
    padding: '12px',
  };

  const renderLegend = (props: any) => {
    const { payload } = props;
    return (
      <div className="premium-donut-legend">
        {payload.map((entry: any, index: number) => (
          <div key={index} className="premium-donut-legend-item">
            <div className="premium-donut-legend-label" style={{ color: '#f4f8ff' }}>
              <div className="premium-donut-legend-dot" style={{ backgroundColor: entry.color }} />
              <span>{entry.value}</span>
            </div>
            <div className="premium-donut-legend-values">
              <div className="premium-donut-legend-amount" style={{ color: '#f4f8ff' }}>{formatCurrency(entry.payload.value)}</div>
              <div className="premium-donut-legend-percent" style={{ color: '#8398b5' }}>{entry.payload.percentage.toFixed(1)}%</div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="premium-donut-container">
      <ResponsiveContainer width="100%" height={170}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={79}
            startAngle={90}
            endAngle={-270}
            dataKey="value"
            stroke="none"
          >
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: '#f4f8ff' }}
            formatter={(value: number, name: string, props: any) => [
              `${formatCurrency(value)} (${props.payload.percentage.toFixed(1)}%)`,
              name
            ]}
          />
        </PieChart>
      </ResponsiveContainer>
      
      {/* Center value */}
      <div className="premium-donut-center">
        <div className="premium-donut-center-value" style={{ color: '#f4f8ff' }}>{formatCurrency(total)}</div>
        <div className="premium-donut-center-label" style={{ color: '#b8cbe3' }}>Total</div>
      </div>

      {/* Legend */}
      {renderLegend({ payload: data.map(item => ({ value: item.name, color: item.color, payload: item })) })}
    </div>
  );
}
