"use client";

interface UtilizationData {
  organizationId: string;
  periodStart: Date;
  periodEnd: Date;
  totalVehicles: number;
  byState: {
    ACTIVE: number;
    IDLE: number;
    OFFLINE: number;
    INACTIVE: number;
    UNKNOWN: number;
  };
  byDepartment: Array<{
    departmentId: string;
    departmentName: string;
    totalVehicles: number;
    activeVehicles: number;
    utilizationRate: number;
  }>;
  overallUtilizationRate: number;
}

interface ModernUtilizationSectionProps {
  utilization: UtilizationData | null;
}

export function ModernUtilizationSection({ utilization }: ModernUtilizationSectionProps) {
  if (!utilization) {
    return (
      <div className="modern-utilization-card">
        <div className="utilization-header">
          <h2 className="utilization-title">Fleet Utilization</h2>
        </div>
        <div className="utilization-content">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
              <svg className="h-6 w-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
            <p className="text-sm text-slate-500">No utilization data available</p>
          </div>
        </div>
      </div>
    );
  }

  const { totalVehicles, byState, overallUtilizationRate } = utilization;
  const activeVehiclesCount = byState.ACTIVE;
  const utilizationRate = overallUtilizationRate * 100; // Convert to percentage

  const getUtilizationColor = (rate: number) => {
    if (rate >= 70) return { text: "text-emerald-600", bg: "bg-emerald-100", ring: "ring-emerald-500" };
    if (rate >= 50) return { text: "text-amber-600", bg: "bg-amber-100", ring: "ring-amber-500" };
    return { text: "text-rose-600", bg: "bg-rose-100", ring: "ring-rose-500" };
  };

  const utilizationColor = getUtilizationColor(utilizationRate);

  return (
    <div className="modern-utilization-card">
      {/* Header */}
      <div className="utilization-header">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
            <svg className="h-5 w-5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
              <polyline points="17 6 23 6 23 12" />
            </svg>
          </div>
          <div>
            <h2 className="utilization-title">Fleet Utilization</h2>
            <p className="utilization-description">Current operational metrics</p>
          </div>
        </div>
      </div>

      {/* Utilization Rate Circle */}
      <div className="utilization-content">
        <div className="flex justify-center">
          <div className="relative">
            {/* Circle Progress */}
            <svg className="h-36 w-36 -rotate-90 transform">
              <circle
                cx="72"
                cy="72"
                r="60"
                stroke="currentColor"
                strokeWidth="8"
                fill="none"
                className="text-slate-100"
              />
              <circle
                cx="72"
                cy="72"
                r="60"
                stroke="currentColor"
                strokeWidth="8"
                fill="none"
                strokeDasharray={`${2 * Math.PI * 60}`}
                strokeDashoffset={`${2 * Math.PI * 60 * (1 - utilizationRate / 100)}`}
                className={utilizationColor.text}
                strokeLinecap="round"
              />
            </svg>

            {/* Center Text */}
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`text-3xl font-bold ${utilizationColor.text}`}>
                {Math.round(utilizationRate)}%
              </span>
              <span className="text-xs font-semibold text-slate-500">Utilization</span>
            </div>
          </div>
        </div>

        {/* Metrics Cards */}
        <div className="mt-6 space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100">
                <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </div>
              <span className="text-sm font-medium text-slate-700">In Operation</span>
            </div>
            <span className="text-lg font-bold text-slate-900">
              {activeVehiclesCount}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100">
                <svg className="h-4 w-4 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
                </svg>
              </div>
              <span className="text-sm font-medium text-slate-700">Available</span>
            </div>
            <span className="text-lg font-bold text-slate-900">
              {totalVehicles - activeVehiclesCount}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100">
                <svg className="h-4 w-4 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <span className="text-sm font-medium text-slate-700">Idle</span>
            </div>
            <span className="text-lg font-bold text-slate-900">
              {byState.IDLE}
            </span>
          </div>
        </div>

        {/* Summary Text */}
        <div className="mt-4 rounded-lg bg-blue-50 p-4">
          <p className="text-xs leading-relaxed text-slate-700">
            {activeVehiclesCount > 0 ? (
              <>
                <span className="font-semibold text-blue-700">{activeVehiclesCount} vehicles</span>{" "}
                are currently operational. Fleet utilization is at{" "}
                <span className="font-semibold text-blue-700">{Math.round(utilizationRate)}%</span>.
                {byState.IDLE > 0 && (
                  <>
                    {" "}<span className="font-semibold text-blue-700">{byState.IDLE}</span> are idle.
                  </>
                )}
              </>
            ) : (
              <>
                No vehicles are currently operational. Fleet utilization is at{" "}
                <span className="font-semibold text-blue-700">{Math.round(utilizationRate)}%</span>.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
