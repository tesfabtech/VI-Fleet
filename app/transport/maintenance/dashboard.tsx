'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { MaintenanceAnalytics, MaintenancePeriod } from '@/lib/maintenance/analytics-data';
import { MaintenanceKPICards } from '@/components/maintenance/maintenance-kpi-cards';
import { MasterMaintenanceTable } from '@/components/maintenance/master-maintenance-table';
import './maintenance-dashboard.css';

type MaintenanceRecord = {
  id: string;
  vehicleRegistration: string | null;
  maintenanceType: string;
  title: string;
  status: string;
  requestedDate: Date | string;
  estimatedCost: number | string | null;
  requestedByName: string | null;
};

type DashboardProps = {
  analytics: MaintenanceAnalytics;
  currency: string;
  period: MaintenancePeriod;
  onPeriodChange: (period: MaintenancePeriod) => void;
  recentRecords?: MaintenanceRecord[];
};

export function MaintenanceDashboard({ analytics, currency, period, onPeriodChange, recentRecords = [] }: DashboardProps) {
  // Calculate total verified spend
  const totalVerifiedSpend = analytics.byType.reduce((sum, item) => sum + item.spend, 0);

  // Format currency
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  // Format number with commas
  const formatNumber = (num: number) => {
    return num.toLocaleString();
  };

  // Format expenditure string
  const expenditureString = `${currency} ${formatCurrency(totalVerifiedSpend)}`;

  // Period selector
  const periods: { value: MaintenancePeriod; label: string }[] = [
    { value: 'MONTHLY', label: 'Monthly' },
    { value: 'QUARTERLY', label: 'Quarterly' },
    { value: 'YEARLY', label: 'Yearly' },
    { value: 'CUSTOM', label: 'Custom' },
  ];

  // Donut chart colors
  const donutColors = ['#4c84f0', '#6fb2ff', '#35d6ee', '#1f6f86'];

  return (
    <div className="mx-container">
      {/* KPI Cards */}
      <div style={{ marginBottom: '40px' }}>
        <MaintenanceKPICards
          totalRecords={analytics.kpis.totalRecords}
          scheduled={analytics.kpis.scheduled}
          upcoming={analytics.kpis.upcoming}
          overdue={analytics.kpis.overdue}
          expenditure={expenditureString}
          currency={currency}
        />
      </div>

      {/* Analytics Charts */}
      <div className="mx-grid" style={{ marginBottom: '40px' }}>
        {/* Chart 1: Cost Breakdown */}
        <div className="mx-chart-card">
          <h3>Maintenance Cost Breakdown</h3>
          <div className="mx-chart-content">
            {analytics.byType.length > 0 ? (
              <DonutChart data={analytics.byType} currency={currency} colors={donutColors} />
            ) : (
              <EmptyDonutChart message="No cost data available" />
            )}
          </div>
        </div>

        {/* Chart 2: Maintenance Activity */}
        <div className="mx-chart-card">
          <h3>Maintenance Activity</h3>
          <div className="mx-chart-content">
            {analytics.monthly.length > 0 ? (
              <ActivityChart data={analytics.monthly} />
            ) : (
              <EmptyActivityChart message="No activity data available" />
            )}
          </div>
        </div>

        {/* Chart 3: Top 5 Vehicles */}
        <div className="mx-chart-card">
          <h3>Top 5 Vehicles by Maintenance Cost</h3>
          <div className="mx-chart-content">
            {analytics.topVehicles.length > 0 ? (
              <TopVehiclesChart data={analytics.topVehicles} currency={currency} />
            ) : (
              <EmptyTopVehiclesChart message="No vehicle cost data available" />
            )}
          </div>
        </div>
      </div>

      {/* Recent Maintenance Records */}
      <div style={{ marginTop: '56px' }}>
        <MasterMaintenanceTable records={recentRecords} currency={currency} />
      </div>
    </div>
  );
}

// Empty Chart Components
function EmptyDonutChart({ message }: { message: string }) {
  return (
    <div className="mx-empty-chart">
      <div className="mx-empty-chart-visual">
        <svg className="mx-empty-donut" viewBox="0 0 150 150">
          <circle
            cx="75"
            cy="75"
            r="54"
            fill="none"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth="18"
          />
          <circle
            cx="75"
            cy="75"
            r="54"
            fill="none"
            stroke="rgba(255, 255, 255, 0.15)"
            strokeWidth="17"
            strokeDasharray="85 255"
            style={{
              transform: 'rotate(-90deg)',
              transformOrigin: '75px 75px',
            }}
          />
          <circle
            cx="75"
            cy="75"
            r="54"
            fill="none"
            stroke="rgba(255, 255, 255, 0.12)"
            strokeWidth="17"
            strokeDasharray="85 255"
            strokeDashoffset="-85"
            style={{
              transform: 'rotate(-90deg)',
              transformOrigin: '75px 75px',
            }}
          />
          <circle
            cx="75"
            cy="75"
            r="54"
            fill="none"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth="17"
            strokeDasharray="85 255"
            strokeDashoffset="-170"
            style={{
              transform: 'rotate(-90deg)',
              transformOrigin: '75px 75px',
            }}
          />
        </svg>
      </div>
      <div>{message}</div>
    </div>
  );
}

