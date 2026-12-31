import { redirect } from "next/navigation";
import "@/styles/master-table.css";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import MaintenanceContextPanel from "@/components/maintenance/maintenance-context-panel";
import { getMaintenancePageState } from "@/lib/maintenance/access";
import { getMaintenanceAnalytics, type MaintenancePeriod } from "@/lib/maintenance/analytics-data";
import { getMaintenanceRequests } from "@/lib/maintenance/request-service";
import { DashboardWrapper } from "./dashboard-wrapper";

export const dynamic = "force-dynamic";

function sp(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return typeof v === "string" ? v : "";
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MaintenanceDashboardPage({ searchParams }: Props) {
  const [params, { access, organizations }] = await Promise.all([
    searchParams,
    getMaintenancePageState(),
  ]);

  const isSystemAdministrator =
    access.status === "select-organization" ||
    access.context.isSystemAdministrator;

  // Handle organization selection
  if (access.status === "select-organization") {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <header>
          <p className="text-sm font-medium text-blue-700">Transport workspace</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">Vehicle Maintenance</h1>
          <p className="mt-2 text-sm text-slate-600">
            Choose an organization to review its maintenance information.
          </p>
        </header>
        <MaintenanceContextPanel isSystemAdministrator organizations={organizations} />
      </main>
    );
  }

  const organizationId = access.context.organizationId;

  // Parse period from search params
  const periodParam = sp(params, "period");
  const period: MaintenancePeriod = 
    ['MONTHLY', 'QUARTERLY', 'YEARLY', 'CUSTOM'].includes(periodParam)
      ? (periodParam as MaintenancePeriod)
      : 'MONTHLY';

  // Parse custom dates if provided
  const customFromParam = sp(params, "from");
  const customToParam = sp(params, "to");
  const customFrom = customFromParam ? new Date(customFromParam) : undefined;
  const customTo = customToParam ? new Date(customToParam) : undefined;

  // Fetch analytics data
  const analytics = await getMaintenanceAnalytics(organizationId, period, customFrom, customTo);

  // Fetch recent maintenance records (last 20)
  const recentRecordsResult = await getMaintenanceRequests(organizationId, 1, 20, {});
  const recentRecords = recentRecordsResult.requests.map((r) => ({
    id: r.id,
    vehicleRegistration: r.vehicleRegistration,
    maintenanceType: r.maintenanceType,
    title: r.title,
    status: r.status,
    requestedDate: r.requestedDate,
    estimatedCost: r.estimatedCost ? Number(r.estimatedCost) : null,
    requestedByName: r.requestedByName,
  }));

  // Get organization currency (default to ETB)
  const currency = "ETB";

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
      {/* Context Panel for System Administrators */}
      {isSystemAdministrator && (
        <MaintenanceContextPanel
          isSystemAdministrator={isSystemAdministrator}
          organizationId={organizationId}
          organizationName={access.context.organizationName}
          organizations={organizations}
        />
      )}

      <MasterPageNavigation
        items={navigationItems}
        eyebrow="Vehicle Maintenance"
        title="Maintenance Dashboard"
        description="Monitor vehicle maintenance activities, track service schedules, and analyze maintenance expenditure"
      />

      {/* Maintenance Dashboard */}
      <DashboardWrapper
        initialAnalytics={analytics}
        currency={currency}
        initialPeriod={period}
        recentRecords={recentRecords}
      />
    </main>
  );
}
