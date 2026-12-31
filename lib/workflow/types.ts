import type {
  ApprovalDecisionType,
  Prisma,
  StageApprovalPolicy,
  StageApproverType,
  StageInstanceStatus,
  TransportationRequestCategory,
  WorkflowConfigAuditAction,
  WorkflowEventType,
  WorkflowInstanceStatus,
  WorkflowOwnershipType,
  WorkflowStatus,
  WorkflowVersionStatus,
} from "@prisma/client";

export type {
  TransportationRequestCategory,
  WorkflowOwnershipType,
  WorkflowConfigAuditAction,
  WorkflowStatus,
  WorkflowVersionStatus,
  StageApprovalPolicy,
  StageApproverType,
  WorkflowInstanceStatus,
  StageInstanceStatus,
  ApprovalDecisionType,
  WorkflowEventType,
};

export interface StageApproverInput {
  approverType: StageApproverType;
  userId?: string;
  roleId?: string;
}

export interface CreateWorkflowDraftInput {
  organizationId: string;
  category?: TransportationRequestCategory | null;
  name?: string;
  description?: string | null;
  workflowType?: string;
  createdById?: string | null;
  restrictToInitiatingRoles?: boolean;
  initiatingRoleIds?: string[];
  finalResponsibleRoleId?: string | null;
}

export interface SetFinalResponsibleRoleInput {
  organizationId: string;
  versionId: string;
  finalResponsibleRoleId: string | null;
  actorId?: string | null;
}

export interface RecordFinalResponsibilityDecisionInput {
  organizationId: string;
  instanceId: string;
  approverId: string;
  decisionType: "APPROVE" | "REJECT";
  comment?: string | null;
  tx?: Prisma.TransactionClient;
}

export interface FinalResponsibleEligibilityResult {
  eligible: boolean;
  reason?: string;
  roleId?: string;
  roleName?: string;
}

export interface DuplicateWorkflowInput {
  organizationId: string;
  sourceWorkflowId: string;
  targetCategory: TransportationRequestCategory;
  actorId: string;
  description?: string | null;
}

export interface SetInitiatingRolesInput {
  organizationId: string;
  versionId: string;
  restrictToInitiatingRoles: boolean;
  roleIds: string[];
}

export interface AddStageInput {
  organizationId: string;
  versionId: string;
  name: string;
  description?: string | null;
  stageOrder?: number;
  isOptional?: boolean;
  approvalPolicy?: StageApprovalPolicy;
  requiredPermissionCode?: string | null;
  approvers: StageApproverInput[];
}

export interface UpdateStageInput {
  organizationId: string;
  stageId: string;
  name?: string;
  description?: string | null;
  isOptional?: boolean;
  approvalPolicy?: StageApprovalPolicy;
  requiredPermissionCode?: string | null;
  approvers?: StageApproverInput[];
}

export interface ReorderStagesInput {
  organizationId: string;
  versionId: string;
  stageOrders: Array<{ stageId: string; stageOrder: number }>;
}

export interface PublishVersionInput {
  organizationId: string;
  versionId: string;
  publishedById: string;
}

export interface CreateDraftFromVersionInput {
  organizationId: string;
  workflowId: string;
  fromVersionId?: string;
  createdById?: string;
}

export interface WorkflowLifecycleInput {
  organizationId: string;
  workflowId: string;
  actorId: string;
  reason?: string | null;
}

export interface StageTrashInput {
  organizationId: string;
  stageId: string;
  actorId: string;
  reason?: string | null;
}

export type ApprovalWorkflowWithVersion = Prisma.ApprovalWorkflowGetPayload<{
  include: {
    currentVersion: {
      include: {
        initiatingRoles: {
          include: {
            role: true;
          };
        };
        stages: {
          include: {
            approvers: {
              include: {
                role: true;
              };
            };
          };
          orderBy: { stageOrder: "asc" };
        };
      };
    };
  };
}>;

export interface StartWorkflowInstanceInput {
  organizationId: string;
  workflowType: string;
  category?: TransportationRequestCategory | null;
  initiatingRoleId?: string | null;
  entityType: string;
  entityId: string;
  requesterId: string;
  departmentId?: string | null;
  requestSnapshot?: Prisma.InputJsonValue;
  tx?: Prisma.TransactionClient;
  resolvedWorkflow?: ApprovalWorkflowWithVersion;
}

export interface RecordDecisionInput {
  organizationId: string;
  instanceId: string;
  approverId: string;
  decisionType: ApprovalDecisionType;
  comment?: string | null;
  tx?: Prisma.TransactionClient;
}

export interface SkipOptionalStageInput {
  organizationId: string;
  instanceId: string;
  actorId: string;
  reason: string;
  tx?: Prisma.TransactionClient;
}

export interface ResubmitWorkflowInput {
  organizationId: string;
  instanceId: string;
  requesterId: string;
  comment?: string | null;
  requestSnapshot?: Prisma.InputJsonValue;
  tx?: Prisma.TransactionClient;
}

export interface CancelWorkflowInput {
  organizationId: string;
  instanceId: string;
  actorId: string;
  reason: string;
  tx?: Prisma.TransactionClient;
}

export interface ApproverEligibilityResult {
  eligible: boolean;
  reason?: string;
  matchedBy?: "USER" | "ROLE";
  matchedRoleId?: string;
  matchedRoleIds?: string[];
}

export interface EvaluateEligibilityParams {
  organizationId: string;
  stageId: string;
  userId: string;
  requesterId?: string;
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
}

export interface InitiatorEligibilityResult {
  eligible: boolean;
  reason?: string;
  matchedRoleId?: string | null;
  matchedRoleIds?: string[];
}

export interface ResolvedCategoryAvailability {
  category: TransportationRequestCategory;
  label: string;
  workflowId: string;
  workflowName: string;
  versionId: string;
  versionNumber: number;
  ownershipType: WorkflowOwnershipType;
  isFallbackToNormal: boolean;
  isFallbackToSystemDefault: boolean;
  eligible: boolean;
  matchedRoleId: string | null;
  reason?: string;
}
