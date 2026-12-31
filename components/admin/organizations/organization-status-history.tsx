import { formatAddisDateTime } from "@/lib/date-format";
import type { OrganizationStatusHistoryItem } from "@/lib/platform-organizations/organization-status-types";
import OrganizationStatusBadge from "./organization-status-badge";

type OrganizationStatusHistoryProps = {
  history: OrganizationStatusHistoryItem[];
};

export default function OrganizationStatusHistory({
  history,
}: OrganizationStatusHistoryProps) {
  return (
    <section
      aria-label="Status change history"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      <div className="border-b border-slate-100 px-6 py-4">
        <h2 className="font-semibold text-slate-950">Status History</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Immutable audit log of organization lifecycle transitions.
        </p>
      </div>

      {history.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No status changes recorded
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Future deactivations, suspensions, and reactivations will appear
            here with the administrator and reason.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {history.map((entry) => (
            <article key={entry.id} className="px-6 py-4">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div className="flex flex-wrap items-center gap-2">
                  <OrganizationStatusBadge status={entry.previousStatus} />
                  <span
                    aria-hidden="true"
                    className="text-xs font-semibold text-slate-400"
                  >
                    →
                  </span>
                  <OrganizationStatusBadge status={entry.newStatus} />
                </div>

                <time
                  dateTime={entry.createdAt.toISOString()}
                  className="text-xs text-slate-500"
                >
                  {formatAddisDateTime(entry.createdAt)}
                </time>
              </div>

              <div className="mt-2.5 text-xs text-slate-600">
                <span className="font-medium text-slate-900">
                  {entry.changedByName}
                </span>
                {entry.changedByEmail && (
                  <span className="ml-1.5 text-slate-400">
                    ({entry.changedByEmail})
                  </span>
                )}
              </div>

              {entry.reason ? (
                <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700">
                  {entry.reason}
                </p>
              ) : (
                <p className="mt-1.5 text-xs italic text-slate-400">
                  No reason provided
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
