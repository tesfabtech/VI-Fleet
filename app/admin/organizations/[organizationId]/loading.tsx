export default function AdminOrganizationDetailsLoading() {
  return (
    <main
      className="mx-auto max-w-5xl space-y-6"
      aria-busy="true"
      aria-label="Loading organization details"
    >
      <div className="space-y-3">
        <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="h-4 w-56 animate-pulse rounded bg-slate-100" />
            <div className="h-8 w-72 animate-pulse rounded bg-slate-200" />
          </div>
          <div className="h-7 w-24 animate-pulse rounded-full bg-slate-200" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="space-y-2 rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
            <div className="h-8 w-16 animate-pulse rounded bg-slate-200" />
            <div className="h-3 w-36 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    </main>
  );
}
