"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import "./monitoring-master.css";

interface ModernPageHeaderProps {
  organizationName: string;
}

export function ModernPageHeader({ organizationName }: ModernPageHeaderProps) {
  const router = useRouter();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setLastUpdated(new Date());
    
    setTimeout(() => {
      setIsRefreshing(false);
    }, 1000);
  };

  const formatLastUpdated = () => {
    const now = new Date();
    const diff = Math.floor((now.getTime() - lastUpdated.getTime()) / 1000);
    
    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return `${Math.floor(diff / 3600)}h ago`;
  };

  return (
    <div className="monitoring-page-header">
      <div className="monitoring-header-content">
        {/* Left: Title and Description */}
        <div className="monitoring-header-text">
          <div className="monitoring-header-title-row">
            <p className="monitoring-header-eyebrow">
              {organizationName} • Fleet Operations
            </p>
            <h1 className="monitoring-header-title">
              Fleet Monitoring
            </h1>
          </div>
          
          <p className="monitoring-header-subtitle">
            Get a clear overview of your fleet, monitor vehicle availability, and stay informed about operational activities.
          </p>
        </div>

        {/* Right: Actions and Status */}
        <div className="monitoring-header-actions">
          <div className="monitoring-header-buttons">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="monitoring-btn-secondary"
            >
              <svg className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <a
              href="/transport/vehicles"
              className="monitoring-btn-primary"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
              </svg>
              View All Vehicles
            </a>
          </div>

          <div className="monitoring-header-status">
            <div className="monitoring-status-indicator" />
            <span>Last updated {formatLastUpdated()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
