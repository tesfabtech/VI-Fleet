"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import type {
  GPSDeviceStatus,
  GPSSourceRecoveryPolicy,
  GPSSourceType,
  VehicleAvailability,
  VehicleStatus,
} from "@prisma/client";
import type { VehicleActionState } from "@/app/transport/vehicles/actions";
import VehicleSubmitButton from "@/components/vehicles/vehicle-submit-button";
import { formatRelativeAge } from "@/lib/gps/live-map-helpers";
import type { VehicleGpsFormMode } from "@/lib/vehicles/gps-assignment";

export type VehicleFormGpsDeviceOption = {
  id: string;
  deviceIdentifier: string;
  deviceModel: string | null;
  sourceType: GPSSourceType;
  status: GPSDeviceStatus;
  effectiveConnectionStatus: string;
  isPrimary: boolean;
  vehicleId: string | null;
  vehicleRegistrationNumber: string | null;
  lastSeenAt: string | null;
};

export type VehicleFormValues = {
  id?: string;
  registrationNumber?: string | null;
  vin?: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  color?: string | null;
  vehicleType?: string | null;
  status?: VehicleStatus;
  availability?: VehicleAvailability;
  fuelType?: string | null;
  seatingCapacity?: number | null;
  currentOdometer?: string | null;
  serviceMileage?: string | null;
  notes?: string | null;
};

type FormFields = {
  registrationNumber: string;
  vin: string;
  make: string;
  model: string;
  year: string;
  color: string;
  vehicleType: string;
  status: VehicleStatus;
  availability: VehicleAvailability;
  fuelType: string;
  seatingCapacity: string;
  currentOdometer: string;
  serviceMileage: string;
  notes: string;
};

type VehicleAction = (
  state: VehicleActionState,
  formData: FormData,
) => Promise<VehicleActionState>;

const initialState: VehicleActionState = { errors: {} };

// Master design system classes
const inputClass =
  "block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all";

const labelClass =
  "block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2";