function EmptyActivityChart({ message }: { message: string }) {
  return (
    <div className="mx-empty-chart">
      <div className="mx-empty-chart-visual">
        <div className="mx-empty-bars">
          <div className="mx-empty-bar" style={{ height: '40%' }} />
          <div className="mx-empty-bar" style={{ height: '60%' }} />
          <div className="mx-empty-bar" style={{ height: '45%' }} />
          <div className="mx-empty-bar" style={{ height: '70%' }} />
          <div className="mx-empty-bar" style={{ height: '50%' }} />
          <div className="mx-empty-bar" style={{ height: '55%' }} />
        </div>
      </div>
      <div>{message}</div>
    </div>
  );
}

function EmptyTopVehiclesChart({ message }: { message: string }) {
  return (
    <div className="mx-empty-chart">
      <div className="mx-empty-chart-visual">
        <div className="mx-empty-horizontal-bars">
          {[80, 65, 50, 40, 30].map((width, index) => (
            <div key={index} className="mx-empty-h-bar">
              <div className="mx-empty-h-bar-label" />
              <div className="mx-empty-h-bar-track" style={{ width: `${width}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div>{message}</div>
    </div>
  );
}

// Donut Chart Component
function DonutChart({
  data,
  currency,
  colors,
}: {
  data: Array<{ type: string; spend: number }>;
  currency: string;
  colors: string[];
}) {
  const total = data.reduce((sum, item) => sum + item.spend, 0);
  
  if (total === 0) {
    return <div className="mx-empty">No expenditure data</div>;
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  // Calculate donut segments
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let currentOffset = 0;

  return (
    <div className="mx-donut-container">
      <svg className="mx-donut" viewBox="0 0 150 150">
        <circle
          cx="75"
          cy="75"
          r={radius}
          fill="none"
          stroke="rgba(255, 255, 255, 0.1)"
          strokeWidth="18"
        />
        {data.map((item, index) => {
          const percentage = (item.spend / total) * 100;
          const strokeDasharray = `${(percentage / 100) * circumference} ${circumference}`;
          const strokeDashoffset = -currentOffset;
          currentOffset += (percentage / 100) * circumference;

          return (
            <circle
              key={item.type}
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke={colors[index % colors.length]}
              strokeWidth="17"
              strokeDasharray={strokeDasharray}
              strokeDashoffset={strokeDashoffset}
              style={{
                transform: 'rotate(-90deg)',
                transformOrigin: '75px 75px',
              }}
            />
          );
        })}
        <text x="75" y="70" textAnchor="middle" className="big">
          {currency}
        </text>
        <text x="75" y="85" textAnchor="middle" className="big">
          {formatCurrency(total)}
        </text>
        <text x="75" y="98" textAnchor="middle" className="small">
          Total
        </text>
      </svg>

      <div className="mx-legend">
        {data.map((item, index) => {
          const percentage = ((item.spend / total) * 100).toFixed(1);
          return (
            <div key={item.type} className="mx-row">
              <span className="mx-legend-label">
                <i className="mx-legend-dot" style={{ background: colors[index % colors.length] }} />
                {item.type}
              </span>
              <strong className="mx-legend-value">
                {percentage}% · {currency} {formatCurrency(item.spend)}
              </strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Activity Chart Component (simplified)
function ActivityChart({
  data,
}: {
  data: Array<{ month: string; preventiveCount: number; correctiveCount: number }>;
}) {
  if (data.length === 0) {
    return <div className="mx-empty">No activity data</div>;
  }

  // Show last 6 months
  const recentData = data.slice(-6);
  const max = Math.max(
    ...recentData.flatMap((d) => [d.preventiveCount, d.correctiveCount]),
    1
  );

  return (
    <div className="mx-activity">
      {recentData.map((item) => {
        const preventivePct = (item.preventiveCount / max) * 100;
        const correctivePct = (item.correctiveCount / max) * 100;
        const monthName = new Date(item.month + '-01').toLocaleDateString('en', { month: 'short' });

        return (
          <div key={item.month} className="mx-activity-row">
            <div className="mx-activity-label">{monthName}</div>
            <div className="mx-activity-bars">
              <div
                className="mx-activity-bar mx-activity-bar-preventive"
                style={{ width: `${preventivePct}%` }}
                title={`Preventive: ${item.preventiveCount}`}
              />
              <div
                className="mx-activity-bar mx-activity-bar-corrective"
                style={{ width: `${correctivePct}%` }}
                title={`Corrective: ${item.correctiveCount}`}
              />
            </div>
          </div>
        );
      })}
      <div className="mx-activity-legend">
        <span className="mx-activity-legend-item">
          <i className="mx-activity-legend-dot mx-activity-legend-dot-preventive" />
          Preventive
        </span>
        <span className="mx-activity-legend-item">
          <i className="mx-activity-legend-dot mx-activity-legend-dot-corrective" />
          Corrective
        </span>
      </div>
    </div>
  );
}

// Top Vehicles Chart Component
function TopVehiclesChart({
  data,
  currency,
}: {
  data: Array<{ vehicleId: string; registration: string; type: string; spend: number }>;
  currency: string;
}) {
  if (data.length === 0) {
    return <div className="mx-empty">No vehicle cost data</div>;
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const max = Math.max(...data.map((v) => v.spend), 1);
  const top5 = data.slice(0, 5);

  return (
    <div>
      {top5.map((vehicle) => {
        const percentage = (vehicle.spend / max) * 100;
        return (
          <div key={vehicle.vehicleId} className="mx-top">
            <div className="mx-top-row">
              <span>
                <strong>{vehicle.registration}</strong>
                <small>{vehicle.type}</small>
              </span>
              <strong>
                {currency} {formatCurrency(vehicle.spend)}
              </strong>
            </div>
            <div className="mx-track">
              <span style={{ width: `${percentage}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
