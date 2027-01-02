import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { updateDriverProfile } from "../../management-actions";
import "../../../transport-detail-pages.css";

type EditDriverPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    error?: string;
  }>;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-fields": "First name, last name, and license number are required.",
  "invalid-length": "One or more fields exceed the allowed character limit.",
  "invalid-expiry": "Enter a valid license expiry date.",
  "license-exists":
    "That license number is already registered to another driver in your organization.",
  "driver-not-found": "Driver record not found.",
  "update-failed": "Could not update the driver. Please try again.",
  "invalid-vehicle-id": "The selected vehicle is invalid.",
  "vehicle-not-found": "The selected vehicle was not found in your organization.",
  "vehicle-not-active": "Only active vehicles can be assigned as preferred.",
};

export default async function EditDriverPage({
  params,
  searchParams,
}: EditDriverPageProps) {
  const authContext = await getAuthorizationContext();
  if (!authContext) {
    redirect("/login");
  }
  if (!authContext.organizationId) {
    notFound();
  }

  const organizationId = authContext.organizationId;
  if (
    !authContext.isSystemAdministrator &&
    !authContext.hasPermission(PERMISSIONS.DRIVERS_UPDATE, { organizationId })
  ) {
    notFound();
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    notFound();
  }

  const query = await searchParams;

  const [driver, activeVehicles] = await Promise.all([
    prisma.driver.findFirst({
      where: {
        id,
        organizationId,
        deletedAt: null,
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
            pendingEmail: true,
            phone: true,
          },
        },
        preferredVehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
            vehicleType: true,
            status: true,
          },
        },
      },
    }),
    prisma.vehicle.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: {
        id: true,
        registrationNumber: true,
        make: true,
        model: true,
        vehicleType: true,
      },
      orderBy: {
        registrationNumber: "asc",
      },
    }),
  ]);

  if (!driver) {
    notFound();
  }

  const rawExpiry = driver.licenseExpiryDate
    ? driver.licenseExpiryDate.toISOString().slice(0, 10)
    : "";

  const emailDisplay =
    driver.user?.email ??
    driver.user?.pendingEmail ??
    "No email registered";

  return (
    <main className="min-h-screen p-4 pb-12 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Back Navigation */}
        <Link
          href={`/transport/drivers/${driver.id}`}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to driver profile
        </Link>

        {/* Page Header */}
        <div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30 lg:p-8">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Edit driver profile
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Update personal details, license information, and notes for this driver.
          </p>
        </div>

        {/* Error Message */}
        {query.error && ERROR_MESSAGES[query.error] && (
          <div className="flex items-center gap-3 rounded-xl border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800/40">
              <svg className="h-5 w-5 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-red-900 dark:text-red-100">
              {ERROR_MESSAGES[query.error]}
            </p>
          </div>
        )}

        {/* Edit Form */}
        <form
          action={updateDriverProfile}
          className="space-y-6 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30"
        >
          <input type="hidden" name="driverId" value={driver.id} />
          <input
            type="hidden"
            name="returnTo"
            value={`/transport/drivers/${driver.id}/edit`}
          />

          {/* Personal Details Section */}
          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Personal details
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Driver identification and contact information
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="firstName"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                >
                  First name *
                </label>
                <input
                  id="firstName"
                  name="firstName"
                  type="text"
                  required
                  maxLength={100}
                  defaultValue={driver.firstName}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="middleName"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                >
                  Middle name
                </label>
                <input
                  id="middleName"
                  name="middleName"
                  type="text"
                  maxLength={150}
                  defaultValue={driver.user?.middleName ?? ""}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="lastName"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                >
                  Last name *
                </label>
                <input
                  id="lastName"
                  name="lastName"
                  type="text"
                  required
                  maxLength={100}
                  defaultValue={driver.lastName}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="phone"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                >
                  Phone number
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  maxLength={30}
                  defaultValue={driver.phone ?? driver.user?.phone ?? ""}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="emailReadonly"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                >
                  Email address (Read-only)
                </label>
                <input
                  id="emailReadonly"
                  type="email"
                  disabled
                  value={emailDisplay}
                  className="block w-full h-[42px] rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-200 dark:bg-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 cursor-not-allowed shadow-md"
                />
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Email addresses are bound to security verification and account identity.
                </p>
              </div>
            </div>
          </section>

          <div className="border-t border-slate-200 dark:border-slate-700" />

          {/* Driver's License Section */}
          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Driver's license
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                License details and expiration date
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="licenseNumber"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                >
                  License number *
                </label>
                <input
                  id="licenseNumber"
                  name="licenseNumber"
                  type="text"
                  required
                  maxLength={100}
                  defaultValue={driver.licenseNumber}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
                />
              </div>

              <div>
                <label
                  htmlFor="licenseExpiryDate"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
                >
                  License expiry date
                </label>
                <input
                  id="licenseExpiryDate"
                  name="licenseExpiryDate"
                  type="date"
                  defaultValue={rawExpiry}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
                />
              </div>
            </div>
          </section>

          <div className="border-t border-slate-200 dark:border-slate-700" />

          {/* Vehicle Preferences Section */}
          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Vehicle preferences
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Optional recommendation for future trip assignments. Drivers can still be assigned other vehicles as needed.
              </p>
            </div>

            <div>
              <label
                htmlFor="preferredVehicleId"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
              >
                Preferred vehicle
              </label>
              <div className="relative">
                <select
                  id="preferredVehicleId"
                  name="preferredVehicleId"
                  defaultValue={driver.preferredVehicleId || ""}
                  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 pr-10 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all cursor-pointer appearance-none"
                >
                  <option value="">No preferred vehicle (unassigned)</option>
                  {driver.preferredVehicle &&
                    driver.preferredVehicle.status !== "ACTIVE" && (
                      <option
                        key={driver.preferredVehicle.id}
                        value={driver.preferredVehicle.id}
                        disabled
                      >
                        {driver.preferredVehicle.registrationNumber} — {[driver.preferredVehicle.make, driver.preferredVehicle.model].filter(Boolean).join(" ")} ({driver.preferredVehicle.status} — currently inactive)
                      </option>
                    )}
                  {activeVehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.registrationNumber} — {[vehicle.make, vehicle.model].filter(Boolean).join(" ")} ({vehicle.vehicleType || "Vehicle"})
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg className="h-5 w-5 text-slate-900 dark:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </div>
          </section>

          <div className="border-t border-slate-200 dark:border-slate-700" />

          {/* Internal Notes Section */}
          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Internal notes
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Private notes visible only to transport managers
              </p>
            </div>
            
            <div>
              <label
                htmlFor="notes"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
              >
                Notes for Transport Managers
              </label>
              <textarea
                id="notes"
                name="notes"
                rows={4}
                maxLength={2000}
                defaultValue={driver.notes ?? ""}
                placeholder="Add optional notes about certifications, driving records, or shift preferences..."
                className="block w-full rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-3 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all resize-none"
              />
            </div>
          </section>

          {/* Action Buttons */}
          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 dark:border-slate-700 pt-6 sm:flex-row sm:justify-end">
            <Link
              href={`/transport/drivers/${driver.id}`}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
            >
              Cancel
            </Link>

            <button
              type="submit"
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:brightness-110 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/30"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Save changes
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
