"use client";

import { useState } from "react";

export interface PartRowDraft {
  partName: string;
  partNumber: string;
  quantity: string;
  unitPrice: string;
  notes: string;
}

function parseAmount(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export default function MaintenancePartsEditor({
  initialParts,
  initialLabourCost,
  initialOtherCharges,
}: {
  initialParts: PartRowDraft[];
  initialLabourCost: string;
  initialOtherCharges: string;
}) {
  const [rows, setRows] = useState<PartRowDraft[]>(
    initialParts.length > 0
      ? initialParts
      : [{ partName: "", partNumber: "", quantity: "1", unitPrice: "0", notes: "" }],
  );
  const [labourCost, setLabourCost] = useState(initialLabourCost || "0");
  const [otherCharges, setOtherCharges] = useState(initialOtherCharges || "0");

  const normalized = rows
    .filter((r) => r.partName.trim().length > 0)
    .map((r) => {
      const qty = parseAmount(r.quantity);
      const price = parseAmount(r.unitPrice);
      const total = round2(qty * price);
      return {
        partName: r.partName.trim(),
        partNumber: r.partNumber.trim() || null,
        quantity: r.quantity || "0",
        unitPrice: r.unitPrice || "0",
        totalPrice: total.toFixed(2),
        notes: r.notes.trim() || null,
      };
    });

  const partsTotal = round2(
    normalized.reduce((acc, r) => acc + parseAmount(r.totalPrice), 0),
  );
  const grandTotal = round2(
    partsTotal + parseAmount(labourCost) + parseAmount(otherCharges),
  );

  function updateRow(idx: number, key: keyof PartRowDraft, val: string) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)));
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
      <input type="hidden" name="partsJson" value={JSON.stringify(normalized)} />
      <input type="hidden" name="labourCost" value={labourCost} />
      <input type="hidden" name="otherCharges" value={otherCharges} />
      <input type="hidden" name="actualCost" value={grandTotal.toFixed(2)} />

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">
          Parts Purchased / Used (Line Items)
        </h3>
        <button
          type="button"
          onClick={() =>
            setRows((prev) => [
              ...prev,
              { partName: "", partNumber: "", quantity: "1", unitPrice: "0", notes: "" },
            ])
          }
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          + Add Part
        </button>
      </div>

      <div className="space-y-2">
        {rows.map((row, idx) => {
          const lineTotal = round2(
            parseAmount(row.quantity) * parseAmount(row.unitPrice),
          ).toFixed(2);
          return (
            <div
              key={idx}
              className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 bg-white p-2 sm:grid-cols-12"
            >
              <input
                placeholder="Part name *"
                value={row.partName}
                onChange={(e) => updateRow(idx, "partName", e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-4"
              />
              <input
                placeholder="Part #"
                value={row.partNumber}
                onChange={(e) => updateRow(idx, "partNumber", e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-2"
              />
              <input
                type="number"
                step="0.001"
                min="0.001"
                placeholder="Qty"
                value={row.quantity}
                onChange={(e) => updateRow(idx, "quantity", e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-2"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Unit price"
                value={row.unitPrice}
                onChange={(e) => updateRow(idx, "unitPrice", e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-2"
              />
              <div className="flex items-center justify-between gap-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">{lineTotal}</span>
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                  className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-xs text-rose-700 hover:bg-rose-100"
                >
                  &times;
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Parts Total</label>
          <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold">
            {partsTotal.toFixed(2)}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Labour Cost *</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={labourCost}
            onChange={(e) => setLabourCost(e.target.value)}
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Other Charges</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={otherCharges}
            onChange={(e) => setOtherCharges(e.target.value)}
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Reconciled Total</label>
          <div className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-900">
            {grandTotal.toFixed(2)}
          </div>
        </div>
      </div>
    </div>
  );
}
