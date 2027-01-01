'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

type DayData = {
  day: string;
  count: number;
  fullDate?: string;
};

type TripsWeekChartProps = {
  data: DayData[];
};

export function TripsWeekChart({ data }: TripsWeekChartProps) {
  return (
    <div className="trips-chart-card">
      <div className="trips-chart-header">
        <h3 className="trips-chart-title">
          Trips this Week
        </h3>
        <p className="trips-chart-subtitle">
          Daily trip distribution across the current week
        </p>
      </div>

      <div style={{ height: '220px', width: '100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
          >
            <CartesianGrid 
              strokeDasharray="3 3" 
              stroke="#2d4a6f" 
              vertical={false}
            />
            <XAxis 
              dataKey="day" 
              stroke="#94a6c6"
              tick={{ fill: '#94a6c6', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis 
              stroke="#94a6c6"
              tick={{ fill: '#94a6c6', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(43, 127, 240, 0.08)' }}
              contentStyle={{
                backgroundColor: '#1a2942',
                border: '1px solid #2d4a6f',
                borderRadius: '8px',
                padding: '8px 12px',
                fontSize: '13px',
                color: '#ffffff',
              }}
              labelStyle={{ color: '#ffffff', fontWeight: 600, marginBottom: '4px' }}
              itemStyle={{ color: '#ffffff', fontSize: 13 }}
              formatter={(value: number) => [`${value} trips`, '']}
              labelFormatter={(label, payload) => {
                if (payload && payload[0] && payload[0].payload.fullDate) {
                  return payload[0].payload.fullDate;
                }
                return label;
              }}
            />
            <Bar 
              dataKey="count" 
              fill="#4c97ff"
              radius={[6, 6, 0, 0]}
              animationDuration={600}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
