"use client";

import { useState } from "react";
import {
  StageApprovalPolicy,
  WorkflowOwnershipType,
  WorkflowStatus,
  WorkflowVersionStatus,
} from "@prisma/client";
import {
  activateWorkflowAction,
  addStageAction,
  createDraftFromVersionAction,
  deactivateWorkflowAction,
  duplicateWorkflowAction,
  hardDeleteStageAction,
  hardDeleteWorkflowAction,
  moveStageAction,
  publishWorkflowAction,
  removeStageAction,
  setFinalResponsibleRoleAction,
  setInitiatingRolesAction,
  softDeleteWorkflowAction,
  updateStageAction,
  updateWorkflowDescriptionAction,
} from "./actions";

// ============================================================
// BADGES
// ============================================================

export function WorkflowStatusBadge({ status }: { status: WorkflowStatus }) {
  if (status === "ACTIVE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
        Active
      </span>
    );
  }
  if (status === "DRAFT") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800">
        <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
        Draft
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      Inactive
    </span>
  );
}

export function OwnershipBadge({
  ownershipType,
}: {
  ownershipType: WorkflowOwnershipType;
}) {
  if (ownershipType === "SYSTEM_DEFAULT") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
        VI-Fleet System Default (Protected)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
      Organization Custom
    </span>
  );
}

export function VersionStatusBadge({ status }: { status: WorkflowVersionStatus }) {
  switch (status) {
    case "DRAFT":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-600 animate-pulse" />
          Draft
        </span>
      );
    case "PUBLISHED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
          Published
        </span>
      );
    case "ARCHIVED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
          Archived
        </span>
      );
    default:
      return null;
  }
}

export function ApprovalPolicyBadge({ policy }: { policy: StageApprovalPolicy }) {
  if (policy === "ALL") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
        ALL (All roles must approve)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800">
      ANY_ONE (Any role approves)
    </span>
  );
}

// ============================================================
// SHARED TYPES
// ============================================================

export interface AvailableRole {
  id: string;
  name: string;
  slug: string;
  roleType: string;
  scopeAllowed: string;
  description?: string | null;
  activeUserCount?: number;
}

export interface StageApproverView {
  id: string;
  approverType: string;
  roleId: string | null;
  userId: string | null;
  role: { id: string; name: string; slug: string; scopeAllowed: string } | null;
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
  } | null;
}

export interface StageView {
  id: string;
  name: string;
  description: string | null;
  stageOrder: number;
  isOptional: boolean;
  approvalPolicy: StageApprovalPolicy;
  requiredPermissionCode: string | null;
  approvers: StageApproverView[];
}

export interface CategoryOption {
  category: string;
  label: string;
}

// ============================================================
// ROLE-ONLY STAGE APPROVER PICKER
// ============================================================

