import "@/app/transport/fuel/fuel-pages.css";
import "@/styles/master-table.css";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import { MasterFuelRequestTable, type MasterFuelRequestListItem } from "@/components/fuel/master-fuel-request-table";
import { FuelRequestSummaryCards } from "@/components/fuel/fuel-request-summary-cards";
import { requireAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { getFuelRequestSummary } from "@/lib/fuel/request-service";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

export default async function FuelRequestsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const context = await requireAuthorizationContext();
  
  if (!context.organizationId) {
    redirect("/login");
  }

  const { organizationId, isSystemAdministrator } = context;
  const params = await searchParams;

  // Check permissions
  const hasViewPermission =
    isSystemAdministrator ||
    context.hasPermission(PERMISSIONS.FUEL_REQUEST_VIEW, { organizationId });

  if (!hasViewPermission) {
    notFound();
  }

  const canCreate  = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_CREATE,  { organizationId });
  const canApprove = isSystemAdministrator || context.hasPermission(PERMISSIONS.FUEL_REQUEST_APPROVE, { organizationId });

  // Fetch all fuel requests
  const [requests, summaryCounts] = await Promise.all([
    prisma.fuelRequest.findMany({
      where: {
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        createdAt: true,
        status: true,
        fuelType: true,
        estimatedLiters: true,
        estimatedTotalCost: true,
        approvedAt: true,
        purchaseActionAt: true,
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
          },
        },
        requestedBy: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    getFuelRequestSummary(organizationId),
  ]);

  // Transform to master list items
  const masterRequests: MasterFuelRequestListItem[] = requests.map((r) => ({
    id: r.id,
    referenceNumber: r.id.slice(0, 8).toUpperCase(), // Use first 8 chars of ID as reference
    requestedAt: r.createdAt,
    requestedBy: `${r.requestedBy.firstName} ${r.requestedBy.lastName}`,
    vehicleRegistration: r.vehicle?.registrationNumber || null,
    vehicleId: r.vehicle?.id || null,
    fuelType: r.fuelType,
    quantity: Number(r.estimatedLiters),
    estimatedCost: Number(r.estimatedTotalCost),
    status: r.status,
    approvedAt: r.approvedAt,
    purchasedAt: r.purchaseActionAt,
  }));

  // Navigation items
  const navItems = [
    {
      label: "Fuel Requests",
      href: "/transport/fuel/requests",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
      ),
    },
    {
      label: "Purchase Reports",
      href: "/transport/fuel/purchase-reports",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      label: "Fuel Prices",
      href: "/transport/fuel/prices",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
  ];

  return (
    <main className="space-y-6 p-4 sm:p-6">
      {/* Master Page Navigation */}
      <MasterPageNavigation
        items={navItems}
        title="Fuel Management"
        description="Manage fuel requests, track purchases, and monitor fuel pricing"
        organizationName={context.organizationName ?? undefined}
        actionButton={canCreate ? {
          label: "New Request",
          href: "/transport/fuel/requests/new",
          icon: (
            <svg fill="none" viewBox="0 0 20 20" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 4V16M4 10H16" />
            </svg>
          ),
        } : undefined}
      />

      {/* Toast notifications */}
      {value(params.success) === "approved" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <svg className="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Fuel request approved.
        </div>
      )}
      {value(params.success) === "rejected" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <svg className="h-4 w-4 shrink-0 text-amber-500" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3"/>
            <path d="M8 5v3.5M8 10.5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          Fuel request rejected.
        </div>
      )}
      {value(params.success) === "created" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <svg className="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Fuel request created.
        </div>
      )}

      {/* KPI Summary Cards */}
      <FuelRequestSummaryCards
        total={summaryCounts.total}
        pendingApproval={summaryCounts.pendingApproval}
        approved={summaryCounts.approved}
        purchased={summaryCounts.purchased}
        rejected={summaryCounts.rejected}
      />

      {/* Master Fuel Request Table */}
      <div style={{ marginTop: "56px" }}>
        <MasterFuelRequestTable
          requests={masterRequests}
          canCreate={canCreate}
          canApprove={canApprove}
        />
      </div>
    </main>
  );
}
