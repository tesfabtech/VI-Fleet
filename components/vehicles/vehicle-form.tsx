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
const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100";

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
      <p id={`${name}-error`} className="mt-1 text-sm text-red-700">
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
    <form
      action={formAction}
      className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {returnFrom && (
        <input type="hidden" name="returnFrom" value={returnFrom} />
      )}

      {state.message && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {state.message}
        </p>
      )}

      {state.createdGpsDevice ? (
        <section
          role="status"
          className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-semibold">
                {state.successMessage ??
                  "Vehicle saved and GPS device registered."}
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                Device:{" "}
                <span className="font-semibold">
                  {state.createdGpsDevice.deviceIdentifier}
                </span>{" "}
                ({state.createdGpsDevice.sourceType}). Copy this one-time Bearer
                token now — VI-Fleet stores only a SHA-256 hash and will never
                show it again.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={tokenInputRef}
              type="text"
              readOnly
              aria-label="One-time GPS ingestion token"
              value={state.createdGpsDevice.rawToken}
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 rounded border border-emerald-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopyToken(state.createdGpsDevice!.rawToken)}
              className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              {copiedToken ? "Copied Token" : "Copy Token"}
            </button>
          </div>
          {copyError ? (
            <p role="alert" className="text-xs font-medium text-amber-900">
              {copyError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={createdVehicleDetailHref}
              className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Continue to Vehicle Details →
            </Link>
            {!isEdit ? (
              <Link
                href="/transport/vehicles"
                className="text-xs font-semibold text-emerald-900 underline"
              >
                Back to Vehicle List
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Vehicle details
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="registrationNumber"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Registration number *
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
            />
            {fieldError("registrationNumber")}
          </div>
          <div>
            <label
              htmlFor="vin"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              VIN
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
            />
            {fieldError("vin")}
          </div>
          <div>
            <label
              htmlFor="make"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Make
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
            />
            {fieldError("make")}
          </div>
          <div>
            <label
              htmlFor="model"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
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
            />
            {fieldError("model")}
          </div>
          <div>
            <label
              htmlFor="year"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Model year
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
            />
            {fieldError("year")}
          </div>
          <div>
            <label
              htmlFor="color"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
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
            />
            {fieldError("color")}
          </div>
          <div>
            <label
              htmlFor="vehicleType"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Vehicle type
            </label>
            <input
              id="vehicleType"
              name="vehicleType"
              maxLength={100}
              placeholder="e.g. Sedan, Bus, Pickup"
              value={fields.vehicleType}
              onChange={handleChange}
              aria-invalid={Boolean(state.errors.vehicleType)}
              aria-describedby={describedBy("vehicleType")}
              className={inputClass}
            />
            {fieldError("vehicleType")}
          </div>
          <div>
            <label
              htmlFor="fuelType"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Fuel type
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
            />
            {fieldError("fuelType")}
          </div>
          <div>
            <label
              htmlFor="seatingCapacity"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Seating capacity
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
            />
            {fieldError("seatingCapacity")}
          </div>
          <div>
            <label
              htmlFor="currentOdometer"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Current odometer (km)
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
            />
            {fieldError("currentOdometer")}
          </div>
          <div>
            <label
              htmlFor="serviceMileage"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Service mileage interval (km)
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
            />
            {fieldError("serviceMileage")}
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t border-slate-100 pt-5">
        <h2 className="text-base font-semibold text-slate-900">
          Status and availability
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="status"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Vehicle status
            </label>
            <select
              id="status"
              name="status"
              value={fields.status}
              onChange={handleChange}
              aria-invalid={Boolean(state.errors.status)}
              aria-describedby={describedBy("status")}
              className={inputClass}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="MAINTENANCE">Maintenance</option>
            </select>
            {fieldError("status")}
          </div>
          <div>
            <label
              htmlFor="availability"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Availability
            </label>
            <select
              id="availability"
              name="availability"
              value={fields.availability}
              onChange={handleChange}
              aria-invalid={Boolean(state.errors.availability)}
              aria-describedby={describedBy("availability")}
              className={inputClass}
            >
              <option value="AVAILABLE" disabled={fields.status !== "ACTIVE"}>
                Available
              </option>
              <option value="ASSIGNED">Assigned to an active trip</option>
              <option value="UNAVAILABLE">Unavailable</option>
            </select>
            {fieldError("availability")}
          </div>
        </div>
        <p className="text-sm text-slate-500">
          A vehicle with a scheduled or in-progress trip must remain active and
          assigned. Inactive and maintenance vehicles are unavailable.
        </p>
      </section>

      {/* GPS Device Assignment Section */}
      <section className="space-y-4 border-t border-slate-100 pt-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            GPS device assignment
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Assign an available persistent tracker (HARDWARE, OEM, or SIMULATOR)
            or register a new device in one step.
          </p>
        </div>

        {!canManageGps ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            <input
              type="hidden"
              name="gpsMode"
              value={isEdit ? "keep" : "none"}
            />
            {gpsPermissionNote ??
              "GPS device registration and assignment require operational GPS management permissions (Transport Manager or Vice Transport Manager)."}
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            {isEdit ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Currently assigned GPS device(s)
                </p>
                {assignedDevices.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-600">
                    No GPS device is currently assigned to this vehicle.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {assignedDevices.map((dev) => (
                      <div
                        key={dev.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {dev.deviceIdentifier}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            {dev.sourceType}
                          </span>
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            {dev.status}
                          </span>
                          {dev.isPrimary ? (
                            <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              PRIMARY
                            </span>
                          ) : (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              BACKUP
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-slate-500">
                          {dev.deviceModel ? `Model: ${dev.deviceModel} • ` : ""}
                          Health: {dev.effectiveConnectionStatus} • Last seen:{" "}
                          {formatRelativeAge(dev.lastSeenAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <div className="space-y-2">
              <label
                htmlFor="gpsMode"
                className="block text-sm font-medium text-slate-700"
              >
                GPS assignment action
              </label>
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
                className={inputClass}
              >
                {isEdit ? (
                  <option value="keep">Keep current GPS assignment unchanged</option>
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
              {fieldError("gpsMode")}
            </div>

            {gpsMode === "assign_existing" ? (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                {availableUnboundDevices.length === 0 ? (
                  <div>
                    <p className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                      No available unassigned ACTIVE GPS devices are available in
                      your organization. Choose &ldquo;Register a new GPS
                      device&rdquo; or unbind a device from another vehicle first.
                    </p>
                    {fieldError("gpsDeviceId")}
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="gpsDeviceId"
                        className="mb-1 block text-sm font-medium text-slate-700"
                      >
                        Select available GPS device *
                      </label>
                      <select
                        id="gpsDeviceId"
                        name="gpsDeviceId"
                        value={selectedDeviceId}
                        onChange={(e) => setSelectedDeviceId(e.target.value)}
                        aria-invalid={Boolean(state.errors.gpsDeviceId)}
                        className={inputClass}
                      >
                        {availableUnboundDevices.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.deviceIdentifier} — {d.sourceType} ({d.status}
                            {d.deviceModel ? `, ${d.deviceModel}` : ""})
                          </option>
                        ))}
                      </select>
                      {fieldError("gpsDeviceId")}
                    </div>

                    {selectedExistingDevice ? (
                      <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-3 text-xs text-slate-700">
                        <p className="font-semibold text-slate-900">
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
                          <span className="font-medium text-emerald-700">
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
                        <label
                          htmlFor="gpsReplaceDeviceId"
                          className="mb-1 block text-sm font-medium text-slate-700"
                        >
                          Assignment behavior
                        </label>
                        <select
                          id="gpsReplaceDeviceId"
                          name="gpsReplaceDeviceId"
                          value={replaceDeviceId}
                          onChange={(e) => {
                            setReplaceDeviceId(e.target.value);
                            setGpsConfirmChange(false);
                          }}
                          className={inputClass}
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
                        {fieldError("gpsReplaceDeviceId")}
                      </div>
                    ) : null}

                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        name="gpsSetPrimary"
                        value="true"
                        checked={gpsSetPrimary}
                        onChange={(e) => setGpsSetPrimary(e.target.checked)}
                      />
                      <span>Set as Primary GPS source for this vehicle</span>
                    </label>
                    {!gpsSetPrimary ? (
                      <input type="hidden" name="gpsSetPrimary" value="false" />
                    ) : null}

                    {needsReplaceConfirm ? (
                      <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                        <p className="font-medium">
                          Replacing an assigned device unbinds the old device
                          and preserves all historical GPS records.
                        </p>
                        <label className="flex items-start gap-2 font-medium">
                          <input
                            type="checkbox"
                            name="gpsConfirmChange"
                            checked={gpsConfirmChange}
                            onChange={(e) =>
                              setGpsConfirmChange(e.target.checked)
                            }
                            className="mt-0.5"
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
                  <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-700">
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
                            <strong className="text-slate-800">
                              {d.deviceIdentifier}
                            </strong>{" "}
                            ({d.sourceType} • {d.status})
                          </span>
                          <span className="text-slate-500">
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

            {gpsMode === "register_new" ? (
              <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="gpsDeviceIdentifier"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Device identifier *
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
                    <label
                      htmlFor="gpsSourceType"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Source type *
                    </label>
                    <select
                      id="gpsSourceType"
                      name="gpsSourceType"
                      value={gpsSourceType}
                      onChange={(e) =>
                        setGpsSourceType(
                          e.target.value as "HARDWARE" | "OEM" | "SIMULATOR",
                        )
                      }
                      className={inputClass}
                    >
                      <option value="HARDWARE">HARDWARE</option>
                      <option value="OEM">OEM</option>
                      <option value="SIMULATOR">SIMULATOR</option>
                    </select>
                    {fieldError("gpsSourceType")}
                  </div>
                  <div>
                    <label
                      htmlFor="gpsDeviceModel"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Device model / provider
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
                    <label
                      htmlFor="gpsStatus"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Device status *
                    </label>
                    <select
                      id="gpsStatus"
                      name="gpsStatus"
                      value={gpsStatus}
                      onChange={(e) =>
                        setGpsStatus(e.target.value as GPSDeviceStatus)
                      }
                      className={inputClass}
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="INACTIVE">INACTIVE</option>
                      <option value="OFFLINE">OFFLINE</option>
                    </select>
                    {gpsStatus !== "ACTIVE" ? (
                      <p className="mt-1 text-xs text-amber-700">
                        Only ACTIVE GPS devices can be assigned to a vehicle.
                      </p>
                    ) : null}
                    {fieldError("gpsStatus")}
                  </div>
                  <div>
                    <label
                      htmlFor="gpsRecoveryPolicy"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Recovery policy
                    </label>
                    <select
                      id="gpsRecoveryPolicy"
                      name="gpsRecoveryPolicy"
                      value={gpsRecoveryPolicy}
                      onChange={(e) =>
                        setGpsRecoveryPolicy(
                          e.target.value as GPSSourceRecoveryPolicy,
                        )
                      }
                      className={inputClass}
                    >
                      <option value="MANUAL">
                        MANUAL (manager approval required)
                      </option>
                      <option value="AUTO_AFTER_HEALTHY">
                        AUTO_AFTER_HEALTHY
                      </option>
                    </select>
                    {fieldError("gpsRecoveryPolicy")}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="gpsPriority"
                        className="mb-1 block text-sm font-medium text-slate-700"
                      >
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
                        className="mb-1 block text-sm font-medium text-slate-700"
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
                  <label
                    htmlFor="gpsNotes"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Device notes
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
                    <label
                      htmlFor="gpsReplaceDeviceId"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Assignment behavior
                    </label>
                    <select
                      id="gpsReplaceDeviceId"
                      name="gpsReplaceDeviceId"
                      value={replaceDeviceId}
                      onChange={(e) => {
                        setReplaceDeviceId(e.target.value);
                        setGpsConfirmChange(false);
                      }}
                      className={inputClass}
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
                    {fieldError("gpsReplaceDeviceId")}
                  </div>
                ) : null}

                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    name="gpsSetPrimary"
                    value="true"
                    checked={gpsSetPrimary}
                    onChange={(e) => setGpsSetPrimary(e.target.checked)}
                  />
                  <span>Set as Primary GPS source for this vehicle</span>
                </label>
                {!gpsSetPrimary ? (
                  <input type="hidden" name="gpsSetPrimary" value="false" />
                ) : null}

                {needsReplaceConfirm ? (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                    <p className="font-medium">
                      Replacing an assigned device unbinds the previous device
                      and preserves historical GPS data.
                    </p>
                    <label className="flex items-start gap-2 font-medium">
                      <input
                        type="checkbox"
                        name="gpsConfirmChange"
                        checked={gpsConfirmChange}
                        onChange={(e) => setGpsConfirmChange(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I confirm replacing the currently assigned GPS device.
                      </span>
                    </label>
                    {fieldError("gpsConfirmChange")}
                  </div>
                ) : null}

                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  A unique SHA-256 hashed Bearer ingestion token will be
                  generated automatically and shown once immediately after
                  saving.
                </p>
              </div>
            ) : null}

            {gpsMode === "unassign" && isEdit ? (
              <div className="space-y-3 rounded-lg border border-red-200 bg-white p-4">
                <div>
                  <label
                    htmlFor="gpsTargetDeviceId"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Assigned device to remove *
                  </label>
                  <select
                    id="gpsTargetDeviceId"
                    name="gpsTargetDeviceId"
                    value={targetUnassignId}
                    onChange={(e) => setTargetUnassignId(e.target.value)}
                    className={inputClass}
                  >
                    {assignedDevices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.deviceIdentifier} ({d.sourceType}
                        {d.isPrimary ? " • PRIMARY" : ""})
                      </option>
                    ))}
                  </select>
                  {fieldError("gpsTargetDeviceId")}
                </div>
                <div>
                  <label
                    htmlFor="gpsUnassignReason"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Reason (optional audit note)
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
                <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                  <p className="font-medium">
                    Unassigning detaches this GPS device from the vehicle and
                    clears its active tracking authority. Past GPS location
                    history and trip summaries remain preserved.
                  </p>
                  <label className="flex items-start gap-2 font-medium">
                    <input
                      type="checkbox"
                      name="gpsConfirmChange"
                      checked={gpsConfirmChange}
                      onChange={(e) => setGpsConfirmChange(e.target.checked)}
                      className="mt-0.5"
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

      <div>
        <label
          htmlFor="notes"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Notes
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={4}
          maxLength={4000}
          value={fields.notes}
          onChange={handleChange}
          aria-invalid={Boolean(state.errors.notes)}
          aria-describedby={describedBy("notes")}
          className={inputClass}
        />
        {fieldError("notes")}
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
        <Link
          href={cancelHref}
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>
        {!state.createdVehicleId || isEdit ? (
          <VehicleSubmitButton label={submitLabel} />
        ) : null}
      </div>
    </form>
  );
}
