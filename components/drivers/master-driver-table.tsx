"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type { DriverStatus } from "@prisma/client";
import {
  MasterTableWrapper,
  SearchAndFilters,
  FilterButton,
  StatusBadge,
  ActionButton,
  EmptyState,
  Pagination,
  TableContainer,
} from "@/components/shared/master-table-wrapper";

export type MasterDriverListItem = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  licenseNumber: string;
  licenseExpiryDate: Date | null;
  status: DriverStatus;
  createdAt: Date;
  preferredVehicle: {
    id: string;
    registrationNumber: string;
    make: string | null;
    model: string | null;
  } | null;
  user: {
    id: string;
    middleName: string | null;
    email: string | null;
    pendingEmail: string | null;
    status: string;
    passwordHash: string | null;
  } | null;
};

type AccountStatus = "ACTIVE" | "PENDING_PASSWORD" | "PENDING_VERIFY" | "SUSPENDED" | "INACTIVE" | "NONE";
type LicenseStatus = "VALID" | "EXPIRING" | "EXPIRED" | "NO_DATE";

function formatDate(date: Date | null): string {
  if (!date) return "—";

  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function getDriverStatusBadge(status: string) {
  switch (status) {
    case "ACTIVE":
      return {
        label: "Active",
        cls: "drivers-badge drivers-badge-driver-active",
      };
    case "SUSPENDED":
      return {
        label: "Suspended",
        cls: "drivers-badge drivers-badge-driver-suspended",
      };
    default:
      return {
        label: "Inactive",
        cls: "drivers-badge drivers-badge-driver-inactive",
      };
  }
}

function getLicenseValidity(expiryDate: Date | null): { status: LicenseStatus; label: string; cls: string } {
  if (!expiryDate) {
    return {
      status: "NO_DATE",
      label: "No date",
      cls: "drivers-badge drivers-badge-license-nodate",
    };
  }

  const now = new Date();
  const expiry = new Date(expiryDate);
  const diffDays = Math.ceil(
    (expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diffDays < 0) {
    return {
      status: "EXPIRED",
      label: "Expired",
      cls: "drivers-badge drivers-badge-license-expired",
    };
  }

  if (diffDays <= 30) {
    return {
      status: "EXPIRING",
      label: `Expiring (${diffDays}d)`,
      cls: "drivers-badge drivers-badge-license-expiring",
    };
  }

  return {
    status: "VALID",
    label: "Valid",
    cls: "drivers-badge drivers-badge-license-valid",
  };
}

function getAccountStage(u: {
  status: string;
  passwordHash: string | null;
  email: string | null;
  pendingEmail: string | null;
} | null): { status: AccountStatus; label: string; cls: string } {
  if (!u) {
    return {
      status: "NONE",
      label: "No account",
      cls: "drivers-badge drivers-badge-account-none",
    };
  }

  if (!u.passwordHash) {
    return {
      status: "PENDING_PASSWORD",
      label: "Pending password",
      cls: "drivers-badge drivers-badge-account-pending-password",
    };
  }

  if (u.pendingEmail || !u.email) {
    return {
      status: "PENDING_VERIFY",
      label: "Pending verify",
      cls: "drivers-badge drivers-badge-account-pending-verify",
    };
  }

  if (u.status === "ACTIVE") {
    return {
      status: "ACTIVE",
      label: "Active",
      cls: "drivers-badge drivers-badge-account-active",
    };
  }

  if (u.status === "SUSPENDED") {
    return {
      status: "SUSPENDED",
      label: "Suspended",
      cls: "drivers-badge drivers-badge-account-suspended",
    };
  }

  return {
    status: "INACTIVE",
    label: "Inactive",
    cls: "drivers-badge drivers-badge-account-inactive",
  };
}

interface MasterDriverTableProps {
  drivers: MasterDriverListItem[];
  canCreate?: boolean;
  canEdit?: boolean;
}

export function MasterDriverTable({
  drivers,
  canCreate = true,
  canEdit = true,
}: MasterDriverTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<DriverStatus | null>(null);
  const [accountFilter, setAccountFilter] = useState<AccountStatus | null>(null);
  const [licenseFilter, setLicenseFilter] = useState<LicenseStatus | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Filter drivers
  const filteredDrivers = useMemo(() => {
    return drivers.filter((driver) => {
      // Status filter
      if (statusFilter !== null && driver.status !== statusFilter)
        return false;

      // Account status filter
      if (accountFilter !== null) {
        const accountStage = getAccountStage(driver.user);
        if (accountStage.status !== accountFilter) return false;
      }

      // License status filter
      if (licenseFilter !== null) {
        const licenseValidity = getLicenseValidity(driver.licenseExpiryDate);
        if (licenseValidity.status !== licenseFilter) return false;
      }

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const fullName = [
          driver.firstName,
          driver.user?.middleName,
          driver.lastName,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        const searchableText = [
          fullName,
          driver.phone,
          driver.licenseNumber,
          driver.user?.email,
          driver.user?.pendingEmail,
          driver.preferredVehicle?.registrationNumber,
          driver.preferredVehicle?.make,
          driver.preferredVehicle?.model,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return searchableText.includes(query);
      }

      return true;
    });
  }, [drivers, statusFilter, accountFilter, licenseFilter, searchQuery]);

  // Reset page when filters change
  useMemo(() => {
    setCurrentPage(1);
  }, [statusFilter, accountFilter, licenseFilter, searchQuery]);

  // Pagination
  const totalPages = Math.ceil(filteredDrivers.length / itemsPerPage);
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, filteredDrivers.length);
  const paginatedDrivers = filteredDrivers.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Count by status
  const statusCounts = {
    ACTIVE: drivers.filter((d) => d.status === "ACTIVE").length,
    INACTIVE: drivers.filter((d) => d.status === "INACTIVE").length,
    SUSPENDED: drivers.filter((d) => d.status === "SUSPENDED").length,
  };

  // Count by account status
  const accountCounts = {
    ACTIVE: drivers.filter((d) => {
      const stage = getAccountStage(d.user);
      return stage.status === "ACTIVE";
    }).length,
    PENDING_PASSWORD: drivers.filter((d) => {
      const stage = getAccountStage(d.user);
      return stage.status === "PENDING_PASSWORD";
    }).length,
    PENDING_VERIFY: drivers.filter((d) => {
      const stage = getAccountStage(d.user);
      return stage.status === "PENDING_VERIFY";
    }).length,
  };

  // Count by license status
  const licenseCounts = {
    VALID: drivers.filter((d) => {
      const validity = getLicenseValidity(d.licenseExpiryDate);
      return validity.status === "VALID";
    }).length,
    EXPIRING: drivers.filter((d) => {
      const validity = getLicenseValidity(d.licenseExpiryDate);
      return validity.status === "EXPIRING";
    }).length,
    EXPIRED: drivers.filter((d) => {
      const validity = getLicenseValidity(d.licenseExpiryDate);
      return validity.status === "EXPIRED";
    }).length,
  };

  return (
    <MasterTableWrapper
      title="Driver Directory"
      description={`Showing ${paginatedDrivers.length} of ${filteredDrivers.length} drivers`}
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search by name, email, phone, license, vehicle..."
        onSearchChange={setSearchQuery}
      >
        {/* Driver Status Filters */}
        <FilterButton
          label="Active"
          count={statusCounts.ACTIVE}
          active={statusFilter === "ACTIVE"}
          onClick={() => setStatusFilter(statusFilter === "ACTIVE" ? null : "ACTIVE")}
        />
        <FilterButton
          label="Inactive"
          count={statusCounts.INACTIVE}
          active={statusFilter === "INACTIVE"}
          onClick={() => setStatusFilter(statusFilter === "INACTIVE" ? null : "INACTIVE")}
        />
        <FilterButton
          label="Suspended"
          count={statusCounts.SUSPENDED}
          active={statusFilter === "SUSPENDED"}
          onClick={() => setStatusFilter(statusFilter === "SUSPENDED" ? null : "SUSPENDED")}
        />

        {/* Divider */}
        <div style={{ width: "1px", height: "24px", background: "#263B55" }} />

        {/* Account Status Filters */}
        <FilterButton
          label="Pending Setup"
          count={accountCounts.PENDING_PASSWORD}
          active={accountFilter === "PENDING_PASSWORD"}
          onClick={() => setAccountFilter(accountFilter === "PENDING_PASSWORD" ? null : "PENDING_PASSWORD")}
        />
        <FilterButton
          label="Expiring Soon"
          count={licenseCounts.EXPIRING}
          active={licenseFilter === "EXPIRING"}
          onClick={() => setLicenseFilter(licenseFilter === "EXPIRING" ? null : "EXPIRING")}
        />

        {/* Clear All Button - appears when any filter is active */}
        {(searchQuery || statusFilter || accountFilter || licenseFilter) && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#263B55" }} />
            <button
              onClick={() => {
                setSearchQuery("");
                setStatusFilter(null);
                setAccountFilter(null);
                setLicenseFilter(null);
              }}
              className="master-filter-button master-filter-clear-all"
            >
              Clear All
            </button>
          </>
        )}
      </SearchAndFilters>

      {paginatedDrivers.length === 0 ? (
        <EmptyState
          title={searchQuery || statusFilter || accountFilter || licenseFilter ? "No matching drivers" : "No drivers yet"}
          subtitle={
            searchQuery || statusFilter || accountFilter || licenseFilter
              ? "No drivers match your current filters. Try adjusting your search or filters."
              : "Add your first driver to register their license details and invite them to set up a VI-Fleet account."
          }
          actionLabel={canCreate && !searchQuery && !statusFilter && !accountFilter && !licenseFilter ? "Add your first driver" : undefined}
          onAction={canCreate ? () => window.location.href = "/transport/drivers/new" : undefined}
        />
      ) : (
        <>
          <TableContainer>
            <thead>
              <tr>
                <th style={{ paddingLeft: "16px", width: "28%" }}>Driver</th>
                <th style={{ width: "23%" }}>Preferred Vehicle</th>
                <th style={{ width: "15%" }}>Driver Status</th>
                <th style={{ width: "19%" }}>Account Status</th>
                <th style={{ paddingRight: "16px", textAlign: "right", width: "15%" }}>Actions</th>
              </tr>
            </thead>

            <tbody>
                  {paginatedDrivers.map((driver) => {
                    const driverStatus = getDriverStatusBadge(driver.status);
                    const accountStage = getAccountStage(driver.user);

                    const fullName = [
                      driver.firstName,
                      driver.user?.middleName,
                      driver.lastName,
                    ]
                      .filter(Boolean)
                      .join(" ");

                    const initials =
                      (driver.firstName.charAt(0) + driver.lastName.charAt(0))
                        .toUpperCase() || "D";

                    return (
                      <tr key={driver.id}>
                        {/* Driver Name & Initials */}
                        <td style={{ paddingLeft: "16px" }}>
                          <div className="drivers-table-driver-cell">
                            <div className="drivers-table-avatar" aria-hidden="true">
                              {initials}
                            </div>
                            <div className="drivers-table-driver-info">
                              <Link href={`/transport/drivers/${driver.id}`} className="drivers-table-name">
                                {fullName}
                              </Link>
                              <p className="drivers-table-meta">
                                Added {formatDate(driver.createdAt)}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Preferred Vehicle */}
                        <td>
                          {driver.preferredVehicle ? (
                            <div>
                              <Link
                                href={`/transport/vehicles/${driver.preferredVehicle.id}`}
                                className="drivers-table-vehicle-link"
                              >
                                {driver.preferredVehicle.registrationNumber}
                              </Link>
                              <p className="drivers-table-vehicle-details">
                                {[
                                  driver.preferredVehicle.make,
                                  driver.preferredVehicle.model,
                                ]
                                  .filter(Boolean)
                                  .join(" ") || "Vehicle"}
                              </p>
                            </div>
                          ) : (
                            <span className="drivers-table-no-vehicle">None</span>
                          )}
                        </td>

                        {/* Operational Driver Status */}
                        <td>
                          <span className={driverStatus.cls}>
                            {driverStatus.label}
                          </span>
                        </td>

                        {/* System Account Status */}
                        <td>
                          <span className={accountStage.cls}>
                            {accountStage.label}
                          </span>
                        </td>

                        {/* Actions */}
                        <td style={{ paddingRight: "16px" }}>
                          <div className="drivers-table-actions">
                            <Link
                              href={`/transport/drivers/${driver.id}`}
                              className="drivers-table-action-btn"
                            >
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                              View
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </TableContainer>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredDrivers.length}
            itemsPerPage={itemsPerPage}
            startItem={startItem}
            endItem={endItem}
            onPageChange={setCurrentPage}
          />
        </>
      )}
    </MasterTableWrapper>
  );
}
