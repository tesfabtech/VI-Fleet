"use client";

import { useState, useTransition } from "react";
import { submitCorrectiveRequestAction } from "./actions";

type AssignedVehicle = {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  vehicleType: string | null;
  status: string;
  currentOdometer: string | null;
};

// Corrective maintenance categories that make sense for a driver to select.
// These map to `issueCategory` on the MaintenanceRequest — not a separate enum.
const MAINTENANCE_CATEGORIES = [
  { value: "Engine",             label: "Engine" },
  { value: "Brake System",      label: "Brake System" },
  { value: "Tyres",             label: "Tyres" },
  { value: "Electrical System", label: "Electrical System" },
  { value: "Transmission",      label: "Transmission" },
  { value: "Suspension",        label: "Suspension" },
  { value: "Cooling System",    label: "Cooling System" },
  { value: "Body & Exterior",   label: "Body & Exterior" },
  { value: "Other",             label: "Other" },
] as const;

type CategoryValue = (typeof MAINTENANCE_CATEGORIES)[number]["value"];

type FormStep = "hidden" | "selecting" | "form";

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-medium text-slate-900">{value}</p>
    </div>
  );
}

export default function CorrectiveRequestPanel({
  assignedVehicles,
}: {
  assignedVehicles: AssignedVehicle[];
}) {
  const [step, setStep] = useState<FormStep>("hidden");
  const [category, setCategory] = useState<CategoryValue | "">("");
  const [vehicleId, setVehicleId] = useState("");
  const [isPending, startTransition] = useTransition();

  const selectedVehicle = assignedVehicles.find((v) => v.id === vehicleId) ?? null;
  const bothSelected = category !== "" && vehicleId !== "";

  function reset() {
    setStep("hidden");
    setCategory("");
    setVehicleId("");
  }

  // When either selection changes, drop back to selecting step
  function handleCategoryChange(val: string) {
    setCategory(val as CategoryValue | "");
  }

  function handleVehicleChange(val: string) {
    setVehicleId(val);
  }

  return (
    <div className="space-y-5">
      {/* ── Initial view: heading + description + button ──────────────────── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#142B45]">
            Corrective Maintenance
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Report a vehicle problem for Transport Manager review and
            authorization. Select a vehicle and describe the issue to submit a
            request.
          </p>
        </div>

        {step === "hidden" && (
          <button
            type="button"
            onClick={() => setStep("selecting")}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#142B45] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1a3658] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B45]"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Corrective Request
          </button>
        )}
      </div>

      {/* ── No vehicles: informational state ─────────────────────────────── */}
      {assignedVehicles.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <p className="font-semibold">No assigned vehicles</p>
          <p className="mt-0.5">
            Contact your Transport Manager to have a vehicle assigned before
            reporting a corrective issue.
          </p>
        </div>
      )}

      {/* ── Selection + form panel ────────────────────────────────────────── */}
      {step !== "hidden" && assignedVehicles.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
          {/* Panel header */}
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-800">
              New Corrective Request
            </h3>
            <button
              type="button"
              onClick={reset}
              aria-label="Cancel and close form"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="p-5 space-y-5">
            {/* Step 1: Two dropdowns ──────────────────────────────────────── */}
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Maintenance type / category */}
              <div>
                <label
                  htmlFor="select-category"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Maintenance Type
                  <span className="ml-0.5 text-red-500">*</span>
                </label>
                <select
                  id="select-category"
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
                >
                  <option value="">Select category…</option>
                  {MAINTENANCE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {!category && step === "form" && (
                  <p className="mt-1 text-[11px] text-red-500">
                    Please select a maintenance type.
                  </p>
                )}
              </div>

              {/* Vehicle */}
              <div>
                <label
                  htmlFor="select-vehicle"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Assigned Vehicle
                  <span className="ml-0.5 text-red-500">*</span>
                </label>
                <select
                  id="select-vehicle"
                  value={vehicleId}
                  onChange={(e) => handleVehicleChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
                >
                  <option value="">Select vehicle…</option>
                  {assignedVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registrationNumber}
                      {v.make || v.model
                        ? ` — ${[v.make, v.model].filter(Boolean).join(" ")}`
                        : ""}
                    </option>
                  ))}
                </select>
                {!vehicleId && step === "form" && (
                  <p className="mt-1 text-[11px] text-red-500">
                    Please select a vehicle.
                  </p>
                )}
              </div>
            </div>

            {/* Prompt to complete selections */}
            {!bothSelected && (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                <svg
                  className="h-4 w-4 shrink-0 text-slate-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 8v4M12 16h.01" />
                </svg>
                Select both a maintenance type and a vehicle to continue.
              </div>
            )}

            {/* Step 2: Auto-populated vehicle info + full form ──────────── */}
            {bothSelected && selectedVehicle && (
              <form
                action={submitCorrectiveRequestAction}
                className="space-y-5"
              >
                {/* Hidden fields carrying the validated selections */}
                <input type="hidden" name="vehicleId" value={selectedVehicle.id} />
                <input type="hidden" name="issueCategory" value={category} />

                {/* Vehicle info panel (read-only) */}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Selected Vehicle
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <ReadOnlyField
                      label="Registration"
                      value={selectedVehicle.registrationNumber}
                    />
                    <ReadOnlyField
                      label="Make / Model"
                      value={
                        [selectedVehicle.make, selectedVehicle.model]
                          .filter(Boolean)
                          .join(" ") || "—"
                      }
                    />
                    <ReadOnlyField
                      label="Type"
                      value={selectedVehicle.vehicleType || "—"}
                    />
                    <ReadOnlyField
                      label="Odometer"
                      value={
                        selectedVehicle.currentOdometer
                          ? `${selectedVehicle.currentOdometer} km`
                          : "—"
                      }
                    />
                  </div>
                </div>

                {/* Maintenance type display (read-only) */}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Maintenance Category
                  </p>
                  <div className="inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-sm font-semibold text-orange-700">
                    {category}
                  </div>
                </div>

                {/* Driver-entered fields */}
                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Priority / urgency */}
                  <div>
                    <label
                      htmlFor="field-urgency"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Priority
                    </label>
                    <select
                      id="field-urgency"
                      name="urgency"
                      defaultValue="MEDIUM"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
                    >
                      <option value="LOW">Low — not urgent</option>
                      <option value="MEDIUM">Medium — needs attention</option>
                      <option value="HIGH">High — affecting safety</option>
                      <option value="URGENT">Urgent — vehicle unsafe</option>
                    </select>
                  </div>

                  {/* Issue identified date */}
                  <div>
                    <label
                      htmlFor="field-identified-date"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Date Issue Identified
                    </label>
                    <input
                      id="field-identified-date"
                      name="preferredServiceDate"
                      type="date"
                      defaultValue={new Date().toISOString().slice(0, 10)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
                    />
                  </div>

                  {/* Problem title */}
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="field-title"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Problem Summary
                      <span className="ml-0.5 text-red-500">*</span>
                    </label>
                    <input
                      id="field-title"
                      name="title"
                      required
                      minLength={3}
                      maxLength={200}
                      placeholder={
                        category === "Engine"
                          ? "e.g. Engine making knocking noise at startup"
                          : category === "Brake System"
                            ? "e.g. Brake pedal feels soft and spongy"
                            : category === "Tyres"
                              ? "e.g. Front left tyre losing pressure rapidly"
                              : "Brief description of the problem…"
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
                    />
                  </div>

                  {/* Current odometer */}
                  <div>
                    <label
                      htmlFor="field-odometer"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Current Odometer (km)
                    </label>
                    <input
                      id="field-odometer"
                      name="odometer"
                      type="text"
                      inputMode="decimal"
                      defaultValue={selectedVehicle.currentOdometer ?? ""}
                      placeholder="Current reading"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
                    />
                  </div>

                  {/* Detailed description */}
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="field-description"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Detailed Description
                    </label>
                    <textarea
                      id="field-description"
                      name="description"
                      rows={3}
                      placeholder="When did you first notice this? How often does it happen? Any other relevant details…"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#245B85] focus:outline-none focus:ring-1 focus:ring-[#245B85]"
                    />
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={reset}
                    className="rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#142B45] px-6 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1a3658] disabled:opacity-60"
                  >
                    {isPending ? (
                      <>
                        <svg
                          className="h-4 w-4 animate-spin"
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                          />
                        </svg>
                        Submitting…
                      </>
                    ) : (
                      "Submit Request"
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
