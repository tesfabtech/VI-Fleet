"use client";

import Link from "next/link";

type TabKey = "all" | "preventive" | "corrective";

type MaintenanceTabsProps = {
  currentTab: TabKey;
  buildHref?: (tab: TabKey) => string;
  searchQuery?: string;
  basePath?: string;
};

const tabs = [
  { key: "all" as const, label: "All" },
  { key: "preventive" as const, label: "Preventive" },
  { key: "corrective" as const, label: "Corrective" },
];

export default function MaintenanceTabs({
  currentTab,
  buildHref,
  searchQuery = "",
  basePath = "/transport/maintenance",
}: MaintenanceTabsProps) {
  const getHref = (tab: TabKey) => {
    if (buildHref) return buildHref(tab);
    const params = new URLSearchParams();
    if (tab !== "all") params.set("tab", tab);
    if (searchQuery) params.set("search", searchQuery);
    const query = params.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  return (
    <div className="inline-flex gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
      {tabs.map(({ key, label }) => (
        <Link
          key={key}
          href={getHref(key)}
          role="tab"
          aria-selected={currentTab === key}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            currentTab === key
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          {label}
        </Link>
      ))}
    </div>
  );
}
