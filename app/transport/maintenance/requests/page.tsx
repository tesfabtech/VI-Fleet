import "../maintenance-pages.css";
import "../maintenance-pages-dark.css";
import "@/styles/master-table.css";
import Link from "next/link";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import { MasterPreventiveTable } from "@/components/maintenance/master-preventive-table";
import { MasterCorrectiveTable } from "@/components/maintenance/master-corrective-table";
import { MaintenanceToggleButtons } from "@/components/maintenance/maintenance-toggle-buttons";
import EnergyContextPanel from "@/components/energy/energy-context-panel";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getEligiblePreventiveVehicleCount } from "@/lib/maintenance/schedule-service";
import { getActivePreventiveSchedulesPage } from "@/lib/maintenance/queries";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// ─── Constants ────────────────────────────────────────────────────────────────

const REQUEST_STATUS_VALUES  = ["PENDING", "APPROVED", "REJECTED", "COMPLETED", "CANCELLED"] as const;
const SCHEDULE_STATUS_VALUES = ["UPCOMING", "DUE", "OVERDUE", "COMPLETED", "VERIFIED"] as const;
const TAB_VALUES             = ["preventive", "corrective"] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sp(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function isValidUuid(v: string | undefined): v is string {
  return Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date as string);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d);
}

function formatDecimal(v: { toString(): string } | null | undefined): string {
  return v ? v.toString() : "—";
}

