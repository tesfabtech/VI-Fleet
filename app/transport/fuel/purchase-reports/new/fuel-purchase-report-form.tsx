"use client";

import Link from "next/link";
import { useState } from "react";
import { submitFuelPurchaseReportAction } from "./actions";

type FuelRequest = {
  id: string;
  vehicleId: string;
  vehicleRegistration: string | null;
  estimatedLiters: string;
  estimatedTotalCost: string;
};

export default function FuelPurchaseReportForm({
  fuelRequests,
  initialFuelRequestId,
}: {
  fuelRequests: FuelRequest[];
  initialFuelRequestId: string;
}) {
  const initialRequest =
    fuelRequests.find((request) => request.id === initialFuelRequestId) ??
    fuelRequests[0];
  const [fuelRequestId, setFuelRequestId] = useState(initialRequest?.id ?? "");
  const [actualLiters, setActualLiters] = useState("");
  const [actualUnitPrice, setActualUnitPrice] = useState("");

  const selectedRequest =
    fuelRequests.find((request) => request.id === fuelRequestId) ?? null;
  const calculatedTotal =
    actualLiters && actualUnitPrice
      ? Number(actualLiters) * Number(actualUnitPrice)
      : null;

  return (
    <form action={submitFuelPurchaseReportAction} className="space-y-4">
      <input type="hidden" name="vehicleId" value={selectedRequest?.vehicleId ?? ""} />
      <input
        type="hidden"
        name="actualTotalCost"
        value={calculatedTotal !== null ? calculatedTotal.toFixed(2) : ""}
      />

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Purchase Details
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Approved Fuel Request *
            </label>
            <select
              name="fuelRequestId"
              required
              value={fuelRequestId}
              onChange={(event) => {
                setFuelRequestId(event.target.value);
                setActualLiters("");
                setActualUnitPrice("");
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select an approved fuel request...</option>
              {fuelRequests.map((request) => (
                <option key={request.id} value={request.id}>
                  {request.vehicleRegistration ?? "Unknown vehicle"} ·{" "}
                  {Number(request.estimatedLiters).toFixed(3)} L estimated
                </option>
              ))}
            </select>
          </div>

          <ReadOnly
            label="Vehicle"
            value={selectedRequest?.vehicleRegistration ?? "Select a fuel request"}
          />

          <TextInput label="Fuel Record ID (optional)" name="fuelRecordId" />

          <NumberInput
            label="Actual Liters *"
            name="actualLiters"
            value={actualLiters}
            onChange={setActualLiters}
            step="0.001"
            min="0.001"
          />

          <NumberInput
            label="Actual Unit Price *"
            name="actualUnitPrice"
            value={actualUnitPrice}
            onChange={setActualUnitPrice}
            step="0.0001"
            min="0"
          />

          <ReadOnly
            label="Actual Total Cost"
            value={
              calculatedTotal === null
                ? "Enter liters and unit price"
                : calculatedTotal.toFixed(2)
            }
          />

          <NumberInput
            label="Actual Odometer (optional)"
            name="actualOdometer"
            step="0.01"
            min="0"
          />

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Transaction Date
            </label>
            <input
              name="transactionDate"
              type="datetime-local"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <TextInput
            label="Station / Supplier Name *"
            name="stationProvider"
            placeholder="e.g., Shell, Total"
            required
          />
          <TextInput
            label="Supplier Phone Number *"
            name="supplierPhone"
            placeholder="e.g., +251911223344"
            required
          />
          <TextInput
            label="Receipt Number (optional)"
            name="receiptNumber"
            placeholder="Receipt #"
          />
          <TextInput
            label="Payment Reference (optional)"
            name="paymentReference"
            placeholder="Transaction ref"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Link
          href="/transport/fuel/purchase-reports"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={!selectedRequest}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Save Draft &amp; Continue to Evidence
        </button>
      </div>
    </form>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-slate-700">{label}</p>
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        {value}
      </div>
    </div>
  );
}

function TextInput({
  label,
  name,
  placeholder,
  required,
}: {
  label: string;
  name: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-slate-700">
        {label}
      </label>
      <input
        name={name}
        required={required}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
      />
    </div>
  );
}

function NumberInput({
  label,
  name,
  value,
  onChange,
  step,
  min,
}: {
  label: string;
  name: string;
  value?: string;
  onChange?: (value: string) => void;
  step: string;
  min: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-slate-700">
        {label}
      </label>
      <input
        name={name}
        type="number"
        step={step}
        min={min}
        required={label.includes("*")}
        value={value}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
      />
    </div>
  );
}
