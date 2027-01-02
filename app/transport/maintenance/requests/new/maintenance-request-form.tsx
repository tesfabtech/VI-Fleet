"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { createMaintenanceRequestAction } from "./actions";
import { computeServiceCondition } from "@/lib/maintenance/business-logic";

type Vehicle = {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  vehicleType: string | null;
  status: string;
  powertrainType: string | null;
  fuelType: string | null;
  currentOdometer: string | null;
  serviceMileage: string | null;
  lastServiceOdometer: string | null;
  nextServiceOdometer: string | null;
  remainingMileage: string | null;
  remainingMileagePercentage: string | null;
  assignedDriver: { id: string; name: string } | null;
  maintenanceRecords: Array<{
    id: string;
    title: string;
    maintenanceType: string;
    maintenanceDate: string;
    odometer: string | null;
    description: string | null;
  }>;
  maintenanceSchedules: Array<{
    id: string;
    title: string;
    maintenanceType: string;
    nextServiceDate: string | null;
    nextServiceOdometer: string | null;
    status: string;
  }>;
};

type Driver = {
  id: string;
  name: string;
  preferredVehicleId: string | null;
  eligibleVehicleIds?: string[];
};

function serviceConditionLabel(condition: string | null): string {
  switch (condition) {
    case "NOT_CONFIGURED":
      return "Not configured — set service mileage on the vehicle record to enable preventive tracking.";
    case "OVERDUE":
      return "Overdue — service is past due. Schedule immediately.";
    case "DUE":
      return "Service approaching — within 10% of interval. Eligible for scheduling.";
    case "UPCOMING":
      return "Normal — more than 10% remaining. Not yet eligible for scheduling.";
    default:
      return "";
  }
}

