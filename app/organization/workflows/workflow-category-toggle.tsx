"use client";

import Link from "next/link";
import type { WorkflowCategoryGroup } from "@/lib/workflow/categories";

interface WorkflowCategoryToggleProps {
  activeGroup: WorkflowCategoryGroup;
  transportationCount: number;
  fuelMaintenanceCount: number;
}

export function WorkflowCategoryToggle({
  activeGroup,
  transportationCount,
  fuelMaintenanceCount,
}: WorkflowCategoryToggleProps) {
  const isTransport = activeGroup === "transportation";

  return (
    <div
      role="tablist"
      aria-label="Workflow category groups"
      className="inline-flex w-full sm:w-auto flex-col sm:flex-row rounded-xl border border-slate-200 bg-slate-100 p-1 gap-1"
    >
      <Link
        role="tab"
        aria-selected={isTransport}
        href="/organization/workflows?group=transportation"
        className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
          isTransport
            ? "bg-white text-slate-900 shadow-xs"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
        }`}
      >
        <span>Transportation</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            isTransport
              ? "bg-blue-100 text-blue-800"
              : "bg-slate-200 text-slate-700"
          }`}
        >
          {transportationCount}
        </span>
      </Link>

      <Link
        role="tab"
        aria-selected={!isTransport}
        href="/organization/workflows?group=fuel-maintenance"
        className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
          !isTransport
            ? "bg-white text-slate-900 shadow-xs"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
        }`}
      >
        <span>Fuel &amp; Maintenance</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            !isTransport
              ? "bg-indigo-100 text-indigo-800"
              : "bg-slate-200 text-slate-700"
          }`}
        >
          {fuelMaintenanceCount}
        </span>
      </Link>
    </div>
  );
}
