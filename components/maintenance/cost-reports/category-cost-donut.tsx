"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

type CategoryData = {
  category: string;
  cost: number;
  percentage: number;
};

type CategoryCostDonutProps = {
  data: CategoryData[];
  currency: string;
};

const COLORS = ['#4c9cff', '#27cdbd', '#91c8f8', '#5dd3c5', '#6ba7ff', '#3dbfb1'];

// Empty donut chart showing recognizable structure
function EmptyCategoryDonutChart() {
  return (
    <div className="premium-donut-container">
      <ResponsiveContainer width="100%" height={170}>
        <PieChart>
          <Pie
            data={[
              { value: 25 },
              { value: 25 },
              { value: 25 },
              { value: 25 },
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
            {[0, 1, 2, 3].map((index) => (
              <Cell
                key={`cell-${index}`}
                fill={`rgba(76, 156, 255, ${0.1 + index * 0.05})`}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      
      {/* Center message */}
      <div className="premium-donut-center">
        <div style={{ color: '#94a6c6', fontSize: '12px', textAlign: 'center', maxWidth: '100px' }}>
          No category data
        </div>
      </div>
    </div>
  );
}

export function CategoryCostDonut({ data, currency }: CategoryCostDonutProps) {
  if (data.length === 0) {
    return <EmptyCategoryDonutChart />;
  }

  const total = data.reduce((sum, item) => sum + item.cost, 0);

  const formatCurrency = (value: number) => {
    return `${currency} ${value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  };

  const tooltipStyle = {
    backgroundColor: '#0b203d',
    border: '1px solid #24466e',
    borderRadius: '8px',
    padding: '12px',
  };

  const chartData = data.map((item, index) => ({
    ...item,
    color: COLORS[index % COLORS.length],
  }));

  return (
    <div className="premium-donut-container">
      <ResponsiveContainer width="100%" height={170}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={79}
            startAngle={90}
            endAngle={-270}
            dataKey="cost"
            stroke="none"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: '#f4f8ff' }}
            formatter={(value: number, name: string, props: any) => [
              `${formatCurrency(value)} (${props.payload.percentage.toFixed(1)}%)`,
              props.payload.category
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
      <div className="premium-donut-legend">
        {chartData.slice(0, 4).map((item, index) => (
          <div key={index} className="premium-donut-legend-item">
            <div className="premium-donut-legend-label" style={{ color: '#f4f8ff' }}>
              <div className="premium-donut-legend-dot" style={{ backgroundColor: item.color }} />
              <span>{item.category}</span>
            </div>
            <div className="premium-donut-legend-values">
              <div className="premium-donut-legend-amount" style={{ color: '#f4f8ff' }}>{formatCurrency(item.cost)}</div>
              <div className="premium-donut-legend-percent" style={{ color: '#8398b5' }}>{item.percentage.toFixed(1)}%</div>
            </div>
          </div>
        ))}
        {data.length > 4 && (
          <div className="premium-donut-legend-more" style={{ color: '#8398b5' }}>
            +{data.length - 4} more categories
          </div>
        )}
      </div>
    </div>
  );
}
