import { cookies } from "next/headers";
import Link from "next/link";
import {
  createDefaultResubmitPrefillDependencies,
  loadRejectedApplicationPrefill,
} from "@/lib/organization-application/registration-service";
import { RESUBMIT_COOKIE_NAME } from "@/lib/organization-application/resubmit-cookie";
import RegisterForm from "./register-form";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(RESUBMIT_COOKIE_NAME)?.value;

  let prefill = null;
  if (rawToken) {
    try {
      const deps = await createDefaultResubmitPrefillDependencies();
      prefill = await loadRejectedApplicationPrefill(rawToken, deps);
    } catch {
      prefill = null;
    }
  }

  return (
    <>
      <div className="w-full border-b border-slate-200/80 dark:border-slate-800 bg-[#F4F6F8] dark:bg-[#0b1120] transition-colors">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-8 text-xs sm:text-sm">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            Already applied? Check your organization application status.
          </span>
          <Link
            href="/track-application"
            className="inline-flex select-none items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white/90 dark:bg-[#1e293b] px-3.5 py-1.5 text-xs sm:text-sm font-bold text-[#142B45] dark:text-white shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <span>Track Application</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
      <RegisterForm prefill={prefill} />
    </>
  );
}
