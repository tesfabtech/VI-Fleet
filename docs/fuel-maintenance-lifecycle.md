# Fuel & Maintenance Operational Lifecycle (Issue #87)

This guide documents the implemented post-approval operational lifecycle for **Fuel** and **Maintenance** requests in VI-Fleet.

## 1. Architecture & Lifecycle Boundaries

- **Issue #83 approval workflows** remain the single approval engine (`lib/workflow/engine.ts`). Transportation requests are unchanged.
- **Operational lifecycle stages** (`OperationalLifecycleStage` in `prisma/schema.prisma`, transitions in `lib/operational-lifecycle/transitions.ts`) are tracked separately from approval status:
  - `APPROVAL_PENDING` → `READY_FOR_EXECUTION` → `IN_EXECUTION` → `AWAITING_EVIDENCE` → `EVIDENCE_SUBMITTED` → `EVIDENCE_RETURNED` → `EVIDENCE_VERIFIED` → `REPORTING_PENDING` → `CLOSED` (plus terminal `REJECTED` and `CANCELLED`).
- Final approval authorizes operational execution — it does **not** fulfill or close a request.
- Evidence rejection (`EVIDENCE_SUBMITTED` → `REJECTED`) never reverses or mutates the original approval decision.
- `EVIDENCE_VERIFIED` cannot jump directly to `CLOSED`; closure requires `REPORTING_PENDING` and verified completion of all required in-app report distributions.

## 2. Classifications

