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
