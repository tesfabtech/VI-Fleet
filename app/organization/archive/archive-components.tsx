"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import type { ArchiveRecordItem } from "@/lib/archive";
import {
  hardDeleteArchivedRecordAction,
  restoreArchivedRecordAction,
  type ArchiveMutationResult,
} from "./actions";

interface ArchiveRowActionsProps {
  item: ArchiveRecordItem;
  canRestorePermission: boolean;
  canDeletePermission: boolean;
  onSuccess: (message: string) => void;
}

export function ArchiveRowActions({
  item,
  canRestorePermission,
  canDeletePermission,
  onSuccess,
}: ArchiveRowActionsProps) {
  const router = useRouter();
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [restoreModalSession, setRestoreModalSession] = useState(0);
  const [deleteModalSession, setDeleteModalSession] = useState(0);
  const [deletePhrase, setDeletePhrase] = useState("");
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [restoreDismissedError, setRestoreDismissedError] = useState(false);
  const [deleteDismissedError, setDeleteDismissedError] = useState(false);

  const [restoreState, restoreFormAction, isRestoring] = useActionState<
    ArchiveMutationResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await restoreArchivedRecordAction(prev, fd);
    if (res?.ok) {
      setRestoreOpen(false);
      onSuccess(res.message);
      router.refresh();
    }
    return res;
  }, null);

  const [deleteState, deleteFormAction, isDeleting] = useActionState<
    ArchiveMutationResult | null,
    FormData
  >(async (prev, fd) => {
    const res = await hardDeleteArchivedRecordAction(prev, fd);
    if (res?.ok) {
      setDeleteOpen(false);
      setDeletePhrase("");
      setDeleteAcknowledged(false);
      onSuccess(res.message);
      router.refresh();
    }
    return res;
  }, null);

  const canAttemptRestore = canRestorePermission && item.canRestore;
  const canAttemptHardDelete = canDeletePermission && item.canHardDelete;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canRestorePermission ? (
        <button
          type="button"
          onClick={() => {
            setRestoreModalSession((s) => s + 1);
            setRestoreDismissedError(true);
            setRestoreOpen(true);
          }}
          title={
            item.canRestore
              ? "Restore record from archive"
              : (item.restoreBlockedReason ?? "Restoration currently blocked")
          }
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            canAttemptRestore
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
          }`}
        >
          Restore
        </button>
      ) : null}

      {canDeletePermission ? (
        <button
          type="button"
          onClick={() => {
            setDeleteModalSession((s) => s + 1);
            setDeleteDismissedError(true);
            setDeletePhrase("");
            setDeleteAcknowledged(false);
            setDeleteOpen(true);
          }}
          title={
            item.canHardDelete
              ? "Permanently delete this archived record"
              : (item.hardDeleteBlockedReason ?? "Permanent deletion blocked by dependencies")
          }
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            canAttemptHardDelete
              ? "border-red-300 bg-red-600 text-white hover:bg-red-700"
              : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
          }`}
        >
          Permanently Delete
        </button>
      ) : null}

      {/* Restore Confirmation Modal */}
      {restoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`restore-title-${item.id}`}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id={`restore-title-${item.id}`}
                  className="text-lg font-bold text-slate-900"
                >
                  Restore {item.categoryLabel}
                </h3>
                <p className="mt-1 text-sm font-medium text-slate-700">
                  {item.displayName}
                </p>
                <p className="text-xs text-slate-500">{item.identifyingInfo}</p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreOpen(false)}
                disabled={isRestoring}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close restore modal"
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {!item.canRestore && item.restoreBlockedReason ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <p className="font-semibold">Pre-check warning:</p>
                <p className="mt-1">{item.restoreBlockedReason}</p>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900">
                Restoring this record removes it from the Archive and makes it visible in active listings again. Security suspensions, revoked role assignments, and expired invitations remain enforced.
              </div>
            )}

            {restoreState && !restoreState.ok && !restoreDismissedError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800"
              >
                <p className="font-semibold">{restoreState.message}</p>
                {restoreState.affectedItems && restoreState.affectedItems.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    {restoreState.affectedItems.map((entry) => (
                      <li key={entry}>{entry}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <form
              key={restoreModalSession}
              action={restoreFormAction}
              onSubmit={() => setRestoreDismissedError(false)}
              className="mt-4 space-y-4"
            >
              <input type="hidden" name="category" value={item.category} />
              <input type="hidden" name="entityId" value={item.id} />

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Restoration reason (optional)
                </label>
                <input
                  type="text"
                  name="reason"
                  maxLength={500}
                  placeholder="Note why this record is being restored"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRestoreOpen(false)}
                  disabled={isRestoring}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRestoring || !item.canRestore}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isRestoring ? "Restoring..." : "Confirm Restore"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`hard-delete-title-${item.id}`}
        >
          <div className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 text-left shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-800">
                  Irreversible Action
                </span>
                <h3
                  id={`hard-delete-title-${item.id}`}
                  className="mt-2 text-lg font-bold text-slate-900"
                >
                  Permanently Delete {item.categoryLabel}
                </h3>
                <p className="mt-0.5 text-sm font-medium text-slate-700">
                  {item.displayName} ({item.identifyingInfo})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                disabled={isDeleting}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close delete modal"
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {!item.canHardDelete && item.hardDeleteBlockedReason ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                <p className="font-semibold">
                  Permanent deletion is currently blocked:
                </p>
                <p className="mt-1 leading-relaxed">
                  {item.hardDeleteBlockedReason}
                </p>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-relaxed text-red-900">
                <strong>Warning:</strong> Permanent deletion physically removes{" "}
                <strong>{item.displayName}</strong> from the database. Historical
                operational records remain protected and will prevent deletion if
                dependent history exists.
              </div>
            )}

            {deleteState && !deleteState.ok && !deleteDismissedError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800"
              >
                <p className="font-semibold">{deleteState.message}</p>
                {deleteState.affectedItems && deleteState.affectedItems.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    {deleteState.affectedItems.map((entry) => (
                      <li key={entry}>{entry}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <form
              key={deleteModalSession}
              action={deleteFormAction}
              onSubmit={() => setDeleteDismissedError(false)}
              className="mt-4 space-y-4"
            >
              <input type="hidden" name="category" value={item.category} />
              <input type="hidden" name="entityId" value={item.id} />

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Deletion reason (optional)
                </label>
                <input
                  type="text"
                  name="reason"
                  maxLength={500}
                  placeholder="Optional audit note recorded without storing personal data"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  name="confirmAcknowledge"
                  value="yes"
                  checked={deleteAcknowledged}
                  onChange={(e) => setDeleteAcknowledged(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                <span>
                  I understand this action cannot be undone and permanently deletes the archived record.
                </span>
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Type <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-red-700">DELETE</code> to confirm
                </label>
                <input
                  type="text"
                  name="confirmPhrase"
                  value={deletePhrase}
                  onChange={(e) => setDeletePhrase(e.target.value)}
                  placeholder="DELETE"
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono uppercase text-slate-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteOpen(false)}
                  disabled={isDeleting}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isDeleting ||
                    !item.canHardDelete ||
                    !deleteAcknowledged ||
                    deletePhrase.trim().toUpperCase() !== "DELETE"
                  }
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDeleting ? "Deleting..." : "Permanently Delete"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface ArchiveToastProps {
  message: string | null;
  onDismiss: () => void;
}

export function ArchiveBannerManager({
  items,
  canRestorePermission,
  canDeletePermission,
}: {
  items: ArchiveRecordItem[];
  canRestorePermission: boolean;
  canDeletePermission: boolean;
}) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Record</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5">Details</th>
                <th className="px-5 py-3.5">Deleted By</th>
                <th className="px-5 py-3.5">Date Deleted</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={`${item.category}:${item.id}`} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4 align-top">
                    <div className="font-semibold text-slate-900">
                      {item.displayName}
                    </div>
                    {(!item.canRestore || !item.canHardDelete) && (
                      <div className="mt-1 space-y-0.5 text-[11px] text-amber-700">
                        {!item.canRestore && item.restoreBlockedReason && (
                          <p>Restore note: {item.restoreBlockedReason}</p>
                        )}
                        {!item.canHardDelete && item.hardDeleteBlockedReason && (
                          <p>Retention rule: {item.hardDeleteBlockedReason}</p>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-4 align-top">
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {item.categoryLabel}
                    </span>
                  </td>
                  <td className="px-5 py-4 align-top">
                    <div className="text-xs font-medium text-slate-800">
                      {item.identifyingInfo}
                    </div>
                    {item.secondaryInfo && (
                      <div className="mt-0.5 text-xs text-slate-500">
                        {item.secondaryInfo}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-4 align-top text-xs text-slate-700">
                    {item.deletedByName}
                  </td>
                  <td className="px-5 py-4 align-top text-xs text-slate-600">
                    {new Intl.DateTimeFormat("en", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "UTC",
                    }).format(new Date(item.deletedAt))}{" "}
                    UTC
                  </td>
                  <td className="px-5 py-4 align-top text-right">
                    <ArchiveRowActions
                      item={item}
                      canRestorePermission={canRestorePermission}
                      canDeletePermission={canDeletePermission}
                      onSuccess={(msg) => setStatusMessage(msg)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export type { ArchiveToastProps };