- **Fuel (`FuelRequestType`):** `TRIP_BASED` and `DAILY_OPERATION`.
- **Maintenance (`MaintenanceType`):** `CORRECTIVE` (uses Issue #83 approval workflow) and `PREVENTIVE` (scheduled occurrence authorized operationally by the Transport Manager).

## 3. Roles, Responsibilities & RBAC

- `OperationalResponsibilityConfig` configures organization-wide roles (`departmentId = null`) for:
  - `EVIDENCE_VERIFICATION` (verifier role fallback if no workflow-instance snapshot overrides it).
  - `PREVENTIVE_AUTHORIZATION`.
  - `REPORT_RECIPIENT` (receives immutable Verification Reports via in-app `Alert`).
- **Active RBAC only:** Admin checks across Verification Reports, Approval Certificates, settings, and recovery actions require active org-scoped `BUILT_IN` `ORG_ADMIN` / `VICE_ORG_ADMIN` assignments (`context.assignments`), never stale `legacyRole`.
- **Separation of duties:** Original requesters/submitters cannot verify their own evidence (`evaluateEvidenceVerifierEligibility`).

## 4. Three Distinct Immutable Documents

| Document | When Issued | Purpose | Route |
|---|---|---|---|
| **Approval Certificate** (`ApprovalCertificate`) | Atomically on `WORKFLOW_APPROVED` (Fuel & Maintenance) | Immutable final-approval scope, approver chain, mode (`HUMAN_APPROVAL`, `OPTIONAL_STAGE_SKIPPED`, `AUTO_APPROVED`), versioned V1/V2+ on amendments | `/transport/approval-certificates/[id]` |
| **Preventive Work Order** (`MaintenanceScheduleOccurrence.workOrderSnapshot`) | On Transport Manager operational authorization of a due preventive occurrence | Immutable work order instructions, driver/executor assignment, and vehicle snapshot | `/transport/maintenance/work-orders/[id]` |
| **Verification Report** (`ExpenditureVerificationReport`) | Atomically on `VERIFY` decision after evidence submission | Immutable comparison of approved scope, approval chain, accepted evidence revision, parts/labor, attachments, and verifier decision | `/transport/verification-reports/[id]` |

All three are protected against mutation/deletion at the PostgreSQL trigger level (`BEFORE UPDATE OR DELETE`).

## 5. Preventive Scheduling, Execution & Vehicle Status Rules

- Due preventive schedules create idempotent occurrences (`scheduleId`, `cycleSequence`) without auto-authorizing execution (`lib/maintenance/preventive-due-processor.ts`, `lib/operational-lifecycle/occurrences.ts`).
- Driver attribution is resolved from the current active vehicle assignment (`lib/maintenance/driver-resolution.ts`).
- Execution `STARTED` and `FINISHED` events require Transport Manager confirmation or rejection with mandatory reasons (`lib/maintenance/execution-event-service.ts`).
- `applyConfirmedEventInTx` locks `maintenance_requests ... FOR UPDATE` and rejects events against `CLOSED` requests (`REQUEST_ALREADY_CLOSED`, 409).
- `Vehicle.status` and `Vehicle.availability` remain strictly separate (`lib/maintenance/vehicle-status.ts`). Expenditure closure never modifies vehicle status or availability.

## 6. Evidence Submission & Verification

- Original requester creates drafts, uploads categorized private attachments (Supabase Storage, short-lived signed URLs via `/api/v1/transport/evidence/[id]`), and submits immutable revisions (`lib/evidence/report-revision-service.ts`).
- **Fuel requirements:** receipt, actual liters, unit price, total cost, station/supplier name & phone, transaction date, trip/daily context.
- **Maintenance requirements:** receipt, written work report, individual parts & prices, labor cost, service provider name & phone, before/after images, days in garage.
- Verifier actions: `VERIFY`, `RETURN`, `REJECT` (mandatory reasons for return/reject).
- Exact-revision recipients of an immutable Verification Report can download attachments referenced by that exact report's snapshot via `getEvidenceSignedUrl`.

## 7. Verification Report Distribution, Retries & Automatic Closure

- **Channel:** In-app `Alert` only (`EXPENDITURE_VERIFICATION_REPORT_DISTRIBUTED`). Zero email distribution for reports.
- **Queue & worker:** `lib/evidence/report-distribution-service.ts` uses `FOR UPDATE SKIP LOCKED`, lease expiry, exponential backoff (30s base, 1h cap, 5 max attempts), stale worker fencing (H1), expired final-attempt recovery (H2), and missing-recipient/permanent-failure admin alert recovery.
- **Automatic closure:** `lib/evidence/expenditure-closure-service.ts` locks the parent request (`FOR UPDATE`), revalidates all linked `ExpenditureVerificationReport` rows and the latest accepted revision inside the transaction, and transitions only when every required distribution is `DELIVERED` (`requiredTotal > 0`, `missingRecipients === false`):
  - **Fuel:** `PURCHASED` + `REPORTING_PENDING` → `FULFILLED` + `CLOSED`.
  - **Maintenance:** `APPROVED` + `COMPLETED` + `REPORTING_PENDING` → `APPROVED` + `COMPLETED` + `CLOSED`.
- **Recovery sweep:** `sweepReadyReportsForClosure` uses immutable `id` ascending keyset pagination so permanently blocked rows cannot starve eligible rows.
- **Post-closure guards:** Explicit `lifecycleStage === "CLOSED"` checks on `completeMaintenanceRequest`, `scheduleMaintenanceRequest`, `cancelMaintenanceRequest`, `cancelFuelRequest`, `applyConfirmedEventInTx`, `submitCorrectiveCompletionAction`, and `createFuelPurchaseReport`.

## 8. Admin Configuration & Recovery Controls

- **`REPORT_RECIPIENT` config:** `/organization/settings` (`components/evidence/report-recipient-config-card.tsx` → `configureReportRecipientRoleAction` → `upsertOperationalResponsibilityConfig`).
- **Manual retry (`FAILED_PERMANENT` only):** `/transport/verification-reports/[id]` (`retryFailedReportDistributionAction`). Atomically increments `max_attempts` by `+1` without resetting `attempt_count`, preserving append-only attempt history and `alert_idempotency_key`.
- **Missing-recipient recovery:** `/transport/verification-reports/[id]` (`enqueueMissingReportDistributionsAction`) locks the report `FOR UPDATE` and calls `enqueueReportDistributionsInTx` (`skipDuplicates: true`).

## 9. Testing & Environment Rules

- **Never** run integration tests or migrations against `vi_fleet` or production. Always explicitly target `vi_fleet_phase5_test`.
- **Safe unit suite (no DB writes):**
  ```powershell
  node --import tsx --test lib/workflow/approval-certificate.test.ts lib/evidence/task4-4-batch3b-ui.test.ts lib/evidence/task4-4-batch3a-recovery.test.ts lib/evidence/task4-4-batch2-cross-linking.test.ts lib/evidence/task4-4-verification-report-ui.test.ts lib/evidence/task4-2-distribution.test.ts lib/operational-lifecycle/lifecycle-foundation.test.ts
  ```
- **Note on Windows tooling:** `npx tsc --noEmit` and `npx eslint` are known to stall on Windows in this repository; run them in Linux CI before merging.
