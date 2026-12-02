"use client";

import { useState } from "react";

interface SoftDeleteModalButtonProps {
  action: (formData: FormData) => void | Promise<void>;
  entityId: string;
  entityFieldName?: string;
  entityLabel: string;
  entityName: string;
  returnTo?: string;
  buttonLabel?: string;
  modalTitle?: string;
  warningText: string;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  disabled?: boolean;
  disabledTitle?: string;
  buttonClassName?: string;
}

export function SoftDeleteModalButton({
  action,
  entityId,
  entityFieldName = "id",
  entityLabel,
  entityName,
  returnTo,
  buttonLabel = "Archive",
  modalTitle,
  warningText,
  requireReason = false,
  reasonLabel = "Reason (optional)",
  reasonPlaceholder = "Document why this record is being moved to the centralized Archive",
  disabled = false,
  disabledTitle,
  buttonClassName,
}: SoftDeleteModalButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reason, setReason] = useState("");

  const canSubmit = !requireReason || reason.trim().length >= 3;

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        title={disabled ? disabledTitle : undefined}
        onClick={() => {
          if (!disabled) {
            setIsOpen(true);
            setIsSubmitting(false);
          }
        }}
        className={
          buttonClassName ||
          "rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
        }
      >
        {buttonLabel}
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-confirm-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="archive-confirm-modal-title"
                  className="text-lg font-bold text-slate-900"
                >
                  {modalTitle || `Archive ${entityLabel}`}
                </h3>
                <p className="mt-1 text-sm font-medium text-slate-700">
                  {entityName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                disabled={isSubmitting}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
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

            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
              {warningText}
            </div>

            <form
              action={action}
              onSubmit={() => setIsSubmitting(true)}
              className="mt-4 space-y-4"
            >
              <input type="hidden" name={entityFieldName} value={entityId} />
              {returnTo ? (
                <input type="hidden" name="returnTo" value={returnTo} />
              ) : null}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {reasonLabel}
                </label>
                <textarea
                  name="reason"
                  rows={2}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={reasonPlaceholder}
                  required={requireReason}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isSubmitting}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !canSubmit}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Archiving..." : `Move to Archive`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
