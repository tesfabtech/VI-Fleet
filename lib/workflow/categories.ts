import type { TransportationRequestCategory } from "@prisma/client";

export const TRANSPORTATION_REQUEST_CATEGORY_VALUES = [
  "NORMAL",
  "EMERGENCY",
  "EXECUTIVE",
  "FIELD_OPERATION",
  "LOGISTICS",
  "FUEL_REQUEST",
  "MAINTENANCE_REQUEST",
] as const satisfies readonly TransportationRequestCategory[];

export interface CategoryDefinition {
  category: TransportationRequestCategory;
  label: string;
  shortLabel: string;
  workflowName: string;
  description: string;
  badgeClass: string;
}

export const TRANSPORTATION_REQUEST_CATEGORIES: Record<
  TransportationRequestCategory,
  CategoryDefinition
> = {
  NORMAL: {
    category: "NORMAL",
    label: "Normal Request",
    shortLabel: "Normal",
    workflowName: "Normal Transportation Request Workflow",
    description:
      "Standard day-to-day departmental transportation requests. Required primary organization workflow before enabling other categories.",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  EMERGENCY: {
    category: "EMERGENCY",
    label: "Emergency Request",
    shortLabel: "Emergency",
    workflowName: "Emergency Transportation Request Workflow",
    description:
      "Time-critical urgent or emergency medical, safety, or operational response transportation.",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
  },
  EXECUTIVE: {
    category: "EXECUTIVE",
    label: "Executive Request",
    shortLabel: "Executive",
    workflowName: "Executive Transportation Request Workflow",
    description:
      "Leadership, VIP, board, or official guest transportation requiring executive protocol.",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
  },
  FIELD_OPERATION: {
    category: "FIELD_OPERATION",
    label: "Field Operation",
    shortLabel: "Field Operation",
    workflowName: "Field Operation Transportation Request Workflow",
    description:
      "Site visits, field missions, inspections, and off-campus operational deployments.",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  LOGISTICS: {
    category: "LOGISTICS",
    label: "Logistics & Cargo",
    shortLabel: "Logistics",
    workflowName: "Logistics Transportation Request Workflow",
    description:
      "Equipment delivery, supply runs, cargo movement, and fleet logistics requests.",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  FUEL_REQUEST: {
    category: "FUEL_REQUEST",
    label: "Fuel Request",
    shortLabel: "Fuel",
    workflowName: "Fuel Request Workflow",
    description:
      "Fuel purchase requests for organizational vehicles, including trip-based and daily-operation refueling.",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  MAINTENANCE_REQUEST: {
    category: "MAINTENANCE_REQUEST",
    label: "Corrective Maintenance Request",
    shortLabel: "Corrective Maintenance",
    workflowName: "Maintenance Request Workflow",
    description:
      "Corrective maintenance and repair requests for organizational vehicles. Preventive maintenance remains outside this approval workflow.",
    badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
  },
};

export const TRANSPORTATION_CATEGORY_GROUP = [
  "NORMAL",
  "EMERGENCY",
  "EXECUTIVE",
  "FIELD_OPERATION",
  "LOGISTICS",
] as const satisfies readonly TransportationRequestCategory[];

export const FUEL_MAINTENANCE_CATEGORY_GROUP = [
  "FUEL_REQUEST",
  "MAINTENANCE_REQUEST",
] as const satisfies readonly TransportationRequestCategory[];

export type WorkflowCategoryGroup = "transportation" | "fuel-maintenance";

export function isFinalResponsibilityEligibleCategory(
  category: TransportationRequestCategory | null | undefined,
): category is "FUEL_REQUEST" | "MAINTENANCE_REQUEST" {
  return category === "FUEL_REQUEST" || category === "MAINTENANCE_REQUEST";
}

export function isTransportationCategory(
  category: TransportationRequestCategory | null | undefined,
): boolean {
  return (
    category !== null &&
    category !== undefined &&
    (TRANSPORTATION_CATEGORY_GROUP as readonly string[]).includes(category)
  );
}

export const ADDITIONAL_CATEGORIES: readonly TransportationRequestCategory[] = [
  "EMERGENCY",
  "EXECUTIVE",
  "FIELD_OPERATION",
  "LOGISTICS",
  "FUEL_REQUEST",
  "MAINTENANCE_REQUEST",
];

export const SYSTEM_DEFAULT_WORKFLOW_NAME = "VI-Fleet System Default Workflow";

export function isValidTransportationRequestCategory(
  value: unknown,
): value is TransportationRequestCategory {
  return (
    typeof value === "string" &&
    (TRANSPORTATION_REQUEST_CATEGORY_VALUES as readonly string[]).includes(
      value.trim().toUpperCase(),
    )
  );
}

export function parseTransportationRequestCategory(
  value: unknown,
): TransportationRequestCategory | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return isValidTransportationRequestCategory(normalized) ? normalized : null;
}

export function getCanonicalWorkflowNameForCategory(
  category: TransportationRequestCategory,
): string {
  return TRANSPORTATION_REQUEST_CATEGORIES[category].workflowName;
}

export function getCategoryDefinition(
  category: TransportationRequestCategory,
): CategoryDefinition {
  return TRANSPORTATION_REQUEST_CATEGORIES[category];
}
