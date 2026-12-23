import type {
  EnergyCategory,
  EnergyMeasurementUnit,
  EnergyRequestStatus,
  EnergyType,
} from "@prisma/client";

const ENERGY_TYPE_LABELS: Record<EnergyType, string> = {
  PETROL: "Petrol",
  DIESEL: "Diesel",
  ELECTRICITY: "Electricity",
};

export type VehiclePowertrainTypeValue =
  | "PETROL"
  | "DIESEL"
  | "HYBRID"
  | "PLUGIN_HYBRID"
  | "ELECTRIC";

export const POWERTRAIN_LABELS: Record<VehiclePowertrainTypeValue, string> = {
  PETROL: "Petrol",
  DIESEL: "Diesel",
  HYBRID: "Hybrid",
  PLUGIN_HYBRID: "Plug-in Hybrid (PHEV)",
  ELECTRIC: "Fully Electric (EV)",
};

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  FULFILLED: "Fulfilled",
  CANCELLED: "Cancelled",
};

export const UNIT_SHORT_LABELS: Record<string, string> = {
  LITERS: "L",
  KWH: "kWh",
};

const requestStatusStyles: Record<EnergyRequestStatus, string> = {
  PENDING: "bg-amber-100 text-amber-800 border-amber-200",
  APPROVED: "bg-blue-100 text-blue-800 border-blue-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
  FULFILLED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  CANCELLED: "bg-slate-100 text-slate-700 border-slate-200",
};

const energyCategoryStyles: Record<EnergyCategory, string> = {
  FUEL: "bg-orange-100 text-orange-800 border-orange-200",
  ELECTRICITY: "bg-cyan-100 text-cyan-800 border-cyan-200",
};

const powertrainStyles: Record<VehiclePowertrainTypeValue, string> = {
  PETROL: "bg-amber-50 text-amber-800 border-amber-200",
  DIESEL: "bg-slate-100 text-slate-800 border-slate-200",
  HYBRID: "bg-teal-50 text-teal-800 border-teal-200",
  PLUGIN_HYBRID: "bg-indigo-50 text-indigo-800 border-indigo-200",
  ELECTRIC: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

export function EnergyRequestStatusBadge({
  status,
}: {
  status: EnergyRequestStatus;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${requestStatusStyles[status]}`}
    >
      {REQUEST_STATUS_LABELS[status]}
    </span>
  );
}

export function EnergyTypeBadge({
  energyCategory,
  energyType,
}: {
  energyCategory: EnergyCategory;
  energyType: EnergyType;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${energyCategoryStyles[energyCategory]}`}
    >
      {ENERGY_TYPE_LABELS[energyType]}
    </span>
  );
}

export function PowertrainBadge({
  powertrainType,
}: {
  powertrainType: VehiclePowertrainTypeValue | null;
}) {
  if (!powertrainType) {
    return (
      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
        Unconfigured
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${powertrainStyles[powertrainType]}`}
    >
      {POWERTRAIN_LABELS[powertrainType]}
    </span>
  );
}

export function formatEnergyQuantity(
  quantity: number | string | { toString(): string },
  unit: EnergyMeasurementUnit,
): string {
  const num = Number(typeof quantity === "object" ? quantity.toString() : quantity);
  const formatted = Number.isFinite(num)
    ? num.toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 3,
      })
    : String(quantity);
  return `${formatted} ${UNIT_SHORT_LABELS[unit]}`;
}

export function formatCurrencyAmount(
  amount: number | string | { toString(): string } | null | undefined,
): string {
  if (amount === null || amount === undefined) return "—";
  const num = Number(typeof amount === "object" ? amount.toString() : amount);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatEnergyDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "Africa/Addis_Ababa",
  }).format(d);
}

export function formatEnergyDateTime(
  date: Date | string | null | undefined,
): string {
  if (!date) return "—";
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Addis_Ababa",
  }).format(d);
}
