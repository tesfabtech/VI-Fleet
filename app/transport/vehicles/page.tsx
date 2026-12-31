import "@/styles/master-table.css";
import Link from "next/link";
import {
  VehicleAvailability,
  VehicleStatus,
  Prisma,
} from "@prisma/client";
import VehicleOrganizationPicker from "@/components/vehicles/vehicle-organization-picker";
import { VehicleKPICards } from "@/components/vehicles/vehicle-kpi-cards";
import { MasterVehicleTable, type MasterVehicleListItem } from "@/components/vehicles/master-vehicle-table";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
import { getVehiclePageState } from "@/lib/vehicles/access";
import { prisma } from "@/lib/prisma";
import {
  getAuthorizationContext,
  hasOperationalGpsAuthority,
  PERMISSIONS,
} from "@/lib/rbac";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const pageSize = 15;
const vehicleStatuses = [
  "ACTIVE",
  "INACTIVE",
  "MAINTENANCE",
] as const satisfies readonly VehicleStatus[];
const availabilities = [
  "AVAILABLE",
  "ASSIGNED",
  "UNAVAILABLE",
] as const satisfies readonly VehicleAvailability[];

function value(input: string | string[] | undefined): string {
  return typeof input === "string" ? input : "";
}

function searchHref(page: number, search: string, status: string, availability: string) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  if (search) params.set("q", search);
  if (status) params.set("status", status);
  if (availability) params.set("availability", availability);
  return `/transport/vehicles?${params.toString()}`;
}

function Notice({
  type,
  children,
}: {
  type: "success" | "error";
  children: string;
}) {
  return (
    <p
      role={type === "error" ? "alert" : "status"}
      className={
        type === "success"
          ? "rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          : "rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800"
      }
    >
      {children}
    </p>
  );
}

