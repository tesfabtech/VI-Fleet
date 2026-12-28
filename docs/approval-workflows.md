# VI-Fleet Configurable Approval Workflows Architecture (Issue #58)

## Overview

VI-Fleet implements multi-tenant, database-authoritative, category-based configurable approval workflows for operational requests (transportation, fuel, and corrective maintenance), extending the versioned workflow engine (`lib/workflow/`) without breaking historical approvals or operational dispatch.

## Core Concepts

### 1. Predefined Operational Request Categories (`lib/workflow/categories.ts`)
Exactly seven centrally defined `TransportationRequestCategory` values exist:
- `NORMAL` — **Normal Request** (`Normal Transportation Request Workflow`)
- `EMERGENCY` — **Emergency Request** (`Emergency Transportation Request Workflow`)
- `EXECUTIVE` — **Executive Request** (`Executive Transportation Request Workflow`)
- `FIELD_OPERATION` — **Field Operation** (`Field Operation Transportation Request Workflow`)
- `LOGISTICS` — **Logistics & Cargo** (`Logistics Transportation Request Workflow`)
- `FUEL_REQUEST` — **Fuel Request** (`Fuel Request Workflow`)
- `MAINTENANCE_REQUEST` — **Corrective Maintenance Request** (`Maintenance Request Workflow`)

Rules:
- Organization administrators cannot create, rename, or delete categories.
- Workflow names are canonical per category and immutable (`trg_protect_approval_workflow_integrity`).
- Maximum 1 non-trashed organization-owned (`ownershipType = ORGANIZATION`) workflow per category (max 7 total).
- Requests persist a typed `TransportationRequest.category` field; legacy rows backfill to `NORMAL`.
- `FUEL_REQUEST` and `MAINTENANCE_REQUEST` (corrective only) require an active dedicated workflow and never fall back to `NORMAL`. Preventive maintenance remains outside this workflow.

### 2. Protected System Default Workflow
Every organization receives an isolated tenant-scoped Protected System Default (`ownershipType = SYSTEM_DEFAULT`, `isSystemDefault = true`) provisioned via `provision_organization_system_default_workflow(UUID)`.
- Organization administrators can inspect stages and duplicate the System Default into an independent category `DRAFT` via `duplicateWorkflowToCategory`.
- Editing, renaming, deactivating, soft-deleting, or permanently deleting a `SYSTEM_DEFAULT` workflow is blocked at both application (`WorkflowProtectedError`) and PostgreSQL trigger layers.

### 3. Mandatory `NORMAL` Lifecycle & Runtime Category Resolution (`lib/workflow/resolution.ts`)
- Until `NORMAL` is published and `ACTIVE`, all requests resolve to the Protected System Default workflow (`SYSTEM_DEFAULT_ONLY`) with no category selector displayed.
- `NORMAL` must be created, published, and `ACTIVE` before creating, publishing, or activating additional categories.
- When `NORMAL` is `ACTIVE` and no additional categories are active (`NORMAL_ONLY`), all eligible requests route through `NORMAL` without showing a category selector.
- When `NORMAL` and at least 1 additional category are `ACTIVE` (`CATEGORY_SELECTOR`), eligible active categories are shown to the requester with `NORMAL` defaulted. Inactive or uncustomized ordinary transportation categories fall back safely to `NORMAL`; `FUEL_REQUEST` and `MAINTENANCE_REQUEST` require active dedicated workflows.
- `NORMAL` cannot be deactivated or moved to Trash while any additional category workflow remains `ACTIVE`.

### 4. Initiating Roles & Role-Only Approval Stages (`lib/workflow/eligibility.ts`)
- Each workflow version stores `restrictToInitiatingRoles` and `ApprovalWorkflowInitiatingRole` rows checked at category selection, submission, and resubmission time (honoring department-scoped assignments).
- Stages support role-based approvers only (`1..3` distinct active organization roles per stage; direct `USER` stage approvers are rejected).
- `ANY_ONE`: First valid eligible approval completes the stage.
- `ALL`: Every assigned role must be satisfied by a distinct eligible approver. A user holding multiple roles counts as 1 person (enforced via exact bipartite matching in `canCoverAllRolesWithDistinctApprovers`).
- Publishing validates that every initiating role and stage role has active eligible users and that `ALL` stages with $k$ roles have at least $k$ distinct eligible users across the stage.

