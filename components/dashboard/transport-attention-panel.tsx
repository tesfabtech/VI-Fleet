"use client";

import Link from "next/link";

type AttentionItem = {
  id: string;
  type: "overdue" | "maintenance";
  title: string;
  description: string;
  priority: "critical" | "warning";
  href: string;
  timestamp?: string;
};

type TransportAttentionPanelProps = {
  items: AttentionItem[];
};

function OverdueIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function MaintenanceIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"
      />
    </svg>
  );
}

const ICON_MAP = {
  overdue: OverdueIcon,
  maintenance: MaintenanceIcon,
};

export function TransportAttentionPanel({
  items,
}: TransportAttentionPanelProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div
      className="rounded-lg border transition-colors"
      style={{
        borderColor: "var(--vi-border)",
        backgroundColor: "var(--vi-card-bg)",
      }}
    >
      <div
        className="flex items-center justify-between border-b px-6 py-4 transition-colors"
        style={{ borderColor: "var(--vi-border)" }}
      >
        <h2
          className="text-sm font-semibold"
          style={{ color: "var(--vi-text-primary)" }}
        >
          Needs your attention
        </h2>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--vi-border)",
            color: "var(--vi-text-secondary)",
          }}
        >
          {items.length}
        </span>
      </div>

      <div className="divide-y" style={{ borderColor: "var(--vi-border)" }}>
        {items.slice(0, 5).map((item) => {
          const Icon = ICON_MAP[item.type];
          const isCritical = item.priority === "critical";

          return (
            <Link
              key={item.id}
              href={item.href}
              className="group block px-6 py-4 transition-colors hover:bg-opacity-50"
              style={{
                backgroundColor: "transparent",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--vi-card-elevated)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              <div className="flex items-start gap-4">
                {/* Subtle status indicator */}
                <div
                  className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: isCritical
                      ? "rgba(239, 68, 68, 0.08)"
                      : "rgba(245, 158, 11, 0.08)",
                  }}
                >
                  <Icon
                    className={`h-4 w-4 ${isCritical ? 'text-red-500' : 'text-amber-500'}`}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      {isCritical && (
                        <span
                          className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                          style={{
                            backgroundColor: "rgba(239, 68, 68, 0.1)",
                            color: "var(--vi-critical)",
                          }}
                        >
                          Overdue
                        </span>
                      )}
                      <h3
                        className="text-sm font-medium transition-colors group-hover:underline"
                        style={{ color: "var(--vi-text-primary)" }}
                      >
                        {item.title}
                      </h3>
                    </div>
                    {item.timestamp && (
                      <span
                        className="shrink-0 text-xs"
                        style={{ color: "var(--vi-text-muted)" }}
                      >
                        {item.timestamp}
                      </span>
                    )}
                  </div>
                  <p
                    className="text-xs"
                    style={{ color: "var(--vi-text-secondary)" }}
                  >
                    {item.description}
                  </p>
                </div>

                {/* Subtle arrow indicator */}
                <div className="flex items-center">
                  <svg
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    style={{ color: "var(--vi-text-muted)" }}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {items.length > 5 && (
        <div
          className="border-t px-6 py-3 text-center transition-colors"
          style={{ borderColor: "var(--vi-border)" }}
        >
          <Link
            href="/transport/alerts"
            className="text-xs font-semibold transition-colors hover:underline"
            style={{ color: "var(--vi-blue)" }}
          >
            View all {items.length} items →
          </Link>
        </div>
      )}
    </div>
  );
}
