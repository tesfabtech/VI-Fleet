import type { TransportationRequestCategory } from "@prisma/client";

export const TRANSPORTATION_REQUEST_CATEGORY_VALUES = [
  "NORMAL",
  "EMERGENCY",
  "EXECUTIVE",
  "FIELD_OPERATION",
  "LOGISTICS",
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
};

export const ADDITIONAL_CATEGORIES: readonly TransportationRequestCategory[] = [
  "EMERGENCY",
  "EXECUTIVE",
  "FIELD_OPERATION",
  "LOGISTICS",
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
