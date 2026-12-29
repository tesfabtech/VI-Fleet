"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useActionState,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { COUNTRIES } from "@/lib/locations/countries";
import type { RejectedApplicationPrefillDTO } from "@/lib/organization-application/registration-service";
import {
  ETHIOPIAN_REGIONS,
  extractRegistrationInput,
  MAX_CITY_LENGTH,
  MAX_DEPARTMENT_COUNT,
  MAX_DESCRIPTION_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_ORGANIZATION_NAME_LENGTH,
  MAX_PHONE_E164_LENGTH,
  MAX_REGION_LENGTH,
  MAX_STREET_ADDRESS_LENGTH,
  MAX_WEBSITE_LENGTH,
  parseRegistrationInput,
  resolveApprovedCountry,
  resolveEthiopianRegion,
  validateDocumentMeta,
  type RawRegistrationInput,
  type RegistrationFieldErrors,
} from "@/lib/organization-application/validation";
import {
  clearApplicationResubmissionCookie,
  submitOrganizationApplication,
  type RegistrationState,
} from "./actions";

const initialState: RegistrationState = {
  success: false,
  message: "",
};

const inputClass =
  "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e293b] px-3.5 py-2.5 text-sm text-[#142B45] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#245B85] dark:focus:border-[#60a5fa] focus:outline-none focus:ring-2 focus:ring-[#245B85]/20 dark:focus:ring-blue-500/20 transition-all shadow-2xs disabled:opacity-60 disabled:cursor-not-allowed";

const inputErrorClass =
  "border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-950/40";

const labelClass =
  "block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildInitialValues(
  prefill: RejectedApplicationPrefillDTO | null,
): RawRegistrationInput {
  const matchedCountry = prefill?.country
    ? resolveApprovedCountry(prefill.country)?.name ?? ""
    : "Ethiopia";
  const isEt = matchedCountry === "Ethiopia";
  const rawRegion = prefill?.region ?? "";
  const matchedRegion = isEt
    ? resolveEthiopianRegion(rawRegion) ?? ""
    : rawRegion;

  return {
    organizationName: prefill?.organizationName ?? "",
    organizationType: prefill?.organizationType ?? "",
    website: prefill?.website ?? "",
    description: prefill?.description ?? "",
    contactEmail: prefill?.contactEmail ?? "",
    phone: prefill?.phone ?? "",
    country: matchedCountry,
    region: matchedRegion,
    city: prefill?.city ?? "",
    streetAddress: prefill?.streetAddress ?? "",
    estimatedFleetSize: prefill?.estimatedFleetSize ?? "",
    departmentCount:
      prefill?.departmentCount !== null &&
      prefill?.departmentCount !== undefined
        ? String(prefill.departmentCount)
        : "",
  };
}

