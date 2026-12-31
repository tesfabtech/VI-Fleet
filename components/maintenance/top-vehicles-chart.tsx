"use client";

type VehicleData = {
  vehicleId: string;
  registration: string;
  type: string;
  spend: number;
};

type TopVehiclesChartProps = {
  data: VehicleData[];
  currency: string;
};

export function TopVehiclesChart({ data, currency }: TopVehiclesChartProps) {
  if (data.length === 0) {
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

  const highestSpend = Math.max(...data.map(v => v.spend));

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '16px',
      paddingTop: '8px',
    }}>
      {data.map((vehicle, index) => (
        <div key={vehicle.vehicleId}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: '8px',
            fontSize: '13px',
          }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
              <span style={{ fontWeight: 700, color: '#f4f8ff' }}>
                {vehicle.registration}
              </span>
              <span style={{ color: '#8398b5', fontSize: '12px' }}>
                {vehicle.type}
              </span>
            </div>
            <span style={{ fontWeight: 700, color: '#f4f8ff' }}>
              {vehicle.spend.toLocaleString('en-US', { minimumFractionDigits: 0 })} {currency}
            </span>
          </div>
          <div style={{
            height: '7px',
            backgroundColor: '#0b203d',
            border: '1px solid #24466e',
            borderRadius: '4px',
            overflow: 'hidden',
          }}>
            <div
              style={{
                height: '100%',
                width: `${(vehicle.spend / highestSpend) * 100}%`,
                background: 'linear-gradient(90deg, #4c9cff 0%, #27cdbd 100%)',
                borderRadius: '4px',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
