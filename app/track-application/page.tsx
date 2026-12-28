"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";
import type { OrganizationApplicationStatus } from "@prisma/client";
import type { TrackApplicationState } from "@/lib/organization-application/tracking-service";
import {
  startRejectedApplicationResubmission,
  trackOrganizationApplication,
  type StartResubmissionState,
} from "./actions";

const initialState: TrackApplicationState = {
  status: "idle",
};

const initialResubmitState: StartResubmissionState = {};

const REFERENCE_PATTERN = /^VF-ORG-\d{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const inputClass =
  "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e293b] px-3.5 py-2.5 text-sm text-[#142B45] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#245B85] dark:focus:border-[#60a5fa] focus:outline-none focus:ring-2 focus:ring-[#245B85]/20 dark:focus:ring-blue-500/20 transition-all shadow-2xs disabled:opacity-60";

const STATUS_BADGE: Record<
  OrganizationApplicationStatus,
  { label: string; badgeClass: string; headline: string }
> = {
  PENDING: {
    label: "Pending Review",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    headline: "Application received",
  },
  UNDER_REVIEW: {
    label: "Under Review",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300",
    headline: "Application under review",
  },
  APPROVED: {
    label: "Approved",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    headline: "Application approved",
  },
  REJECTED: {
    label: "Rejected",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
    headline: "Application decision recorded",
  },
};

function formatDisplayDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Addis_Ababa",
  }).format(d) + " EAT";
}

type StepVisualState = "completed" | "current" | "waiting" | "approved" | "rejected";

interface TimelineStep {
  title: string;
  statusLabel: string;
  description: string;
  timestamp: string | null;
  state: StepVisualState;
}

function buildSteps(
  status: OrganizationApplicationStatus,
  submittedAt: string,
  reviewedAt: string | null,
): TimelineStep[] {
  const submittedLabel = formatDisplayDate(submittedAt);
  const reviewedLabel = formatDisplayDate(reviewedAt);

  if (status === "PENDING") {
    return [
      {
        title: "1. Application Submitted",
        statusLabel: "Completed",
        description: "Your organization onboarding application has been received.",
        timestamp: submittedLabel,
        state: "completed",
      },
      {
        title: "2. Administrative Review",
        statusLabel: "Waiting",
        description: "Waiting for a system administrator to begin reviewing your application.",
        timestamp: null,
        state: "waiting",
      },
      {
        title: "3. Decision",
        statusLabel: "Waiting",
        description: "A decision will appear here once review is complete.",
        timestamp: null,
        state: "waiting",
      },
    ];
  }

  if (status === "UNDER_REVIEW") {
    return [
      {
        title: "1. Application Submitted",
        statusLabel: "Completed",
        description: "Your organization onboarding application has been received.",
        timestamp: submittedLabel,
        state: "completed",
      },
      {
        title: "2. Administrative Review",
        statusLabel: "In progress",
        description: "Our team is currently verifying your organization details and documentation.",
        timestamp: null,
        state: "current",
      },
      {
        title: "3. Decision",
        statusLabel: "Waiting",
        description: "Pending completion of administrative review.",
        timestamp: null,
        state: "waiting",
      },
    ];
  }

  if (status === "APPROVED") {
    return [
      {
        title: "1. Application Submitted",
        statusLabel: "Completed",
        description: "Your organization onboarding application has been received.",
        timestamp: submittedLabel,
        state: "completed",
      },
      {
        title: "2. Administrative Review",
        statusLabel: "Completed",
        description: "Administrative review and document verification are complete.",
        timestamp: null,
        state: "completed",
      },
      {
        title: "3. Decision",
        statusLabel: "Approved",
        description:
          "Your organization has been approved. Check your registered contact email for your administrator setup link.",
        timestamp: reviewedLabel,
        state: "approved",
      },
    ];
  }

  return [
    {
      title: "1. Application Submitted",
      statusLabel: "Completed",
      description: "Your organization onboarding application has been received.",
      timestamp: submittedLabel,
      state: "completed",
    },
    {
      title: "2. Administrative Review",
      statusLabel: "Completed",
      description: "Administrative review has been completed.",
      timestamp: null,
      state: "completed",
    },
    {
      title: "3. Decision",
      statusLabel: "Rejected",
      description: "This application was not approved.",
      timestamp: reviewedLabel,
      state: "rejected",
    },
  ];
}

const STEP_STYLE: Record<
  StepVisualState,
  { dotClass: string; badgeClass: string; icon: string }
> = {
  completed: {
    dotClass: "bg-emerald-600 text-white",
    badgeClass:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
    icon: "✓",
  },
  current: {
    dotClass: "bg-blue-600 text-white",
    badgeClass:
      "bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800",
    icon: "•",
  },
  waiting: {
    dotClass: "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
    badgeClass:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
    icon: "○",
  },
  approved: {
    dotClass: "bg-emerald-600 text-white",
    badgeClass:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
    icon: "✓",
  },
  rejected: {
    dotClass: "bg-rose-600 text-white",
    badgeClass:
      "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800",
    icon: "✕",
  },
};