### 5. Immutable Versions, Edit Locking, and Multi-Cycle Resubmission (`lib/workflow/engine.ts`)
- Workflows start in `DRAFT`. Publishing (`PUBLISH`) freezes the `ApprovalWorkflowVersion`, archives prior published versions, and binds active requests to the version they started on (`ApprovalWorkflowInstance.workflowVersionId`).
- Direct editing of a `TransportationRequest` is locked (`canDirectUpdateTransportationRequest`) as soon as an `ApprovalWorkflowInstance` exists.
- `REJECT` terminates the active stage, cycle, and workflow (`REJECTED`).
- `REQUEST_CHANGES` pauses the workflow (`CHANGES_REQUESTED`) and allows dedicated resubmission (`resubmitTransportationRequest` / `resubmitWorkflowInstance`).
- Resubmission preserves all prior cycle decisions untouched, increments `currentCycleNumber` (`ApprovalWorkflowCycle`), and **restarts approval from Stage 1**.
- Final stage approval sets `TransportationRequest.status = APPROVED` and transfers operational control to the Transport Manager.

### 6. Targeted Notifications & Workflow Trash
- `lib/workflow/notifications.ts` writes recipient-targeted, idempotent `Alert` rows (`recipientUserId`, `entityType`, `entityId`, `actionUrl`, `idempotencyKey`) surfaced via `/api/v1/notifications` in `ManagementDashboardShell`.
- Workflows and draft stages use dedicated Workflow Trash (`/organization/workflows/trash`) with `WorkflowConfigAuditEvent` logging and dependency-checked permanent deletion.

## Configurable Final Responsibility & Category Toggle (Issue #83 — Phase 1)

### 1. Definition
**Final Responsibility** is a separately configured organization role (`ApprovalWorkflowVersion.finalResponsibleRoleId`) that makes the final **Approve** or **Reject** decision for `FUEL_REQUEST` and `MAINTENANCE_REQUEST` workflows *after* all configured intermediate approval stages complete.
- It is **not** an intermediate approval stage.
- It is **not** an individual user assignment.
- It does **not** grant unrelated RBAC permissions or operational fulfillment permissions.
- All workflows retain final human oversight. Zero intermediate approval stages are permitted **only** for `FUEL_REQUEST` and `MAINTENANCE_REQUEST` when a valid `finalResponsibleRoleId` is configured (see Phase 2 section below). Transportation workflows must always contain at least one active intermediate approval stage.

### 2. Category Groups & Administration Toggle
On `/organization/workflows`, a presentation-only two-group toggle (`?group=transportation` | `?group=fuel-maintenance`) organizes the seven predefined categories:
- **Transportation (5):** `NORMAL`, `EMERGENCY`, `EXECUTIVE`, `FIELD_OPERATION`, `LOGISTICS` (retains fixed Transport Manager handover; no configurable final responsibility).
- **Fuel & Maintenance (2):** `FUEL_REQUEST`, `MAINTENANCE_REQUEST` (supports independent configurable final responsible role).

### 3. Configuration & Version Immutability
- Administrators **must** configure `finalResponsibleRoleId` per category on `DRAFT` workflow versions via `/organization/workflows/[id]` (visually separate from intermediate approval stages) before publishing or activating a `FUEL_REQUEST` or `MAINTENANCE_REQUEST` workflow.
- Roles are validated server-side to exist, belong to the same organization, be `ACTIVE`, and not be soft-deleted. Cross-organization, inactive, and invalid roles are rejected.
- Attempts to configure `finalResponsibleRoleId` on Transportation categories or the Protected System Default workflow are rejected.
- Published versions remain immutable. Existing workflow instances remain pinned to the `workflowVersionId` they started on, so newer versions do not silently alter pending or historical requests.
- Draft cloning and Fuel/Maintenance workflow duplication preserve `finalResponsibleRoleId` only when the destination category is eligible for final responsibility (never copied into Transportation).

