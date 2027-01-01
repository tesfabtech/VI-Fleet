"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from "recharts";

type CostData = {
  type: string;
  spend: number;
};

type CostBreakdownChartProps = {
  data: CostData[];
  currency: string;
  total: number;
};

export function CostBreakdownChart({ data, currency, total }: CostBreakdownChartProps) {
  const COLORS = {
    PREVENTIVE: "#27cdbd",
    CORRECTIVE: "#4c9cff",
  };

  const chartData = data.map(item => ({
    name: item.type === "PREVENTIVE" ? "Preventive" : "Corrective",
    value: item.spend,
    type: item.type,
  }));

  const preventivePercent = data.find(d => d.type === "PREVENTIVE")
    ? ((data.find(d => d.type === "PREVENTIVE")!.spend / total) * 100).toFixed(0)
    : "0";
  
  const correctivePercent = data.find(d => d.type === "CORRECTIVE")
    ? ((data.find(d => d.type === "CORRECTIVE")!.spend / total) * 100).toFixed(0)
    : "0";

  if (data.length === 0 || total === 0) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '240px',
        color: '#8398b5',
        fontSize: '14px',
      }}>
        No verified expenditure. Choose a wider period.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
      <ResponsiveContainer width="100%" height={170}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={50}
            outerRadius={65}
            startAngle={90}
            endAngle={-270}
            dataKey="value"
            stroke="none"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={COLORS[entry.type as keyof typeof COLORS]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              backgroundColor: '#0b203d',
              color: '#f4f8ff',
              borderRadius: '6px',
              fontSize: '13px',
              border: '1px solid #24466e',
            }}
            formatter={(value: number) => [
              `${currency} ${value.toLocaleString("en-US", { minimumFractionDigits: 0 })} (${((value / total) * 100).toFixed(1)}%)`,
              ""
            ]}
          />
        </PieChart>
      </ResponsiveContainer>

      {/* Center text */}
      <div style={{
        position: 'absolute',
        top: '110px',
        left: '50%',
        transform: 'translateX(-50%)',
        textAlign: 'center',
      }}>
        <div style={{
          fontSize: '20px',
          fontWeight: 700,
          color: '#f4f8ff',
        }}>
          {total.toLocaleString("en-US", { minimumFractionDigits: 0 })}
        </div>
        <div style={{
          fontSize: '11px',
          color: '#b8cbe3',
          marginTop: '2px',
        }}>
          {currency} verified
        </div>
      </div>

      {/* Legend */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {data.map((item) => (
          <div key={item.type} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '13px',
            padding: '8px 10px',
            backgroundColor: '#0b203d',
            border: '1px solid #24466e',
            borderRadius: '6px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: COLORS[item.type as keyof typeof COLORS],
              }} />
              <span style={{ color: '#f4f8ff', fontWeight: 600 }}>
                {item.type === "PREVENTIVE" ? "Preventive" : "Corrective"} {item.type === "PREVENTIVE" ? preventivePercent : correctivePercent}%
              </span>
            </div>
            <span style={{ fontWeight: 700, color: '#f4f8ff' }}>
              {item.spend.toLocaleString("en-US", { minimumFractionDigits: 0 })}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
