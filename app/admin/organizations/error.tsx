"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AdminOrganizationsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Admin organizations directory error:", error);
  }, [error]);

  return (
    <main className="rounded-xl border border-red-200 bg-white p-8 text-center shadow-xs">
      <h1 className="text-lg font-semibold text-slate-950">
        Unable to load organizations
      </h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
        An unexpected error occurred while retrieving the platform organization
        directory. Please try again.
      </p>
      {error.digest && (
        <p className="mt-2 font-mono text-xs text-slate-400">
          Reference: {error.digest}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-800"
        >
          Try again
        </button>
        <Link
          href="/admin"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