### 4. Runtime Lifecycle & Separation from Fulfillment
- When the last applicable intermediate stage completes on a `FUEL_REQUEST` or `MAINTENANCE_REQUEST`, the pinned `workflowVersion.finalResponsibleRoleId` is loaded and the instance transitions to `FINAL_RESPONSIBILITY_PENDING` (not `APPROVED`).
- If a Fuel or Maintenance workflow version reaches runtime without a configured `finalResponsibleRoleId`, the engine **fails closed** with `WorkflowValidationError` and never silently approves the request.
- Eligible active users holding the configured role in the same organization (excluding the requester and System Administrators) are resolved dynamically at runtime and notified idempotently.
- At decision time, eligibility is revalidated inside a `FOR UPDATE` row-locked transaction with conditional atomic update (`status = FINAL_RESPONSIBILITY_PENDING AND final_decision_at IS NULL`) to prevent duplicate, concurrent, or stale-role decisions.
- Legacy intermediate decision service methods (`approveFuelRequest`, `rejectFuelRequest`, `decideMaintenanceRequest`) explicitly reject `FINAL_RESPONSIBILITY_PENDING` requests with `ConflictError` so final responsibility cannot be bypassed.
- **Fuel lifecycle:** Final approval transitions the `FuelRequest` to `APPROVED` only. Fuel purchase, receipt evidence submission, verification, and fulfillment remain separate operations.
- **Maintenance lifecycle:** Final approval transitions the `MaintenanceRequest` to `APPROVED` only. Scheduling, execution, completion reporting, cost reporting, and verification remain separate operations.
- **Rejection:** Final responsibility rejection transitions the instance and business request to `REJECTED` with a required reason and notifies the requester and prior participating approvers.

### 5. Missing Eligible Users & Recovery
If no eligible active user holds the configured final responsible role when a request enters `FINAL_RESPONSIBILITY_PENDING`:
- The request stays `FINAL_RESPONSIBILITY_PENDING` (never auto-approved, auto-rejected, or reassigned to an unrelated role or System Administrator).
- `finalResponsibilityBlockedReason` is recorded on the instance. Detailed operational warnings and recovery instructions are displayed only to administrators holding `ORG_ROLES_MANAGE`; other viewers see a neutral `"Pending final review"` status.
- An append-only `FINAL_RESPONSIBILITY_NO_ELIGIBLE_USERS` workflow event is recorded.
- Authorized organization administrators are notified idempotently (`WORKFLOW_FINAL_RESPONSIBILITY_MISSING_USERS`).
- When an active assignment for that exact role is later created via `assignRolesToUser()`, `notifyFinalResponsibilityRecoveryForRole()` revalidates eligibility on bounded pending instances (`take: 50`), clears `finalResponsibilityBlockedReason`, and sends idempotent recovery alerts without auto-approving or advancing the workflow.

## Zero-Stage Approval & Direct Handover (Issue #83 — Phase 2)

### Scope
Zero intermediate approval stages (`stages.length === 0`) are permitted **only** for:
- `FUEL_REQUEST`
- `MAINTENANCE_REQUEST`

Transportation categories (`NORMAL`, `EMERGENCY`, `EXECUTIVE`, `FIELD_OPERATION`, `LOGISTICS`) continue to require at least one active intermediate approval stage and retain their fixed Transport Manager handover.

### Behavior
1. **Configuration & Publishing:** A `FUEL_REQUEST` or `MAINTENANCE_REQUEST` draft may be published with zero intermediate approval stages only if a valid, active, same-organization `finalResponsibleRoleId` is configured.
2. **Direct Handover:** On submission (or resubmission), after automatic system validation succeeds, `startWorkflowInstance()` bypasses intermediate stage entry and transitions the workflow instance directly into `FINAL_RESPONSIBILITY_PENDING`.
3. **Fail-Closed Safety:** Requests are never automatically approved, rejected, or completed because a workflow has zero stages. Missing `finalResponsibleRoleId` fails closed with `WorkflowValidationError`, and missing eligible users leave the request in `FINAL_RESPONSIBILITY_PENDING` with operational logging and admin notifications.
4. **Preserved Safeguards:** Self-approval prevention, organization isolation, dynamic role eligibility revalidation, `FOR UPDATE` row locking, idempotent notifications, and append-only audit events remain fully enforced.
5. **Version Pinning:** Existing in-flight workflow instances remain pinned to their original published `workflowVersionId`.

### 6. Audit Events
- Configuration changes record `FINAL_RESPONSIBLE_ROLE_UPDATED` in `WorkflowConfigAuditEvent`.
- Runtime transitions record `FINAL_RESPONSIBILITY_ENTERED`, `FINAL_RESPONSIBILITY_NO_ELIGIBLE_USERS`, `FINAL_RESPONSIBILITY_DECISION_RECORDED`, and `FINAL_RESPONSIBILITY_APPROVED` / `FINAL_RESPONSIBILITY_REJECTED` in `ApprovalWorkflowEvent`.
