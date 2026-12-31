import {
  Prisma,
  type ExpenditureEvidenceCategory,
  type ExpenditureVerificationAction,
} from "@prisma/client";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";

/**
 * Explicit currency rounding tolerance for decimal reconciliation checks.
 * Never uses floating-point arithmetic.
 */
export const MONEY_RECONCILIATION_TOLERANCE = new Prisma.Decimal("0.01");

export const FUEL_ALLOWED_EVIDENCE_CATEGORIES: ReadonlySet<ExpenditureEvidenceCategory> =
  new Set(["RECEIPT", "SUPPORTING_DOCUMENT"]);

export const MAINTENANCE_ALLOWED_EVIDENCE_CATEGORIES: ReadonlySet<ExpenditureEvidenceCategory> =
  new Set([
    "RECEIPT",
    "BEFORE_IMAGE",
    "AFTER_IMAGE",
    "WORK_REPORT",
    "SUPPORTING_DOCUMENT",
  ]);

export const FUEL_REQUIRED_EVIDENCE_CATEGORIES: readonly ExpenditureEvidenceCategory[] =
  ["RECEIPT"];

export const MAINTENANCE_REQUIRED_EVIDENCE_CATEGORIES: readonly ExpenditureEvidenceCategory[] =
  ["RECEIPT", "BEFORE_IMAGE", "AFTER_IMAGE"];

export interface MaintenancePartLineInput {
  partName: string;
  partNumber?: string | null;
  quantity: number | string | Prisma.Decimal;
  unitPrice: number | string | Prisma.Decimal;
  totalPrice: number | string | Prisma.Decimal;
  notes?: string | null;
}

export function toDecimal(
  value: number | string | Prisma.Decimal,
  fieldName: string,
): Prisma.Decimal {
  try {
    const dec = new Prisma.Decimal(value);
    if (!dec.isFinite()) {
      throw new Error("Non-finite");
    }
    return dec;
  } catch {
    throw new OperationalLifecycleError(
      `${fieldName} must be a valid finite decimal number.`,
      "INVALID_DECIMAL",
      400,
    );
  }
}

/**
 * Validates that Fuel actualLiters * actualUnitPrice reconciles with actualTotalCost
 * using Decimal arithmetic within MONEY_RECONCILIATION_TOLERANCE (0.01).
 */
export function validateFuelFinancials(params: {
  actualLiters: number | string | Prisma.Decimal;
  actualUnitPrice: number | string | Prisma.Decimal;
  actualTotalCost: number | string | Prisma.Decimal;
  approvedTotalCostLimit?: Prisma.Decimal | null;
  tolerance?: Prisma.Decimal;
}): {
  actualLiters: Prisma.Decimal;
  actualUnitPrice: Prisma.Decimal;
  actualTotalCost: Prisma.Decimal;
} {
  const tolerance = params.tolerance ?? MONEY_RECONCILIATION_TOLERANCE;
  const actualLiters = toDecimal(params.actualLiters, "actualLiters");
  const actualUnitPrice = toDecimal(params.actualUnitPrice, "actualUnitPrice");
  const actualTotalCost = toDecimal(params.actualTotalCost, "actualTotalCost");

  if (actualLiters.lte(0)) {
    throw new OperationalLifecycleError(
      "actualLiters must be greater than zero.",
      "INVALID_FUEL_QUANTITY",
      400,
    );
  }
  if (actualUnitPrice.isNegative()) {
    throw new OperationalLifecycleError(
      "actualUnitPrice must be non-negative.",
      "INVALID_FUEL_UNIT_PRICE",
      400,
    );
  }
  if (actualTotalCost.isNegative()) {
    throw new OperationalLifecycleError(
      "actualTotalCost must be non-negative.",
      "INVALID_FUEL_TOTAL_COST",
      400,
    );
  }

  const expected = actualLiters.mul(actualUnitPrice).toDecimalPlaces(2);
  const diff = expected.sub(actualTotalCost.toDecimalPlaces(2)).abs();
  if (diff.gt(tolerance)) {
    throw new OperationalLifecycleError(
      `actualTotalCost (${actualTotalCost.toFixed(2)}) does not reconcile with actualLiters * actualUnitPrice (${expected.toFixed(2)}).`,
      "FUEL_FINANCIAL_MISMATCH",
      400,
    );
  }

  if (
    params.approvedTotalCostLimit !== undefined &&
    params.approvedTotalCostLimit !== null &&
    actualTotalCost.gt(params.approvedTotalCostLimit)
  ) {
    throw new OperationalLifecycleError(
      `Actual fuel total (${actualTotalCost.toFixed(2)}) exceeds the approved limit (${params.approvedTotalCostLimit.toFixed(2)}).`,
      "APPROVED_SCOPE_EXCEEDED",
      422,
    );
  }

  return { actualLiters, actualUnitPrice, actualTotalCost };
}

/**
 * Validates individual maintenance part line items and reconciles aggregate
 * parts + labour + otherCharges against actualTotalCost using Decimal arithmetic.
 */
