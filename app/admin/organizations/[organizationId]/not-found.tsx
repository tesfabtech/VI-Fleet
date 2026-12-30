import Link from "next/link";

export default function AdminOrganizationNotFound() {
  return (
    <main className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
      <h1 className="text-lg font-semibold text-slate-950">
        Organization not found
      </h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
        The requested organization ID is invalid, does not exist, or is no
        longer available.
      </p>
      <div className="mt-6">
        <Link
          href="/admin/organizations"
          className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-800"
        >
          ← Back to organizations
        </Link>
      </div>
    </main>
  );
}
