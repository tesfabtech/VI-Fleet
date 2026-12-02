"use client";

import Link from "next/link";

export default function OrganizationArchiveError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-8 text-center">
      <h2 className="text-lg font-bold text-red-900">
        Unable to load Centralized Archive
      </h2>
      <p className="mt-2 text-sm text-red-800">
        {error.message || "An unexpected error occurred while reading archived records."}
      </p>
      <div className="mt-5 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
        >
          Retry
        </button>
        <Link
          href="/organization"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Return to Organization
        </Link>
      </div>
    </div>
  );
}