export default function RegisterForm({
  prefill,
}: {
  prefill: RejectedApplicationPrefillDTO | null;
}) {
  const [state, formAction, pending] = useActionState(
    submitOrganizationApplication,
    initialState,
  );

  const [values, setValues] = useState<RawRegistrationInput>(() =>
    buildInitialValues(prefill),
  );
  const [clientErrors, setClientErrors] = useState<RegistrationFieldErrors>({});
  const [dismissedServerErrors, setDismissedServerErrors] = useState<{
    forState: RegistrationState;
    fields: Set<string>;
  }>({ forState: initialState, fields: new Set() });
  const [clientGlobalError, setClientGlobalError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedReference, setCopiedReference] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeServerErrors: RegistrationFieldErrors = {};
  if (state.errors) {
    for (const [key, msg] of Object.entries(state.errors)) {
      const isDismissed =
        dismissedServerErrors.forState === state &&
        dismissedServerErrors.fields.has(key);
      if (!isDismissed && msg) {
        activeServerErrors[key as keyof RegistrationFieldErrors] = msg;
      }
    }
  }

  const mergedErrors: RegistrationFieldErrors = {
    ...activeServerErrors,
    ...clientErrors,
  };

  const displayGlobalError =
    clientGlobalError || (state.message && !state.success ? state.message : null);

  const dismissServerFields = (fieldsToClear: string[]) => {
    setDismissedServerErrors((prev) => {
      const nextFields =
        prev.forState === state ? new Set(prev.fields) : new Set<string>();
      for (const f of fieldsToClear) nextFields.add(f);
      return { forState: state, fields: nextFields };
    });
  };

  const updateField = <K extends keyof RawRegistrationInput>(
    field: K,
    nextValue: string,
  ) => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    dismissServerFields([field]);
    if (clientErrors[field]) {
      setClientErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
    if (clientGlobalError) {
      setClientGlobalError(null);
    }
  };

  const handleCountryChange = (nextCountry: string) => {
    setValues((prev) => ({
      ...prev,
      country: nextCountry,
      region:
        nextCountry === "Ethiopia"
          ? resolveEthiopianRegion(prev.region) ?? ""
          : prev.region,
    }));
    dismissServerFields(["country", "region", "phone"]);
    setClientErrors((prev) => {
      const copy = { ...prev };
      delete copy.country;
      delete copy.region;
      delete copy.phone;
      return copy;
    });
    if (clientGlobalError) {
      setClientGlobalError(null);
    }
  };

  const handleCopyReference = async (applicationNumber: string) => {
    try {
      await navigator.clipboard.writeText(applicationNumber);
      setCopiedReference(true);
      setTimeout(() => setCopiedReference(false), 2500);
    } catch {
      setCopiedReference(false);
    }
  };

  const handleFile = (file: File | null) => {
    setFileError(null);
    dismissServerFields(["officialDocument"]);
    setClientErrors((prev) => {
      const copy = { ...prev };
      delete copy.officialDocument;
      return copy;
    });

    if (!file) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const metaError = validateDocumentMeta(file);
    if (metaError) {
      setFileError(metaError);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setSelectedFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    handleFile(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!pending) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (pending) return;

    const file = e.dataTransfer.files?.[0] || null;
    if (file) {
      if (fileInputRef.current) {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        fileInputRef.current.files = dataTransfer.files;
      }
      handleFile(file);
    }
  };

  const removeFile = () => {
    setSelectedFile(null);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    const extracted = extractRegistrationInput(formData);
    const parsed = parseRegistrationInput(extracted);
    const docEntry = formData.get("officialDocument");
    const docFile =
      docEntry instanceof File && docEntry.size > 0
        ? docEntry
        : selectedFile;
    const docMetaError = validateDocumentMeta(docFile);

    if (!parsed.success || docMetaError) {
      e.preventDefault();
      const nextErrors: RegistrationFieldErrors = parsed.success
        ? {}
        : { ...parsed.errors };
      if (docMetaError) {
        nextErrors.officialDocument = docMetaError;
        setFileError(docMetaError);
      }
      setClientErrors(nextErrors);
      setClientGlobalError(
        "Please correct the highlighted fields before submitting.",
      );
      return;
    }

    setClientErrors({});
    setClientGlobalError(null);
  };

  const isEthiopia = values.country === "Ethiopia";

  if (state.success && state.applicationNumber) {
    const confirmedApplicationNumber = state.applicationNumber;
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

            <Link
              href="/"
              className="text-xs sm:text-sm font-semibold text-slate-600 hover:text-[#142B45] dark:text-slate-400 dark:hover:text-white transition-colors"
            >
              ← Back to home
            </Link>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12 sm:py-20">
          <section className="w-full max-w-2xl rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-8 sm:p-12 shadow-xl shadow-slate-200/50 dark:shadow-none text-center transition-colors">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E6A23C]/15 border border-[#E6A23C]/30 text-3xl font-black text-[#E6A23C]">
              ✓
            </div>

            <h1 className="mt-6 text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-[#142B45] dark:text-white">
              Application submitted
            </h1>

            <p className="mt-4 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
              {state.message}
            </p>

            <div className="mt-6 rounded-2xl border-2 border-[#245B85]/25 bg-[#F4F6F8] dark:border-blue-500/30 dark:bg-[#1e293b]/80 p-5 sm:p-6">
              <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                Application Reference Number
              </p>
              <div className="mt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <span
                  data-testid="confirmed-application-number"
                  className="select-all rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f172a] px-4 py-2 font-mono text-lg sm:text-xl font-black tracking-wider text-[#142B45] dark:text-white"
                >
                  {confirmedApplicationNumber}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyReference(confirmedApplicationNumber)}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-bold text-[#142B45] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  {copiedReference ? "Copied!" : "Copy reference number"}
                </button>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Please keep this reference number safe. You will need both this code and your registered contact email to check your application status.
              </p>
            </div>

            <div className="mt-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F4F6F8] dark:bg-[#1e293b]/60 p-6 text-left">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#142B45] dark:text-white mb-3">
                What Happens Next?
              </h2>
              <ul className="space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#142B45] dark:bg-[#245B85] text-[10px] font-bold text-white mt-0.5">
                    1
                  </span>
                  <span>
                    Our administration team will review your organization profile
                    and verify the uploaded official document.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#142B45] dark:bg-[#245B85] text-[10px] font-bold text-white mt-0.5">
                    2
                  </span>
                  <span>
                    Upon review approval, an administrator onboarding invitation
                    will be delivered to your contact email.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#142B45] dark:bg-[#245B85] text-[10px] font-bold text-white mt-0.5">
                    3
                  </span>
                  <span>
                    The designated administrator can configure their password
                    and immediately begin managing the organization fleet.
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                href="/track-application"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#E6A23C] hover:bg-[#d9942d] px-7 py-3.5 text-sm font-bold text-[#142B45] shadow-md transition-all active:scale-[0.98]"
              >
                <span>Track Application Status</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#142B45] hover:bg-[#245B85] dark:bg-[#245B85] dark:hover:bg-[#1d4ed8] px-7 py-3.5 text-sm font-bold text-white shadow-md transition-all active:scale-[0.98]"
              >
                <span>Return to home</span>
              </Link>
            </div>
          </section>
        </main>

        <footer className="w-full border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] py-4 px-6 sm:px-12 text-xs text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors">
          <p>© 2025 VI-Fleet. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <Link href="/" className="hover:text-[#142B45] dark:hover:text-white transition-colors">
              Home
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
              href="/"
              className="text-xs sm:text-sm font-semibold text-slate-600 hover:text-[#142B45] dark:text-slate-400 dark:hover:text-white transition-colors"
            >
              ← Back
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
        <div className="mx-auto max-w-3xl">
          <div className="mb-8 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#E6A23C]/40 bg-[#142B45]/5 dark:bg-[#142B45]/60 px-3.5 py-1 text-xs font-bold tracking-widest text-[#E6A23C] backdrop-blur-xs shadow-2xs">
                <span>ORGANIZATION ONBOARDING</span>
              </div>

              <Link
                href="/track-application"
                className="inline-flex select-none items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white/80 dark:bg-[#1e293b] px-3.5 py-1.5 text-xs sm:text-sm font-bold text-[#142B45] dark:text-white shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <span>Track Application</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>

            <h1 className="mt-4 text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-[#142B45] dark:text-white leading-tight">
              Register Your Organization
            </h1>

            <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-2xl">
              Provide your organization details and upload official registration documentation.
              Our team reviews and approves each application before provisioning administrative access.
            </p>
          </div>

          {prefill ? (
            <div
              role="status"
              className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 p-5 text-xs sm:text-sm text-amber-950 dark:text-amber-100 shadow-xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="space-y-1.5">
                  <p className="font-bold">
                    You are resubmitting after rejection ({prefill.previousApplicationNumber}).
                    {prefill.rejectionReason
                      ? ` Reason to address: ${prefill.rejectionReason}`
                      : ""}
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-200">
                    Your organization profile has been pre-filled below. Please upload a fresh official document before submitting — a new application with a new reference number will be created.
                  </p>
                </div>

                <form action={clearApplicationResubmissionCookie} className="shrink-0">
                  <button
                    type="submit"
                    className="rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Start blank application
                  </button>
                </form>
              </div>
            </div>
          ) : null}

          <form
            action={formAction}
            onSubmit={handleSubmit}
            noValidate
            className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 sm:p-10 shadow-xl shadow-slate-200/50 dark:shadow-none space-y-8 transition-colors"
          >
            {displayGlobalError && (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-800 dark:text-red-300 flex items-start gap-3 shadow-2xs"
              >
                <svg
                  className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
                <div>
                  <p className="font-bold text-red-900 dark:text-red-200">
                    {displayGlobalError}
                  </p>
                  {Object.keys(mergedErrors).length > 0 && (
                    <p className="mt-1 text-red-700 dark:text-red-400">
                      Please check the highlighted fields below.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* SECTION 1: Organization Information */}
            <div className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#142B45] dark:bg-[#245B85] text-[11px] font-black text-white">
                  01
                </span>
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-[#142B45] dark:text-white">
                    Organization Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Entity name, legal classification, and profile overview.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="organizationName" className={labelClass}>
                    Organization Name <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  <input
                    id="organizationName"
                    name="organizationName"
                    type="text"
                    required
                    maxLength={MAX_ORGANIZATION_NAME_LENGTH}
                    value={values.organizationName}
                    onChange={(e) => updateField("organizationName", e.target.value)}
                    placeholder="e.g., Acme Logistics Ltd."
                    className={`${inputClass} ${
                      mergedErrors.organizationName ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.organizationName)}
                  />
                  {mergedErrors.organizationName && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.organizationName}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="organizationType" className={labelClass}>
                    Organization Type <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  <select
                    id="organizationType"
                    name="organizationType"
                    required
                    value={values.organizationType}
                    onChange={(e) => updateField("organizationType", e.target.value)}
                    className={`${inputClass} ${
                      mergedErrors.organizationType ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.organizationType)}
                  >
                    <option value="" disabled className="bg-white dark:bg-[#1e293b] text-slate-500">
                      Select an organization type
                    </option>
                    <option value="PRIVATE_COMPANY" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      Private Company
                    </option>
                    <option value="GOVERNMENT" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      Government
                    </option>
                    <option value="NGO" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      NGO
                    </option>
                    <option value="OTHER" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      Other
                    </option>
                  </select>
                  {mergedErrors.organizationType && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.organizationType}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="website" className={labelClass}>
                    Website <span className="text-slate-400 dark:text-slate-500 font-normal normal-case text-xs">(optional)</span>
                  </label>
                  <input
                    id="website"
                    name="website"
                    type="url"
                    maxLength={MAX_WEBSITE_LENGTH}
                    value={values.website}
                    onChange={(e) => updateField("website", e.target.value)}
                    placeholder="https://example.com"
                    className={`${inputClass} ${
                      mergedErrors.website ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.website)}
                  />
                  {mergedErrors.website && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.website}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="description" className={labelClass}>
                    About Your Organization <span className="text-slate-400 dark:text-slate-500 font-normal normal-case text-xs">(optional)</span>
                  </label>
                  <textarea
                    id="description"
                    name="description"
                    rows={3}
                    maxLength={MAX_DESCRIPTION_LENGTH}
                    value={values.description}
                    onChange={(e) => updateField("description", e.target.value)}
                    placeholder="Briefly describe your organization's mission and transport operations."
                    className={`${inputClass} ${
                      mergedErrors.description ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.description)}
                  />
                  {mergedErrors.description && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.description}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* SECTION 2: Contact Information */}
            <div className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#142B45] dark:bg-[#245B85] text-[11px] font-black text-white">
                  02
                </span>
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-[#142B45] dark:text-white">
                    Contact Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Direct communication and administrator invitation delivery channel.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="contactEmail" className={labelClass}>
                    Contact Email <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  <input
                    id="contactEmail"
                    name="contactEmail"
                    type="email"
                    required
                    readOnly={Boolean(prefill)}
                    maxLength={MAX_EMAIL_LENGTH}
                    value={values.contactEmail}
                    onChange={(e) => {
                      if (!prefill) {
                        updateField("contactEmail", e.target.value);
                      }
                    }}
                    placeholder="contact@organization.com"
                    className={`${inputClass} ${
                      prefill
                        ? "bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 cursor-not-allowed"
                        : ""
                    } ${
                      mergedErrors.contactEmail ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.contactEmail)}
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {prefill
                      ? 'Contact email cannot be changed during resubmission. To apply with a different email, click "Start blank application".'
                      : "This is the organization's contact/invitation delivery email (it may match your future administrator login email)."}
                  </p>
                  {mergedErrors.contactEmail && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.contactEmail}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="phone" className={labelClass}>
                    Phone Number <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    required
                    maxLength={MAX_PHONE_E164_LENGTH}
                    value={values.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    placeholder={isEthiopia ? "+251 912 345 678 or 0912345678" : "+1 415 555 2671"}
                    className={`${inputClass} ${
                      mergedErrors.phone ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.phone)}
                  />
                  {mergedErrors.phone && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.phone}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* SECTION 3: Location */}
            <div className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#142B45] dark:bg-[#245B85] text-[11px] font-black text-white">
                  03
                </span>
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-[#142B45] dark:text-white">
                    Location
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Primary operational headquarters or base address.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-3">
                <div>
                  <label htmlFor="country" className={labelClass}>
                    Country <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  <select
                    id="country"
                    name="country"
                    required
                    value={values.country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    className={`${inputClass} ${
                      mergedErrors.country ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.country)}
                  >
                    <option value="" disabled className="bg-white dark:bg-[#1e293b] text-slate-500">
                      Select a country
                    </option>
                    {COUNTRIES.map((c) => (
                      <option
                        key={c.code}
                        value={c.name}
                        className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100"
                      >
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {mergedErrors.country && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.country}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="region" className={labelClass}>
                    Region / State <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  {isEthiopia ? (
                    <select
                      id="region"
                      name="region"
                      required
                      value={values.region}
                      onChange={(e) => updateField("region", e.target.value)}
                      className={`${inputClass} ${
                        mergedErrors.region ? inputErrorClass : ""
                      }`}
                      disabled={pending}
                      aria-invalid={Boolean(mergedErrors.region)}
                    >
                      <option value="" disabled className="bg-white dark:bg-[#1e293b] text-slate-500">
                        Select Ethiopian region or city
                      </option>
                      {ETHIOPIAN_REGIONS.map((regionOption) => (
                        <option
                          key={regionOption}
                          value={regionOption}
                          className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100"
                        >
                          {regionOption}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="region"
                      name="region"
                      type="text"
                      required
                      maxLength={MAX_REGION_LENGTH}
                      value={values.region}
                      onChange={(e) => updateField("region", e.target.value)}
                      placeholder="e.g., California"
                      className={`${inputClass} ${
                        mergedErrors.region ? inputErrorClass : ""
                      }`}
                      disabled={pending}
                      aria-invalid={Boolean(mergedErrors.region)}
                    />
                  )}
                  {mergedErrors.region && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.region}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="city" className={labelClass}>
                    City <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  <input
                    id="city"
                    name="city"
                    type="text"
                    required
                    maxLength={MAX_CITY_LENGTH}
                    value={values.city}
                    onChange={(e) => updateField("city", e.target.value)}
                    placeholder="e.g., Addis Ababa"
                    className={`${inputClass} ${
                      mergedErrors.city ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.city)}
                  />
                  {mergedErrors.city && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.city}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="streetAddress" className={labelClass}>
                    Street Address <span className="text-slate-400 dark:text-slate-500 font-normal normal-case text-xs">(optional)</span>
                  </label>
                  <input
                    id="streetAddress"
                    name="streetAddress"
                    type="text"
                    maxLength={MAX_STREET_ADDRESS_LENGTH}
                    value={values.streetAddress}
                    onChange={(e) => updateField("streetAddress", e.target.value)}
                    placeholder="e.g., 100 Main St, Suite 400"
                    className={`${inputClass} ${
                      mergedErrors.streetAddress ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.streetAddress)}
                  />
                  {mergedErrors.streetAddress && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.streetAddress}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* SECTION 4: Fleet Information */}
            <div className="space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#142B45] dark:bg-[#245B85] text-[11px] font-black text-white">
                  04
                </span>
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-[#142B45] dark:text-white">
                    Fleet Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Estimated vehicle fleet count and administrative structure.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="estimatedFleetSize" className={labelClass}>
                    Estimated Fleet Size <span className="text-[#E6A23C] font-black">*</span>
                  </label>
                  <select
                    id="estimatedFleetSize"
                    name="estimatedFleetSize"
                    required
                    value={values.estimatedFleetSize}
                    onChange={(e) => updateField("estimatedFleetSize", e.target.value)}
                    className={`${inputClass} ${
                      mergedErrors.estimatedFleetSize ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.estimatedFleetSize)}
                  >
                    <option value="" disabled className="bg-white dark:bg-[#1e293b] text-slate-500">
                      Select estimated fleet size
                    </option>
                    <option value="1-10" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      1-10 vehicles
                    </option>
                    <option value="11-50" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      11-50 vehicles
                    </option>
                    <option value="51-100" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      51-100 vehicles
                    </option>
                    <option value="101-500" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      101-500 vehicles
                    </option>
                    <option value="500+" className="bg-white dark:bg-[#1e293b] text-[#142B45] dark:text-slate-100">
                      500+ vehicles
                    </option>
                  </select>
                  {mergedErrors.estimatedFleetSize && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.estimatedFleetSize}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="departmentCount" className={labelClass}>
                    Number of Departments <span className="text-slate-400 dark:text-slate-500 font-normal normal-case text-xs">(optional)</span>
                  </label>
                  <input
                    id="departmentCount"
                    name="departmentCount"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={values.departmentCount}
                    onChange={(e) => updateField("departmentCount", e.target.value)}
                    placeholder={`e.g., 5 (0–${MAX_DEPARTMENT_COUNT.toLocaleString()})`}
                    className={`${inputClass} ${
                      mergedErrors.departmentCount ? inputErrorClass : ""
                    }`}
                    disabled={pending}
                    aria-invalid={Boolean(mergedErrors.departmentCount)}
                  />
                  {mergedErrors.departmentCount && (
                    <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {mergedErrors.departmentCount}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* SECTION 5: Official Organization Document */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#142B45] dark:bg-[#245B85] text-[11px] font-black text-white">
                    05
                  </span>
                  <div>
                    <h2 className="text-sm font-black uppercase tracking-wider text-[#142B45] dark:text-white">
                      Official Organization Document <span className="text-[#E6A23C] font-black">*</span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {prefill
                        ? "Upload a fresh business license or authorization certificate for this new submission."
                        : "Business license, incorporation certificate, or official government authorization."}
                    </p>
                  </div>
                </div>

                <span className="hidden sm:inline-flex rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Max 10 MB
                </span>
              </div>

              <input
                ref={fileInputRef}
                id="officialDocument"
                name="officialDocument"
                type="file"
                required
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={handleFileChange}
                disabled={pending}
                className="sr-only"
                aria-invalid={Boolean(mergedErrors.officialDocument || fileError)}
              />

              {!selectedFile ? (
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => !pending && fileInputRef.current?.click()}
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-all cursor-pointer ${
                    isDragging
                      ? "border-[#E6A23C] bg-amber-50/40 dark:bg-amber-950/20"
                      : mergedErrors.officialDocument || fileError
                      ? "border-red-300 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 hover:border-red-400"
                      : "border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#1e293b]/40 hover:border-[#245B85] dark:hover:border-[#60a5fa] hover:bg-slate-50 dark:hover:bg-[#1e293b]"
                  } ${pending ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#142B45]/5 dark:bg-white/10 text-[#245B85] dark:text-[#E6A23C] mb-3">
                    <svg
                      className="h-6 w-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                      />
                    </svg>
                  </div>

                  <p className="text-sm font-bold text-[#142B45] dark:text-white">
                    Click to browse or drag and drop your document
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    PDF, JPG, JPEG, or PNG (up to 10 MB)
                  </p>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-[#1e293b] p-4 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#142B45] dark:bg-[#245B85] text-white font-black text-xs uppercase shadow-sm">
                      {selectedFile.name.split(".").pop() || "DOC"}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#142B45] dark:text-white max-w-[200px] sm:max-w-xs md:max-w-md">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatBytes(selectedFile.size)} • Ready for upload
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={pending}
                      className="cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f172a] px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={removeFile}
                      disabled={pending}
                      className="cursor-pointer rounded-lg border border-red-200 dark:border-red-900/50 bg-white dark:bg-[#0f172a] px-3 py-1.5 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}

              {(fileError || mergedErrors.officialDocument) && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {fileError || mergedErrors.officialDocument}
                </p>
              )}
            </div>

            {/* Disclaimer & Submission Notice */}
            <div className="border-t border-slate-100 dark:border-slate-800/80 pt-6 space-y-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F4F6F8] dark:bg-[#1e293b]/60 p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <p>
                  <strong className="font-bold text-[#142B45] dark:text-white">
                    Approval Process:
                  </strong>{" "}
                  Submitting this application initiates administrator verification.
                  Once verified, account setup instructions and an administrator invitation link
                  will be delivered to your contact email.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <button
                  type="submit"
                  disabled={pending}
                  className="w-full sm:w-auto inline-flex select-none items-center justify-center gap-2 rounded-xl bg-[#E6A23C] hover:bg-[#d9942d] px-8 py-3.5 text-sm sm:text-base font-bold text-[#142B45] shadow-lg shadow-[#E6A23C]/20 transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E6A23C]"
                >
                  {pending ? (
                    <>
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#142B45] border-t-transparent" />
                      <span>Submitting application...</span>
                    </>
                  ) : (
                    <>
                      <span>{prefill ? "Submit New Application" : "Submit Application"}</span>
                      <span aria-hidden="true">→</span>
                    </>
                  )}
                </button>

                <p className="text-xs text-slate-500 dark:text-slate-400 text-center sm:text-right">
                  Fields marked with <span className="text-[#E6A23C] font-black">*</span> are required.
                </p>
              </div>
            </div>
          </form>

          <div className="mt-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
            <p>
              Already submitted an application?{" "}
              <Link
                href="/track-application"
                className="font-bold text-[#245B85] hover:text-[#142B45] dark:text-[#60a5fa] dark:hover:text-white transition-colors"
              >
                Track application status
              </Link>
            </p>
            <p>
              Already have an active account?{" "}
              <Link
                href="/login"
                className="font-bold text-[#245B85] hover:text-[#142B45] dark:text-[#60a5fa] dark:hover:text-white transition-colors"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </main>

      <footer className="w-full border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1120] py-6 px-4 sm:px-8 text-xs text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors">
        <p>© 2025 VI-Fleet. All rights reserved.</p>
        <div className="flex items-center gap-4">
          <Link href="/" className="hover:text-[#142B45] dark:hover:text-white transition-colors">
            Home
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