export default function MaintenanceRequestForm({
  vehicles,
  drivers,
  beneficiaries,
  loggedInDriver,
  requesterName,
  defaultMaintenanceType,
}: {
  vehicles: Vehicle[];
  drivers: Driver[];
  beneficiaries: { id: string; name: string }[];
  loggedInDriver: Driver | null;
  requesterName: string;
  defaultMaintenanceType?: string;
}) {
  const [vehicleId, setVehicleId] = useState("");
  // Lock maintenance type if it's pre-set (e.g., from corrective maintenance page)
  const isMaintenanceTypeLocked = defaultMaintenanceType === "CORRECTIVE" || defaultMaintenanceType === "PREVENTIVE";
  const [maintenanceType, setMaintenanceType] = useState(defaultMaintenanceType || "");
  const [odometer, setOdometer] = useState("");
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [description, setDescription] = useState("");
  const [preferredServiceDate, setPreferredServiceDate] = useState("");

  const vehicle = vehicles.find((item) => item.id === vehicleId);

  const remainingMileagePercentage =
    vehicle &&
    vehicle.remainingMileagePercentage !== null &&
    vehicle.remainingMileagePercentage !== undefined &&
    vehicle.remainingMileagePercentage !== ""
      ? Number(vehicle.remainingMileagePercentage)
      : null;
  const serviceMileage =
    vehicle &&
    vehicle.serviceMileage !== null &&
    vehicle.serviceMileage !== undefined &&
    vehicle.serviceMileage !== ""
      ? Number(vehicle.serviceMileage)
      : null;
  const nextServiceOdometer =
    vehicle &&
    vehicle.nextServiceOdometer !== null &&
    vehicle.nextServiceOdometer !== undefined &&
    vehicle.nextServiceOdometer !== ""
      ? Number(vehicle.nextServiceOdometer)
      : null;

  const serviceCondition = vehicle
    ? computeServiceCondition(remainingMileagePercentage, serviceMileage)
    : null;

  const nextServiceOdometerValid =
    vehicle != null &&
    nextServiceOdometer !== null &&
    Number.isFinite(nextServiceOdometer);

  const isPreventiveEligible =
    (serviceCondition === "DUE" || serviceCondition === "OVERDUE") &&
    nextServiceOdometerValid;

  const loggedInDriverEligible =
    loggedInDriver &&
    (loggedInDriver.preferredVehicleId === vehicleId ||
      loggedInDriver.eligibleVehicleIds?.includes(vehicleId));
  const assignedDriver =
    loggedInDriverEligible && loggedInDriver
      ? loggedInDriver
      : !loggedInDriver && vehicle?.assignedDriver
        ? { id: vehicle.assignedDriver.id, name: vehicle.assignedDriver.name }
        : null;
  const effectiveDriverId = assignedDriver?.id || selectedDriverId;

  const eligibleDrivers = vehicle
    ? drivers.filter(
        (driver) =>
          driver.preferredVehicleId === vehicle.id ||
          loggedInDriver?.id === driver.id,
      )
    : [];

  // Reset form state when vehicle selection changes
  useEffect(() => {
    setOdometer("");
    setSelectedDriverId("");
    setDescription("");
    setPreferredServiceDate("");
    if (maintenanceType === "PREVENTIVE" && !isPreventiveEligible) {
      setMaintenanceType("");
    }
  }, [vehicleId, isPreventiveEligible, maintenanceType]);

  // Clear type-specific fields when maintenance type changes
  useEffect(() => {
    if (maintenanceType === "PREVENTIVE") {
      setOdometer("");
      setPreferredServiceDate("");
    }
  }, [maintenanceType]);

  return (
    <form action={createMaintenanceRequestAction} className="space-y-6">
      <input type="hidden" name="driverId" value={effectiveDriverId} />

      {/* ── Request Details ──────────────────────────────────────────────────── */}
      <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
        <h2 className="mb-6 text-base font-semibold text-slate-800 dark:text-slate-100">
          Request Details
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Vehicle <span className="text-red-500">*</span>
            </label>
            <select
              name="vehicleId"
              required
              value={vehicleId}
              onChange={(event) => {
                setVehicleId(event.target.value);
                setOdometer("");
                setSelectedDriverId("");
                setDescription("");
                setPreferredServiceDate("");
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
            >
              <option value="">Select a vehicle...</option>
              {vehicles.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.registrationNumber}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Maintenance Type <span className="text-red-500">*</span>
            </label>
            {isMaintenanceTypeLocked ? (
              <>
                <input type="hidden" name="maintenanceType" value={maintenanceType} />
                <div className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                  {maintenanceType === "CORRECTIVE" ? "Corrective" : "Preventive"}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Maintenance type is pre-selected for this request
                </p>
              </>
            ) : (
              <select
                name="maintenanceType"
                required
                value={maintenanceType}
                onChange={(event) => setMaintenanceType(event.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
              >
                <option value="">Select maintenance type...</option>
                <option value="CORRECTIVE">Corrective</option>
                <option
                  value="PREVENTIVE"
                  disabled={!vehicle || !isPreventiveEligible}
                >
                  {!vehicle
                    ? "Preventive"
                    : isPreventiveEligible
                      ? "Preventive"
                      : `Preventive (not eligible — ${serviceConditionLabel(serviceCondition)})`}
                </option>
              </select>
            )}
          </div>
        </div>

        {vehicle && serviceCondition !== null && maintenanceType === "PREVENTIVE" && (
          <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-3 bg-slate-50 dark:bg-slate-800/50">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Service Condition
            </p>
            <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-300">
              {serviceConditionLabel(serviceCondition)}
            </p>
          </div>
        )}
      </section>

      {vehicle && maintenanceType && (
        <>
          {/* ── Vehicle Information ──────────────────────────────────────────────── */}
          <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <h2 className="mb-6 text-base font-semibold text-slate-800 dark:text-slate-100">
              Vehicle Information
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ReadOnly label="Registration" value={vehicle.registrationNumber} />
              <ReadOnly
                label="Make and model"
                value={[vehicle.make, vehicle.model].filter(Boolean).join(" ") || "—"}
              />
              <ReadOnly label="Vehicle type" value={vehicle.vehicleType || "—"} />
              <ReadOnly
                label="Energy / fuel"
                value={
                  vehicle.powertrainType ||
                  vehicle.fuelType ||
                  "Not configured"
                }
              />
              <ReadOnly label="Vehicle status" value={vehicle.status} />
              <ReadOnly
                label="Latest trusted odometer"
                value={vehicle.currentOdometer ?? "Not recorded"}
              />
              <ReadOnly
                label="Service mileage interval"
                value={vehicle.serviceMileage ?? "Not configured"}
              />
              <ReadOnly
                label="Last service odometer"
                value={vehicle.lastServiceOdometer ?? "Not recorded"}
              />
              <ReadOnly
                label="Next service odometer"
                value={vehicle.nextServiceOdometer ?? "Not recorded"}
              />
              <ReadOnly
                label="Remaining mileage"
                value={vehicle.remainingMileage ?? "Not recorded"}
              />
              <ReadOnly
                label="Remaining mileage %"
                value={
                  vehicle.remainingMileagePercentage
                    ? `${vehicle.remainingMileagePercentage}%`
                    : "Not recorded"
                }
              />
            </div>
          </section>

          {maintenanceType === "PREVENTIVE" ? (
            <>
              {/* ── Preventive Maintenance Details ─────────────────────────────────── */}
              <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
                <h2 className="mb-6 text-base font-semibold text-slate-800 dark:text-slate-100">
                  Preventive Maintenance Details
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Maintenance Description <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      name="description"
                      rows={3}
                      required
                      minLength={3}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                      placeholder="Describe the preventive service to be performed (e.g., oil change, filter replacement, inspection)"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Scheduled Service Date
                    </label>
                    <input
                      name="preferredServiceDate"
                      type="datetime-local"
                      value={preferredServiceDate}
                      onChange={(event) =>
                        setPreferredServiceDate(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    />
                  </div>
                </div>
              </section>

              {/* ── Requester and Driver (Preventive) ──────────────────────────────── */}
              <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
                <h2 className="mb-6 text-base font-semibold text-slate-800 dark:text-slate-100">
                  Requester and Driver
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <ReadOnly label="Requester" value={requesterName} />
                  {assignedDriver ? (
                    <ReadOnly label="Driver" value={assignedDriver.name} />
                  ) : loggedInDriver ? (
                    <ReadOnly
                      label="Driver"
                      value="Not assigned or eligible for this vehicle"
                    />
                  ) : (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Driver (optional)
                      </label>
                      <select
                        value={selectedDriverId}
                        onChange={(event) =>
                          setSelectedDriverId(event.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                      >
                        <option value="">No driver assigned</option>
                        {eligibleDrivers.map((driver) => (
                          <option key={driver.id} value={driver.id}>
                            {driver.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </section>
            </>
          ) : (
            <>
              {/* ── Maintenance Problem (Corrective) ───────────────────────────────── */}
              <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
                <h2 className="mb-6 text-base font-semibold text-slate-800 dark:text-slate-100">
                  Maintenance Problem
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Problem Title <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="title"
                      required
                      minLength={3}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Description
                    </label>
                    <textarea
                      name="description"
                      rows={3}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Issue Category
                    </label>
                    <input
                      name="issueCategory"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Urgency
                    </label>
                    <select
                      name="urgency"
                      defaultValue="MEDIUM"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Current Odometer <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="odometer"
                      type="number"
                      min={vehicle.currentOdometer ?? "0.01"}
                      step="0.01"
                      required
                      value={odometer}
                      onChange={(event) => setOdometer(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Preferred Service Date
                    </label>
                    <input
                      name="preferredServiceDate"
                      type="datetime-local"
                      value={preferredServiceDate}
                      onChange={(event) =>
                        setPreferredServiceDate(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Beneficiary (optional)
                    </label>
                    <select
                      name="beneficiaryId"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                    >
                      <option value="">Same as requester</option>
                      {beneficiaries.map((beneficiary) => (
                        <option key={beneficiary.id} value={beneficiary.id}>
                          {beneficiary.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* ── Requester and Driver (Corrective) ──────────────────────────────── */}
              <section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
                <h2 className="mb-6 text-base font-semibold text-slate-800 dark:text-slate-100">
                  Requester and Driver
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <ReadOnly label="Requester" value={requesterName} />
                  {assignedDriver ? (
                    <ReadOnly label="Driver" value={assignedDriver.name} />
                  ) : loggedInDriver ? (
                    <ReadOnly
                      label="Driver"
                      value="Not assigned or eligible for this vehicle"
                    />
                  ) : (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Driver (optional)
                      </label>
                      <select
                        value={selectedDriverId}
                        onChange={(event) =>
                          setSelectedDriverId(event.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:focus:ring-blue-400"
                      >
                        <option value="">No driver assigned</option>
                        {eligibleDrivers.map((driver) => (
                          <option key={driver.id} value={driver.id}>
                            {driver.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* ── Vehicle History ──────────────────────────────────────────────────── */}
          <details className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm p-6 shadow-sm dark:shadow-lg dark:shadow-black/30">
            <summary className="cursor-pointer text-sm font-semibold text-slate-800 dark:text-slate-100">
              Vehicle maintenance history and schedules
            </summary>
            <div className="mt-4 space-y-4 text-sm">
              <div>
                <p className="font-medium text-slate-700 dark:text-slate-300">Recent maintenance records</p>
                {vehicle.maintenanceRecords.length ? (
                  vehicle.maintenanceRecords.map((record) => (
                    <p key={record.id} className="mt-1 text-slate-600 dark:text-slate-400">
                      {record.title} · {record.maintenanceType} ·{" "}
                      {new Date(record.maintenanceDate).toLocaleDateString()}
                      {record.odometer ? ` · ${record.odometer} km` : ""}
                    </p>
                  ))
                ) : (
                  <p className="mt-1 text-slate-500 dark:text-slate-400">No maintenance records found.</p>
                )}
              </div>
              <div>
                <p className="font-medium text-slate-700 dark:text-slate-300">Maintenance schedules</p>
                {vehicle.maintenanceSchedules.length ? (
                  vehicle.maintenanceSchedules.map((schedule) => (
                    <p key={schedule.id} className="mt-1 text-slate-600 dark:text-slate-400">
                      {schedule.title} · {schedule.status}
                      {schedule.nextServiceDate
                        ? ` · ${new Date(schedule.nextServiceDate).toLocaleDateString()}`
                        : ""}
                    </p>
                  ))
                ) : (
                  <p className="mt-1 text-slate-500 dark:text-slate-400">No maintenance schedules found.</p>
                )}
              </div>
            </div>
          </details>
        </>
      )}

      {/* ── Form Actions ──────────────────────────────────────────────────────── */}
      {vehicle && maintenanceType && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            href="/transport/maintenance/requests"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
          >
            Cancel
          </Link>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-blue-600/75 to-teal-600/75 dark:from-blue-500/75 dark:to-teal-500/75 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:from-blue-600/50 hover:to-teal-600/50 hover:text-white/80 hover:shadow-md"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Create Maintenance Request
          </button>
        </div>
      )}
    </form>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">{label}</p>
      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-sm text-slate-700 dark:text-slate-300">
        {value}
      </div>
    </div>
  );
}