export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [params, pageState] = await Promise.all([
    searchParams,
    getVehiclePageState(),
  ]);
  if (pageState.access.status === "select-organization") {
    return (
      <main className="space-y-6 p-4 sm:p-6">
        <header>
          <p className="text-sm font-medium text-blue-700">Fleet operations</p>
          <h1 className="text-3xl font-bold text-slate-950" style={{ letterSpacing: '-0.02em' }}>Vehicles</h1>
          <p className="mt-2 text-sm text-slate-600">
            Choose an organization to review and manage its vehicles.
          </p>
        </header>
        <VehicleOrganizationPicker organizations={pageState.organizations} />
      </main>
    );
  }
  const context = pageState.access.context;
  const authContext = await getAuthorizationContext();
  const canCreate =
    context.isSystemAdministrator ||
    (authContext?.hasPermission(PERMISSIONS.VEHICLES_CREATE) ?? false);
  const canEdit =
    context.isSystemAdministrator ||
    (authContext?.hasPermission(PERMISSIONS.VEHICLES_UPDATE) ?? false);
  const canViewGps = Boolean(
    !context.isSystemAdministrator &&
      authContext &&
      hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_VIEW),
  );
  const search = value(params.q).trim().slice(0, 100);
  const statusInput = value(params.status);
  const availabilityInput = value(params.availability);
  const status = vehicleStatuses.find((item) => item === statusInput);
  const availability = availabilities.find(
    (item) => item === availabilityInput,
  );
  const pageInput = Number(value(params.page) || "1");
  const requestedPage = Number.isSafeInteger(pageInput)
    ? Math.max(1, pageInput)
    : 1;
  const where: Prisma.VehicleWhereInput = {
    organizationId: context.organizationId,
    deletedAt: null,
    ...(status ? { status } : {}),
    ...(availability ? { availability } : {}),
    ...(search
      ? {
        OR: [
          {
            registrationNumber: {
              contains: search,
              mode: "insensitive",
            },
          },
          { vin: { contains: search, mode: "insensitive" } },
          { make: { contains: search, mode: "insensitive" } },
          { model: { contains: search, mode: "insensitive" } },
          { vehicleType: { contains: search, mode: "insensitive" } },
        ],
      }
      : {}),
  };
  const [total, active, available, assigned, unavailable, maintenance] = await Promise.all([
    prisma.vehicle.count({ where }),
    prisma.vehicle.count({
      where: { organizationId: context.organizationId, deletedAt: null, status: "ACTIVE" },
    }),
    prisma.vehicle.count({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        availability: "AVAILABLE",
      },
    }),
    prisma.vehicle.count({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        availability: "ASSIGNED",
      },
    }),
    prisma.vehicle.count({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        availability: "UNAVAILABLE",
      },
    }),
    prisma.vehicle.count({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        status: "MAINTENANCE",
      },
    }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const vehicles = await prisma.vehicle.findMany({
    where,
    orderBy: [{ registrationNumber: "asc" }, { createdAt: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      registrationNumber: true,
      make: true,
      model: true,
      year: true,
      vehicleType: true,
      powertrainType: true,
      status: true,
      availability: true,
      currentOdometer: true,
      seatingCapacity: true,
      ...(canViewGps
        ? {
            gpsDevices: {
              select: {
                id: true,
                deviceIdentifier: true,
                sourceType: true,
                status: true,
                isPrimary: true,
                deletedAt: true,
              },
            },
          }
        : {}),
    },
  });
  
  // Transform vehicles to match MasterVehicleListItem type
  const masterVehicles: MasterVehicleListItem[] = vehicles.map(v => ({
    id: v.id,
    registrationNumber: v.registrationNumber,
    make: v.make,
    model: v.model,
    year: v.year,
    vehicleType: v.vehicleType,
    powertrainType: v.powertrainType,
    status: v.status,
    availability: v.availability,
    currentOdometer: v.currentOdometer ? v.currentOdometer.toString() : null,
    seatingCapacity: v.seatingCapacity,
    currentDriver: null,
  }));
  const notice = value(params.success);
  const error = value(params.error);

  // Navigation items for transport section
  const navItems = [
    {
      label: "Fleet Monitoring",
      href: "/transport/monitoring",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      label: "Vehicles",
      href: "/transport/vehicles",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l2-6h14l2 6v6h-2v-2H5v2H3v-6z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13h14M7 17h.01M17 17h.01" />
        </svg>
      ),
    },
    {
      label: "Drivers",
      href: "/transport/drivers",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      label: "Trips",
      href: "/transport/trips",
      icon: (
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        </svg>
      ),
    },
  ];

  return (
    <main className="space-y-6 p-4 sm:p-6">
      {/* Master Page Navigation */}
      <MasterPageNavigation
        items={navItems}
        title="Vehicle Management"
        description="Comprehensive management of your vehicle fleet with detailed information, real-time status, and operational metrics"
        organizationName={context.organizationName ?? undefined}
        actionButton={canCreate ? {
          label: "Register Vehicle",
          href: "/transport/vehicles/new",
          icon: (
            <svg fill="none" viewBox="0 0 20 20" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 4V16M4 10H16" />
            </svg>
          ),
        } : undefined}
      />

      {context.isSystemAdministrator && (
        <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Managing organization: <strong>{context.organizationName}</strong>
        </p>
      )}

      {notice === "created" && (
        <Notice type="success">Vehicle registered successfully.</Notice>
      )}
      {notice === "updated" && (
        <Notice type="success">Vehicle information updated.</Notice>
      )}
      {error === "vehicle-not-found" && (
        <Notice type="error">That vehicle could not be found.</Notice>
      )}

      {/* KPI Cards Section */}
      <VehicleKPICards
        total={total}
        available={available}
        assigned={assigned}
        maintenance={maintenance}
      />

      {/* Spacing between KPI and Table */}
      <div style={{ height: "16px" }} />

      {/* Master Vehicle Table with Integrated Search, Filters, and Pagination */}
      <MasterVehicleTable
        vehicles={masterVehicles}
        canCreate={canCreate}
        canEdit={canEdit}
      />
    </main>
  );
}
