'use client';

import { useState } from 'react';
import './tracking-info-cards.css';

type InfoCard = {
  label: string;
  value: string | number;
  description: string;
  icon: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
};

type InfoCardsProps = {
  summary: {
    total: number;
    active: number;
    moving: number;
    staleOrOffline: number;
    onTrip: number;
    untracked: number;
  };
  streamStatus: 'connecting' | 'live' | 'polling';
  lastSyncAt: string | null;
};

export function TrackingInfoCards({ summary, streamStatus, lastSyncAt }: InfoCardsProps) {
  const [activeView, setActiveView] = useState<'overview' | 'status'>('overview');

  const overviewCards: InfoCard[] = [
    {
      label: 'Total Fleet',
      value: summary.total,
      description: 'Registered vehicles',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="1" y="3" width="15" height="13"/>
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
          <circle cx="5.5" cy="18.5" r="2.5"/>
          <circle cx="18.5" cy="18.5" r="2.5"/>
        </svg>
      ),
    },
    {
      label: 'Live Tracking',
      value: summary.active,
      description: 'Active GPS connections',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="10" r="3"/>
          <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 7 8 11.7z"/>
        </svg>
      ),
      trend: 'up',
      trendValue: `${((summary.active / summary.total) * 100).toFixed(0)}%`,
    },
    {
      label: 'Moving Now',
      value: summary.moving,
      description: 'Vehicles in motion',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/>
          <polyline points="17 6 23 6 23 12"/>
        </svg>
      ),
    },
    {
      label: 'On Trip',
      value: summary.onTrip,
      description: 'Active journeys',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
          <polyline points="9 22 9 12 15 12 15 22"/>
        </svg>
      ),
    },
    {
      label: 'Stationary',
      value: summary.total - summary.moving,
      description: 'Parked vehicles',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      ),
    },
    {
      label: 'Stream Status',
      value: streamStatus.toUpperCase(),
      description: lastSyncAt ? `Synced ${formatRelativeTime(lastSyncAt)}` : 'Connecting...',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.55a11 11 0 0 1 14.08 0"/>
          <path d="M1.42 9a16 16 0 0 1 21.16 0"/>
          <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/>
          <circle cx="12" cy="20" r="1"/>
        </svg>
      ),
    },
  ];

  const statusCards: InfoCard[] = [
    {
      label: 'Live',
      value: summary.active,
      description: 'Real-time GPS active',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <polyline points="12 6 12 12 16 14"/>
        </svg>
      ),
    },
    {
      label: 'Stale / Offline',
      value: summary.staleOrOffline,
      description: 'GPS connection issues',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
        </svg>
      ),
    },
    {
      label: 'Untracked',
      value: summary.untracked,
      description: 'No GPS device assigned',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13"/>
          <line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
      ),
    },
    {
      label: 'Connected',
      value: `${((summary.active / summary.total) * 100).toFixed(0)}%`,
      description: 'Fleet connectivity rate',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
        </svg>
      ),
    },
    {
      label: 'Reliability',
      value: `${(((summary.total - summary.untracked) / summary.total) * 100).toFixed(0)}%`,
      description: 'GPS deployment rate',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
          <polyline points="22 4 12 14.01 9 11.01"/>
        </svg>
      ),
    },
    {
      label: 'Last Update',
      value: lastSyncAt ? formatRelativeTime(lastSyncAt) : '—',
      description: 'Latest sync timestamp',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="23 4 23 10 17 10"/>
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
        </svg>
      ),
    },
  ];

  const currentCards = activeView === 'overview' ? overviewCards : statusCards;

  return (
    <div className="tracking-info-panel-container">
      {/* Navigation */}
      <div className="tracking-info-nav">
        <button
          onClick={() => setActiveView('overview')}
          className={`tracking-info-nav-btn ${activeView === 'overview' ? 'tracking-info-nav-btn-active' : ''}`}
        >
          Overview
        </button>
        <button
          onClick={() => setActiveView('status')}
          className={`tracking-info-nav-btn ${activeView === 'status' ? 'tracking-info-nav-btn-active' : ''}`}
        >
          Status
        </button>
      </div>

      {/* Cards Grid */}
      <div className="tracking-info-cards-grid">
        {currentCards.map((card) => (
          <div key={card.label} className="tracking-info-card">
            <div className="tracking-info-card-icon">{card.icon}</div>
            <div className="tracking-info-card-content">
              <div className="tracking-info-card-label">{card.label}</div>
              <div className="tracking-info-card-value">
                {typeof card.value === 'number' ? card.value.toLocaleString() : card.value}
                {card.trend && card.trendValue && (
                  <span className={`tracking-info-card-trend tracking-info-card-trend-${card.trend}`}>
                    {card.trendValue}
                  </span>
                )}
              </div>
              <div className="tracking-info-card-description">{card.description}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function formatRelativeTime(isoString: string): string {
  const now = Date.now();
  const then = new Date(isoString).getTime();
  const diffSeconds = Math.floor((now - then) / 1000);

  if (diffSeconds < 60) return 'just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  return `${Math.floor(diffSeconds / 86400)}d ago`;
}