export function validateMaintenancePartsAndTotals(params: {
  parts: MaintenancePartLineInput[];
  labourCost: number | string | Prisma.Decimal;
  otherCharges?: number | string | Prisma.Decimal | null;
  actualCost: number | string | Prisma.Decimal;
  approvedCostLimit?: Prisma.Decimal | null;
  tolerance?: Prisma.Decimal;
}): {
  normalizedParts: Array<{
    partName: string;
    partNumber: string | null;
    quantity: Prisma.Decimal;
    unitPrice: Prisma.Decimal;
    totalPrice: Prisma.Decimal;
    notes: string | null;
  }>;
  partsTotal: Prisma.Decimal;
  labourCost: Prisma.Decimal;
  otherCharges: Prisma.Decimal;
  actualCost: Prisma.Decimal;
} {
  const tolerance = params.tolerance ?? MONEY_RECONCILIATION_TOLERANCE;
  const labourCost = toDecimal(params.labourCost, "labourCost");
  const otherCharges =
    params.otherCharges !== null && params.otherCharges !== undefined
      ? toDecimal(params.otherCharges, "otherCharges")
      : new Prisma.Decimal(0);
  const actualCost = toDecimal(params.actualCost, "actualCost");

  if (labourCost.isNegative()) {
    throw new OperationalLifecycleError(
      "labourCost must be non-negative.",
      "INVALID_LABOUR_COST",
      400,
    );
  }
  if (otherCharges.isNegative()) {
    throw new OperationalLifecycleError(
      "otherCharges must be non-negative.",
      "INVALID_OTHER_CHARGES",
      400,
    );
  }
  if (actualCost.isNegative()) {
    throw new OperationalLifecycleError(
      "actualCost must be non-negative.",
      "INVALID_ACTUAL_COST",
      400,
    );
  }

  let partsTotal = new Prisma.Decimal(0);
  const normalizedParts = params.parts.map((part, idx) => {
    const partName = part.partName?.trim();
    if (!partName) {
      throw new OperationalLifecycleError(
        `Part line item #${idx + 1} is missing partName.`,
        "INVALID_PART_ITEM",
        400,
      );
    }
    const quantity = toDecimal(part.quantity, `parts[${idx}].quantity`);
    const unitPrice = toDecimal(part.unitPrice, `parts[${idx}].unitPrice`);
    const totalPrice = toDecimal(part.totalPrice, `parts[${idx}].totalPrice`);

    if (quantity.lte(0)) {
      throw new OperationalLifecycleError(
        `Part "${partName}" quantity must be greater than zero.`,
        "INVALID_PART_QUANTITY",
        400,
      );
    }
    if (unitPrice.isNegative() || totalPrice.isNegative()) {
      throw new OperationalLifecycleError(
        `Part "${partName}" prices must be non-negative.`,
        "INVALID_PART_PRICE",
        400,
      );
    }

    const expectedLine = quantity.mul(unitPrice).toDecimalPlaces(2);
    const lineDiff = expectedLine.sub(totalPrice.toDecimalPlaces(2)).abs();
    if (lineDiff.gt(tolerance)) {
      throw new OperationalLifecycleError(
        `Part "${partName}" total (${totalPrice.toFixed(2)}) does not reconcile with quantity * unitPrice (${expectedLine.toFixed(2)}).`,
        "PART_TOTAL_MISMATCH",
        400,
      );
    }

    partsTotal = partsTotal.add(totalPrice);
    return {
      partName: partName.slice(0, 200),
      partNumber: part.partNumber?.trim().slice(0, 100) || null,
      quantity,
      unitPrice,
      totalPrice,
      notes: part.notes?.trim().slice(0, 500) || null,
    };
  });

  const expectedGrandTotal = partsTotal
    .add(labourCost)
    .add(otherCharges)
    .toDecimalPlaces(2);
  const totalDiff = expectedGrandTotal.sub(actualCost.toDecimalPlaces(2)).abs();
  if (totalDiff.gt(tolerance)) {
    throw new OperationalLifecycleError(
      `actualCost (${actualCost.toFixed(2)}) does not reconcile with parts + labour + otherCharges (${expectedGrandTotal.toFixed(2)}).`,
      "MAINTENANCE_TOTAL_MISMATCH",
      400,
    );
  }

  if (
    params.approvedCostLimit !== undefined &&
    params.approvedCostLimit !== null &&
    actualCost.gt(params.approvedCostLimit)
  ) {
    throw new OperationalLifecycleError(
      `Actual maintenance cost (${actualCost.toFixed(2)}) exceeds the approved limit (${params.approvedCostLimit.toFixed(2)}).`,
      "APPROVED_SCOPE_EXCEEDED",
      422,
    );
  }

  return { normalizedParts, partsTotal, labourCost, otherCharges, actualCost };
}

export function validateRequiredEvidenceCategories(params: {
  domain: "FUEL" | "MAINTENANCE";
  presentCategories: Iterable<ExpenditureEvidenceCategory>;
}): void {
  const present = new Set(params.presentCategories);
  const required =
    params.domain === "FUEL"
      ? FUEL_REQUIRED_EVIDENCE_CATEGORIES
      : MAINTENANCE_REQUIRED_EVIDENCE_CATEGORIES;

  const missing = required.filter((cat) => !present.has(cat));
  if (missing.length > 0) {
    throw new OperationalLifecycleError(
      `Missing required evidence attachments: ${missing.join(", ")}.`,
      "MISSING_REQUIRED_EVIDENCE",
      400,
    );
  }
}

export function validateVerificationDecisionReason(
  action: ExpenditureVerificationAction,
  reason?: string | null,
): string | null {
  const trimmed = reason?.trim() || "";
  if ((action === "RETURN" || action === "REJECT") && !trimmed) {
    throw new OperationalLifecycleError(
      `A non-empty reason is required when action is ${action}.`,
      "DECISION_REASON_REQUIRED",
      400,
    );
  }
  return trimmed || null;
}

export function validatePhoneNumber(
  phone: string | null | undefined,
  fieldName: string,
): string {
  const trimmed = phone?.trim() || "";
  if (!trimmed || trimmed.length < 7 || trimmed.length > 50) {
    throw new OperationalLifecycleError(
      `${fieldName} is required and must be between 7 and 50 characters.`,
      "INVALID_PHONE_NUMBER",
      400,
    );
  }
  return trimmed;
}