function cap(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function MaintenanceRequestsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  let context;
  try {
    context = await requireAuthorizationContext();
  } catch {
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-950">Authentication Required</h1>
          <p className="mt-2 text-sm text-slate-600">Please sign in to access maintenance requests.</p>
          <Link href="/login" className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
            Go to Login
          </Link>
        </div>
      </main>
    );
  }

  const [params] = await Promise.all([searchParams]);

  if (!context.organizationId) {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-950">Maintenance Requests</h1>
        <p className="text-sm text-slate-600">Organization context is required.</p>
      </main>
    );
  }

  const { organizationId, isSystemAdministrator } = context;

  // ── Permissions ─────────────────────────────────────────────────────────────
  const canCreate  = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE,  { organizationId });
  const canApprove = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, { organizationId });
  const canReject  = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_REJECT,  { organizationId });
  const canView    = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_VIEW,             { organizationId });
  const canVerify  = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, { organizationId });
  // "Complete" on a scheduled preventive = ability to report completion = MAINTENANCE_REQUEST_APPROVE
  const canComplete = isSystemAdministrator || context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, { organizationId });

  // ── Active tab ───────────────────────────────────────────────────────────────
  const tabRaw = sp(params.tab).toLowerCase();
  const tab    = TAB_VALUES.includes(tabRaw as (typeof TAB_VALUES)[number])
    ? (tabRaw as "preventive" | "corrective")
    : "preventive";

  // ── Pagination ───────────────────────────────────────────────────────────────
  const pageRaw = Number(sp(params.page) || "1");
  const page    = Number.isSafeInteger(pageRaw) ? Math.max(1, Math.min(pageRaw, 100_000)) : 1;

  // ── Shared search params ─────────────────────────────────────────────────────
  const search = sp(params.search).trim().slice(0, 100);
  const fromIn = sp(params.from).trim();
  const toIn   = sp(params.to).trim();
  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (fromIn) { const d = new Date(fromIn); if (!isNaN(d.getTime())) fromDate = d; }
  if (toIn)   { const d = new Date(toIn);   if (!isNaN(d.getTime())) toDate   = d; }

  // ── Preventive-specific params ───────────────────────────────────────────────
  const vehicleIdIn      = sp(params.vehicleId).trim();
  const schedSvcStatusIn = sp(params.scheduleStatus).toUpperCase();

  // ── Corrective-specific params ───────────────────────────────────────────────
  const corrVehicleIn = sp(params.corrVehicle).trim();
  const corrStatusIn  = sp(params.corrStatus).toUpperCase();

  // ── Build request API query filters (corrective tab only) ────────────────────
  const reqFilters: Record<string, string> = {
    maintenanceType: "CORRECTIVE",
  };

  let requests: any = { requests: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  let reqError: string | null = null;

  if (tab === "corrective") {
    // Build corrective request filters
    if (search)                                                           reqFilters.search    = search;
    if (isValidUuid(corrVehicleIn))                                       reqFilters.vehicleId = corrVehicleIn;
    // Corrective: when a specific filter is active, pass it; otherwise
    // exclude VERIFIED records so they don't pollute the active table.
    if (REQUEST_STATUS_VALUES.includes(corrStatusIn as any)) {
      reqFilters.status = corrStatusIn;
    }
    if (fromDate) reqFilters.from = fromDate.toISOString();
    if (toDate)   reqFilters.to   = toDate.toISOString();

    const reqQS = new URLSearchParams({ page: String(page), ...reqFilters }).toString();

    // Fetch corrective requests
    if (canView) {
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/v1/transport/maintenance/requests?${reqQS}`,
          { cache: "no-store" },
        );
        if (res.ok) {
          requests = await res.json();
        } else {
          const err = await res.json().catch(() => ({}));
          const errorMsg = err.error || `Failed to load requests (${res.status}).`;
          // Don't show authentication errors since page-level auth already handles this
          if (!/authentication|unauthorized|sign in/i.test(errorMsg)) {
            reqError = errorMsg;
          }
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Failed to load requests.";
        // Don't show authentication errors since page-level auth already handles this
        if (!/authentication|unauthorized|sign in/i.test(errorMsg)) {
          reqError = errorMsg;
        }
      }
    } else {
      reqError = "You do not have permission to view maintenance requests.";
    }

    // Client-side filtering: exclude REJECTED and CANCELLED unless explicitly filtered
    if (!corrStatusIn) {
      requests.requests = (requests.requests as any[]).filter(
        (r) => r.status !== "REJECTED" && r.status !== "CANCELLED",
      );
    }
  }

  // ── Fetch scheduled preventive maintenance (preventive tab only) ─────────────
  let schedResult: any = { schedules: [], total: 0, page: 1, pageCount: 0 };
  let schedError: string | null = null;
  let eligibleCount = 0;

  if (tab === "preventive") {
    const [schedRes, eligRes] = await Promise.all([
      canView
        ? getActivePreventiveSchedulesPage(organizationId, page, {
            search:        search || undefined,
            vehicleId:     isValidUuid(vehicleIdIn) ? vehicleIdIn : undefined,
            serviceStatus: SCHEDULE_STATUS_VALUES.includes(schedSvcStatusIn as any) ? schedSvcStatusIn : undefined,
            from:          fromDate,
            to:            toDate,
          }).catch((e) => {
            schedError = e instanceof Error ? e.message : "Failed to load schedules.";
            return { schedules: [], total: 0, page: 1, pageCount: 0, vehicles: [] };
          })
        : Promise.resolve({ schedules: [], total: 0, page: 1, pageCount: 0, vehicles: [] }),
      getEligiblePreventiveVehicleCount(organizationId).catch(() => 0),
    ]);
    schedResult   = schedRes;
    eligibleCount = eligRes;
  }

  // ── URL helpers ──────────────────────────────────────────────────────────────
  function tabLink(t: string) {
    return `/transport/maintenance/requests?tab=${t}`;
  }

  function pageLink(p: number) {
    const qs = new URLSearchParams({ tab, page: String(p) });
    if (search) qs.set("search", search);
    if (fromIn) qs.set("from", fromIn);
    if (toIn)   qs.set("to",   toIn);
    if (tab === "preventive") {
      if (isValidUuid(vehicleIdIn))   qs.set("vehicleId",       vehicleIdIn);
      if (schedSvcStatusIn)           qs.set("scheduleStatus",  schedSvcStatusIn);
    } else {
      if (isValidUuid(corrVehicleIn)) qs.set("corrVehicle", corrVehicleIn);
      if (corrStatusIn)               qs.set("corrStatus",  corrStatusIn);
    }
    return `/transport/maintenance/requests?${qs.toString()}`;
  }

  const navigationItems = [
    {
      label: 'Maintenance Dashboard',
      href: '/transport/maintenance',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      label: 'Maintenance Requests',
      href: '/transport/maintenance/requests',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      label: 'Cost Reports',
      href: '/transport/maintenance/cost-reports',
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
        </svg>
      ),
    },
  ];

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <EnergyContextPanel
        isSystemAdministrator={isSystemAdministrator}
        organizationId={organizationId}
        organizationName={undefined}
        organizations={[]}
      />

      <MasterPageNavigation
        items={navigationItems}
        eyebrow="Vehicle Maintenance"
        title="Maintenance Requests"
        description="Manage preventive schedules and corrective maintenance requests for your fleet"
        actionButton={canCreate && tab === "corrective" ? {
          label: "New Corrective Request",
          href: "/transport/maintenance/requests/new?maintenanceType=CORRECTIVE",
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          ),
        } : tab === "preventive" ? {
          label: "Vehicle Due for Service",
          href: "/transport/maintenance/schedule/eligible",
          badge: eligibleCount,
        } : undefined}
      />

      {/* ── Maintenance category toggle ────────────────────────────────────── */}
      <MaintenanceToggleButtons 
        tab={tab} 
        preventiveHref={tabLink("preventive")}
        correctiveHref={tabLink("corrective")}
      />

      {/* ══════════════════════════════════════════════════════════════════════
          PREVENTIVE TAB
      ══════════════════════════════════════════════════════════════════════ */}
      {tab === "preventive" && (
        <>
          <MasterPreventiveTable
            schedules={schedResult.schedules.map((s: any) => ({
              id: s.id,
              vehicleRegistration: s.vehicle?.registrationNumber || null,
              vehicleMake: s.vehicle?.make || null,
              vehicleModel: s.vehicle?.model || null,
              title: s.title,
              nextServiceDate: s.nextServiceDate,
              remainingMileage: s.vehicle?.remainingMileage || null,
              serviceStatus: s.serviceStatus || 'UPCOMING',
            }))}
            canComplete={canComplete}
            canVerify={canVerify}
          />
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          CORRECTIVE TAB
      ══════════════════════════════════════════════════════════════════════ */}
      {tab === "corrective" && (
        <>
          <MasterCorrectiveTable
            requests={requests.requests.map((r: any) => ({
              id: r.id,
              vehicleRegistration: r.vehicleRegistration || null,
              title: r.title,
              issueCategory: r.issueCategory || null,
              urgency: r.urgency || 'MEDIUM',
              requestedDate: r.requestedDate,
              requestedByName: r.requestedByName || null,
              status: r.status,
              estimatedCost: r.estimatedCost || null,
            }))}
            canApprove={canApprove}
            canReject={canReject}
            canCancel={canCreate}
            canVerify={canVerify}
            canComplete={canComplete}
          />
        </>
      )}
    </main>
  );
}

// ─── Urgency badge ─────────────────────────────────────────────────────────────

function UrgencyBadge({ urgency }: { urgency: string }) {
  return (
    <span className={`maintenance-badge maintenance-badge-${urgency.toLowerCase()}`}>
      {urgency.toLowerCase()}
    </span>
  );
}

// ─── Scheduled preventive action cell ─────────────────────────────────────────

function ScheduleActions({
  schedule,
  canComplete,
  canVerify,
}: {
  schedule: any;
  canComplete: boolean;
  canVerify: boolean;
}) {
  const ss = schedule.serviceStatus ?? "";
  const isCompleted = ss === "COMPLETED";
  const isVerified  = ss === "VERIFIED";
  return (
    <div className="maintenance-actions">
      <Link href={`/transport/maintenance/schedules/${schedule.id}`} className="maintenance-btn-view">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        View
      </Link>
      {!isCompleted && !isVerified && canComplete && (
        <Link
          href={`/transport/maintenance/scheduled/complete?scheduleId=${schedule.id}&vehicleId=${schedule.vehicleId}`}
          className="maintenance-btn-complete"
        >
          Complete
        </Link>
      )}
      {isCompleted && !isVerified && canVerify && (
        <Link
          href={`/transport/maintenance/scheduled/verify?scheduleId=${schedule.id}`}
          className="maintenance-btn-primary"
        >
          Verify
        </Link>
      )}
    </div>
  );
}

// ─── Corrective request action cell ───────────────────────────────────────────

function CorrectiveRequestActions({
  request,
  canApprove,
  canReject,
  canCancel,
  canVerify,
  canComplete,
}: {
  request: any;
  canApprove: boolean;
  canReject: boolean;
  canCancel: boolean;
  canVerify: boolean;
  canComplete: boolean;
}) {
  const href       = `/transport/maintenance/requests/${request.id}`;
  const isPending  = request.status === "PENDING";
  const isApproved = request.status === "APPROVED";
  const isCompleted = request.status === "COMPLETED";

  if (isPending) {
    return (
      <div className="maintenance-actions">
        {canApprove && (
          <Link href={href} className="maintenance-btn-primary">
            Verify
          </Link>
        )}
        <Link href={href} className="maintenance-btn-secondary">Track</Link>
      </div>
    );
  }

  if (isApproved) {
    return (
      <div className="maintenance-actions">
        {canComplete && (
          <Link href={href} className="maintenance-btn-primary" style={{ background: '#059669' }}>
            Complete
          </Link>
        )}
        <Link href={href} className="maintenance-btn-secondary">Track</Link>
      </div>
    );
  }

  if (isCompleted) {
    return (
      <div className="maintenance-actions">
        {canVerify && (
          <Link href={href} className="maintenance-btn-primary">
            Verify
          </Link>
        )}
        <Link href={href} className="maintenance-btn-secondary">Track</Link>
      </div>
    );
  }

  // REJECTED, CANCELLED, or other terminal states
  return (
    <div className="maintenance-actions">
      <Link href={href} className="maintenance-btn-view">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        View
      </Link>
    </div>
  );
}
