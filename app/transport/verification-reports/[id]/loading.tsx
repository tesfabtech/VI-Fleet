export default function VerificationReportDetailLoading() {
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="h-10 w-72 animate-pulse rounded bg-slate-200" />
      <div className="h-24 w-full animate-pulse rounded-lg bg-slate-100" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="h-44 animate-pulse rounded-lg bg-slate-100" />
        <div className="h-44 animate-pulse rounded-lg bg-slate-100" />
      </div>
      <div className="h-56 w-full animate-pulse rounded-lg bg-slate-100" />
    </main>
  );
}
