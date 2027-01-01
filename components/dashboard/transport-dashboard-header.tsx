"use client";

type TransportDashboardHeaderProps = {
  organizationName: string;
};

export function TransportDashboardHeader({
  organizationName,
}: TransportDashboardHeaderProps) {
  return (
    <div className="flex items-baseline gap-3 pb-6">
      <h1
        className="text-2xl font-bold"
        style={{ color: "var(--vi-text-primary)" }}
      >
        Overview
      </h1>
      <span className="text-sm" style={{ color: "var(--vi-text-secondary)" }}>
        {organizationName}
      </span>
    </div>
  );
}