function RoleStagePicker({
  availableRoles,
  selectedRoleIds,
  onChange,
}: {
  availableRoles: AvailableRole[];
  selectedRoleIds: string[];
  onChange: (nextIds: string[]) => void;
}) {
  const [roleToAdd, setRoleToAdd] = useState("");
  const remaining = availableRoles.filter((r) => !selectedRoleIds.includes(r.id));

  function handleAdd() {
    if (!roleToAdd || selectedRoleIds.length >= 3) return;
    if (!selectedRoleIds.includes(roleToAdd)) {
      onChange([...selectedRoleIds, roleToAdd]);
    }
    setRoleToAdd("");
  }

  return (
    <div className="space-y-2.5 border-t border-slate-100 pt-4">
      <div className="flex items-center justify-between">
        <div>
          <label className="block text-sm font-semibold text-slate-900">
            Stage Approver Roles <span className="text-red-600">*</span>
          </label>
          <p className="text-xs text-slate-500">
            Select 1 to 3 active roles. Department-scoped roles evaluate strictly against the request&apos;s department.
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
          {selectedRoleIds.length} / 3 roles
        </span>
      </div>

      {selectedRoleIds.length > 0 && (
        <div className="space-y-1.5">
          {selectedRoleIds.map((rid) => {
            const roleObj = availableRoles.find((r) => r.id === rid);
            return (
              <div
                key={rid}
                className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-indigo-950">
                    {roleObj?.name ?? rid}
                  </span>
                  {roleObj && (
                    <span className="ml-2 text-indigo-700">
                      ({roleObj.roleType} • Scope: {roleObj.scopeAllowed}
                      {typeof roleObj.activeUserCount === "number"
                        ? ` • ${roleObj.activeUserCount} active user(s)`
                        : ""}
                      )
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChange(selectedRoleIds.filter((id) => id !== rid))
                  }
                  className="font-medium text-red-600 hover:text-red-800"
                >
                  Remove
                </button>
              </div>
            );
          })}
        </div>
      )}

      {selectedRoleIds.length < 3 && (
        <div className="flex items-center gap-2">
          <select
            value={roleToAdd}
            onChange={(e) => setRoleToAdd(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="">Select an active role to add...</option>
            {remaining.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.roleType} • {r.scopeAllowed}
                {typeof r.activeUserCount === "number"
                  ? ` • ${r.activeUserCount} user(s)`
                  : ""}
                )
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAdd}
            disabled={!roleToAdd}
            className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            Add Role
          </button>
        </div>
      )}

      {selectedRoleIds.length === 0 && (
        <p className="text-xs font-medium text-amber-700">
          At least 1 role must be assigned before saving.
        </p>
      )}
    </div>
  );
}

// ============================================================
// 1. ADD / EDIT STAGE MODALS (ROLE-ONLY, 1..3 ROLES)
// ============================================================

export function AddStageModal({
  workflowId,
  versionId,
  availableRoles,
  nextOrder,
}: {
  workflowId: string;
  versionId: string;
  availableRoles: AvailableRole[];
  nextOrder: number;
}) {
  const [open, setOpen] = useState(false);
  const [approvalPolicy, setApprovalPolicy] =
    useState<StageApprovalPolicy>("ANY_ONE");
  const [isOptional, setIsOptional] = useState(false);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);

  function openModal() {
    setApprovalPolicy("ANY_ONE");
    setIsOptional(false);
    setSelectedRoleIds([]);
    setOpen(true);
  }

  const approversPayload = JSON.stringify(
    selectedRoleIds.map((roleId) => ({ approverType: "ROLE", roleId })),
  );

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
      >
        + Add Approval Stage
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Add Stage #{nextOrder}
                </h2>
                <p className="text-xs text-slate-500">
                  Assign 1 to 3 active roles and choose ANY_ONE or ALL completion policy.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form action={addStageAction} className="space-y-4">
              <input type="hidden" name="workflowId" value={workflowId} />
              <input type="hidden" name="versionId" value={versionId} />
              <input type="hidden" name="approversJson" value={approversPayload} />

              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Stage Name <span className="text-red-600">*</span>
                </label>
                <input
                  name="name"
                  type="text"
                  required
                  maxLength={150}
                  placeholder="e.g. Department Manager Approval"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Description (Optional)
                </label>
                <textarea
                  name="description"
                  rows={2}
                  maxLength={500}
                  placeholder="Guidance for approvers at this stage..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold text-slate-900">
                    Completion Policy
                  </label>
                  <select
                    name="approvalPolicy"
                    value={approvalPolicy}
                    onChange={(e) =>
                      setApprovalPolicy(e.target.value as StageApprovalPolicy)
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="ANY_ONE">ANY_ONE (Any role approves)</option>
                    <option value="ALL">ALL (Every assigned role)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-semibold text-slate-900">
                    Requirement
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      name="isOptional"
                      value="true"
                      checked={isOptional}
                      onChange={(e) => setIsOptional(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Optional stage (skippable)</span>
                  </label>
                </div>
              </div>

              <RoleStagePicker
                availableRoles={availableRoles}
                selectedRoleIds={selectedRoleIds}
                onChange={setSelectedRoleIds}
              />

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={selectedRoleIds.length === 0 || selectedRoleIds.length > 3}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Save Stage
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function EditStageModal({
  workflowId,
  versionId,
  stage,
  availableRoles,
}: {
  workflowId: string;
  versionId: string;
  stage: StageView;
  availableRoles: AvailableRole[];
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(stage.name);
  const [description, setDescription] = useState(stage.description ?? "");
  const [approvalPolicy, setApprovalPolicy] = useState<StageApprovalPolicy>(
    stage.approvalPolicy,
  );
  const [isOptional, setIsOptional] = useState(stage.isOptional);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>(() =>
    stage.approvers
      .filter((a) => a.approverType === "ROLE" && Boolean(a.roleId))
      .map((a) => a.roleId!),
  );

  function openEditModal() {
    setName(stage.name);
    setDescription(stage.description ?? "");
    setApprovalPolicy(stage.approvalPolicy);
    setIsOptional(stage.isOptional);
    setSelectedRoleIds(
      stage.approvers
        .filter((a) => a.approverType === "ROLE" && Boolean(a.roleId))
        .map((a) => a.roleId!),
    );
    setOpen(true);
  }

  const approversPayload = JSON.stringify(
    selectedRoleIds.map((roleId) => ({ approverType: "ROLE", roleId })),
  );

  return (
    <>
      <button
        type="button"
        onClick={openEditModal}
        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        Edit
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Edit Stage #{stage.stageOrder}: {stage.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Update role assignments (1–3 roles) and completion policy.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form action={updateStageAction} className="space-y-4">
              <input type="hidden" name="workflowId" value={workflowId} />
              <input type="hidden" name="versionId" value={versionId} />
              <input type="hidden" name="stageId" value={stage.id} />
              <input type="hidden" name="approversJson" value={approversPayload} />

              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Stage Name <span className="text-red-600">*</span>
                </label>
                <input
                  name="name"
                  type="text"
                  required
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Description (Optional)
                </label>
                <textarea
                  name="description"
                  rows={2}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold text-slate-900">
                    Completion Policy
                  </label>
                  <select
                    name="approvalPolicy"
                    value={approvalPolicy}
                    onChange={(e) =>
                      setApprovalPolicy(e.target.value as StageApprovalPolicy)
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="ANY_ONE">ANY_ONE (Any role approves)</option>
                    <option value="ALL">ALL (Every assigned role)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-semibold text-slate-900">
                    Requirement
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      name="isOptional"
                      value="true"
                      checked={isOptional}
                      onChange={(e) => setIsOptional(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Optional stage (skippable)</span>
                  </label>
                </div>
              </div>

              <RoleStagePicker
                availableRoles={availableRoles}
                selectedRoleIds={selectedRoleIds}
                onChange={setSelectedRoleIds}
              />

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={selectedRoleIds.length === 0 || selectedRoleIds.length > 3}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Update Stage
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================
// 2. MOVE STAGE TO TRASH MODAL & REORDER BUTTONS
// ============================================================

export function DeleteStageModal({
  workflowId,
  versionId,
  stage,
}: {
  workflowId: string;
  versionId: string;
  stage: StageView;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
      >
        Move to Trash
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Move Stage to Trash
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Move stage{" "}
              <span className="font-semibold text-slate-900">
                &ldquo;{stage.name}&rdquo;
              </span>{" "}
              (#{stage.stageOrder}) from this draft into Workflow Trash? Remaining stages will automatically re-sequence consecutively. You can restore it from Trash later.
            </p>
            <form
              action={removeStageAction}
              className="mt-6 flex items-center justify-end gap-3"
            >
              <input type="hidden" name="workflowId" value={workflowId} />
              <input type="hidden" name="versionId" value={versionId} />
              <input type="hidden" name="stageId" value={stage.id} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Move to Trash
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function StageReorderButtons({
  workflowId,
  versionId,
  stageId,
  isFirst,
  isLast,
}: {
  workflowId: string;
  versionId: string;
  stageId: string;
  isFirst: boolean;
  isLast: boolean;
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white shadow-2xs">
      <form action={moveStageAction}>
        <input type="hidden" name="workflowId" value={workflowId} />
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="stageId" value={stageId} />
        <input type="hidden" name="direction" value="up" />
        <button
          type="submit"
          disabled={isFirst}
          title="Move stage up"
          className="px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30"
        >
          ↑
        </button>
      </form>
      <div className="h-4 w-px bg-slate-200" />
      <form action={moveStageAction}>
        <input type="hidden" name="workflowId" value={workflowId} />
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="stageId" value={stageId} />
        <input type="hidden" name="direction" value="down" />
        <button
          type="submit"
          disabled={isLast}
          title="Move stage down"
          className="px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30"
        >
          ↓
        </button>
      </form>
    </div>
  );
}

// ============================================================
// 3. PUBLISH, NEW DRAFT, DESCRIPTION, DUPLICATE, LIFECYCLE
// ============================================================

export function PublishWorkflowModal({
  workflowId,
  versionId,
  versionNumber,
  canPublish,
  validationErrors,
  isAdditionalCategoryAndNormalInactive,
}: {
  workflowId: string;
  versionId: string;
  versionNumber: number;
  canPublish: boolean;
  validationErrors: string[];
  isAdditionalCategoryAndNormalInactive?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!canPublish}
        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
      >
        Publish Version {versionNumber}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Publish Workflow Version {versionNumber}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Publishing freezes Version {versionNumber} permanently. Any active in-flight requests continue on the version they started with.
            </p>
            {isAdditionalCategoryAndNormalInactive && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Note: Activate the <strong>Normal</strong> category workflow before activating this additional category.
              </div>
            )}
            {validationErrors.length > 0 && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <ul className="list-disc space-y-1 pl-4">
                  {validationErrors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            <form
              action={publishWorkflowAction}
              className="mt-6 flex items-center justify-end gap-3"
            >
              <input type="hidden" name="workflowId" value={workflowId} />
              <input type="hidden" name="versionId" value={versionId} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canPublish}
                className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Confirm & Publish
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function CreateDraftModal({
  workflowId,
  fromVersionId,
  fromVersionNumber,
  hasExistingDraft,
}: {
  workflowId: string;
  fromVersionId: string;
  fromVersionNumber: number;
  hasExistingDraft: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={hasExistingDraft}
        title={
          hasExistingDraft
            ? "A draft version already exists for this workflow."
            : "Create a new editable draft version."
        }
        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
      >
        + New Draft from v{fromVersionNumber}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Create Editable Draft Version
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Clone the stages, role approvers, and initiating role rules from{" "}
              <strong>Version {fromVersionNumber}</strong> into a new draft. In-flight requests are unaffected until you publish and activate.
            </p>
            <form
              action={createDraftFromVersionAction}
              className="mt-6 flex items-center justify-end gap-3"
            >
              <input type="hidden" name="workflowId" value={workflowId} />
              <input type="hidden" name="fromVersionId" value={fromVersionId} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Create Draft Version
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function EditWorkflowMetadataModal({
  workflow,
}: {
  workflow: {
    id: string;
    name: string;
    description: string | null;
  };
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        Edit Description
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Workflow Description
                </h2>
                <p className="text-xs text-slate-500">
                  Workflow name (&ldquo;{workflow.name}&rdquo;) is generated from its category and cannot be renamed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form action={updateWorkflowDescriptionAction} className="space-y-4">
              <input type="hidden" name="workflowId" value={workflow.id} />
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Canonical Name (Read-only)
                </label>
                <input
                  type="text"
                  value={workflow.name}
                  readOnly
                  disabled
                  className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Description
                </label>
                <textarea
                  name="description"
                  rows={3}
                  maxLength={1000}
                  defaultValue={workflow.description ?? ""}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Save Description
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function DuplicateWorkflowModal({
  sourceWorkflowId,
  sourceWorkflowName,
  availableTargetCategories,
  returnTo,
  buttonLabel = "Duplicate to Draft",
}: {
  sourceWorkflowId: string;
  sourceWorkflowName: string;
  availableTargetCategories: CategoryOption[];
  returnTo: string;
  buttonLabel?: string;
}) {
  const [open, setOpen] = useState(false);

  if (availableTargetCategories.length === 0) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
      >
        {buttonLabel}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Duplicate Into Category Draft
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Creates an independent organization draft copied from{" "}
              <strong>{sourceWorkflowName}</strong> with zero shared mutable stages.
            </p>
            <form action={duplicateWorkflowAction} className="mt-4 space-y-4">
              <input type="hidden" name="sourceWorkflowId" value={sourceWorkflowId} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Target Category *
                </label>
                <select
                  name="targetCategory"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {availableTargetCategories.map((c) => (
                    <option key={c.category} value={c.category}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-900">
                  Description (Optional)
                </label>
                <textarea
                  name="description"
                  rows={2}
                  maxLength={1000}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Duplicate Workflow
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================
// 4. INITIATING ROLES EDITOR (PER DRAFT VERSION)
// ============================================================

export function InitiatingRolesEditor({
  workflowId,
  versionId,
  initialRestrict,
  initialRoleIds,
  availableRoles,
  readOnly,
}: {
  workflowId: string;
  versionId: string;
  initialRestrict: boolean;
  initialRoleIds: string[];
  availableRoles: AvailableRole[];
  readOnly: boolean;
}) {
  const [restrict, setRestrict] = useState(initialRestrict);
  const [selected, setSelected] = useState<string[]>(initialRoleIds);

  function toggleRole(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  if (readOnly) {
    const names = availableRoles
      .filter((r) => initialRoleIds.includes(r.id))
      .map((r) => r.name);
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Eligible Initiating Roles (Version Snapshot)
          </h3>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
            {initialRestrict ? "Restricted" : "All authorized requesters"}
          </span>
        </div>
        <p className="mt-1.5 text-slate-600">
          {!initialRestrict
            ? "Any user with request creation permission in their department can submit requests under this category."
            : names.length > 0
              ? `Restricted to: ${names.join(", ")}`
              : "No initiating roles configured."}
        </p>
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">
          Initiating Roles Configuration
        </h3>
        <p className="text-xs text-slate-500">
          Control whether all users with <code>requests:create</code> or only specific built-in/custom roles can initiate requests using this workflow.
        </p>
      </div>

      <form action={setInitiatingRolesAction} className="space-y-4">
        <input type="hidden" name="workflowId" value={workflowId} />
        <input type="hidden" name="versionId" value={versionId} />
        <input
          type="hidden"
          name="restrictToInitiatingRoles"
          value={restrict ? "true" : "false"}
        />

        <div className="flex flex-wrap gap-3 text-xs">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
            <input
              type="radio"
              checked={!restrict}
              onChange={() => setRestrict(false)}
              className="h-3.5 w-3.5 text-blue-600"
            />
            <span className="font-semibold text-slate-800">
              Anyone authorized to submit requests
            </span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
            <input
              type="radio"
              checked={restrict}
              onChange={() => setRestrict(true)}
              className="h-3.5 w-3.5 text-blue-600"
            />
            <span className="font-semibold text-slate-800">
              Restrict to selected initiating roles
            </span>
          </label>
        </div>

        {restrict && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            {availableRoles.map((r) => (
              <label
                key={r.id}
                className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs hover:border-blue-300"
              >
                <input
                  type="checkbox"
                  name="initiatingRoleId"
                  value={r.id}
                  checked={selected.includes(r.id)}
                  onChange={() => toggleRole(r.id)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                />
                <div>
                  <div className="font-semibold text-slate-900">{r.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {r.roleType} • {r.scopeAllowed}
                    {typeof r.activeUserCount === "number"
                      ? ` • ${r.activeUserCount} active`
                      : ""}
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={restrict && selected.length === 0}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-45"
          >
            Save Initiating Roles
          </button>
        </div>
      </form>
    </section>
  );
}

export function FinalResponsibleRoleEditor({
  workflowId,
  versionId,
  category,
  initialRoleId,
  availableRoles,
  readOnly,
}: {
  workflowId: string;
  versionId: string;
  category: "FUEL_REQUEST" | "MAINTENANCE_REQUEST";
  initialRoleId: string | null;
  availableRoles: AvailableRole[];
  readOnly: boolean;
}) {
  const [selectedRoleId, setSelectedRoleId] = useState(initialRoleId ?? "");
  const selectedRole =
    availableRoles.find((r) => r.id === selectedRoleId) ??
    availableRoles.find((r) => r.id === initialRoleId) ??
    null;
  const isFuel = category === "FUEL_REQUEST";
  const fulfillmentText = isFuel
    ? "Fuel purchase, evidence submission, verification, and fulfillment remain separate operational steps after final approval."
    : "Maintenance scheduling, execution, completion reporting, cost reporting, and verification remain separate operational steps after final approval.";

  const hasMissingEligibleUsers = Boolean(
    selectedRole &&
      typeof selectedRole.activeUserCount === "number" &&
      selectedRole.activeUserCount === 0,
  );

  if (readOnly) {
    return (
      <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Final Responsible Role (Version Snapshot)
            </h3>
            <span className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
              Post-Stage Final Decision
            </span>
          </div>
          {!initialRoleId ? (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
              Not Configured
            </span>
          ) : hasMissingEligibleUsers ? (
            <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-800">
              No Active Eligible Users
            </span>
          ) : (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
              Configured
            </span>
          )}
        </div>
        <p className="text-slate-700">
          {selectedRole ? (
            <>
              Selected role: <strong>{selectedRole.name}</strong>
              {typeof selectedRole.activeUserCount === "number"
                ? ` (${selectedRole.activeUserCount} active ${selectedRole.activeUserCount === 1 ? "user" : "users"})`
                : ""}
            </>
          ) : initialRoleId ? (
            <>Configured role ID: <code className="font-mono">{initialRoleId}</code> (role is inactive or unavailable).</>
          ) : (
            "No final responsible role is configured on this version."
          )}
        </p>
        {hasMissingEligibleUsers && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900"
          >
            <strong>Operational Warning:</strong> This role currently has no active eligible users. Requests entering final responsibility will remain pending until a valid user assignment is restored.
          </div>
        )}
        <p className="text-[11px] text-slate-600">
          Acts after all configured intermediate approval stages approve (Approve or Reject only). {fulfillmentText}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/30 p-5 shadow-xs space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Final Responsible Role
            </h3>
            <span className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
              Separate from Intermediate Stages
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Select the organization role responsible for the final <strong>Approve</strong> or <strong>Reject</strong> decision after all intermediate approval stages complete. {fulfillmentText}
          </p>
        </div>
        {!initialRoleId ? (
          <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            Not Configured
          </span>
        ) : hasMissingEligibleUsers ? (
          <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
            No Active Eligible Users
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            Configured
          </span>
        )}
      </div>

      <form action={setFinalResponsibleRoleAction} className="space-y-3">
        <input type="hidden" name="workflowId" value={workflowId} />
        <input type="hidden" name="versionId" value={versionId} />

        <div>
          <label
            htmlFor="final-responsible-role-select"
            className="block text-xs font-semibold text-slate-800 mb-1"
          >
            Final Responsible Organization Role
          </label>
          <select
            id="final-responsible-role-select"
            name="finalResponsibleRoleId"
            value={selectedRoleId}
            onChange={(e) => setSelectedRoleId(e.target.value)}
            className="w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">— Select a final responsible role (required to publish) —</option>
            {availableRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.roleType} • {r.scopeAllowed}
                {typeof r.activeUserCount === "number"
                  ? ` • ${r.activeUserCount} active`
                  : ""}
                )
              </option>
            ))}
          </select>
        </div>

        {hasMissingEligibleUsers && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
          >
            <strong>Operational Warning:</strong> Role <strong>{selectedRole?.name}</strong> currently has 0 active users assigned. Any request reaching final responsibility will stay pending and notify administrators until an active user is assigned.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500">
            Changes apply only to this draft version. Published versions and in-flight requests remain unchanged.
          </span>
          <button
            type="submit"
            className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
          >
            Save Final Responsible Role
          </button>
        </div>
      </form>
    </section>
  );
}

// ============================================================
// 5. LIFECYCLE CONTROLS & TRASH CONFIRMATION
// ============================================================

export function WorkflowLifecycleControls({
  workflowId,
  status,
  hasPublishedVersion,
  returnTo,
}: {
  workflowId: string;
  status: WorkflowStatus;
  hasPublishedVersion: boolean;
  returnTo: string;
}) {
  const [confirmTrash, setConfirmTrash] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== "ACTIVE" && hasPublishedVersion && (
        <form action={activateWorkflowAction}>
          <input type="hidden" name="workflowId" value={workflowId} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button
            type="submit"
            className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Activate
          </button>
        </form>
      )}

      {status === "ACTIVE" && (
        <form action={deactivateWorkflowAction}>
          <input type="hidden" name="workflowId" value={workflowId} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button
            type="submit"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            Deactivate
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => setConfirmTrash(true)}
        className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
      >
        Move to Trash
      </button>

      {confirmTrash && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Move Workflow to Trash
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Moving this workflow to Trash disables it for new requests while preserving all historical instances and versions. In-flight requests remain governed by their frozen version snapshot.
            </p>
            <form action={softDeleteWorkflowAction} className="mt-4 space-y-3">
              <input type="hidden" name="workflowId" value={workflowId} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <input
                name="reason"
                type="text"
                maxLength={250}
                placeholder="Optional reason for moving to Trash..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmTrash(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
                >
                  Move to Trash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function TrashHardDeleteModal({
  kind,
  targetId,
  itemName,
  disabled,
  blockedReason,
}: {
  kind: "workflow" | "stage";
  targetId: string;
  itemName: string;
  disabled: boolean;
  blockedReason?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const action = kind === "workflow" ? hardDeleteWorkflowAction : hardDeleteStageAction;

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        title={blockedReason ?? "Permanently delete from database"}
        onClick={() => {
          setConfirmText("");
          setOpen(true);
        }}
        className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45"
      >
        Permanently Delete
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-rose-900">
              Confirm Permanent Deletion
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This action permanently deletes{" "}
              <strong className="text-slate-900">{itemName}</strong> and cannot be undone.
            </p>
            <form action={action} className="mt-4 space-y-3">
              <input
                type="hidden"
                name={kind === "workflow" ? "workflowId" : "stageId"}
                value={targetId}
              />
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Type <code>DELETE</code> to confirm
                </label>
                <input
                  type="text"
                  name="confirmText"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-rose-600 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={confirmText !== "DELETE"}
                  className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-40"
                >
                  Permanently Delete
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
