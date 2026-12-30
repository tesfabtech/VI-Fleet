import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import {
  assertLifecycleStageTransitionWithApproval,
  OperationalLifecycleError,
} from "@/lib/operational-lifecycle";
import {
  validateFuelFinancials,
  validateMaintenancePartsAndTotals,
  validatePhoneNumber,
  validateRequiredEvidenceCategories,
  validateVerificationDecisionReason,
} from "./expenditure-lifecycle";
import { evaluateEvidenceUploadAuthorization } from "./service";

test("validateFuelFinancials uses decimal reconciliation, rounding tolerance, and scope limits", () => {
  const ok = validateFuelFinancials({
    actualLiters: "25.5",
    actualUnitPrice: "102.35",
    actualTotalCost: "2609.93", // 25.5 * 102.35 = 2609.925 -> 2609.93
    approvedTotalCostLimit: new Prisma.Decimal("3000.00"),
  });
  assert.equal(ok.actualTotalCost.toFixed(2), "2609.93");

  assert.throws(
    () =>
      validateFuelFinancials({
        actualLiters: "10",
        actualUnitPrice: "100",
        actualTotalCost: "1050",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "FUEL_FINANCIAL_MISMATCH",
  );

  assert.throws(
    () =>
      validateFuelFinancials({
        actualLiters: "0",
        actualUnitPrice: "100",
        actualTotalCost: "0",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "INVALID_FUEL_QUANTITY",
  );

  assert.throws(
    () =>
      validateFuelFinancials({
        actualLiters: "50",
        actualUnitPrice: "100",
        actualTotalCost: "5000",
        approvedTotalCostLimit: new Prisma.Decimal("4000"),
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "APPROVED_SCOPE_EXCEEDED",
  );
});

test("validateMaintenancePartsAndTotals reconciles line items and grand total", () => {
  const ok = validateMaintenancePartsAndTotals({
    parts: [
      { partName: "Oil Filter", quantity: "1", unitPrice: "450.00", totalPrice: "450.00" },
      { partName: "Engine Oil", quantity: "4", unitPrice: "320.50", totalPrice: "1282.00" },
    ],
    labourCost: "800.00",
    otherCharges: "68.00",
    actualCost: "2600.00",
    approvedCostLimit: new Prisma.Decimal("3000.00"),
  });
  assert.equal(ok.partsTotal.toFixed(2), "1732.00");
  assert.equal(ok.normalizedParts.length, 2);

  // Bad line total
  assert.throws(
    () =>
      validateMaintenancePartsAndTotals({
        parts: [{ partName: "Filter", quantity: "2", unitPrice: "100", totalPrice: "250" }],
        labourCost: "0",
        actualCost: "250",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "PART_TOTAL_MISMATCH",
  );

  // Bad grand total
  assert.throws(
    () =>
      validateMaintenancePartsAndTotals({
        parts: [{ partName: "Filter", quantity: "1", unitPrice: "100", totalPrice: "100" }],
        labourCost: "50",
        actualCost: "200",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "MAINTENANCE_TOTAL_MISMATCH",
  );
});

test("required evidence categories, reasons, phone, and draft-first upload auth", () => {
  assert.throws(
    () =>
      validateRequiredEvidenceCategories({
        domain: "FUEL",
        presentCategories: ["SUPPORTING_DOCUMENT"],
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "MISSING_REQUIRED_EVIDENCE",
  );
  assert.doesNotThrow(() =>
    validateRequiredEvidenceCategories({
      domain: "FUEL",
      presentCategories: ["RECEIPT"],
    }),
  );

  assert.throws(() =>
    validateRequiredEvidenceCategories({
      domain: "MAINTENANCE",
      presentCategories: ["RECEIPT", "BEFORE_IMAGE"],
    }),
  );
  assert.doesNotThrow(() =>
    validateRequiredEvidenceCategories({
      domain: "MAINTENANCE",
      presentCategories: ["RECEIPT", "BEFORE_IMAGE", "AFTER_IMAGE"],
    }),
  );

  assert.equal(validateVerificationDecisionReason("VERIFY", ""), null);
  assert.throws(() => validateVerificationDecisionReason("RETURN", "   "));
  assert.throws(() => validateVerificationDecisionReason("REJECT", ""));
  assert.equal(validateVerificationDecisionReason("RETURN", "Blur image"), "Blur image");

  assert.throws(() => validatePhoneNumber("123", "supplierPhone"));
  assert.equal(validatePhoneNumber("+251911000000", "supplierPhone"), "+251911000000");

  // Draft allowed for owner; SUBMITTED/PENDING blocked
  assert.deepEqual(
    evaluateEvidenceUploadAuthorization({
      actorUserId: "u1",
      actorOrganizationId: "org1",
      targetOrganizationId: "org1",
      reportSubmittedById: "u1",
      reportStatus: "DRAFT",
      reportVerificationStatus: "PENDING",
    }),
    { allowed: true },
  );
  assert.deepEqual(
    evaluateEvidenceUploadAuthorization({
      actorUserId: "u1",
      actorOrganizationId: "org1",
      targetOrganizationId: "org1",
      reportSubmittedById: "u1",
      reportStatus: "SUBMITTED",
      reportVerificationStatus: "PENDING",
    }),
    { allowed: false, reason: "INVALID_STATE" },
  );
  assert.deepEqual(
    evaluateEvidenceUploadAuthorization({
      actorUserId: "u2",
      actorOrganizationId: "org1",
      targetOrganizationId: "org1",
      reportSubmittedById: "u1",
      reportStatus: "DRAFT",
      reportVerificationStatus: "PENDING",
    }),
    { allowed: false, reason: "NOT_SUBMITTER" },
  );
});

test("assertLifecycleStageTransitionWithApproval validates source approval compatibility", () => {
  assert.throws(
    () =>
      assertLifecycleStageTransitionWithApproval({
        from: "AWAITING_EVIDENCE",
        to: "EVIDENCE_SUBMITTED",
        fromApprovalStatus: "PENDING", // invalid source approval status!
        toApprovalStatus: "APPROVED",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "APPROVAL_COMPATIBILITY_VIOLATION",
  );
});