export default function TrackApplicationPage() {
  const [state, formAction, pending] = useActionState(
    trackOrganizationApplication,
    initialState,
  );
  const [resubmitState, resubmitAction, resubmitPending] = useActionState(
    startRejectedApplicationResubmission,
    initialResubmitState,
  );
  const [referenceValue, setReferenceValue] = useState("");
  const [emailValue, setEmailValue] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState("");
  const [clientErrors, setClientErrors] = useState<{
    applicationNumber?: string;
    contactEmail?: string;
  }>({});

  function handleClientValidation(evt: FormEvent<HTMLFormElement>) {
    const ref = referenceValue.trim().toUpperCase();
    const email = emailValue.trim().toLowerCase();
    const nextErrors: { applicationNumber?: string; contactEmail?: string } = {};

    if (!ref) {
      nextErrors.applicationNumber = "Enter your application reference number.";
    } else if (!REFERENCE_PATTERN.test(ref)) {
      nextErrors.applicationNumber =
        "Reference number must match VF-ORG-YYYY-XXXXXXXX.";
    }

    if (!email) {
      nextErrors.contactEmail = "Enter your registered contact email.";
    } else if (!EMAIL_PATTERN.test(email)) {
      nextErrors.contactEmail = "Enter a valid contact email address.";
    }

    if (Object.keys(nextErrors).length > 0) {
      evt.preventDefault();
      setClientErrors(nextErrors);
      return;
    }

    setClientErrors({});
    setVerifiedEmail(email);
  }

  const refError =
    clientErrors.applicationNumber ?? state.fieldErrors?.applicationNumber;
  const emailError =
    clientErrors.contactEmail ?? state.fieldErrors?.contactEmail;

  const tracked = state.status === "found" ? state.application : null;
  const badge = tracked ? STATUS_BADGE[tracked.status] : null;
  const steps = tracked
    ? buildSteps(tracked.status, tracked.submittedAt, tracked.reviewedAt)
    : [];

  return (
    <div className="vi-public min-h-screen flex flex-col justify-between bg-[#F4F6F8] dark:bg-[#0b1120] text-[#142B45] dark:text-slate-100 transition-colors">
      <header className="sticky top-0 z-40 w-full select-none border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-[#0b1120]/95 shadow-xs backdrop-blur-md transition-colors">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="group flex shrink-0 select-none items-center gap-3 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245B85]"
          >
            <div className="relative flex items-center justify-center overflow-hidden rounded-md bg-white p-1 shadow-2xs">
              <Image
                src="/logo.jfif"
                alt="VI-Fleet Logo"
                width={46}
                height={30}
                className="h-8 w-auto object-contain transition-transform duration-200 group-hover:scale-105"
                priority
              />
            </div>

            <span className="select-none text-xl font-black tracking-tight text-[#142B45] dark:text-white">
              VI-Fleet
            </span>
          </Link>

          <div className="flex items-center gap-3 sm:gap-4">
            <Link
              href="/register"
              className="text-xs sm:text-sm font-semibold text-slate-600 hover:text-[#142B45] dark:text-slate-400 dark:hover:text-white transition-colors"
            >
              Register Organization
            </Link>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <Link
              href="/login"
              className="inline-flex select-none items-center justify-center rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white/80 dark:bg-[#1e293b] px-3.5 py-1.5 text-xs sm:text-sm font-bold text-[#142B45] dark:text-white shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="text-center sm:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E6A23C]/40 bg-[#142B45]/5 dark:bg-[#142B45]/60 px-3.5 py-1 text-xs font-bold tracking-widest text-[#E6A23C] shadow-2xs">
              <span>APPLICATION STATUS</span>
            </div>
            <h1 className="mt-4 text-3xl sm:text-4xl font-black tracking-tight text-[#142B45] dark:text-white">
              Track Your Application
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300">
              Enter your reference number and registered contact email to check the current review stage of your organization onboarding application.
            </p>
          </div>

          <form
            action={formAction}
            onSubmit={handleClientValidation}
            noValidate
            className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 sm:p-8 shadow-xl shadow-slate-200/50 dark:shadow-none space-y-5"
          >
            {state.status === "error" && state.error ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-xs sm:text-sm text-red-800 dark:text-red-300"
              >
                {state.error}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="applicationNumber"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Reference Number <span className="text-[#E6A23C]">*</span>
              </label>
              <input
                id="applicationNumber"
                name="applicationNumber"
                type="text"
                value={referenceValue}
                onChange={(e) => {
                  setReferenceValue(e.target.value);
                  if (clientErrors.applicationNumber) {
                    setClientErrors((prev) => ({
                      ...prev,
                      applicationNumber: undefined,
                    }));
                  }
                }}
                placeholder="VF-ORG-2026-ABCD2345"
                autoComplete="off"
                className={`${inputClass} font-mono uppercase`}
              />
              {refError ? (
                <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                  {refError}
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Format: VF-ORG-YYYY-XXXXXXXX (shown on your confirmation screen and email).
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="contactEmail"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Registered Contact Email <span className="text-[#E6A23C]">*</span>
              </label>
              <input
                id="contactEmail"
                name="contactEmail"
                type="email"
                value={emailValue}
                onChange={(e) => {
                  setEmailValue(e.target.value);
                  if (clientErrors.contactEmail) {
                    setClientErrors((prev) => ({
                      ...prev,
                      contactEmail: undefined,
                    }));
                  }
                }}
                placeholder="contact@organization.com"
                autoComplete="email"
                className={inputClass}
              />
              {emailError ? (
                <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                  {emailError}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={pending}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#E6A23C] hover:bg-[#d9942d] px-7 py-3 text-sm font-bold text-[#142B45] shadow-md transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait cursor-pointer"
              >
                {pending ? "Checking status..." : "Check Application Status"}
              </button>

              <Link
                href="/register"
                className="text-xs font-semibold text-[#245B85] hover:underline dark:text-blue-400 text-center"
              >
                Need to submit a new application? →
              </Link>
            </div>
          </form>

          {tracked && badge ? (
            <section
              aria-label="Tracked application details"
              className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 sm:p-8 shadow-xl shadow-slate-200/50 dark:shadow-none space-y-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-5">
                <div>
                  <p className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
                    {tracked.applicationNumber}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-[#142B45] dark:text-white">
                    {tracked.organizationName}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {badge.headline}
                  </p>
                </div>

                <span
                  className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${badge.badgeClass}`}
                >
                  {badge.label}
                </span>
              </div>

              <ol className="space-y-4">
                {steps.map((step) => {
                  const visual = STEP_STYLE[step.state];
                  return (
                    <li
                      key={step.title}
                      className="flex items-start gap-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 bg-[#F4F6F8]/70 dark:bg-[#1e293b]/50 p-4"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold mt-0.5 ${visual.dotClass}`}
                        aria-hidden="true"
                      >
                        {visual.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-[#142B45] dark:text-white">
                            {step.title}
                          </h3>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${visual.badgeClass}`}
                          >
                            {step.statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {step.description}
                        </p>
                        {step.timestamp ? (
                          <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {step.timestamp}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>

              {tracked.status === "REJECTED" && tracked.rejectionReason ? (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-rose-800 dark:text-rose-300">
                    Decision Reason
                  </h3>
                  <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-rose-950 dark:text-rose-100">
                    {tracked.rejectionReason}
                  </p>
                </div>
              ) : null}

              {tracked.status === "REJECTED" && tracked.resubmittedAs ? (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
                  <div
                    role="status"
                    className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 text-xs sm:text-sm text-blue-950 dark:text-blue-100"
                  >
                    This application has already been resubmitted as{" "}
                    <span className="font-mono font-bold">
                      {tracked.resubmittedAs.applicationNumber}
                    </span>{" "}
                    (Current status:{" "}
                    <span className="font-semibold">
                      {STATUS_BADGE[tracked.resubmittedAs.status].label}
                    </span>
                    ).
                  </div>
                </div>
              ) : tracked.status === "REJECTED" ? (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-4">
                    <div>
                      <p className="text-xs font-bold text-[#142B45] dark:text-white">
                        Ready to address the issues and apply again?
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        Submitting creates a brand-new pending application with a new reference number. You will be asked to upload a fresh official document.
                      </p>
                    </div>
                    <form action={resubmitAction} className="shrink-0">
                      <input
                        type="hidden"
                        name="applicationNumber"
                        value={tracked.applicationNumber}
                      />
                      <input
                        type="hidden"
                        name="contactEmail"
                        value={verifiedEmail || emailValue.trim().toLowerCase()}
                      />
                      <button
                        type="submit"
                        disabled={resubmitPending}
                        className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-[#E6A23C] hover:bg-[#d9942d] px-4 py-2.5 text-xs font-bold text-[#142B45] shadow-xs transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                      >
                        {resubmitPending
                          ? "Preparing form..."
                          : "Update & Resubmit Application"}
                      </button>
                    </form>
                  </div>
                  {resubmitState.error ? (
                    <p
                      role="alert"
                      className="mt-2 text-xs font-medium text-red-600 dark:text-red-400"
                    >
                      {resubmitState.error}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      </main>

      <footer className="w-full border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] py-6 px-4 sm:px-8 text-xs text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors">
        <p>© 2025 VI-Fleet. All rights reserved.</p>
        <div className="flex items-center gap-4">
          <Link href="/" className="hover:text-[#142B45] dark:hover:text-white transition-colors">
            Home
          </Link>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <Link href="/register" className="hover:text-[#142B45] dark:hover:text-white transition-colors">
            Register Organization
          </Link>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <Link href="/login" className="hover:text-[#142B45] dark:hover:text-white transition-colors">
            Sign In
          </Link>
        </div>
      </footer>
    </div>
  );
}
