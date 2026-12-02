export default function OrganizationArchiveLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-slate-200" />
          <div className="h-4 w-96 rounded bg-slate-100" />
        </div>
        <div className="h-10 w-36 rounded-xl bg-slate-200" />
      </div>
      <div className="flex gap-2">
        <div className="h-9 w-32 rounded-lg bg-slate-200" />
        <div className="h-9 w-28 rounded-lg bg-slate-100" />
        <div className="h-9 w-32 rounded-lg bg-slate-100" />
        <div className="h-9 w-36 rounded-lg bg-slate-100" />
      </div>
      <div className="h-28 rounded-xl border border-slate-200 bg-white" />
      <div className="h-64 rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}
