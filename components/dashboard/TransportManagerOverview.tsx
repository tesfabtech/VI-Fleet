'use client';

import { useMemo, useState, useEffect } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCountUp } from '@/hooks/useCountUp';
import { useInView } from '@/hooks/useInView';
import '@/app/transport/overview.css';
import '@/app/transport/chart-panels-light.css';
import '@/app/transport/overview-dark.css';
import '@/app/transport/overview-visual-fix.css';
import '@/app/transport/overview-animations.css';

export type DashboardPoint = { label: string; value: number };

export type DashboardStatus = { label: string; value: number; color?: 'blue' | 'teal' | 'amber' | 'red' | 'slate' };

export type VehicleSummary = { id: string; registration: string; type: string; state: 'Available' | 'Assigned' | 'Unavailable' | 'Inactive' };

/** All values must come from the authenticated organization's real database queries. */

export type TransportManagerOverviewData = {

  kpis: {

    awaitingDispatch: number;

    pendingApproval: number;

    activeScheduledTrips: number;

    tripsInProgress: number;

    overdueTrips: number;

    activeVehicles: number;

    availableVehicles: number;

    assignedVehicles: number;

    activeDrivers: number;

  };

  dispatch: { workflow: DashboardStatus[]; requestsByStatus: DashboardStatus[]; requestsOverTime: DashboardPoint[] };

  trips: { tripsOverTime: DashboardPoint[]; status: DashboardStatus[]; openJourneys: Array<{ id: string; from: string; to: string; date: string; status: string }> };

  vehicles: { status: DashboardStatus[]; usage: DashboardStatus[]; byType: DashboardPoint[]; yard: VehicleSummary[] };

  fuel: { requestsByStatus: DashboardStatus[]; litersOverTime: DashboardPoint[]; litersByVehicle: DashboardPoint[]; purchasedLiters: number; approvedLiters: number };

  attention: Array<{ id: string; title: string; description: string; severity: 'critical' | 'warning' | 'info'; href: string; actionLabel: string }>;

  readyForDispatch: Array<{ id: string; route: string; date: string; href: string }>;

};

const EMPTY: TransportManagerOverviewData = {

  kpis: { awaitingDispatch: 0, pendingApproval: 0, activeScheduledTrips: 0, tripsInProgress: 0, overdueTrips: 0, activeVehicles: 0, availableVehicles: 0, assignedVehicles: 0, activeDrivers: 0 },

  dispatch: { workflow: [], requestsByStatus: [], requestsOverTime: [] },

  trips: { tripsOverTime: [], status: [], openJourneys: [] },

  vehicles: { status: [], usage: [], byType: [], yard: [] },

  fuel: { requestsByStatus: [], litersOverTime: [], litersByVehicle: [], purchasedLiters: 0, approvedLiters: 0 },

  attention: [], readyForDispatch: [],

};

type MetricKey = 'dispatch' | 'trips' | 'vehicles' | 'fuel';

type Props = { data?: TransportManagerOverviewData; onNavigate?: (href: string) => void; onRangeChange?: (days: 7 | 30 | 90) => void; className?: string };

const KPI = [

  { key: 'dispatch' as const, label: 'Awaiting dispatch', icon: '◷', value: (d: TransportManagerOverviewData) => d.kpis.awaitingDispatch, note: (d: TransportManagerOverviewData) => `${d.kpis.pendingApproval} pending approval` },

  { key: 'trips' as const, label: 'Active & scheduled trips', icon: '↗', value: (d: TransportManagerOverviewData) => d.kpis.activeScheduledTrips, note: (d: TransportManagerOverviewData) => `${d.kpis.tripsInProgress} in progress · ${d.kpis.overdueTrips} overdue` },

  { key: 'vehicles' as const, label: 'Active vehicles', icon: '▣', value: (d: TransportManagerOverviewData) => d.kpis.activeVehicles, note: (d: TransportManagerOverviewData) => `${d.kpis.availableVehicles} available · ${d.kpis.assignedVehicles} assigned` },

  { key: 'fuel' as const, label: 'Fuel requests', icon: '⌁', value: (d: TransportManagerOverviewData) => d.fuel.requestsByStatus.reduce((n, x) => n + x.value, 0), note: (d: TransportManagerOverviewData) => `${d.fuel.requestsByStatus.find(x => x.label === 'Pending')?.value ?? 0} pending requests` },

];

