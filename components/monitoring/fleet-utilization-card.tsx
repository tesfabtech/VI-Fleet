import type { UtilizationSummary } from "@/lib/monitoring";

interface FleetUtilizationCardProps {
  utilization: UtilizationSummary;
}

export function FleetUtilizationCard({ utilization }: FleetUtilizationCardProps) {
  const utilizationPercent = Math.round(utilization.overallUtilizationRate * 100);
  
  // Determine color based on utilization rate
  const getUtilizationColor = (rate: number) => {
    if (rate >= 0.7) return { text: "text-emerald-700", bg: "bg-emerald-100", border: "border-emerald-200" };
    if (rate >= 0.4) return { text: "text-amber-700", bg: "bg-amber-100", border: "border-amber-200" };
    return { text: "text-slate-700", bg: "bg-slate-100", border: "border-slate-200" };
  };

  const utilizationColor = getUtilizationColor(utilization.overallUtilizationRate);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="border-b border-slate-200 pb-3">
        <h2 className="text-base font-bold text-slate-900">Fleet Utilization</h2>
        <p className="mt-0.5 text-xs text-slate-600">
          Current utilization snapshot • Period: {new Date(utilization.periodStart).toLocaleDateString()} - {new Date(utilization.periodEnd).toLocaleTimeString()}
        </p>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Overall Utilization */}
        <div className={`rounded-xl border ${utilizationColor.border} ${utilizationColor.bg} p-4`}>
          <p className="text-xs font-semibold text-slate-600 uppercase">Overall Utilization</p>
          <p className={`mt-2 text-3xl font-bold ${utilizationColor.text}`}>
            {utilizationPercent}%
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {utilization.byState.ACTIVE} of {utilization.totalVehicles} active
          </p>
        </div>

        {/* State Breakdown */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-semibold text-slate-600 uppercase">By State</p>
          <div className="mt-2 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-700">Active:</span>
              <span className="font-bold text-emerald-700">{utilization.byState.ACTIVE}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-700">Idle:</span>
              <span className="font-bold text-amber-700">{utilization.byState.IDLE}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-700">Offline:</span>
              <span className="font-bold text-rose-700">{utilization.byState.OFFLINE}</span>
            </div>
            {(utilization.byState.INACTIVE > 0 || utilization.byState.UNKNOWN > 0) && (
              <>
                {utilization.byState.INACTIVE > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700">Inactive:</span>
                    <span className="font-bold text-slate-600">{utilization.byState.INACTIVE}</span>
                  </div>
                )}
                {utilization.byState.UNKNOWN > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700">Unknown:</span>
                    <span className="font-bold text-slate-500">{utilization.byState.UNKNOWN}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Top Departments (if available) */}
        {utilization.byDepartment.length > 0 && (
          <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-600 uppercase">By Department</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {utilization.byDepartment.slice(0, 4).map(dept => {
                const deptUtilPercent = Math.round(dept.utilizationRate * 100);
                return (
                  <div key={dept.departmentId} className="rounded-lg bg-slate-50 p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {dept.departmentName}
                      </span>
                      <span className="text-xs font-bold text-slate-700">
                        {deptUtilPercent}%
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      {dept.activeVehicles} / {dept.totalVehicles} active
                    </div>
                  </div>
                );
              })}
            </div>
            {utilization.byDepartment.length > 4 && (
              <p className="mt-2 text-center text-[10px] text-slate-500">
                + {utilization.byDepartment.length - 4} more departments
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
