import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createDriver } from "../actions";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";

export default async function NewDriverPage() {
  const authContext = await getAuthorizationContext();
  if (!authContext) {
    redirect("/login");
  }
  if (!authContext.organizationId) {
    notFound();
  }

  if (
    !authContext.isSystemAdministrator &&
    !authContext.hasPermission(PERMISSIONS.DRIVERS_CREATE, {
      organizationId: authContext.organizationId,
    })
  ) {
    notFound();
  }
  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 bg-[#c7dcdd] dark:bg-[#0b1120] p-4 sm:p-6 min-h-screen">
      <header>
        <Link
          href="/transport/drivers"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-600 dark:bg-slate-700 px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-slate-700 dark:hover:bg-slate-600 hover:text-white/80 hover:shadow-lg cursor-pointer"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Drivers
        </Link>

        <div className="mt-6 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="flex items-start gap-6">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-600">
              <svg className="h-8 w-8 text-slate-700 dark:text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold text-slate-950 dark:text-slate-50">Add New Driver</h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Enter the driver's details. An invitation will be sent to their email address so they can set up their account
              </p>
            </div>
          </div>
        </div>
      </header>

      <form action={createDriver} className="space-y-6">
        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <h2 className="mb-4 text-lg font-bold text-slate-800 dark:text-slate-100">
            Personal Details
          </h2>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label
                htmlFor="firstName"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                First name *
              </label>
              <input
                id="firstName"
                name="firstName"
                type="text"
                required
                maxLength={100}
                autoComplete="given-name"
                className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="middleName"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Middle name *
              </label>
              <input
                id="middleName"
                name="middleName"
                type="text"
                required
                maxLength={100}
                autoComplete="additional-name"
                className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="lastName"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Last name *
              </label>
              <input
                id="lastName"
                name="lastName"
                type="text"
                required
                maxLength={100}
                autoComplete="family-name"
                className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Email address *
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="phone"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                Phone number
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                maxLength={30}
                autoComplete="tel"
                className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <h2 className="mb-4 text-lg font-bold text-slate-800 dark:text-slate-100">
            Driver's License
          </h2>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label
                htmlFor="licenseNumber"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                License number *
              </label>
              <input
                id="licenseNumber"
                name="licenseNumber"
                type="text"
                required
                maxLength={100}
                className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="licenseExpiryDate"
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                License expiry date
              </label>
              <input
                id="licenseExpiryDate"
                name="licenseExpiryDate"
                type="date"
                className="w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all [color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
          </div>
        </section>

        <div className="flex flex-col-reverse sm:flex-row justify-end items-stretch sm:items-center gap-3 pt-2">
          <Link
            href="/transport/drivers"
            className="inline-flex items-center justify-center gap-2 rounded-lg border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-6 py-3 text-sm font-semibold text-slate-700 dark:text-slate-300 shadow-sm transition-all hover:bg-slate-50 dark:hover:bg-slate-700 hover:shadow-md"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancel
          </Link>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-8 py-3 text-base font-bold text-white shadow-lg transition-all hover:from-blue-600/50 hover:to-teal-600/50 dark:hover:from-blue-500/50 dark:hover:to-teal-500/50 hover:text-white/80 hover:shadow-md"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Create Driver and Send Invitation
          </button>
        </div>
      </form>
    </main>
  );
}