function EmptyState({ message }: { message: string }) { return <div className="vf-empty"><span className="vf-empty-mark">⌁</span><strong>No data available</strong><span>{message}</span></div>; }

function BarChart({ data, unit }: { data: DashboardPoint[]; unit: string }) {
  const { ref, isInView } = useInView({ threshold: 0.3 });

  if (!data.length) return <EmptyState message="There is no recorded data for this chart yet." />;

  const max = Math.max(1, ...data.map(x => x.value));

  return <div ref={ref} className={`vf-bars ${isInView ? 'is-visible' : ''}`} role="img" aria-label={`${unit} bar chart`}>

    {data.map((item, i) => <div className="vf-bar-row" key={`${item.label}-${i}`}>

      <span className="vf-bar-label" title={item.label}>{item.label}</span>

      <span className="vf-bar-track"><span className="vf-bar-fill" style={{ width: `${Math.max(item.value ? 2 : 0, item.value / max * 100)}%` }} /></span>

      <strong className="vf-bar-value">{item.value.toLocaleString()}</strong>

      <span className="vf-tooltip">{item.label}: {item.value.toLocaleString()} {unit}</span>

    </div>)}

  </div>;

}

function TrendChart({ data, unit }: { data: DashboardPoint[]; unit: string }) {
  const { ref, isInView } = useInView({ threshold: 0.3 });
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  if (!data.length) return <EmptyState message="There is no recorded activity in this period." />;

  const width = 640, height = 220, pad = { left: 42, right: 14, top: 16, bottom: 32 };

  const max = Math.max(1, ...data.map(x => x.value));

  const x = (i: number) => pad.left + (data.length === 1 ? 0 : i * (width - pad.left - pad.right) / (data.length - 1));

  const y = (v: number) => height - pad.bottom - v / max * (height - pad.top - pad.bottom);

  const points = data.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');

  const area = `${x(0)},${height - pad.bottom} ${points} ${x(data.length - 1)},${height - pad.bottom}`;

  // Find top 3 peaks
  const sortedIndices = data
    .map((p, i) => ({ value: p.value, index: i }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 3)
    .map(item => item.index);

  return <div className="vf-trend-wrap" ref={ref}><svg className={`vf-trend ${isInView ? 'is-visible' : ''}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${unit} trend chart`}>

    <defs>
      <linearGradient id="dark-line-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#3b9dff" />
        <stop offset="100%" stopColor="#2ee6c9" />
      </linearGradient>
      <linearGradient id="dark-trend-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#4da3ff" stopOpacity="0.28" />
        <stop offset="100%" stopColor="#2ee6c9" stopOpacity="0" />
      </linearGradient>
    </defs>

    {[0, .25, .5, .75, 1].map((f, i) => <g key={i}><line x1={pad.left} x2={width - pad.right} y1={y(max * f)} y2={y(max * f)} className="vf-gridline"/><text x={pad.left - 9} y={y(max * f) + 4} textAnchor="end" className="vf-axis-label">{Math.round(max * f)}</text></g>)}

    <polygon points={area} className="vf-area"/><polyline points={points} className="vf-line" />

    {isClient && data.map((p, i) => <g key={`${p.label}-${i}`}>
      <circle cx={x(i)} cy={y(p.value)} r="4" className={sortedIndices.includes(i) ? 'vf-point is-peak' : 'vf-point'} />
      {sortedIndices.includes(i) && <line x1={x(i)} y1={y(p.value)} x2={x(i)} y2={height - pad.bottom} stroke="#2ee6c9" strokeWidth="1" strokeDasharray="4 4" opacity="0.4" />}
      <title>{String(p.label)}: {p.value} {unit}</title>
    </g>)}

    <text x={pad.left} y={height - 7} className="vf-axis-label">{data[0].label}</text><text x={width - pad.right} y={height - 7} textAnchor="end" className="vf-axis-label">{data[data.length - 1].label}</text>

  </svg></div>;

}

function DonutChart({ data, unit }: { data: DashboardStatus[]; unit: string }) {
  const { ref, isInView } = useInView({ threshold: 0.3 });
  const total = data.reduce((n, x) => n + x.value, 0);

  // Brighter colors for better contrast on dark navy background
  const colors: Record<string, string> = { 
    blue: '#60a5fa',  // Bright blue
    teal: '#34d399',  // Bright teal/green
    amber: '#fbbf24', // Bright amber/yellow
    red: '#ff9b93',   // Bright red/pink
    slate: '#a78bfa'  // Bright purple (instead of gray)
  };

  // Default color palette for items without assigned colors
  const defaultColors = ['#60a5fa', '#34d399', '#fbbf24', '#ff9b93', '#a78bfa', '#fb923c'];

  if (!total) return <EmptyState message={`No ${unit} status records are available.`} />;

  let offset = 0;
  const gapDegrees = 1.5; // Gap between segments in degrees (1.5% of circle)

  const segments = data.map((item, i) => { 
    const length = item.value / total * 100; 
    const adjustedLength = Math.max(0, length - gapDegrees); // Subtract gap from each segment
    // Use assigned color or fallback to default palette
    const colorKey = item.color ?? (['blue', 'teal', 'amber', 'red', 'slate'][i % 5] as 'blue' | 'teal' | 'amber' | 'red' | 'slate');
    const segment = { 
      ...item, 
      offset, 
      length: adjustedLength, 
      color: colors[colorKey] || defaultColors[i % defaultColors.length]
    }; 
    offset += length; // Use original length for offset calculation to maintain gaps
    return segment; 
  });

  return <div ref={ref} className={`vf-donut-layout ${isInView ? 'is-visible' : ''}`}><svg viewBox="0 0 150 150" className={`vf-donut ${isInView ? 'is-visible' : ''}`} role="img" aria-label={`${total} ${unit} total`}>

    <circle cx="75" cy="75" r="54" className="vf-donut-track" />

    {segments.map((s, i) => <circle key={`${s.label}-${i}`} cx="75" cy="75" r="54" fill="none" stroke={s.color} strokeWidth="17" pathLength="100" strokeDasharray={`${s.length} ${100 - s.length}`} strokeDashoffset={-s.offset} className="vf-donut-segment"><title>{s.label}: {s.value}</title></circle>)}

    <text x="75" y="72" className="vf-donut-total">{total.toLocaleString()}</text><text x="75" y="90" className="vf-donut-caption">{unit}</text>

  </svg><div className="vf-legend">{segments.map(s => <div className="vf-legend-row" key={s.label}><i style={{ background: s.color }}/><span>{s.label}</span><strong>{s.value.toLocaleString()}</strong></div>)}</div></div>;

}

function Panel({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  const { ref, isInView } = useInView({ threshold: 0.2 });
  
  return <section ref={ref} className={`vf-panel ${isInView ? 'is-visible' : ''}`}><div className="vf-panel-head"><div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>{action}</div>{children}</section>;

}

function DispatchView({ data }: { data: TransportManagerOverviewData }) {
  const workflowRef = useInView({ threshold: 0.3 });
  
  return <><Panel title="Dispatch workflow" subtitle="Current trip requests across each workflow stage."><div ref={workflowRef.ref} className={`vf-flow ${workflowRef.isInView ? 'is-visible' : ''}`}>{data.dispatch.workflow.map((s, idx) => <div className={`vf-flow-step ${workflowRef.isInView ? 'is-visible' : ''}`} key={s.label}><strong>{s.value}</strong><span>{s.label}</span></div>)}</div></Panel>

    <div className="vf-chart-grid"><Panel title="Requests by status" subtitle="A live breakdown of trip request states."><BarChart data={data.dispatch.requestsByStatus.map(x => ({ label: x.label, value: x.value }))} unit="requests"/></Panel><Panel title="Request activity" subtitle="Trip requests recorded over time."><TrendChart data={data.dispatch.requestsOverTime} unit="requests"/></Panel></div></>;

}

function TripsView({ data }: { data: TransportManagerOverviewData }) {
  const journeysRef = useInView({ threshold: 0.3 });
  
  return <><div className="vf-chart-grid"><Panel title="Trips over time" subtitle="Recorded trip activity for the selected period."><TrendChart data={data.trips.tripsOverTime} unit="trips"/></Panel><Panel title="Trip status" subtitle="Current distribution of trip states."><DonutChart data={data.trips.status} unit="trips"/></Panel></div>

    <Panel title="Open journeys" subtitle="Trips that are currently scheduled, in progress, or overdue.">{data.trips.openJourneys.length ? <div ref={journeysRef.ref} className={`vf-journeys ${journeysRef.isInView ? 'is-visible' : ''}`}>{data.trips.openJourneys.map(j => <div className="vf-journey" key={j.id}><div><strong>{j.from}</strong><span className="vf-route-line"/><strong>{j.to}</strong></div><span className="vf-status-pill">{j.status}</span><time>{j.date}</time></div>)}</div> : <EmptyState message="There are no open journeys at the moment."/>}</Panel></>;

}

function VehiclesView({ data }: { data: TransportManagerOverviewData }) {
  const yardRef = useInView({ threshold: 0.3 });
  
  return <><div className="vf-chart-grid"><Panel title="Fleet status" subtitle="Vehicle status from the fleet records."><DonutChart data={data.vehicles.status} unit="vehicles"/></Panel><Panel title="Vehicle assignment" subtitle="Active vehicles by current assignment state."><DonutChart data={data.vehicles.usage} unit="vehicles"/></Panel></div>

    <div className="vf-chart-grid"><Panel title="Vehicles by type"><BarChart data={data.vehicles.byType} unit="vehicles"/></Panel><Panel title="Fleet overview" subtitle="Current vehicle availability and assignment.">{data.vehicles.yard.length ? <div ref={yardRef.ref} className={`vf-yard ${yardRef.isInView ? 'is-visible' : ''}`}>{data.vehicles.yard.slice(0, 10).map(v => <div className="vf-vehicle-card" key={v.id}><span className="vf-vehicle-icon">▰</span><div className="vf-vehicle-info"><strong>{v.registration}</strong><small>{v.type}</small></div><span className={`vf-vehicle-state state-${v.state.toLowerCase()}`}>{v.state}</span></div>)}</div> : <EmptyState message="No vehicle records are available."/>}</Panel></div></>;

}

function FuelView({ data }: { data: TransportManagerOverviewData }) {
  // Use same animation approach as donut charts - trigger immediately when panel appears
  const gaugeRef = useInView({ threshold: 0.1, initiallyVisible: true });

  const denominator = data.fuel.purchasedLiters + data.fuel.approvedLiters;
  const percent = denominator ? Math.round(data.fuel.purchasedLiters / denominator * 100) : 0;
  const arc = "M20 115a90 90 0 0 1 180 0";

  // Sort by value (liters) descending and take top 5
  const topVehiclesByLiters = [...data.fuel.litersByVehicle]
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  return <><div className="vf-chart-grid">
    <Panel title="Fuel purchase progress" subtitle="Purchased liters compared with approved liters.">
      {denominator > 0 ? (
        <div ref={gaugeRef.ref} className={`vf-fuel-gauge-container ${gaugeRef.isInView ? 'is-visible' : ''}`} style={{ textAlign: 'center', padding: '20px' }}>
          <svg viewBox="0 0 220 145" 
               style={{ 
                 width: '100%', 
                 maxWidth: '260px', 
                 margin: '0 auto', 
                 display: 'block',
                 '--needle-angle': `${percent * 1.8 - 90}deg`
               } as React.CSSProperties}
               role="img" 
               aria-label={`${percent}% of approved fuel purchased`}
               className={gaugeRef.isInView ? 'is-visible' : ''}>
            {/* Track (background arc) */}
            <path d={arc} fill="none" stroke="#64748b" strokeOpacity={0.5} strokeWidth={20} strokeLinecap="round" />
            
            {/* Progress arc (teal) */}
            {percent > 0 && (
              <path d={arc} fill="none" stroke="#2ee6c9" strokeWidth={20} strokeLinecap="round"
                    pathLength={100} strokeDasharray={`${percent} 200`}
                    className="vf-gauge-arc"
                    style={{ filter: 'drop-shadow(0 0 4px #60a5fa66)' }} />
            )}
            
            {/* Needle */}
            <line x1={110} y1={115} x2={110} y2={48} stroke="#f2f6ff" strokeWidth={4}
                  strokeLinecap="round" 
                  className="vf-gauge-needle"
                  style={{ transformOrigin: '110px 115px' }} />
            
            {/* Hub (center circle) */}
            <circle cx={110} cy={115} r={8} fill="#f2f6ff" className="vf-gauge-hub" />
            
            {/* E and F labels */}
            <text x={20} y={141} textAnchor="middle" fill="#9fb4d8" fontSize={16} className="vf-gauge-label">E</text>
            <text x={200} y={141} textAnchor="middle" fill="#9fb4d8" fontSize={16} className="vf-gauge-label">F</text>
          </svg>
          
          {/* Text below gauge */}
          <div className="vf-gauge-text" style={{ marginTop: '12px' }}>
            <strong style={{ display: 'block', color: '#f2f6ff', fontSize: '18px', fontWeight: 700, marginBottom: '4px' }}>
              {percent}% purchased
            </strong>
            <small style={{ color: '#b4c6e6', fontSize: '13px' }}>
              {data.fuel.purchasedLiters.toLocaleString()} of {denominator.toLocaleString()} approved liters
            </small>
          </div>
        </div>
      ) : (
        <EmptyState message="No fuel purchase data available." />
      )}
    </Panel>
    <Panel title="Fuel requests by status"><DonutChart data={data.fuel.requestsByStatus} unit="requests"/></Panel>
  </div>

    <div className="vf-chart-grid"><Panel title="Liters requested over time"><TrendChart data={data.fuel.litersOverTime} unit="liters"/></Panel><Panel title="Liters by vehicle"><BarChart data={topVehiclesByLiters} unit="liters"/></Panel></div></>;

}

export default function TransportManagerOverview({ data = EMPTY, onNavigate, onRangeChange, className = '' }: Props) {

  const [selected, setSelected] = useState<MetricKey>('dispatch');

  const [range, setRange] = useState('30');

  const current = useMemo(() => KPI.find(x => x.key === selected)!, [selected]);

  const navigate = (href: string) => onNavigate ? onNavigate(href) : window.location.assign(href);
  
  // Section viewport detection
  const kpiSection = useInView({ threshold: 0.15, initiallyVisible: true });
  const analyticsSection = useInView({ threshold: 0.2 });
  const lowerSection = useInView({ threshold: 0.2 });

  return <div className={`vf-overview-container ${className}`}><div className="vf-overview">

    <div ref={kpiSection.ref} className="vf-kpis">{KPI.map((item, index) => <KPICard key={item.key} item={item} data={data} selected={selected} onSelect={setSelected} isVisible={kpiSection.isInView} index={index} />)}</div>

    <div ref={analyticsSection.ref} id="vf-analytics-panel" className={`vf-analytics ${analyticsSection.isInView ? 'is-visible' : ''}`} key={selected}>

      {selected === 'dispatch' && <DispatchView data={data}/>} {selected === 'trips' && <TripsView data={data}/>} {selected === 'vehicles' && <VehiclesView data={data}/>} {selected === 'fuel' && <FuelView data={data}/>}

    </div>

    <div ref={lowerSection.ref} className="vf-lower-grid"><Panel title="Needs your attention" subtitle="Items that may need a follow-up.">{data.attention.length ? <div className={`vf-attention-list ${lowerSection.isInView ? 'is-visible' : ''}`}>{data.attention.slice(0, 3).map(item => <div className={`vf-attention-item attention-${item.severity}`} key={item.id}><span className="vf-attention-dot"/><div className="vf-attention-copy"><strong>{item.title}</strong><span>{item.description}</span></div><span className="vf-attention-level">{item.severity === 'critical' ? 'Critical' : item.severity === 'warning' ? 'Review' : 'Info'}</span><a href={item.href} style={{ background: 'transparent', border: 0, color: 'var(--primary)', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap', cursor: 'pointer', padding: '7px 12px', borderRadius: '7px', textDecoration: 'none', display: 'inline-block', transition: 'background 0.2s ease, transform 0.1s ease' }}>{item.actionLabel} <span aria-hidden="true">→</span></a></div>)}</div> : <EmptyState message="There are no outstanding attention items."/>}</Panel>

      <Panel title="Ready for dispatch" subtitle="Approved trips waiting to be dispatched.">{data.readyForDispatch.length ? <div className={`vf-ready-list ${lowerSection.isInView ? 'is-visible' : ''}`}>{data.readyForDispatch.slice(0, 3).map(item => <div className="vf-ready-row" key={item.id}><div><strong>{item.id}</strong><span>{item.route}</span></div><time>{item.date}</time><a href={item.href} style={{ background: 'transparent', border: 0, color: 'var(--primary)', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap', cursor: 'pointer', padding: '7px 12px', borderRadius: '7px', textDecoration: 'none', display: 'inline-block', transition: 'background 0.2s ease, transform 0.1s ease' }}>Review <span aria-hidden="true">→</span></a></div>)}</div> : <EmptyState message="No approved trips are waiting for dispatch."/>}</Panel></div>

  </div></div>;

}

function KPICard({ item, data, selected, onSelect, isVisible, index }: { item: typeof KPI[0]; data: TransportManagerOverviewData; selected: MetricKey; onSelect: (key: MetricKey) => void; isVisible: boolean; index: number }) {
  const isSelected = selected === item.key;
  const value = item.value(data);
  const animatedValue = useCountUp(value, { duration: 800, startOnMount: isVisible });
  
  return (
    <button 
      type="button" 
      onClick={() => onSelect(item.key)} 
      className={`vf-kpi ${isSelected ? 'is-selected' : ''} ${isVisible ? 'is-visible' : ''}`}
      aria-pressed={isSelected} 
      aria-controls="vf-analytics-panel"
      style={{ 
        WebkitTapHighlightColor: 'transparent',
        outline: 'none'
      } as CSSProperties}
      onMouseDown={(e) => {
        e.currentTarget.style.transform = 'none';
        e.currentTarget.style.boxShadow = '';
      }}
      onMouseUp={(e) => {
        e.currentTarget.style.transform = '';
        e.currentTarget.style.boxShadow = '';
      }}
    >
      <span className="vf-kpi-icon" aria-hidden="true">{item.icon}</span>
      <span className="vf-kpi-label">{item.label}</span>
      <strong className="vf-kpi-value">{isVisible ? animatedValue : '0'}</strong>
      <span className="vf-kpi-note">{item.note(data)}</span>
      <span className="vf-kpi-indicator">
        {isSelected ? 'Selected view' : 'View analytics'} <span aria-hidden="true">↗</span>
      </span>
    </button>
  );
}
