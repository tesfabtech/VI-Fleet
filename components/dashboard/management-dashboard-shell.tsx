"use client";

import { signOut } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import DashboardSidebar, {
  type DashboardNavItem,
} from "@/components/dashboard/dashboard-sidebar";
import {
  buildReplayMomentUrl,
  getGeofenceAlertBadgeInfo,
  isGeofenceAlertItem,
  resolveNotificationPrimaryUrl,
  type NotificationCapabilities,
} from "@/lib/gps/deep-link";
import type { GeofenceRestrictionRuleValue } from "@/lib/geofences/types";

type ManagementDashboardShellProps = {
  brand: string;
  roleLabel: string;
  userName: string;
  navigation: DashboardNavItem[];
  children: ReactNode;
  homeHref?: string;
  title?: string;
  subtitle?: string;
};

type ThemeMode = "light" | "dark" | "system";

type NotificationItem = {
  id: string;
  alertType: string;
  severity: string;
  title: string;
  message: string;
  vehicleId?: string | null;
  geofenceId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  actionUrl: string | null;
  readAt: string | null;
  occurredAt: string;
  vehicleRegistrationNumber?: string | null;
  vehicleLabel?: string | null;
  geofenceName?: string | null;
  restrictionRule?: GeofenceRestrictionRuleValue | null;
  geofenceDeleted?: boolean;
};

const GEOFENCE_BADGE_TONE_CLASS = {
  red: "border-rose-200 bg-rose-100 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
  amber:
    "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
  blue: "border-sky-200 bg-sky-100 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
} as const;

function syncThemeOnDocument() {
  if (typeof window === "undefined") return;
  const savedTheme = localStorage.getItem("vi-fleet-theme") || "light";
  const savedAccent = localStorage.getItem("vi-fleet-accent") || "blue";
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved =
    savedTheme === "dark" || (savedTheme === "system" && prefersDark)
      ? "dark"
      : "light";

  document.documentElement.setAttribute("data-vi-theme", resolved);
  document.documentElement.setAttribute("data-vi-accent", savedAccent);
}

