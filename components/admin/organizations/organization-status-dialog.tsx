"use client";

import type { OrganizationStatus } from "@prisma/client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { updateOrganizationStatusAction } from "@/app/admin/organizations/actions";
import { formatOrganizationStatus } from "@/lib/admin/organization-helpers";
import {
  getAllowedLifecycleActions,
  ORGANIZATION_STATUS_REASON_MAX_LENGTH,
  type OrganizationLifecycleAction,
} from "@/lib/platform-organizations/organization-status-types";
import OrganizationStatusBadge from "./organization-status-badge";

const TRIGGER_STYLES: Record<OrganizationLifecycleAction["tone"], string> = {
  warning:
    "border-amber-300 bg-white text-amber-800 hover:bg-amber-50 focus-visible:ring-amber-500",
  danger:
    "border-rose-300 bg-white text-rose-700 hover:bg-rose-50 focus-visible:ring-rose-500",
  success:
    "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-600",
};

const CONFIRM_STYLES: Record<OrganizationLifecycleAction["tone"], string> = {
  warning:
    "bg-amber-600 text-white hover:bg-amber-700 focus-visible:ring-amber-500",
  danger:
    "bg-rose-700 text-white hover:bg-rose-800 focus-visible:ring-rose-500",
  success:
    "bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-600",
};

type OrganizationStatusDialogProps = {
  organizationId: string;
  organizationName: string;
  currentStatus: OrganizationStatus;
};

export default function OrganizationStatusDialog({
  organizationId,
  organizationName,
  currentStatus,
}: OrganizationStatusDialogProps) {
  const router = useRouter();
  const dialogTitleId = useId();
  const reasonInputId = useId();
  const [selectedAction, setSelectedAction] =
    useState<OrganizationLifecycleAction | null>(null);
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const submittedRef = useRef(false);

  const allowedActions = getAllowedLifecycleActions(currentStatus);

  useEffect(() => {
    if (!selectedAction) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isPending) {
        setSelectedAction(null);
        setLocalError(null);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedAction, isPending]);

  function openAction(action: OrganizationLifecycleAction) {
    setSelectedAction(action);
    setReason("");
    setLocalError(null);
    setBannerMessage(null);
  }

  function closeModal() {
    if (isPending) return;
    setSelectedAction(null);
    setReason("");
    setLocalError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAction || isPending || submittedRef.current) {
      return;
    }

    const trimmed = reason.trim();
    if (selectedAction.requiresReason && trimmed.length === 0) {
      setLocalError(
        "Please provide a reason before suspending this organization.",
      );
      return;
    }

    if (trimmed.length > ORGANIZATION_STATUS_REASON_MAX_LENGTH) {
      setLocalError(
        `Reason must be ${ORGANIZATION_STATUS_REASON_MAX_LENGTH} characters or fewer.`,
      );
      return;
    }

    setLocalError(null);
    submittedRef.current = true;
    setIsPending(true);

    try {
      const formData = new FormData();
      formData.set("organizationId", organizationId);
      formData.set("newStatus", selectedAction.targetStatus);
      formData.set("expectedCurrentStatus", currentStatus);
      formData.set("reason", trimmed);

      const result = await updateOrganizationStatusAction(
        { success: false, message: "" },
        formData,
      );

      if (result.success) {
        setBannerMessage({ type: "success", text: result.message });
        setSelectedAction(null);
        setReason("");
        setLocalError(null);
        router.refresh();
      } else {
        setLocalError(
          result.message || "Unable to update organization status.",
        );
        if (
          result.errorCode === "CONFLICT" ||
          result.errorCode === "INVALID_TRANSITION"
        ) {
          router.refresh();
        }
      }
    } catch {
      setLocalError(
        "A network or server error occurred. Please check your connection and try again.",
      );
    } finally {
      submittedRef.current = false;
      setIsPending(false);
    }
  }

  return (
    <div className="space-y-3">
      {bannerMessage && (
        <div
          role={bannerMessage.type === "error" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm font-medium ${
            bannerMessage.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {bannerMessage.text}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {allowedActions.map((action) => (
          <button
            key={action.targetStatus}
            type="button"
            disabled={isPending}
            onClick={() => openAction(action)}
            className={`inline-flex items-center justify-center rounded-lg border px-3.5 py-2 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 ${TRIGGER_STYLES[action.tone]}`}
          >
            {action.label}
          </button>
        ))}
      </div>

      {selectedAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={dialogTitleId}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            role="presentation"
            onClick={closeModal}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id={dialogTitleId}
                  className="text-lg font-bold text-slate-950"
                >
                  {selectedAction.label} organization
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {selectedAction.description}
                </p>
              </div>

              <button
                type="button"
                disabled={isPending}
                onClick={closeModal}
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <p className="font-semibold text-slate-900">{organizationName}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <OrganizationStatusBadge status={currentStatus} />
                <span aria-hidden="true" className="font-semibold text-slate-400">
                  →
                </span>
                <OrganizationStatusBadge status={selectedAction.targetStatus} />
              </div>
              <p className="mt-3 text-xs leading-5 text-slate-600">
                {selectedAction.consequences}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor={reasonInputId}
                  className="mb-1.5 block text-sm font-medium text-slate-800"
                >
                  Reason{" "}
                  {selectedAction.requiresReason ? (
                    <span className="text-rose-600">*</span>
                  ) : (
                    <span className="font-normal text-slate-400">(optional)</span>
                  )}
                </label>
                <textarea
                  id={reasonInputId}
                  name="reason"
                  rows={3}
                  required={selectedAction.requiresReason}
                  maxLength={ORGANIZATION_STATUS_REASON_MAX_LENGTH}
                  disabled={isPending}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (localError) setLocalError(null);
                  }}
                  placeholder={
                    selectedAction.requiresReason
                      ? "Explain why this organization is being suspended..."
                      : `Optionally explain why the status is changing to ${formatOrganizationStatus(selectedAction.targetStatus).toLowerCase()}...`
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                />
                <p className="mt-1 text-right text-xs text-slate-400">
                  {reason.length}/{ORGANIZATION_STATUS_REASON_MAX_LENGTH}
                </p>
              </div>

              {localError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                >
                  {localError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={closeModal}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 disabled:cursor-wait disabled:opacity-60 ${CONFIRM_STYLES[selectedAction.tone]}`}
                >
                  {isPending ? "Updating status..." : selectedAction.confirmLabel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
