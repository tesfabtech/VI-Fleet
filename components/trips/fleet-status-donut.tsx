'use client';

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

type FleetStatusProps = {
  available: number;
  assigned: number;
  maintenance: number;
};

export function FleetStatusDonut({ available, assigned, maintenance }: FleetStatusProps) {
  const total = available + assigned + maintenance;
  
  const data = [
    { name: 'Available', value: available, color: '#34cdb6' }, // teal
    { name: 'Assigned', value: assigned, color: '#4c97ff' }, // blue
    { name: 'Maintenance', value: maintenance, color: '#efae48' }, // amber
  ];

  return (
    <div className="trips-chart-card">
      <div className="trips-chart-header">
        <h3 className="trips-chart-title">
          Fleet Status
        </h3>
        <p className="trips-chart-subtitle">
          Current vehicle availability and assignment
        </p>
      </div>

      {total === 0 ? (
        <div className="trips-empty-state" style={{ height: '220px' }}>
          <div className="trips-empty-icon">🚗</div>
          <div className="trips-empty-title">No fleet data</div>
          <div className="trips-empty-description">
            No vehicle records found in the fleet
          </div>
        </div>
      ) : (
        <div style={{ height: '220px', display: 'flex', alignItems: 'center', gap: '32px' }}>
          {/* Donut Chart */}
          <div style={{ position: 'relative', width: '160px', height: '160px', flexShrink: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                  dataKey="value"
                  animationDuration={600}
                >
                  {data.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1a2942',
                    border: '1px solid #2d4a6f',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    fontSize: '13px',
                    color: '#ffffff',
                  }}
                  itemStyle={{ color: '#ffffff' }}
                  formatter={(value: number, name: string) => {
                    const percentage = ((value / total) * 100).toFixed(1);
                    return [`${value} (${percentage}%)`, name];
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            {/* Center label */}
            <div style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              textAlign: 'center',
              pointerEvents: 'none',
            }}>
              <div style={{ 
                fontSize: '28px', 
                fontWeight: 700, 
                color: '#ffffff',
                lineHeight: 1 
              }}>
                {total}
              </div>
              <div style={{ 
                fontSize: '11px', 
                color: '#94a6c6',
                marginTop: '4px'
              }}>
                vehicles
              </div>
            </div>
          </div>

          {/* Legend */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, minWidth: 0 }}>
            {data.map((item) => (
              <div key={item.name} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '2px',
                    backgroundColor: item.color,
                    flexShrink: 0,
                  }}
                />
                <span style={{ fontSize: '13px', color: '#94a6c6', flex: 1, minWidth: 0 }}>
                  {item.name}
                </span>
                <strong style={{ fontSize: '14px', fontWeight: 600, color: '#ffffff' }}>
                  {item.value.toLocaleString()}
                </strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
