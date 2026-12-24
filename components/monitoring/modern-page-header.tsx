"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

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
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-blue-50/30 to-white p-6 shadow-sm md:p-8">
      {/* Subtle decorative background */}
      <div className="pointer-events-none absolute right-0 top-0 h-full w-1/3 bg-gradient-to-l from-blue-100/20 to-transparent" />
      
      <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        {/* Left: Title and Description */}
        <div className="flex-1 space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 shadow-lg shadow-blue-600/25">
              <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                {organizationName} • Fleet Operations
              </p>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
                Fleet Monitoring
              </h1>
            </div>
          </div>
          
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
            Get a clear overview of your fleet, monitor vehicle availability, and stay informed about operational activities.
          </p>
        </div>

        {/* Right: Actions and Status */}
        <div className="flex flex-col gap-3 md:items-end">
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
            >
              <svg className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <a
              href="/transport/vehicles"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-700"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
              </svg>
              View All Vehicles
            </a>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Last updated {formatLastUpdated()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