export default function ManagementDashboardShell({
  brand,
  roleLabel,
  userName,
  navigation,
  children,
  homeHref,
  title,
  subtitle,
}: ManagementDashboardShellProps) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationCapabilities, setNotificationCapabilities] =
    useState<NotificationCapabilities>({
      canViewLiveTracking: false,
      canViewGpsReports: false,
    });
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        unreadCount?: number;
        notifications?: NotificationItem[];
        capabilities?: Partial<NotificationCapabilities>;
      };
      if (typeof payload.unreadCount === "number") {
        setUnreadCount(payload.unreadCount);
      }
      if (Array.isArray(payload.notifications)) {
        setNotifications(payload.notifications);
      }
      if (payload.capabilities) {
        setNotificationCapabilities({
          canViewLiveTracking: Boolean(
            payload.capabilities.canViewLiveTracking,
          ),
          canViewGpsReports: Boolean(payload.capabilities.canViewGpsReports),
        });
      }
    } catch {
      // Non-fatal in shell
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadNotifications();
    });
  }, [pathname, loadNotifications]);

  const markNotificationRead = useCallback(async (notificationId?: string) => {
    try {
      const res = await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          notificationId ? { notificationId } : { markAll: true },
        ),
      });
      if (!res.ok) return;
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          unreadCount?: number;
        } | null;
        const nowIso = new Date().toISOString();
        if (notificationId) {
          setNotifications((prev) =>
            prev.map((n) =>
              n.id === notificationId ? { ...n, readAt: n.readAt ?? nowIso } : n,
            ),
          );
          if (typeof data?.unreadCount === "number") {
            setUnreadCount(data.unreadCount);
          } else {
            setUnreadCount((c) => Math.max(0, c - 1));
          }
        } else {
          setNotifications((prev) =>
            prev.map((n) => ({ ...n, readAt: n.readAt ?? nowIso })),
          );
          setUnreadCount(
            typeof data?.unreadCount === "number" ? data.unreadCount : 0,
          );
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const notificationRef = useRef<HTMLDivElement>(null);

  // Dynamic Home Route Determination
  const resolvedHomeHref =
    homeHref ||
    navigation.find((item) => item.label.toLowerCase() === "overview")?.href ||
    navigation.find((item) => item.href)?.href ||
    (brand === "Workspace"
      ? "/workspace"
      : brand === "Organization"
        ? "/organization"
        : brand === "Department"
          ? "/department"
          : brand === "Transport"
            ? "/transport"
            : brand === "Administration" || brand === "System Administrator"
              ? "/admin"
              : "/");

  const settingsHref =
    brand === "Organization" ||
    (brand === "Workspace" &&
      navigation.some((item) => item.href === "/organization/settings"))
      ? "/organization/settings"
      : undefined;

  // Initialize and synchronize theme
  useEffect(() => {
    const saved = localStorage.getItem("vi-fleet-theme") as ThemeMode | null;
    if (saved === "light" || saved === "dark" || saved === "system") {
      queueMicrotask(() => {
        setTheme(saved);
      });
    }
    syncThemeOnDocument();

    const onThemeChange = () => {
      const current = localStorage.getItem("vi-fleet-theme") as ThemeMode | null;
      if (current === "light" || current === "dark" || current === "system") {
        setTheme(current);
      }
      syncThemeOnDocument();
    };

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      const current = localStorage.getItem("vi-fleet-theme") as ThemeMode | null;
      if (current === "system") {
        syncThemeOnDocument();
      }
    };

    window.addEventListener("vi-fleet-theme-change", onThemeChange);
    window.addEventListener("storage", onThemeChange);
    mediaQuery.addEventListener("change", onSystemChange);

    return () => {
      window.removeEventListener("vi-fleet-theme-change", onThemeChange);
      window.removeEventListener("storage", onThemeChange);
      mediaQuery.removeEventListener("change", onSystemChange);
    };
  }, []);

  // Close menus on outside click or Escape key
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
      if (
        notificationRef.current &&
        !notificationRef.current.contains(e.target as Node)
      ) {
        setNotificationOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setNotificationOpen(false);
      }
    };

    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Close mobile drawer and dropdowns on route changes
  useEffect(() => {
    queueMicrotask(() => {
      setMobileOpen(false);
      setMenuOpen(false);
      setNotificationOpen(false);
    });
  }, [pathname]);

  function changeTheme(next: ThemeMode) {
    setTheme(next);
    localStorage.setItem("vi-fleet-theme", next);
    syncThemeOnDocument();
    window.dispatchEvent(new Event("vi-fleet-theme-change"));
  }

  const handleMobileClose = useCallback(() => {
    setMobileOpen(false);
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    await signOut({ redirectTo: "/login" });
  }

  const userInitial = userName.trim().charAt(0).toUpperCase() || "U";

  return (
    <div className="vi-workspace min-h-screen md:h-screen md:h-[100dvh] md:overflow-hidden bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-[#0b1120] dark:text-slate-100 md:flex">
      {/* Shared Responsive Sidebar & Mobile Drawer */}
      <DashboardSidebar
        brand={brand}
        userName={userName}
        roleLabel={roleLabel}
        navigation={navigation}
        homeHref={resolvedHomeHref}
        brandSubtitle={subtitle}
        mobileOpen={mobileOpen}
        onMobileClose={handleMobileClose}
      />

      <div className="flex min-w-0 flex-1 flex-col md:h-full md:overflow-hidden">
        {/* Shared Top Navigation Header */}
        <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur transition-colors dark:border-slate-800 dark:bg-[#111827]/95">
          <div className="flex min-h-20 items-center justify-between gap-3 px-4 py-3 sm:px-8">
            {/* Left: Mobile Hamburger Toggle + Title Context */}
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                aria-expanded={mobileOpen}
                aria-controls="mobile-navigation-drawer"
                onClick={() => setMobileOpen(true)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#245B85] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 md:hidden"
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>

              <div className="min-w-0">
                <p className="truncate text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {subtitle || `${brand} Workspace`}
                </p>
                <h1 className="truncate text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">
                  {title || `Welcome back, ${userName.split(" ")[0] || "User"}`}
                </h1>
              </div>
            </div>

            {/* Right: Notification Bell & Profile Dropdown */}
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {/* Notification Bell */}
              <div ref={notificationRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotificationOpen((prev) => {
                      const next = !prev;
                      if (next) void loadNotifications();
                      return next;
                    });
                    setMenuOpen(false);
                  }}
                  aria-expanded={notificationOpen}
                  aria-haspopup="true"
                  aria-label="View notifications"
                  className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#245B85] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 01-3.46 0" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>

                {/* Real Notification Dropdown */}
                {notificationOpen && (
                  <div
                    role="dialog"
                    aria-label="Notifications panel"
                    className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] origin-top-right rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-50 dark:border-slate-700 dark:bg-[#1f2937]"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-700">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ""}
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead()}
                          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    {notifications.length === 0 ? (
                      <div className="py-7 text-center">
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                          No notifications available
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          You are all caught up!
                        </p>
                      </div>
                    ) : (
                      <div className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-1">
                        {notifications.map((n) => {
                          const isUnread = !n.readAt;
                          const isGeofenceAlert = isGeofenceAlertItem(n);
                          const badgeInfo = isGeofenceAlert
                            ? getGeofenceAlertBadgeInfo({
                                alertType: n.alertType,
                                restrictionRule: n.restrictionRule,
                              })
                            : null;
                          const primaryHref = resolveNotificationPrimaryUrl(
                            n,
                            notificationCapabilities,
                          );
                          const showReplayEvent =
                            isGeofenceAlert &&
                            Boolean(n.vehicleId) &&
                            notificationCapabilities.canViewGpsReports;

                          const cardBody = (
                            <>
                              {badgeInfo ? (
                                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${GEOFENCE_BADGE_TONE_CLASS[badgeInfo.tone]}`}
                                  >
                                    {badgeInfo.label}
                                  </span>
                                  {n.geofenceName ? (
                                    <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-700/70 dark:text-slate-200">
                                      {n.geofenceName}
                                      {n.geofenceDeleted ? " (Archived)" : ""}
                                    </span>
                                  ) : null}
                                  {n.vehicleRegistrationNumber ? (
                                    <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-800 dark:bg-slate-700/70 dark:text-slate-100">
                                      {n.vehicleRegistrationNumber}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {n.title}
                                </span>
                                {isUnread && (
                                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                                )}
                              </div>
                              <p className="mt-1 text-slate-600 dark:text-slate-300">
                                {n.message}
                              </p>
                              <p className="mt-1 text-[10px] text-slate-400">
                                {new Date(n.occurredAt).toLocaleString()}
                              </p>
                            </>
                          );

                          if (isGeofenceAlert) {
                            return (
                              <div
                                key={n.id}
                                className={`rounded-xl border p-3 text-xs transition ${
                                  isUnread
                                    ? "border-blue-200 bg-blue-50/70 dark:border-blue-800 dark:bg-blue-950/40"
                                    : "border-slate-100 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/50"
                                }`}
                              >
                                {primaryHref ? (
                                  <Link
                                    href={primaryHref}
                                    onClick={() => {
                                      if (isUnread) void markNotificationRead(n.id);
                                      setNotificationOpen(false);
                                    }}
                                    className="block"
                                  >
                                    {cardBody}
                                  </Link>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isUnread) void markNotificationRead(n.id);
                                    }}
                                    className="block w-full text-left"
                                  >
                                    {cardBody}
                                  </button>
                                )}
                                {primaryHref || showReplayEvent ? (
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                                    {primaryHref &&
                                    notificationCapabilities.canViewLiveTracking ? (
                                      <Link
                                        href={primaryHref}
                                        onClick={() => {
                                          if (isUnread) void markNotificationRead(n.id);
                                          setNotificationOpen(false);
                                        }}
                                        className="rounded-md bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                                      >
                                        {n.vehicleId ? "Track Live" : "Open Geofence"}
                                      </Link>
                                    ) : null}
                                    {showReplayEvent && n.vehicleId ? (
                                      <Link
                                        href={buildReplayMomentUrl({
                                          vehicleId: n.vehicleId,
                                          atIso: n.occurredAt,
                                        })}
                                        onClick={() => {
                                          if (isUnread) void markNotificationRead(n.id);
                                          setNotificationOpen(false);
                                        }}
                                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                      >
                                        Replay
                                      </Link>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            );
                          }

                          const content = (
                            <div
                              className={`rounded-xl border p-3 text-xs transition ${
                                isUnread
                                  ? "border-blue-200 bg-blue-50/70 dark:border-blue-800 dark:bg-blue-950/40"
                                  : "border-slate-100 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/50"
                              }`}
                            >
                              {cardBody}
                            </div>
                          );

                          if (n.actionUrl) {
                            return (
                              <Link
                                key={n.id}
                                href={n.actionUrl}
                                onClick={() => {
                                  if (isUnread) void markNotificationRead(n.id);
                                  setNotificationOpen(false);
                                }}
                                className="block"
                              >
                                {content}
                              </Link>
                            );
                          }

                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                if (isUnread) void markNotificationRead(n.id);
                              }}
                              className="block w-full text-left"
                            >
                              {content}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* User Account Dropdown */}
              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen((prev) => !prev);
                    setNotificationOpen(false);
                  }}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left shadow-xs transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#245B85] dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-600 dark:hover:bg-slate-700/60"
                >
                  <div className="hidden text-right sm:block">
                    <p className="max-w-44 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {userName}
                    </p>
                    <p className="max-w-44 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {roleLabel}
                    </p>
                  </div>

                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-[#245B85] dark:bg-blue-900/50 dark:text-blue-300"
                    aria-hidden="true"
                  >
                    {userInitial}
                  </div>

                  <span
                    className="text-xs text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  >
                    ▾
                  </span>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] origin-top-right rounded-2xl border border-slate-200 bg-white p-2 shadow-xl z-50 dark:border-slate-700 dark:bg-[#1f2937]"
                  >
                    {/* User Identity Header */}
                    <div className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-700">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {userName}
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-[#245B85] dark:text-blue-400">
                        {roleLabel}
                      </p>
                    </div>

                    {/* Appearance Controls */}
                    <div className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-700">
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Appearance
                      </p>
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                        {(["light", "dark", "system"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => changeTheme(mode)}
                            className={`rounded-lg py-1 text-xs font-semibold capitalize transition ${
                              theme === mode
                                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white"
                                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Navigation Links */}
                    <div className="py-1">
                      <Link
                        href={resolvedHomeHref}
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                      >
                        <span>{brand} overview</span>
                        <span className="text-xs text-slate-400">→</span>
                      </Link>

                      {settingsHref && (
                        <Link
                          href={settingsHref}
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                        >
                          <span>Organization & account settings</span>
                          <span className="text-xs text-slate-400">⚙</span>
                        </Link>
                      )}

                      <Link
                        href="/forgot-password"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                      >
                        <span>Reset password</span>
                        <span className="text-xs text-slate-400">🔑</span>
                      </Link>

                      <Link
                        href="/"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                      >
                        <span>Public home page</span>
                        <span className="text-xs text-slate-400">↗</span>
                      </Link>
                    </div>

                    {/* Sign Out */}
                    <div className="border-t border-slate-100 pt-1 dark:border-slate-700">
                      <button
                        type="button"
                        disabled={signingOut}
                        onClick={handleSignOut}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <span>
                          {signingOut ? "Signing out..." : "Sign out"}
                        </span>
                        <span aria-hidden="true">↪</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Workspace Content */}
        <main className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