export default function VehicleForm({
  action,
  values = {},
  cancelHref,
  submitLabel,
  canManageGps = false,
  gpsPermissionNote,
  assignedDevices = [],
  organizationDevices = [],
  returnFrom,
}: {
  action: VehicleAction;
  values?: VehicleFormValues;
  cancelHref: string;
  submitLabel: string;
  canManageGps?: boolean;
  gpsPermissionNote?: string;
  assignedDevices?: VehicleFormGpsDeviceOption[];
  organizationDevices?: VehicleFormGpsDeviceOption[];
  returnFrom?: string;
}) {
  const isEdit = Boolean(values.id);
  const router = useRouter();

  const [fields, setFields] = useState<FormFields>(() => ({
    registrationNumber: values.registrationNumber ?? "",
    vin: values.vin ?? "",
    make: values.make ?? "",
    model: values.model ?? "",
    year: values.year?.toString() ?? "",
    color: values.color ?? "",
    vehicleType: values.vehicleType ?? "",
    status: values.status ?? "ACTIVE",
    availability: values.availability ?? "AVAILABLE",
    fuelType: values.fuelType ?? "",
    seatingCapacity: values.seatingCapacity?.toString() ?? "",
    currentOdometer: values.currentOdometer ?? "",
    serviceMileage: values.serviceMileage ?? "",
    notes: values.notes ?? "",
  }));

  const availableUnboundDevices = organizationDevices.filter(
    (d) => !d.vehicleId && d.status === "ACTIVE",
  );
  const unavailableOtherDevices = organizationDevices.filter(
    (d) =>
      d.vehicleId !== (values.id ?? null) &&
      (Boolean(d.vehicleId) || d.status !== "ACTIVE"),
  );

  const [gpsMode, setGpsMode] = useState<VehicleGpsFormMode>(
    isEdit ? "keep" : "none",
  );
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    () => availableUnboundDevices[0]?.id ?? "",
  );
  const [replaceDeviceId, setReplaceDeviceId] = useState<string>("");
  const [targetUnassignId, setTargetUnassignId] = useState<string>(
    () => assignedDevices[0]?.id ?? "",
  );
  const [gpsSetPrimary, setGpsSetPrimary] = useState<boolean>(
    () => !isEdit || assignedDevices.every((d) => !d.isPrimary),
  );
  const [gpsConfirmChange, setGpsConfirmChange] = useState(false);

  // Register new GPS device form fields
  const [gpsIdentifier, setGpsIdentifier] = useState("");
  const [gpsSourceType, setGpsSourceType] = useState<
    "HARDWARE" | "OEM" | "SIMULATOR"
  >("HARDWARE");
  const [gpsModel, setGpsModel] = useState("");
  const [gpsStatus, setGpsStatus] = useState<GPSDeviceStatus>("ACTIVE");
  const [gpsRecoveryPolicy, setGpsRecoveryPolicy] =
    useState<GPSSourceRecoveryPolicy>("MANUAL");
  const [gpsPriority, setGpsPriority] = useState("100");
  const [gpsStaleThreshold, setGpsStaleThreshold] = useState("180");
  const [gpsNotes, setGpsNotes] = useState("");
  const [gpsUnassignReason, setGpsUnassignReason] = useState("");
  const [copiedToken, setCopiedToken] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);

  const wrappedAction = async (
    prevState: VehicleActionState,
    formData: FormData,
  ): Promise<VehicleActionState> => {
    const next = await action(prevState, formData);
    if (next.createdGpsDevice) {
      setCopiedToken(false);
      setCopyError(null);
      if (isEdit) {
        setGpsMode("keep");
        setGpsConfirmChange(false);
        setReplaceDeviceId("");
        setGpsIdentifier("");
        setGpsModel("");
        setGpsNotes("");
      }
    }
    return next;
  };
  const [state, formAction] = useActionState(wrappedAction, initialState);

  async function handleCopyToken(token: string) {
    setCopiedToken(false);
    setCopyError(null);

    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      try {
        await navigator.clipboard.writeText(token);
        setCopiedToken(true);
        return;
      } catch {
        // Fall back to manual selection when clipboard write fails
      }
    }

    const input = tokenInputRef.current;
    if (input) {
      input.focus();
      input.select();
      input.setSelectionRange(0, token.length);
    }
    setCopyError(
      "Automatic clipboard copy failed or is unavailable. The token is selected above — copy it manually (Ctrl+C / Cmd+C).",
    );
  }

  useEffect(() => {
    if (isEdit && state.createdGpsDevice) {
      router.refresh();
    }
  }, [isEdit, state.createdGpsDevice, router]);

  const handleChange = (
    event: ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >,
  ) => {
    const { name, value } = event.currentTarget;
    setFields((current) => {
      if (name === "status" && value !== "ACTIVE") {
        return {
          ...current,
          status: value as VehicleStatus,
          availability: "UNAVAILABLE",
        };
      }
      return { ...current, [name]: value };
    });
  };

  const fieldError = (name: string) =>
    state.errors[name] ? (
      <p id={`${name}-error`} className="mt-1 text-sm text-red-700 dark:text-red-400">
        {state.errors[name]}
      </p>
    ) : null;

  const describedBy = (name: string) =>
    state.errors[name] ? `${name}-error` : undefined;

  const selectedExistingDevice =
    availableUnboundDevices.find((d) => d.id === selectedDeviceId) ?? null;
  const needsReplaceConfirm =
    (gpsMode === "assign_existing" || gpsMode === "register_new") &&
    Boolean(replaceDeviceId);

  const createdVehicleDetailHref = state.createdVehicleId
    ? `/transport/vehicles/${state.createdVehicleId}?success=${isEdit ? "updated" : "created"}${returnFrom === "list" ? "&from=list" : ""}`
    : values.id
      ? `/transport/vehicles/${values.id}`
      : "/transport/vehicles";

  return (
    <>
      {/* GPS Device Success Banner - Outside form for better visibility */}
      {state.createdGpsDevice ? (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 p-5 shadow-sm dark:shadow-lg dark:shadow-black/30">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-800/40">
              <svg
                className="h-6 w-6 text-emerald-600 dark:text-emerald-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <p className="text-base font-bold text-emerald-900 dark:text-emerald-100">
                  {state.successMessage ??
                    "GPS device successfully registered and assigned"}
                </p>
                <p className="mt-1.5 text-sm text-emerald-800 dark:text-emerald-200">
                  Device:{" "}
                  <span className="font-semibold">
                    {state.createdGpsDevice.deviceIdentifier}
                  </span>{" "}
                  ({state.createdGpsDevice.sourceType})
                </p>
                <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg px-3 py-2">
                  ⚠️ Copy the one-time Bearer token below now — VI-Fleet stores only a SHA-256 hash and will never display it again.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  ref={tokenInputRef}
                  type="text"
                  readOnly
                  aria-label="One-time GPS ingestion token"
                  value={state.createdGpsDevice.rawToken}
                  onClick={(e) => e.currentTarget.select()}
                  className="flex-1 rounded-lg border-2 border-emerald-300 dark:border-emerald-600 bg-white dark:bg-emerald-950/50 px-4 py-2.5 font-mono text-sm text-slate-900 dark:text-emerald-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyToken(state.createdGpsDevice!.rawToken)
                  }
                  className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-700 dark:bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-md transition-all duration-200 cursor-pointer hover:bg-emerald-800 dark:hover:bg-emerald-700 hover:-translate-y-0.5 whitespace-nowrap"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  {copiedToken ? "Copied!" : "Copy Token"}
                </button>
              </div>
              {copyError ? (
                <p role="alert" className="text-sm font-medium text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2">
                  {copyError}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href={createdVehicleDetailHref}
                  className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:brightness-110 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/30"
                >
                  Continue to Vehicle Details
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </Link>
                {!isEdit ? (
                  <Link
                    href="/transport/vehicles"
                    className="text-sm font-semibold text-emerald-900 dark:text-emerald-200 underline cursor-pointer hover:no-underline"
                  >
                    Back to Vehicle List
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Edit Form */}
      <form
        action={formAction}
        className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30 space-y-6"
      >
        {values.id && <input type="hidden" name="id" value={values.id} />}
        {returnFrom && (
          <input type="hidden" name="returnFrom" value={returnFrom} />
        )}

        {/* Error Message */}
        {state.message && (
          <div className="flex items-center gap-3 rounded-xl border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800/40">
              <svg
                className="h-5 w-5 text-red-600 dark:text-red-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </div>
            <p className="text-sm font-semibold text-red-900 dark:text-red-100">
              {state.message}
            </p>
          </div>
        )}

        {/* Vehicle Identification Section */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Vehicle identification
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Primary identifiers and registration details
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="registrationNumber" className={labelClass}>
                Registration Number *
              </label>
              <input
                id="registrationNumber"
                name="registrationNumber"
                required
                maxLength={50}
                autoComplete="off"
                value={fields.registrationNumber}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.registrationNumber)}
                aria-describedby={describedBy("registrationNumber")}
                className={inputClass}
                placeholder="e.g. ABC-1234"
              />
              {fieldError("registrationNumber")}
            </div>

            <div>
              <label htmlFor="vin" className={labelClass}>
                VIN (Vehicle Identification Number)
              </label>
              <input
                id="vin"
                name="vin"
                maxLength={17}
                value={fields.vin}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.vin)}
                aria-describedby={describedBy("vin")}
                className={inputClass}
                placeholder="17-character VIN"
              />
              {fieldError("vin")}
            </div>
          </div>
        </section>

        <div className="border-t border-slate-200 dark:border-slate-700" />

        {/* Vehicle Specifications Section */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Vehicle specifications
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Make, model, and physical characteristics
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="make" className={labelClass}>
                Make / Manufacturer
              </label>
              <input
                id="make"
                name="make"
                maxLength={100}
                value={fields.make}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.make)}
                aria-describedby={describedBy("make")}
                className={inputClass}
                placeholder="e.g. Toyota, Mercedes-Benz"
              />
              {fieldError("make")}
            </div>

            <div>
              <label htmlFor="model" className={labelClass}>
                Model
              </label>
              <input
                id="model"
                name="model"
                maxLength={100}
                value={fields.model}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.model)}
                aria-describedby={describedBy("model")}
                className={inputClass}
                placeholder="e.g. Corolla, Sprinter"
              />
              {fieldError("model")}
            </div>

            <div>
              <label htmlFor="year" className={labelClass}>
                Model Year
              </label>
              <input
                id="year"
                name="year"
                type="number"
                min="1886"
                max={new Date().getFullYear() + 1}
                step="1"
                value={fields.year}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.year)}
                aria-describedby={describedBy("year")}
                className={inputClass}
                placeholder={new Date().getFullYear().toString()}
              />
              {fieldError("year")}
            </div>

            <div>
              <label htmlFor="color" className={labelClass}>
                Color
              </label>
              <input
                id="color"
                name="color"
                maxLength={50}
                value={fields.color}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.color)}
                aria-describedby={describedBy("color")}
                className={inputClass}
                placeholder="e.g. White, Silver, Black"
              />
              {fieldError("color")}
            </div>

            <div>
              <label htmlFor="vehicleType" className={labelClass}>
                Vehicle Type / Category
              </label>
              <input
                id="vehicleType"
                name="vehicleType"
                maxLength={100}
                placeholder="e.g. Sedan, SUV, Bus, Pickup"
                value={fields.vehicleType}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.vehicleType)}
                aria-describedby={describedBy("vehicleType")}
                className={inputClass}
              />
              {fieldError("vehicleType")}
            </div>

            <div>
              <label htmlFor="seatingCapacity" className={labelClass}>
                Seating Capacity
              </label>
              <input
                id="seatingCapacity"
                name="seatingCapacity"
                type="number"
                min="1"
                max="1000"
                step="1"
                value={fields.seatingCapacity}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.seatingCapacity)}
                aria-describedby={describedBy("seatingCapacity")}
                className={inputClass}
                placeholder="Number of passengers"
              />
              {fieldError("seatingCapacity")}
            </div>
          </div>
        </section>

        <div className="border-t border-slate-200 dark:border-slate-700" />

        {/* Fuel and Maintenance Section */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Fuel and maintenance
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Fuel type, odometer readings, and service intervals
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="fuelType" className={labelClass}>
                Fuel Type
              </label>
              <input
                id="fuelType"
                name="fuelType"
                maxLength={50}
                value={fields.fuelType}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.fuelType)}
                aria-describedby={describedBy("fuelType")}
                className={inputClass}
                placeholder="e.g. Gasoline, Diesel, Electric"
              />
              {fieldError("fuelType")}
            </div>

            <div>
              <label htmlFor="currentOdometer" className={labelClass}>
                Current Odometer (km)
              </label>
              <input
                id="currentOdometer"
                name="currentOdometer"
                type="number"
                min="0"
                step="0.01"
                value={fields.currentOdometer}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.currentOdometer)}
                aria-describedby={describedBy("currentOdometer")}
                className={inputClass}
                placeholder="Current mileage"
              />
              {fieldError("currentOdometer")}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="serviceMileage" className={labelClass}>
                Service Interval (km)
              </label>
              <input
                id="serviceMileage"
                name="serviceMileage"
                type="number"
                min="0"
                step="0.01"
                value={fields.serviceMileage}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.serviceMileage)}
                aria-describedby={describedBy("serviceMileage")}
                className={inputClass}
                placeholder="Kilometers between service appointments"
              />
              {fieldError("serviceMileage")}
            </div>
          </div>
        </section>

        <div className="border-t border-slate-200 dark:border-slate-700" />

        {/* Operational Status Section */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Operational status
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Current vehicle status and availability for dispatch
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="status" className={labelClass}>
              Vehicle Status
            </label>
            <div className="relative">
              <select
                id="status"
                name="status"
                value={fields.status}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.status)}
                aria-describedby={describedBy("status")}
                className={`${inputClass} pr-10 appearance-none cursor-pointer`}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="MAINTENANCE">Maintenance</option>
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                <svg
                  className="h-5 w-5 text-slate-900 dark:text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </div>
            </div>
            {fieldError("status")}
          </div>

          <div>
            <label htmlFor="availability" className={labelClass}>
              Availability
            </label>
            <div className="relative">
              <select
                id="availability"
                name="availability"
                value={fields.availability}
                onChange={handleChange}
                aria-invalid={Boolean(state.errors.availability)}
                aria-describedby={describedBy("availability")}
                className={`${inputClass} pr-10 appearance-none cursor-pointer`}
              >
                <option value="AVAILABLE" disabled={fields.status !== "ACTIVE"}>
                  Available
                </option>
                <option value="ASSIGNED">Assigned to an active trip</option>
                <option value="UNAVAILABLE">Unavailable</option>
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                <svg
                  className="h-5 w-5 text-slate-900 dark:text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </div>
            </div>
            {fieldError("availability")}
          </div>
          </div>

          <div className="rounded-lg bg-blue-50/50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 px-4 py-3">
            <p className="text-sm text-slate-700 dark:text-slate-300">
              <span className="font-semibold">Note:</span> A vehicle with a scheduled or in-progress trip must remain <span className="font-semibold text-blue-700 dark:text-blue-400">ACTIVE</span> and <span className="font-semibold text-blue-700 dark:text-blue-400">ASSIGNED</span>. Vehicles marked as <span className="font-semibold">INACTIVE</span> or <span className="font-semibold">MAINTENANCE</span> are automatically set to <span className="font-semibold">UNAVAILABLE</span>.
            </p>
          </div>
        </section>

        <div className="border-t border-slate-200 dark:border-slate-700" />

        {/* GPS Device Management Section */}
        <section className="space-y-5">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              GPS device management
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Assign, register, or manage GPS tracking devices for real-time vehicle monitoring
            </p>
          </div>


          {!canManageGps ? (
            <div className="rounded-lg border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <svg className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div>
                  <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                    GPS Management Permission Required
                  </p>
                  <p className="mt-1 text-sm text-amber-800 dark:text-amber-200">
                    {gpsPermissionNote ??
                      "GPS device registration and assignment require operational GPS management permissions (Transport Manager or Vice Transport Manager)."}
                  </p>
                </div>
              </div>
              <input
                type="hidden"
                name="gpsMode"
                value={isEdit ? "keep" : "none"}
              />
            </div>
          ) : (
            <div className="space-y-5">
            {isEdit && assignedDevices.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                    Currently Assigned GPS Devices
                  </p>
                  <span className="inline-flex items-center rounded-full bg-blue-100 dark:bg-blue-900/40 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                    {assignedDevices.length} {assignedDevices.length === 1 ? "Device" : "Devices"}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {assignedDevices.map((dev) => (
                    <div
                      key={dev.id}
                      className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-4 py-3.5 shadow-md dark:shadow-lg dark:shadow-black/20 border border-slate-200/50 dark:border-slate-600/50"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-2.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                          {dev.deviceIdentifier}
                        </span>
                        <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:text-slate-300">
                          {dev.sourceType}
                        </span>
                        <span className="rounded-md bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                          {dev.status}
                        </span>
                        {dev.isPrimary ? (
                          <span className="rounded-md bg-blue-600 dark:bg-blue-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white shadow-sm">
                            PRIMARY
                          </span>
                        ) : (
                          <span className="rounded-md bg-slate-200 dark:bg-slate-700/50 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:text-slate-400">
                            BACKUP
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {dev.deviceModel && (
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            <span className="font-medium">Model:</span> {dev.deviceModel}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-medium">Health:</span> {dev.effectiveConnectionStatus}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-medium">Last seen:</span> {formatRelativeAge(dev.lastSeenAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <label htmlFor="gpsMode" className={labelClass}>
                GPS Assignment Action
              </label>
              <div className="relative">
                <select
                  id="gpsMode"
                  name="gpsMode"
                  value={gpsMode}
                  onChange={(e) => {
                    const next = e.target.value as VehicleGpsFormMode;
                    setGpsMode(next);
                    setGpsConfirmChange(false);
                  }}
                  aria-invalid={Boolean(state.errors.gpsMode)}
                  className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                >
                  {isEdit ? (
                    <option value="keep">
                      Keep current GPS assignment unchanged
                    </option>
                  ) : (
                    <option value="none">Do not assign a GPS device now</option>
                  )}
                  <option value="assign_existing">
                    {isEdit && assignedDevices.length > 0
                      ? "Assign or replace with an existing GPS device"
                      : "Select an existing GPS device"}
                  </option>
                  <option value="register_new">
                    {isEdit && assignedDevices.length > 0
                      ? "Register a new GPS device & assign/replace"
                      : "Register a new GPS device & assign"}
                  </option>
                  {isEdit && assignedDevices.length > 0 ? (
                    <option value="unassign">
                      Remove / unassign a GPS device from this vehicle
                    </option>
                  ) : null}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg
                    className="h-5 w-5 text-slate-900 dark:text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19 9l-7 7-7-7"
                    />
                  </svg>
                </div>
              </div>
              {fieldError("gpsMode")}
            </div>

            {/* Assign Existing Device */}
            {gpsMode === "assign_existing" ? (
              <div className="space-y-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#c7dcdd]/30 dark:bg-slate-700/50 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
                {availableUnboundDevices.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-900 dark:text-amber-200">
                    No available unassigned ACTIVE GPS devices are available in
                    your organization. Choose &ldquo;Register a new GPS
                    device&rdquo; or unbind a device from another vehicle first.
                  </div>
                ) : (
                  <>
                    <div>
                      <label htmlFor="gpsDeviceId" className={labelClass}>
                        Select Available GPS Device *
                      </label>
                      <div className="relative">
                        <select
                          id="gpsDeviceId"
                          name="gpsDeviceId"
                          value={selectedDeviceId}
                          onChange={(e) => setSelectedDeviceId(e.target.value)}
                          aria-invalid={Boolean(state.errors.gpsDeviceId)}
                          className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                        >
                          {availableUnboundDevices.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.deviceIdentifier} — {d.sourceType} ({d.status}
                              {d.deviceModel ? `, ${d.deviceModel}` : ""})
                            </option>
                          ))}
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                          <svg
                            className="h-5 w-5 text-slate-900 dark:text-white"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M19 9l-7 7-7-7"
                            />
                          </svg>
                        </div>
                      </div>
                      {fieldError("gpsDeviceId")}
                    </div>

                    {selectedExistingDevice ? (
                      <div className="rounded-lg border border-blue-200 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-900/20 p-4 text-xs text-slate-700 dark:text-slate-200">
                        <p className="font-semibold text-slate-900 dark:text-slate-50">
                          Selected GPS Device:{" "}
                          {selectedExistingDevice.deviceIdentifier}
                        </p>
                        <p className="mt-1">
                          Source type:{" "}
                          <span className="font-medium">
                            {selectedExistingDevice.sourceType}
                          </span>{" "}
                          • Status:{" "}
                          <span className="font-medium">
                            {selectedExistingDevice.status}
                          </span>{" "}
                          • Assignment:{" "}
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            Unassigned (ready to bind)
                          </span>
                          {selectedExistingDevice.deviceModel
                            ? ` • Model: ${selectedExistingDevice.deviceModel}`
                            : ""}
                        </p>
                      </div>
                    ) : null}

                    {isEdit && assignedDevices.length > 0 ? (
                      <div>
                        <label htmlFor="gpsReplaceDeviceId" className={labelClass}>
                          Assignment Behavior
                        </label>
                        <div className="relative">
                          <select
                            id="gpsReplaceDeviceId"
                            name="gpsReplaceDeviceId"
                            value={replaceDeviceId}
                            onChange={(e) => {
                              setReplaceDeviceId(e.target.value);
                              setGpsConfirmChange(false);
                            }}
                            className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                          >
                            <option value="">
                              Keep existing device(s) and add as another source
                            </option>
                            {assignedDevices.map((d) => (
                              <option key={d.id} value={d.id}>
                                Replace {d.deviceIdentifier} ({d.sourceType}
                                {d.isPrimary ? ", PRIMARY" : ""})
                              </option>
                            ))}
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                            <svg
                              className="h-5 w-5 text-slate-900 dark:text-white"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={2}
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M19 9l-7 7-7-7"
                              />
                            </svg>
                          </div>
                        </div>
                        {fieldError("gpsReplaceDeviceId")}
                      </div>
                    ) : null}

                    <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        name="gpsSetPrimary"
                        value="true"
                        checked={gpsSetPrimary}
                        onChange={(e) => setGpsSetPrimary(e.target.checked)}
                        className="h-4 w-4 rounded border-blue-400 dark:border-blue-500 text-blue-600 focus:ring-2 focus:ring-blue-500/50"
                      />
                      <span>Set as Primary GPS source for this vehicle</span>
                    </label>
                    {!gpsSetPrimary ? (
                      <input type="hidden" name="gpsSetPrimary" value="false" />
                    ) : null}

                    {needsReplaceConfirm ? (
                      <div className="space-y-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 text-xs text-amber-950 dark:text-amber-100">
                        <p className="font-medium">
                          Replacing an assigned device unbinds the old device
                          and preserves all historical GPS records.
                        </p>
                        <label className="flex items-start gap-2 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            name="gpsConfirmChange"
                            checked={gpsConfirmChange}
                            onChange={(e) =>
                              setGpsConfirmChange(e.target.checked)
                            }
                            className="mt-0.5 h-4 w-4 rounded border-amber-400 dark:border-amber-600 text-amber-600 focus:ring-2 focus:ring-amber-500/50"
                          />
                          <span>
                            I confirm replacing the currently assigned GPS
                            device on this vehicle.
                          </span>
                        </label>
                        {fieldError("gpsConfirmChange")}
                      </div>
                    ) : null}
                  </>
                )}

                {unavailableOtherDevices.length > 0 ? (
                  <details className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs text-slate-600 dark:text-slate-400">
                    <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-300">
                      Other organization GPS devices ({unavailableOtherDevices.length}{" "}
                      already assigned or inactive)
                    </summary>
                    <ul className="mt-2 space-y-1">
                      {unavailableOtherDevices.slice(0, 12).map((d) => (
                        <li
                          key={d.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            <strong className="text-slate-800 dark:text-slate-200">
                              {d.deviceIdentifier}
                            </strong>{" "}
                            ({d.sourceType} • {d.status})
                          </span>
                          <span className="text-slate-500 dark:text-slate-500">
                            {d.vehicleRegistrationNumber
                              ? `Assigned to ${d.vehicleRegistrationNumber}`
                              : "Inactive / cannot assign"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : null}

            {/* Register New Device */}
            {gpsMode === "register_new" ? (
              <div className="space-y-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#c7dcdd]/30 dark:bg-slate-700/50 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
                <div className="grid gap-6 sm:grid-cols-2">
                  <div>
                    <label htmlFor="gpsDeviceIdentifier" className={labelClass}>
                      Device Identifier *
                    </label>
                    <input
                      id="gpsDeviceIdentifier"
                      name="gpsDeviceIdentifier"
                      required
                      maxLength={150}
                      placeholder="e.g. TEL-001 or MOVEET-SIM-01"
                      value={gpsIdentifier}
                      onChange={(e) => setGpsIdentifier(e.target.value)}
                      aria-invalid={Boolean(state.errors.gpsDeviceIdentifier)}
                      className={inputClass}
                    />
                    {fieldError("gpsDeviceIdentifier")}
                  </div>

                  <div>
                    <label htmlFor="gpsSourceType" className={labelClass}>
                      Source Type *
                    </label>
                    <div className="relative">
                      <select
                        id="gpsSourceType"
                        name="gpsSourceType"
                        value={gpsSourceType}
                        onChange={(e) =>
                          setGpsSourceType(
                            e.target.value as "HARDWARE" | "OEM" | "SIMULATOR",
                          )
                        }
                        className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                      >
                        <option value="HARDWARE">HARDWARE</option>
                        <option value="OEM">OEM</option>
                        <option value="SIMULATOR">SIMULATOR</option>
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                        <svg
                          className="h-5 w-5 text-slate-900 dark:text-white"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M19 9l-7 7-7-7"
                          />
                        </svg>
                      </div>
                    </div>
                    {fieldError("gpsSourceType")}
                  </div>

                  <div>
                    <label htmlFor="gpsDeviceModel" className={labelClass}>
                      Device Model / Provider
                    </label>
                    <input
                      id="gpsDeviceModel"
                      name="gpsDeviceModel"
                      maxLength={100}
                      placeholder="e.g. Teltonika FMB920 or Moveet"
                      value={gpsModel}
                      onChange={(e) => setGpsModel(e.target.value)}
                      className={inputClass}
                    />
                    {fieldError("gpsDeviceModel")}
                  </div>

                  <div>
                    <label htmlFor="gpsStatus" className={labelClass}>
                      Device Status *
                    </label>
                    <div className="relative">
                      <select
                        id="gpsStatus"
                        name="gpsStatus"
                        value={gpsStatus}
                        onChange={(e) =>
                          setGpsStatus(e.target.value as GPSDeviceStatus)
                        }
                        className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="INACTIVE">INACTIVE</option>
                        <option value="OFFLINE">OFFLINE</option>
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                        <svg
                          className="h-5 w-5 text-slate-900 dark:text-white"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M19 9l-7 7-7-7"
                          />
                        </svg>
                      </div>
                    </div>
                    {gpsStatus !== "ACTIVE" ? (
                      <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                        Only ACTIVE GPS devices can be assigned to a vehicle.
                      </p>
                    ) : null}
                    {fieldError("gpsStatus")}
                  </div>

                  <div>
                    <label htmlFor="gpsRecoveryPolicy" className={labelClass}>
                      Recovery Policy
                    </label>
                    <div className="relative">
                      <select
                        id="gpsRecoveryPolicy"
                        name="gpsRecoveryPolicy"
                        value={gpsRecoveryPolicy}
                        onChange={(e) =>
                          setGpsRecoveryPolicy(
                            e.target.value as GPSSourceRecoveryPolicy,
                          )
                        }
                        className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                      >
                        <option value="MANUAL">
                          MANUAL (manager approval required)
                        </option>
                        <option value="AUTO_AFTER_HEALTHY">
                          AUTO_AFTER_HEALTHY
                        </option>
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                        <svg
                          className="h-5 w-5 text-slate-900 dark:text-white"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M19 9l-7 7-7-7"
                          />
                        </svg>
                      </div>
                    </div>
                    {fieldError("gpsRecoveryPolicy")}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="gpsPriority" className={labelClass}>
                        Priority
                      </label>
                      <input
                        id="gpsPriority"
                        name="gpsPriority"
                        type="number"
                        min={1}
                        max={1000}
                        value={gpsPriority}
                        onChange={(e) => setGpsPriority(e.target.value)}
                        className={inputClass}
                      />
                      {fieldError("gpsPriority")}
                    </div>
                    <div>
                      <label
                        htmlFor="gpsStaleThresholdSeconds"
                        className={labelClass}
                      >
                        Stale (sec)
                      </label>
                      <input
                        id="gpsStaleThresholdSeconds"
                        name="gpsStaleThresholdSeconds"
                        type="number"
                        min={10}
                        max={86400}
                        value={gpsStaleThreshold}
                        onChange={(e) => setGpsStaleThreshold(e.target.value)}
                        className={inputClass}
                      />
                      {fieldError("gpsStaleThresholdSeconds")}
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="gpsNotes" className={labelClass}>
                    Device Notes
                  </label>
                  <input
                    id="gpsNotes"
                    name="gpsNotes"
                    maxLength={1000}
                    value={gpsNotes}
                    onChange={(e) => setGpsNotes(e.target.value)}
                    placeholder="Optional installation or SIM notes"
                    className={inputClass}
                  />
                  {fieldError("gpsNotes")}
                </div>

                {isEdit && assignedDevices.length > 0 ? (
                  <div>
                    <label htmlFor="gpsReplaceDeviceId" className={labelClass}>
                      Assignment Behavior
                    </label>
                    <div className="relative">
                      <select
                        id="gpsReplaceDeviceId"
                        name="gpsReplaceDeviceId"
                        value={replaceDeviceId}
                        onChange={(e) => {
                          setReplaceDeviceId(e.target.value);
                          setGpsConfirmChange(false);
                        }}
                        className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                      >
                        <option value="">
                          Keep existing device(s) and add this new device
                        </option>
                        {assignedDevices.map((d) => (
                          <option key={d.id} value={d.id}>
                            Replace {d.deviceIdentifier} ({d.sourceType}
                            {d.isPrimary ? ", PRIMARY" : ""})
                          </option>
                        ))}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                        <svg
                          className="h-5 w-5 text-slate-900 dark:text-white"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M19 9l-7 7-7-7"
                          />
                        </svg>
                      </div>
                    </div>
                    {fieldError("gpsReplaceDeviceId")}
                  </div>
                ) : null}

                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    name="gpsSetPrimary"
                    value="true"
                    checked={gpsSetPrimary}
                    onChange={(e) => setGpsSetPrimary(e.target.checked)}
                    className="h-4 w-4 rounded border-blue-400 dark:border-blue-500 text-blue-600 focus:ring-2 focus:ring-blue-500/50"
                  />
                  <span>Set as Primary GPS source for this vehicle</span>
                </label>
                {!gpsSetPrimary ? (
                  <input type="hidden" name="gpsSetPrimary" value="false" />
                ) : null}

                {needsReplaceConfirm ? (
                  <div className="space-y-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 text-xs text-amber-950 dark:text-amber-100">
                    <p className="font-medium">
                      Replacing an assigned device unbinds the previous device
                      and preserves historical GPS data.
                    </p>
                    <label className="flex items-start gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        name="gpsConfirmChange"
                        checked={gpsConfirmChange}
                        onChange={(e) => setGpsConfirmChange(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-amber-400 dark:border-amber-600 text-amber-600 focus:ring-2 focus:ring-amber-500/50"
                      />
                      <span>
                        I confirm replacing the currently assigned GPS device.
                      </span>
                    </label>
                    {fieldError("gpsConfirmChange")}
                  </div>
                ) : null}

                <p className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                  A unique SHA-256 hashed Bearer ingestion token will be
                  generated automatically and shown once immediately after
                  saving.
                </p>
              </div>
            ) : null}

            {/* Unassign Device */}
            {gpsMode === "unassign" && isEdit ? (
              <div className="space-y-4 rounded-lg border border-red-200 dark:border-red-700 bg-red-50/50 dark:bg-red-900/10 p-5 shadow-md dark:shadow-lg dark:shadow-black/20">
                <div>
                  <label htmlFor="gpsTargetDeviceId" className={labelClass}>
                    Assigned Device to Remove *
                  </label>
                  <div className="relative">
                    <select
                      id="gpsTargetDeviceId"
                      name="gpsTargetDeviceId"
                      value={targetUnassignId}
                      onChange={(e) => setTargetUnassignId(e.target.value)}
                      className={`${inputClass} pr-10 appearance-none cursor-pointer`}
                    >
                      {assignedDevices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.deviceIdentifier} ({d.sourceType}
                          {d.isPrimary ? " • PRIMARY" : ""})
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                      <svg
                        className="h-5 w-5 text-slate-900 dark:text-white"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                    </div>
                  </div>
                  {fieldError("gpsTargetDeviceId")}
                </div>

                <div>
                  <label htmlFor="gpsUnassignReason" className={labelClass}>
                    Reason (Optional Audit Note)
                  </label>
                  <input
                    id="gpsUnassignReason"
                    name="gpsUnassignReason"
                    maxLength={300}
                    placeholder="e.g. Hardware transferred or decommissioned"
                    value={gpsUnassignReason}
                    onChange={(e) => setGpsUnassignReason(e.target.value)}
                    className={inputClass}
                  />
                  {fieldError("gpsUnassignReason")}
                </div>

                <div className="space-y-3 rounded-lg border border-red-200 dark:border-red-700 bg-red-50 dark:bg-red-900/20 p-4 text-xs text-red-900 dark:text-red-200">
                  <p className="font-medium">
                    Unassigning detaches this GPS device from the vehicle and
                    clears its active tracking authority. Past GPS location
                    history and trip summaries remain preserved.
                  </p>
                  <label className="flex items-start gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      name="gpsConfirmChange"
                      checked={gpsConfirmChange}
                      onChange={(e) => setGpsConfirmChange(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-red-400 dark:border-red-600 text-red-600 focus:ring-2 focus:ring-red-500/50"
                    />
                    <span>
                      I confirm unassigning the selected GPS device from this
                      vehicle.
                    </span>
                  </label>
                  {fieldError("gpsConfirmChange")}
                </div>
              </div>
            ) : null}
          </div>
        )}
        </section>

        <div className="border-t border-slate-200 dark:border-slate-700" />

        {/* Additional Notes Section */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              Additional notes
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Optional internal notes, maintenance history, or special instructions
            </p>
          </div>

          <div>
            <label htmlFor="notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={5}
              maxLength={4000}
              value={fields.notes}
              onChange={handleChange}
              aria-invalid={Boolean(state.errors.notes)}
              aria-describedby={describedBy("notes")}
              placeholder="Enter any additional information about this vehicle..."
              className={`${inputClass} resize-none min-h-[120px]`}
            />
            {fieldError("notes")}
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {fields.notes.length} / 4000 characters
            </p>
          </div>
        </section>

        <div className="border-t border-slate-200 dark:border-slate-700" />

        {/* Action Buttons */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between sm:items-center pt-2">
          <Link
            href={cancelHref}
            className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancel Changes
          </Link>
          {!state.createdVehicleId || isEdit ? (
            <VehicleSubmitButton label={submitLabel} />
          ) : null}
        </div>
      </form>
    </>
  );
}
