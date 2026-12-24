"use client";

import Link from "next/link";

interface ModernFleetOverviewProps {
  totalVehicles: number;
  activeVehicles: number;
  idleVehicles: number;
  offlineVehicles: number;
  inactiveVehicles: number;
  openAlerts: number;
}

export function ModernFleetOverview({
  totalVehicles,
  activeVehicles,
  idleVehicles,
  offlineVehicles,
  inactiveVehicles,
  openAlerts,
}: ModernFleetOverviewProps) {
  const cards = [
    {
      title: "Total Vehicles",
      value: totalVehicles,
      description: "Registered in fleet",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
        </svg>
      ),
      iconBg: "bg-blue-100",
      iconColor: "text-blue-600",
      valueColor: "text-blue-600",
      borderColor: "border-blue-200",
      hoverBorder: "hover:border-blue-300",
      href: null,
    },
    {
      title: "Active Vehicles",
      value: activeVehicles,
      description: "Currently operating or moving",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      ),
      iconBg: "bg-emerald-100",
      iconColor: "text-emerald-600",
      valueColor: "text-emerald-600",
      borderColor: "border-emerald-200",
      hoverBorder: "hover:border-emerald-300",
      href: null,
    },
    {
      title: "Idle Vehicles",
      value: idleVehicles,
      description: "Stationary with operation evidence",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
      iconBg: "bg-amber-100",
      iconColor: "text-amber-600",
      valueColor: "text-amber-600",
      borderColor: "border-amber-200",
      hoverBorder: "hover:border-amber-300",
      href: null,
    },
    {
      title: "Offline Vehicles",
      value: offlineVehicles,
      description: "GPS communication unavailable",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <line x1="1" y1="1" x2="23" y2="23" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M16.72 11.06A10.94 10.94 0 0119 12.55M5 12.55a10.94 10.94 0 015.17-2.39M10.71 5.05A16 16 0 0119.07 10.5M12 12l.01.01M8 16H9a4 4 0 004-4V6" />
        </svg>
      ),
      iconBg: "bg-rose-100",
      iconColor: "text-rose-600",
      valueColor: "text-rose-600",
      borderColor: "border-rose-200",
      hoverBorder: "hover:border-rose-300",
      href: null,
    },
    {
      title: "Inactive Vehicles",
      value: inactiveVehicles,
      description: "Prolonged non-operation",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <circle cx="12" cy="12" r="10" />
          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
        </svg>
      ),
      iconBg: "bg-slate-100",
      iconColor: "text-slate-600",
      valueColor: "text-slate-600",
      borderColor: "border-slate-200",
      hoverBorder: "hover:border-slate-300",
      href: null,
    },
    {
      title: "Open Alerts",
      value: openAlerts,
      description: "Unresolved monitoring events",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      ),
      iconBg: "bg-orange-100",
      iconColor: "text-orange-600",
      valueColor: "text-orange-600",
      borderColor: "border-orange-200",
      hoverBorder: "hover:border-orange-300",
      href: "/transport/monitoring/events",
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {cards.map((card) => {
        const CardWrapper = card.href ? Link : "div";
        const wrapperProps = card.href ? { href: card.href } : {};

        return (
          <CardWrapper
            key={card.title}
            {...wrapperProps}
            className={`group relative overflow-hidden rounded-xl border ${card.borderColor} bg-white p-5 shadow-sm transition ${card.hoverBorder} ${card.href ? "cursor-pointer hover:shadow-md" : ""}`}
          >
            {/* Icon */}
            <div className={`mb-3 inline-flex h-11 w-11 items-center justify-center rounded-lg ${card.iconBg} transition group-hover:scale-110`}>
              <div className={`h-5 w-5 ${card.iconColor}`}>
                {card.icon}
              </div>
            </div>

            {/* Title */}
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {card.title}
            </p>

            {/* Value */}
            <p className={`mt-2 text-3xl font-bold tracking-tight ${card.valueColor}`}>
              {card.value}
            </p>

            {/* Description */}
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {card.description}
            </p>

            {/* Hover indicator for links */}
            {card.href && (
              <div className="absolute right-3 top-3 opacity-0 transition group-hover:opacity-100">
                <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </div>
            )}
          </CardWrapper>
        );
      })}
    </div>
  );
}
