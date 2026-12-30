import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isFinalResponsibilityEligibleCategory } from "./categories";
import {
  canCoverAllRolesWithDistinctApprovers,
  evaluateApproverEligibility,
  evaluateFinalResponsibleEligibility,
  evaluateRequesterStageEligibility,
  getEligibleApproverIdsForStage,
  getEligibleApproversWithRolesForStage,
  getEligibleFinalResponsibleUserIds,
} from "./eligibility";
import {
  ApproverEligibilityError,
  DuplicateDecisionError,
  MandatoryStageCannotBeSkippedError,
  SelfApprovalProhibitedError,
  StageNotActiveError,
  UnauthorizedWorkflowActionError,
  WorkflowNotFoundError,
  WorkflowValidationError,
} from "./errors";
import {
  getSystemDefaultWorkflow,
  resolveDedicatedCategoryWorkflow,
} from "./resolution";
import type {
  ApprovalWorkflowWithVersion,
  CancelWorkflowInput,
  RecordDecisionInput,
  RecordFinalResponsibilityDecisionInput,
  ResubmitWorkflowInput,
  SkipOptionalStageInput,
  StartWorkflowInstanceInput,
} from "./types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Acquires an exclusive database row lock on an ApprovalWorkflowInstance using PostgreSQL SELECT ... FOR UPDATE.
 */
async function lockWorkflowInstance(
  tx: Prisma.TransactionClient,
  organizationId: string,
  instanceId: string,
) {
  if (!UUID_REGEX.test(instanceId) || !UUID_REGEX.test(organizationId)) {
    throw new WorkflowNotFoundError("Workflow instance not found.");
  }

  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM approval_workflow_instances
    WHERE id = ${instanceId}::uuid AND organization_id = ${organizationId}::uuid
    FOR UPDATE
  `;

  if (!rows || rows.length === 0) {
    throw new WorkflowNotFoundError("Workflow instance not found.");
  }
}

/**
 * Captures the actual approver display name and matched role name at decision
 * time so future renames/deactivations do not corrupt historical approval chains.
 */
async function resolveApprovalDecisionIdentitySnapshots(
  tx: Prisma.TransactionClient,
  organizationId: string,
  approverId: string,
  matchedRoleId: string | null,
): Promise<{
  approverNameSnapshot: string | null;
  matchedRoleNameSnapshot: string | null;
}> {
  const approver = await tx.user.findFirst({
    where: { id: approverId, organizationId },
    select: { firstName: true, lastName: true, email: true },
  });
  const approverNameSnapshot = approver
    ? `${approver.firstName} ${approver.lastName}`.trim() || approver.email
    : null;

  let matchedRoleNameSnapshot: string | null = null;
  if (matchedRoleId) {
    const role = await tx.organizationRole.findFirst({
      where: { id: matchedRoleId, organizationId },
      select: { name: true },
    });
    matchedRoleNameSnapshot = role?.name ?? null;
  }

  return {
    approverNameSnapshot: approverNameSnapshot
      ? approverNameSnapshot.slice(0, 200)
      : null,
    matchedRoleNameSnapshot: matchedRoleNameSnapshot
      ? matchedRoleNameSnapshot.slice(0, 150)
      : null,
  };
}

/**
 * Starts a new workflow instance for a business entity (Cycle 1, Stage 1 IN_PROGRESS).
 */
export async function startWorkflowInstance(input: StartWorkflowInstanceInput) {
  const {
    organizationId,
    workflowType,
    category = null,
    initiatingRoleId = null,
    entityType,
    entityId,
    requesterId,
    departmentId,
    requestSnapshot,
    tx: callerTx,
    resolvedWorkflow,
  } = input;

  if (!workflowType) {
    throw new WorkflowValidationError("Workflow type is required.");
  }
  if (!entityType || !entityId) {
    throw new WorkflowValidationError("Entity type and entity ID are required.");
  }
  if (!requesterId) {
    throw new WorkflowValidationError("Requester ID is required.");
  }

  const run = async (tx: Prisma.TransactionClient) => {
    const requester = await tx.user.findFirst({
      where: { id: requesterId, organizationId, deletedAt: null },
    });
    if (!requester || requester.status !== "ACTIVE") {
      throw new WorkflowValidationError(
        "Requester not found or not active in the organization.",
      );
    }

    if (departmentId) {
      const dept = await tx.department.findFirst({
        where: { id: departmentId, organizationId, deletedAt: null },
      });
      if (!dept || dept.status !== "ACTIVE") {
        throw new WorkflowValidationError(
          "Department not found or not active in the organization.",
        );
      }
    }

    let workflow: ApprovalWorkflowWithVersion | null = null;
    if (resolvedWorkflow) {
      workflow = resolvedWorkflow;
    } else if (
      category === "FUEL_REQUEST" ||
      category === "MAINTENANCE_REQUEST"
    ) {
      workflow = await resolveDedicatedCategoryWorkflow({
        organizationId,
        category,
        tx,
      });
    } else if (workflowType === "TRANSPORTATION_REQUEST") {
      const targetCategory = category ?? "NORMAL";
      const activeNormal = await tx.approvalWorkflow.findFirst({
        where: {
          organizationId,
          workflowType: "TRANSPORTATION_REQUEST",
          ownershipType: "ORGANIZATION",
          category: "NORMAL",
          status: "ACTIVE",
          deletedAt: null,
        },
        include: {
          currentVersion: {
            include: {
              initiatingRoles: { include: { role: true } },
              stages: {
                where: { deletedAt: null },
                include: { approvers: { include: { role: true } } },
                orderBy: { stageOrder: "asc" },
              },
            },
          },
        },
      });

      if (activeNormal) {
        if (targetCategory !== "NORMAL") {
          const catWf = await tx.approvalWorkflow.findFirst({
            where: {
              organizationId,
              workflowType: "TRANSPORTATION_REQUEST",
              ownershipType: "ORGANIZATION",
              category: targetCategory,
              status: "ACTIVE",
              deletedAt: null,
            },
            include: {
              currentVersion: {
                include: {
                  initiatingRoles: { include: { role: true } },
                  stages: {
                    where: { deletedAt: null },
                    include: { approvers: { include: { role: true } } },
                    orderBy: { stageOrder: "asc" },
                  },
                },
              },
            },
          });
          workflow = (catWf ?? activeNormal) as ApprovalWorkflowWithVersion;
        } else {
          workflow = activeNormal as ApprovalWorkflowWithVersion;
        }
      } else {
        workflow = await getSystemDefaultWorkflow(organizationId, tx);
      }
    } else {
      workflow = (await tx.approvalWorkflow.findFirst({
        where: {
          organizationId,
          workflowType,
          status: "ACTIVE",
          deletedAt: null,
        },
        include: {
          currentVersion: {
            include: {
              initiatingRoles: { include: { role: true } },
              stages: {
                where: { deletedAt: null },
                include: { approvers: { include: { role: true } } },
                orderBy: { stageOrder: "asc" },
              },
            },
          },
        },
      })) as ApprovalWorkflowWithVersion | null;
    }

    if (!workflow) {
      throw new WorkflowNotFoundError(
        `No active approval workflow found for process "${workflowType}".`,
      );
    }

    if (!workflow.currentVersionId || !workflow.currentVersion) {
      throw new WorkflowValidationError(
        `Approval workflow "${workflow.name}" has no published version.`,
      );
    }

    const version = workflow.currentVersion;
    if (version.status !== "PUBLISHED") {
      throw new WorkflowValidationError(
        `Current workflow version (v${version.versionNumber}) is not published.`,
      );
    }

    const activeStages = version.stages.filter((s) => s.deletedAt === null);
    const resolvedCategory = category ?? workflow.category ?? null;
    const isZeroStageEligible = isFinalResponsibilityEligibleCategory(resolvedCategory);

    if (isZeroStageEligible && !version.finalResponsibleRoleId) {
      throw new WorkflowValidationError(
        `Published ${resolvedCategory} workflow version (v${version.versionNumber}) is missing a required final responsible role.`,
      );
    }

    if (activeStages.length === 0 && !isZeroStageEligible) {
      throw new WorkflowValidationError(
        `Published workflow version (v${version.versionNumber}) has no active stages.`,
      );
    }

    const instance = await tx.approvalWorkflowInstance.create({
      data: {
        organizationId,
        workflowId: workflow.id,
        workflowVersionId: version.id,
        entityType,
        entityId,
        category: category ?? workflow.category ?? null,
        initiatingRoleId,
        departmentId: departmentId ?? null,
        requesterId,
        evidenceVerificationRoleId: isZeroStageEligible
          ? version.evidenceVerificationRoleId
          : null,
        currentStageId: null,
        currentCycleNumber: 1,
        status: "IN_PROGRESS",
      },
    });

    const cycle = await tx.approvalWorkflowCycle.create({
      data: {
        organizationId,
        instanceId: instance.id,
        workflowVersionId: version.id,
        cycleNumber: 1,
        status: "IN_PROGRESS",
        startedById: requesterId,
        ...(requestSnapshot !== undefined ? { requestSnapshot } : {}),
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId: instance.id,
        eventType: "INSTANCE_STARTED",
        actorId: requesterId,
        toStatus: "IN_PROGRESS",
        details: {
          workflowId: workflow.id,
          workflowName: workflow.name,
          ownershipType: workflow.ownershipType,
          category: category ?? workflow.category ?? null,
          versionNumber: version.versionNumber,
          cycleNumber: 1,
          entityType,
          entityId,
          departmentId: departmentId ?? null,
        },
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId: instance.id,
        eventType: "CYCLE_STARTED",
        actorId: requesterId,
        toStatus: "IN_PROGRESS",
        details: {
          cycleId: cycle.id,
          cycleNumber: 1,
          workflowVersionId: version.id,
        },
      },
    });

    const entryResult = await enterNextEligibleStageOrComplete({
      tx,
      organizationId,
      instanceId: instance.id,
      cycleId: cycle.id,
      cycleNumber: 1,
      stages: activeStages,
      startIndex: 0,
      requesterId,
      departmentId: departmentId ?? null,
      actorId: requesterId,
      isWorkflowStart: true,
    });

    return {
      outcome: entryResult.outcome,
      instance: entryResult.instance,
      cycle: entryResult.cycle ?? cycle,
      stageInstance: entryResult.nextStageInstance,
      firstStage: entryResult.activeStage,
      skippedStageInstances: entryResult.skippedStageInstances,
      finalResponsibleRoleId:
        "finalResponsibleRoleId" in entryResult
          ? entryResult.finalResponsibleRoleId
          : null,
      eligibleFinalUserIds:
        "eligibleFinalUserIds" in entryResult
          ? entryResult.eligibleFinalUserIds
          : [],
      missingEligibleUsers:
        "missingEligibleUsers" in entryResult
          ? entryResult.missingEligibleUsers
          : false,
    };
  };

  return callerTx ? run(callerTx) : prisma.$transaction(run);
}

/**
 * Retrieves the comprehensive state of a workflow instance, including cycles and stage decisions.
 */
export async function getWorkflowInstanceState(params: {
  organizationId: string;
  instanceId: string;
}) {
  const { organizationId, instanceId } = params;

  const instance = await prisma.approvalWorkflowInstance.findFirst({
    where: { id: instanceId, organizationId },
    include: {
      workflow: {
        select: {
          id: true,
          name: true,
          workflowType: true,
          category: true,
          ownershipType: true,
          isSystemDefault: true,
        },
      },
      workflowVersion: {
        select: {
          id: true,
          versionNumber: true,
          status: true,
          stages: {
            where: { deletedAt: null },
            orderBy: { stageOrder: "asc" },
            include: {
              approvers: {
                include: {
                  role: { select: { id: true, name: true, slug: true } },
                },
              },
            },
          },
        },
      },
      initiatingRole: { select: { id: true, name: true, slug: true } },
      department: { select: { id: true, name: true } },
      requester: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
      cancelledBy: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
      cycles: {
        orderBy: { cycleNumber: "asc" },
        include: {
          stageInstances: {
            orderBy: [{ stageOrder: "asc" }, { iteration: "asc" }],
            include: {
              stage: true,
              decisions: {
                orderBy: { decidedAt: "asc" },
                include: {
                  approver: {
                    select: { id: true, firstName: true, lastName: true, email: true },
                  },
                  matchedRole: { select: { id: true, name: true, slug: true } },
                },
              },
            },
          },
        },
      },
      stageInstances: {
        orderBy: [{ cycleNumber: "asc" }, { stageOrder: "asc" }, { iteration: "asc" }],
        include: {
          stage: true,
          decisions: {
            orderBy: { decidedAt: "asc" },
            include: {
              approver: {
                select: { id: true, firstName: true, lastName: true, email: true },
              },
              matchedRole: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      },
    },
  });

  if (!instance) {
    throw new WorkflowNotFoundError("Workflow instance not found.");
  }

  const activeStageInstance = instance.stageInstances.find(
    (si) => si.status === "IN_PROGRESS",
  );

  let eligibleApproverIds: string[] = [];
  if (activeStageInstance) {
    eligibleApproverIds = await getEligibleApproverIdsForStage({
      organizationId,
      stageId: activeStageInstance.stageId,
      requesterId: instance.requesterId,
      departmentId: instance.departmentId,
    });
  } else if (
    instance.status === "FINAL_RESPONSIBILITY_PENDING" &&
    instance.finalResponsibleRoleId
  ) {
    eligibleApproverIds = await getEligibleFinalResponsibleUserIds({
      organizationId,
      roleId: instance.finalResponsibleRoleId,
      requesterId: instance.requesterId,
      departmentId: instance.departmentId,
    });
  }

  return {
    instance,
    activeStageInstance: activeStageInstance ?? null,
    eligibleApproverIds,
  };
}

/**
 * Evaluates candidate workflow stages starting at `startIndex`. Any stage where the
 * requester would otherwise qualify as an approver is automatically skipped (without
 * creating any human ApprovalDecision or recording the requester as an approver).
 * Enters the first non-conflicting stage, or completes the cycle and workflow as
 * APPROVED if no remaining stage applies.
 */
async function enterNextEligibleStageOrComplete<
  TStage extends { id: string; name: string; stageOrder: number },
>(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  instanceId: string;
  cycleId: string | null;
  cycleNumber: number;
  stages: TStage[];
  startIndex: number;
  requesterId: string;
  departmentId: string | null;
  actorId: string | null;
  isWorkflowStart?: boolean;
}) {
  const {
    tx,
    organizationId,
    instanceId,
    cycleId,
    cycleNumber,
    stages,
    startIndex,
    requesterId,
    departmentId,
    actorId,
    isWorkflowStart = false,
  } = params;

  const now = new Date();
  const skippedStageInstances = [];

  for (let i = startIndex; i < stages.length; i++) {
    const stage = stages[i];

    const requesterEligibility = await evaluateRequesterStageEligibility({
      organizationId,
      stageId: stage.id,
      requesterId,
      departmentId,
      tx,
    });

    if (requesterEligibility.eligible) {
      const skippedStageInstance = await tx.approvalStageInstance.create({
        data: {
          organizationId,
          instanceId,
          cycleId,
          cycleNumber,
          stageId: stage.id,
          stageOrder: stage.stageOrder,
          iteration: cycleNumber,
          status: "SKIPPED",
          enteredAt: now,
          completedAt: now,
          decisionSummary:
            "Automatically skipped to prevent requester self-approval",
        },
      });

      await tx.approvalWorkflowEvent.create({
        data: {
          organizationId,
          instanceId,
          stageInstanceId: skippedStageInstance.id,
          eventType: "STAGE_SKIPPED",
          actorId: null,
          fromStatus: "PENDING",
          toStatus: "SKIPPED",
          details: {
            automatic: true,
            skipType: "AUTO_SELF_APPROVAL_PREVENTION",
            skipReason: "SELF_APPROVAL_PREVENTION",
            reason:
              "Stage automatically skipped to prevent requester self-approval because the requester is otherwise eligible to approve this stage.",
            cycleNumber,
            skippedStageId: stage.id,
            stageName: stage.name,
            stageOrder: stage.stageOrder,
            requesterId,
            matchedRoleIds: requesterEligibility.matchedRoleIds ?? [],
          },
        },
      });

      skippedStageInstances.push(skippedStageInstance);
      continue;
    }

    const updatedInstance = await tx.approvalWorkflowInstance.update({
      where: { id: instanceId },
      data: {
        currentStageId: stage.id,
      },
    });

    const nextStageInstance = await tx.approvalStageInstance.create({
      data: {
        organizationId,
        instanceId,
        cycleId,
        cycleNumber,
        stageId: stage.id,
        stageOrder: stage.stageOrder,
        iteration: cycleNumber,
        status: "IN_PROGRESS",
        enteredAt: now,
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        stageInstanceId: nextStageInstance.id,
        eventType: "STAGE_ENTERED",
        actorId,
        ...(isWorkflowStart ? {} : { fromStatus: "IN_PROGRESS" }),
        toStatus: "IN_PROGRESS",
        details: {
          cycleNumber,
          stageId: stage.id,
          stageName: stage.name,
          stageOrder: stage.stageOrder,
        },
      },
    });

    return {
      outcome: "STAGE_ADVANCED" as const,
      instance: updatedInstance,
      cycle: null,
      nextStageInstance,
      activeStage: stage,
      skippedStageInstances,
    };
  }

  // All applicable intermediate stages are complete.
  // For Fuel and Maintenance workflows whose pinned version configures a final
  // responsible role, transition into explicit FINAL_RESPONSIBILITY_PENDING state.
  // Transportation retains its fixed Transport Manager handover and is untouched.
  const instanceMeta = await tx.approvalWorkflowInstance.findUniqueOrThrow({
    where: { id: instanceId },
    select: {
      category: true,
      workflowVersionId: true,
      workflowVersion: {
        select: {
          versionNumber: true,
          finalResponsibleRoleId: true,
        },
      },
    },
  });

  const configuredFinalRoleId = instanceMeta.workflowVersion.finalResponsibleRoleId;
  if (isFinalResponsibilityEligibleCategory(instanceMeta.category)) {
    if (!configuredFinalRoleId) {
      throw new WorkflowValidationError(
        `This ${instanceMeta.category} workflow version (v${instanceMeta.workflowVersion.versionNumber}) is missing a configured final responsible role and cannot be automatically approved. Publish a valid workflow version with a final responsible role.`,
      );
    }

    const eligibleFinalUserIds = await getEligibleFinalResponsibleUserIds({
      organizationId,
      roleId: configuredFinalRoleId,
      requesterId,
      departmentId,
      tx,
    });

    const missingEligibleUsers = eligibleFinalUserIds.length === 0;
    const blockedReason = missingEligibleUsers
      ? "No eligible active users currently hold the configured final responsible role."
      : null;

    const updatedInstance = await tx.approvalWorkflowInstance.update({
      where: { id: instanceId },
      data: {
        status: "FINAL_RESPONSIBILITY_PENDING",
        currentStageId: null,
        finalResponsibleRoleId: configuredFinalRoleId,
        finalResponsibilityEnteredAt: now,
        finalResponsibilityBlockedReason: blockedReason,
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        eventType: "FINAL_RESPONSIBILITY_ENTERED",
        actorId: skippedStageInstances.length > 0 ? null : actorId,
        fromStatus: "IN_PROGRESS",
        toStatus: "FINAL_RESPONSIBILITY_PENDING",
        details: {
          cycleNumber,
          category: instanceMeta.category,
          workflowVersionId: instanceMeta.workflowVersionId,
          versionNumber: instanceMeta.workflowVersion.versionNumber,
          finalResponsibleRoleId: configuredFinalRoleId,
          eligibleUserCount: eligibleFinalUserIds.length,
          enteredAt: now.toISOString(),
          ...(skippedStageInstances.length > 0
            ? {
                enteredViaAutoSkip: true,
                skippedStageCount: skippedStageInstances.length,
                skippedStageIds: skippedStageInstances.map((s) => s.stageId),
              }
            : {}),
        },
      },
    });

    if (missingEligibleUsers) {
      await tx.approvalWorkflowEvent.create({
        data: {
          organizationId,
          instanceId,
          eventType: "FINAL_RESPONSIBILITY_NO_ELIGIBLE_USERS",
          actorId: null,
          fromStatus: "FINAL_RESPONSIBILITY_PENDING",
          toStatus: "FINAL_RESPONSIBILITY_PENDING",
          details: {
            cycleNumber,
            category: instanceMeta.category,
            workflowVersionId: instanceMeta.workflowVersionId,
            versionNumber: instanceMeta.workflowVersion.versionNumber,
            finalResponsibleRoleId: configuredFinalRoleId,
            problem: blockedReason,
            detectedAt: now.toISOString(),
          },
        },
      });
    }

    return {
      outcome: "FINAL_RESPONSIBILITY_PENDING" as const,
      instance: updatedInstance,
      cycle: null,
      nextStageInstance: null,
      activeStage: null,
      skippedStageInstances,
      finalResponsibleRoleId: configuredFinalRoleId,
      eligibleFinalUserIds,
      missingEligibleUsers,
    };
  }

  let updatedCycle = null;
  if (cycleId) {
    updatedCycle = await tx.approvalWorkflowCycle.update({
      where: { id: cycleId },
      data: {
        status: "APPROVED",
        completedAt: now,
      },
    });
  }

  const updatedInstance = await tx.approvalWorkflowInstance.update({
    where: { id: instanceId },
    data: {
      status: "APPROVED",
      completedAt: now,
      currentStageId: null,
    },
  });

  const autoCompleted = skippedStageInstances.length > 0;

  await tx.approvalWorkflowEvent.create({
    data: {
      organizationId,
      instanceId,
      eventType: "INSTANCE_APPROVED",
      actorId: autoCompleted ? null : actorId,
      fromStatus: "IN_PROGRESS",
      toStatus: "APPROVED",
      details: {
        cycleNumber,
        completedAt: now.toISOString(),
        ...(autoCompleted
          ? {
              autoCompleted: true,
              completedViaAutoSkip: true,
              skippedStageCount: skippedStageInstances.length,
              skippedStageIds: skippedStageInstances.map((s) => s.stageId),
            }
          : {}),
      },
    },
  });

  return {
    outcome: "WORKFLOW_APPROVED" as const,
    instance: updatedInstance,
    cycle: updatedCycle,
    nextStageInstance: null,
    activeStage: null,
    skippedStageInstances,
  };
}

/**
 * Advances a workflow instance to the next eligible stage within the active cycle
 * (automatically skipping any stage where the requester is eligible), or completes
 * both the cycle and workflow instance as APPROVED.
 */
async function advanceWorkflowOrComplete(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  instanceId: string;
  cycleId: string | null;
  cycleNumber: number;
  currentStageOrder: number;
  actorId: string;
}) {
  const {
    tx,
    organizationId,
    instanceId,
    cycleId,
    cycleNumber,
    currentStageOrder,
    actorId,
  } = params;

  const instance = await tx.approvalWorkflowInstance.findUniqueOrThrow({
    where: { id: instanceId },
    include: {
      workflowVersion: {
        include: {
          stages: {
            where: { deletedAt: null },
            orderBy: { stageOrder: "asc" },
          },
        },
      },
    },
  });

  const stages = instance.workflowVersion.stages;
  const startIndex = stages.findIndex((s) => s.stageOrder > currentStageOrder);

  return enterNextEligibleStageOrComplete({
    tx,
    organizationId,
    instanceId,
    cycleId,
    cycleNumber,
    stages,
    startIndex: startIndex === -1 ? stages.length : startIndex,
    requesterId: instance.requesterId,
    departmentId: instance.departmentId,
    actorId,
    isWorkflowStart: false,
  });
}

/**
 * Records an approval decision for an active stage instance.
 *
 * Enforces:
 * - Row-level locking (`FOR UPDATE`) and conditional status updates.
 * - Role-based approver eligibility + self-approval prohibition.
 * - Duplicate decision prevention per stage iteration/cycle.
 * - ANY_ONE: first valid approval completes stage.
 * - ALL: every assigned role must be represented by at least one distinct valid approver;
 *   one user holding multiple roles counts as one person, not multiple approvals.
 * - REJECT: immediately terminates stage, cycle, and workflow.
 * - REQUEST_CHANGES: pauses stage, cycle, and workflow for requester resubmission.
 */
export async function recordApprovalDecision(input: RecordDecisionInput) {
  const {
    organizationId,
    instanceId,
    approverId,
    decisionType,
    comment,
    tx: callerTx,
  } = input;

  if (decisionType === "REJECT" || decisionType === "REQUEST_CHANGES") {
    if (!comment || comment.trim().length < 3) {
      throw new WorkflowValidationError(
        `A comment of at least 3 characters is required when choosing ${decisionType}.`,
      );
    }
  }

  const run = async (tx: Prisma.TransactionClient) => {
    await lockWorkflowInstance(tx, organizationId, instanceId);

    const instance = await tx.approvalWorkflowInstance.findFirst({
      where: { id: instanceId, organizationId },
      include: {
        stageInstances: {
          where: { status: "IN_PROGRESS" },
          orderBy: [{ cycleNumber: "desc" }, { stageOrder: "desc" }, { iteration: "desc" }],
          take: 1,
          include: { stage: true },
        },
      },
    });

    if (!instance) {
      throw new WorkflowNotFoundError("Workflow instance not found.");
    }

    if (instance.status !== "IN_PROGRESS") {
      throw new StageNotActiveError(
        `Cannot record decision on a workflow with status "${instance.status}". Decisions can only be recorded on IN_PROGRESS workflows.`,
      );
    }

    const activeStageInstance = instance.stageInstances[0];
    if (!activeStageInstance || activeStageInstance.status !== "IN_PROGRESS") {
      throw new StageNotActiveError(
        "No active stage instance found for this workflow.",
      );
    }

    const currentStage = activeStageInstance.stage;

    if (approverId === instance.requesterId) {
      throw new SelfApprovalProhibitedError(
        "Requesters are prohibited from approving their own workflow requests.",
      );
    }

    const eligibility = await evaluateApproverEligibility({
      organizationId,
      stageId: currentStage.id,
      userId: approverId,
      requesterId: instance.requesterId,
      departmentId: instance.departmentId,
      tx,
    });

    if (!eligibility.eligible) {
      throw new ApproverEligibilityError(
        eligibility.reason ?? "User is not authorized to approve this stage.",
      );
    }

    const existingDecision = await tx.approvalDecision.findUnique({
      where: {
        stageInstanceId_approverId: {
          stageInstanceId: activeStageInstance.id,
          approverId,
        },
      },
    });

    if (existingDecision) {
      throw new DuplicateDecisionError(
        "Approver has already recorded a decision for this stage.",
      );
    }

    const now = new Date();
    const matchedRoleId = eligibility.matchedRoleId ?? null;
    const identitySnap = await resolveApprovalDecisionIdentitySnapshots(
      tx,
      organizationId,
      approverId,
      matchedRoleId,
    );

    const decision = await tx.approvalDecision.create({
      data: {
        organizationId,
        instanceId,
        stageInstanceId: activeStageInstance.id,
        cycleNumber: activeStageInstance.cycleNumber,
        approverId,
        matchedRoleId,
        approverNameSnapshot: identitySnap.approverNameSnapshot,
        matchedRoleNameSnapshot: identitySnap.matchedRoleNameSnapshot,
        decisionType,
        comment: comment?.trim() ?? null,
        decidedAt: now,
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        stageInstanceId: activeStageInstance.id,
        eventType: "DECISION_RECORDED",
        actorId: approverId,
        fromStatus: "IN_PROGRESS",
        toStatus: "IN_PROGRESS",
        details: {
          decisionId: decision.id,
          decisionType,
          matchedRoleId,
          cycleNumber: activeStageInstance.cycleNumber,
          comment: comment?.trim() ?? null,
        },
      },
    });

    if (decisionType === "REJECT") {
      const affectedStage = await tx.approvalStageInstance.updateMany({
        where: { id: activeStageInstance.id, status: "IN_PROGRESS" },
        data: {
          status: "REJECTED",
          completedAt: now,
          decisionSummary: `Rejected: ${comment?.trim()}`,
        },
      });

      if (affectedStage.count === 0) {
        throw new StageNotActiveError("Stage is no longer active for decisions.");
      }

      if (activeStageInstance.cycleId) {
        await tx.approvalWorkflowCycle.update({
          where: { id: activeStageInstance.cycleId },
          data: {
            status: "REJECTED",
            completedAt: now,
          },
        });
      }

      const updatedInstance = await tx.approvalWorkflowInstance.update({
        where: { id: instanceId },
        data: {
          status: "REJECTED",
          completedAt: now,
          currentStageId: null,
        },
      });

      await tx.approvalWorkflowEvent.create({
        data: {
          organizationId,
          instanceId,
          stageInstanceId: activeStageInstance.id,
          eventType: "INSTANCE_REJECTED",
          actorId: approverId,
          fromStatus: "IN_PROGRESS",
          toStatus: "REJECTED",
          details: {
            reason: comment?.trim(),
            cycleNumber: activeStageInstance.cycleNumber,
            stageName: currentStage.name,
            matchedRoleId,
          },
        },
      });

      const updatedStageInstance = await tx.approvalStageInstance.findUniqueOrThrow({
        where: { id: activeStageInstance.id },
      });

      return {
        outcome: "REJECTED" as const,
        decision,
        stageInstance: updatedStageInstance,
        stage: currentStage,
        instance: updatedInstance,
      };
    }

    if (decisionType === "REQUEST_CHANGES") {
      const affectedStage = await tx.approvalStageInstance.updateMany({
        where: { id: activeStageInstance.id, status: "IN_PROGRESS" },
        data: {
          status: "CHANGES_REQUESTED",
          completedAt: now,
          decisionSummary: `Changes requested: ${comment?.trim()}`,
        },
      });

      if (affectedStage.count === 0) {
        throw new StageNotActiveError("Stage is no longer active for decisions.");
      }

      if (activeStageInstance.cycleId) {
        await tx.approvalWorkflowCycle.update({
          where: { id: activeStageInstance.cycleId },
          data: {
            status: "CHANGES_REQUESTED",
            completedAt: now,
          },
        });
      }

      const updatedInstance = await tx.approvalWorkflowInstance.update({
        where: { id: instanceId },
        data: {
          status: "CHANGES_REQUESTED",
        },
      });

      await tx.approvalWorkflowEvent.create({
        data: {
          organizationId,
          instanceId,
          stageInstanceId: activeStageInstance.id,
          eventType: "CHANGES_REQUESTED",
          actorId: approverId,
          fromStatus: "IN_PROGRESS",
          toStatus: "CHANGES_REQUESTED",
          details: {
            reason: comment?.trim(),
            cycleNumber: activeStageInstance.cycleNumber,
            stageName: currentStage.name,
            matchedRoleId,
          },
        },
      });

      const updatedStageInstance = await tx.approvalStageInstance.findUniqueOrThrow({
        where: { id: activeStageInstance.id },
      });

      return {
        outcome: "CHANGES_REQUESTED" as const,
        decision,
        stageInstance: updatedStageInstance,
        stage: currentStage,
        instance: updatedInstance,
      };
    }

    if (decisionType === "APPROVE") {
      if (currentStage.approvalPolicy === "ANY_ONE") {
        const affectedStage = await tx.approvalStageInstance.updateMany({
          where: { id: activeStageInstance.id, status: "IN_PROGRESS" },
          data: {
            status: "APPROVED",
            completedAt: now,
            decisionSummary: `Approved by ${approverId}`,
          },
        });

        if (affectedStage.count === 0) {
          throw new StageNotActiveError(
            "Stage was already completed by another concurrent decision.",
          );
        }

        await tx.approvalWorkflowEvent.create({
          data: {
            organizationId,
            instanceId,
            stageInstanceId: activeStageInstance.id,
            eventType: "STAGE_COMPLETED",
            actorId: approverId,
            fromStatus: "IN_PROGRESS",
            toStatus: "APPROVED",
            details: {
              policy: "ANY_ONE",
              approvedBy: approverId,
              matchedRoleId,
              cycleNumber: activeStageInstance.cycleNumber,
            },
          },
        });

        const advanceResult = await advanceWorkflowOrComplete({
          tx,
          organizationId,
          instanceId,
          cycleId: activeStageInstance.cycleId,
          cycleNumber: activeStageInstance.cycleNumber,
          currentStageOrder: activeStageInstance.stageOrder,
          actorId: approverId,
        });

        return {
          outcome: advanceResult.outcome,
          decision,
          stage: currentStage,
          stageInstance: activeStageInstance,
          instance: advanceResult.instance,
          nextStageInstance: advanceResult.nextStageInstance,
          finalResponsibleRoleId:
            "finalResponsibleRoleId" in advanceResult
              ? advanceResult.finalResponsibleRoleId
              : null,
          eligibleFinalUserIds:
            "eligibleFinalUserIds" in advanceResult
              ? advanceResult.eligibleFinalUserIds
              : [],
          missingEligibleUsers:
            "missingEligibleUsers" in advanceResult
              ? advanceResult.missingEligibleUsers
              : false,
        };
      }

      if (currentStage.approvalPolicy === "ALL") {
        const { stageRoleIds, approvers: eligibleApproverList } =
          await getEligibleApproversWithRolesForStage({
            organizationId,
            stageId: currentStage.id,
            requesterId: instance.requesterId,
            departmentId: instance.departmentId,
            tx,
          });

        if (stageRoleIds.length === 0) {
          throw new WorkflowValidationError(
            "No active approval roles exist for this stage.",
          );
        }

        const eligibleByUser = new Map(
          eligibleApproverList.map((a) => [a.userId, a.roleIds]),
        );

        const allApproveDecisions = await tx.approvalDecision.findMany({
          where: {
            stageInstanceId: activeStageInstance.id,
            decisionType: "APPROVE",
          },
          select: { approverId: true, matchedRoleId: true },
        });

        const approverRoleSets: Array<{ userId: string; roleIds: string[] }> = [];
        const seenUsers = new Set<string>();

        for (const d of allApproveDecisions) {
          if (seenUsers.has(d.approverId)) continue;
          seenUsers.add(d.approverId);
          const currentRoles = eligibleByUser.get(d.approverId);
          const roleList =
            currentRoles && currentRoles.length > 0
              ? currentRoles
              : d.matchedRoleId
                ? [d.matchedRoleId]
                : [];
          if (roleList.length > 0) {
            approverRoleSets.push({ userId: d.approverId, roleIds: roleList });
          }
        }

        if (!seenUsers.has(approverId)) {
          seenUsers.add(approverId);
          const currentRoles =
            eligibility.matchedRoleIds && eligibility.matchedRoleIds.length > 0
              ? eligibility.matchedRoleIds
              : matchedRoleId
                ? [matchedRoleId]
                : [];
          if (currentRoles.length > 0) {
            approverRoleSets.push({ userId: approverId, roleIds: currentRoles });
          }
        }

        const coverage = canCoverAllRolesWithDistinctApprovers(
          stageRoleIds,
          approverRoleSets,
        );

        if (!coverage.complete) {
          return {
            outcome: "DECISION_RECORDED" as const,
            decision,
            stage: currentStage,
            stageInstance: activeStageInstance,
            instance,
            pendingRoleIds: coverage.uncoveredRoleIds,
          };
        }

        const affectedStage = await tx.approvalStageInstance.updateMany({
          where: { id: activeStageInstance.id, status: "IN_PROGRESS" },
          data: {
            status: "APPROVED",
            completedAt: now,
            decisionSummary: `Approved across all ${stageRoleIds.length} assigned role(s)`,
          },
        });

        if (affectedStage.count === 0) {
          throw new StageNotActiveError(
            "Stage was already completed by another concurrent decision.",
          );
        }

        await tx.approvalWorkflowEvent.create({
          data: {
            organizationId,
            instanceId,
            stageInstanceId: activeStageInstance.id,
            eventType: "STAGE_COMPLETED",
            actorId: approverId,
            fromStatus: "IN_PROGRESS",
            toStatus: "APPROVED",
            details: {
              policy: "ALL",
              requiredRoleCount: stageRoleIds.length,
              coveredRoles: coverage.coveredRoleIds,
              cycleNumber: activeStageInstance.cycleNumber,
            },
          },
        });

        const advanceResult = await advanceWorkflowOrComplete({
          tx,
          organizationId,
          instanceId,
          cycleId: activeStageInstance.cycleId,
          cycleNumber: activeStageInstance.cycleNumber,
          currentStageOrder: activeStageInstance.stageOrder,
          actorId: approverId,
        });

        return {
          outcome: advanceResult.outcome,
          decision,
          stage: currentStage,
          stageInstance: activeStageInstance,
          instance: advanceResult.instance,
          nextStageInstance: advanceResult.nextStageInstance,
          finalResponsibleRoleId:
            "finalResponsibleRoleId" in advanceResult
              ? advanceResult.finalResponsibleRoleId
              : null,
          eligibleFinalUserIds:
            "eligibleFinalUserIds" in advanceResult
              ? advanceResult.eligibleFinalUserIds
              : [],
          missingEligibleUsers:
            "missingEligibleUsers" in advanceResult
              ? advanceResult.missingEligibleUsers
              : false,
        };
      }
    }

    throw new WorkflowValidationError(
      `Unsupported decision type "${decisionType}".`,
    );
  };

  return callerTx ? run(callerTx) : prisma.$transaction(run);
}

/**
 * Records the final responsibility decision (APPROVE or REJECT) on a Fuel or
 * Maintenance workflow instance in FINAL_RESPONSIBILITY_PENDING status.
 *
 * Enforces:
 * - Row-level locking (`FOR UPDATE`) and conditional status/null-decision update.
 * - Revalidates acting user currently holds the configured active role in the org.
 * - Self-approval prohibition.
 * - Duplicate & concurrent decision prevention (at most one final decision per instance).
 * - Preserves workflow version pinning & append-only audit history.
 * - Never auto-fulfills Fuel or auto-completes Maintenance.
 */
export async function recordFinalResponsibilityDecision(
  input: RecordFinalResponsibilityDecisionInput,
) {
  const {
    organizationId,
    instanceId,
    approverId,
    decisionType,
    comment,
    tx: callerTx,
  } = input;

  if (decisionType !== "APPROVE" && decisionType !== "REJECT") {
    throw new WorkflowValidationError(
      `Final responsibility only supports APPROVE or REJECT decisions (received "${decisionType}").`,
    );
  }

  const trimmedComment = comment?.trim() || null;
  if (decisionType === "REJECT" && (!trimmedComment || trimmedComment.length < 3)) {
    throw new WorkflowValidationError(
      "A rejection reason of at least 3 characters is required when rejecting at final responsibility.",
    );
  }

  const run = async (tx: Prisma.TransactionClient) => {
    await lockWorkflowInstance(tx, organizationId, instanceId);

    const instance = await tx.approvalWorkflowInstance.findFirst({
      where: { id: instanceId, organizationId },
      include: {
        workflowVersion: {
          select: {
            id: true,
            versionNumber: true,
            finalResponsibleRoleId: true,
          },
        },
        cycles: {
          orderBy: { cycleNumber: "desc" },
          take: 1,
        },
      },
    });

    if (!instance) {
      throw new WorkflowNotFoundError("Workflow instance not found.");
    }

    if (!isFinalResponsibilityEligibleCategory(instance.category)) {
      throw new WorkflowValidationError(
        "Final responsibility decisions are only supported for FUEL_REQUEST and MAINTENANCE_REQUEST workflows.",
      );
    }

    if (instance.status !== "FINAL_RESPONSIBILITY_PENDING") {
      if (instance.finalDecisionAt !== null) {
        throw new DuplicateDecisionError(
          "A final responsibility decision has already been recorded for this workflow instance.",
        );
      }
      throw new StageNotActiveError(
        `Cannot record final responsibility decision on a workflow with status "${instance.status}". Workflow must be in FINAL_RESPONSIBILITY_PENDING status.`,
      );
    }

    if (instance.finalDecisionAt !== null) {
      throw new DuplicateDecisionError(
        "A final responsibility decision has already been recorded for this workflow instance.",
      );
    }

    const requiredRoleId =
      instance.finalResponsibleRoleId ??
      instance.workflowVersion.finalResponsibleRoleId;

    if (!requiredRoleId) {
      throw new WorkflowValidationError(
        "No final responsible role is configured on this workflow version.",
      );
    }

    if (approverId === instance.requesterId) {
      throw new SelfApprovalProhibitedError(
        "Requesters are prohibited from making the final responsibility decision on their own requests.",
      );
    }

    const eligibility = await evaluateFinalResponsibleEligibility({
      organizationId,
      roleId: requiredRoleId,
      userId: approverId,
      requesterId: instance.requesterId,
      departmentId: instance.departmentId,
      tx,
    });

    if (!eligibility.eligible) {
      throw new ApproverEligibilityError(
        eligibility.reason ??
          "User is not authorized to make the final responsibility decision.",
      );
    }

    const now = new Date();
    const nextStatus = decisionType === "APPROVE" ? "APPROVED" : "REJECTED";

    const affected = await tx.approvalWorkflowInstance.updateMany({
      where: {
        id: instanceId,
        organizationId,
        status: "FINAL_RESPONSIBILITY_PENDING",
        finalDecisionAt: null,
      },
      data: {
        status: nextStatus,
        currentStageId: null,
        completedAt: now,
        finalResponsibleRoleId: requiredRoleId,
        finalDecisionById: approverId,
        finalDecisionType: decisionType,
        finalDecisionComment: trimmedComment,
        finalDecisionAt: now,
        finalResponsibilityBlockedReason: null,
      },
    });

    if (affected.count !== 1) {
      throw new DuplicateDecisionError(
        "A concurrent final responsibility decision was already recorded for this workflow instance.",
      );
    }

    const latestCycle = instance.cycles[0] ?? null;
    let updatedCycle = null;
    if (latestCycle) {
      updatedCycle = await tx.approvalWorkflowCycle.update({
        where: { id: latestCycle.id },
        data: {
          status: nextStatus,
          completedAt: now,
        },
      });
    }

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        eventType: "FINAL_RESPONSIBILITY_DECISION_RECORDED",
        actorId: approverId,
        fromStatus: "FINAL_RESPONSIBILITY_PENDING",
        toStatus: nextStatus,
        details: {
          decisionType,
          comment: trimmedComment,
          finalResponsibleRoleId: requiredRoleId,
          finalResponsibleRoleName: eligibility.roleName ?? null,
          workflowVersionId: instance.workflowVersionId,
          versionNumber: instance.workflowVersion.versionNumber,
          cycleNumber: instance.currentCycleNumber,
          decidedAt: now.toISOString(),
        },
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        eventType:
          decisionType === "APPROVE"
            ? "FINAL_RESPONSIBILITY_APPROVED"
            : "FINAL_RESPONSIBILITY_REJECTED",
        actorId: approverId,
        fromStatus: "FINAL_RESPONSIBILITY_PENDING",
        toStatus: nextStatus,
        details: {
          cycleNumber: instance.currentCycleNumber,
          finalResponsibleRoleId: requiredRoleId,
          finalResponsibleRoleName: eligibility.roleName ?? null,
          workflowVersionId: instance.workflowVersionId,
          versionNumber: instance.workflowVersion.versionNumber,
          ...(decisionType === "REJECT" ? { reason: trimmedComment } : {}),
          ...(decisionType === "APPROVE" && trimmedComment
            ? { comment: trimmedComment }
            : {}),
          completedAt: now.toISOString(),
        },
      },
    });

    const updatedInstance = await tx.approvalWorkflowInstance.findUniqueOrThrow({
      where: { id: instanceId },
    });

    return {
      outcome:
        decisionType === "APPROVE"
          ? ("WORKFLOW_APPROVED" as const)
          : ("REJECTED" as const),
      instance: updatedInstance,
      cycle: updatedCycle,
      finalResponsibleRoleId: requiredRoleId,
      matchedRoleName: eligibility.roleName ?? null,
    };
  };

  return callerTx ? run(callerTx) : prisma.$transaction(run);
}

/**
 * Skips an optional stage through an explicit engine operation.
 */
export async function skipOptionalStage(input: SkipOptionalStageInput) {
  const { organizationId, instanceId, actorId, reason, tx: callerTx } = input;

  if (!reason || reason.trim().length < 3) {
    throw new WorkflowValidationError(
      "A reason of at least 3 characters is required to skip an optional stage.",
    );
  }

  const run = async (tx: Prisma.TransactionClient) => {
    const actor = await tx.user.findFirst({
      where: { id: actorId, organizationId, deletedAt: null },
    });
    if (!actor || actor.status !== "ACTIVE") {
      throw new WorkflowValidationError(
        "Actor not found or not active in the organization.",
      );
    }

    await lockWorkflowInstance(tx, organizationId, instanceId);

    const instance = await tx.approvalWorkflowInstance.findFirst({
      where: { id: instanceId, organizationId },
      include: {
        stageInstances: {
          where: { status: "IN_PROGRESS" },
          orderBy: [{ cycleNumber: "desc" }, { stageOrder: "desc" }, { iteration: "desc" }],
          take: 1,
          include: { stage: true },
        },
      },
    });

    if (!instance) {
      throw new WorkflowNotFoundError("Workflow instance not found.");
    }

    if (instance.status !== "IN_PROGRESS") {
      throw new StageNotActiveError(
        `Cannot skip stage on a workflow with status "${instance.status}".`,
      );
    }

    const activeStageInstance = instance.stageInstances[0];
    if (!activeStageInstance || activeStageInstance.status !== "IN_PROGRESS") {
      throw new StageNotActiveError("No active stage instance found.");
    }

    const stage = activeStageInstance.stage;

    if (!stage.isOptional) {
      throw new MandatoryStageCannotBeSkippedError(
        `Stage "${stage.name}" is mandatory and cannot be skipped.`,
      );
    }

    const eligibility = await evaluateApproverEligibility({
      organizationId,
      stageId: stage.id,
      userId: actorId,
      requesterId: instance.requesterId,
      departmentId: instance.departmentId,
      tx,
    });

    if (!eligibility.eligible) {
      throw new ApproverEligibilityError(
        eligibility.reason ?? "User is not authorized to skip this stage.",
      );
    }

    const now = new Date();

    const affected = await tx.approvalStageInstance.updateMany({
      where: { id: activeStageInstance.id, status: "IN_PROGRESS" },
      data: {
        status: "SKIPPED",
        completedAt: now,
        decisionSummary: `Skipped by ${actorId}: ${reason.trim()}`,
      },
    });

    if (affected.count === 0) {
      throw new StageNotActiveError("Stage is no longer active.");
    }

    const skipMatchedRoleId = eligibility.matchedRoleId ?? null;
    const skipIdentitySnap = await resolveApprovalDecisionIdentitySnapshots(
      tx,
      organizationId,
      actorId,
      skipMatchedRoleId,
    );

    const decision = await tx.approvalDecision.create({
      data: {
        organizationId,
        instanceId,
        stageInstanceId: activeStageInstance.id,
        cycleNumber: activeStageInstance.cycleNumber,
        approverId: actorId,
        matchedRoleId: skipMatchedRoleId,
        approverNameSnapshot: skipIdentitySnap.approverNameSnapshot,
        matchedRoleNameSnapshot: skipIdentitySnap.matchedRoleNameSnapshot,
        decisionType: "SKIP",
        comment: reason.trim(),
        decidedAt: now,
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        stageInstanceId: activeStageInstance.id,
        eventType: "STAGE_SKIPPED",
        actorId,
        fromStatus: "IN_PROGRESS",
        toStatus: "SKIPPED",
        details: {
          cycleNumber: activeStageInstance.cycleNumber,
          skippedStageId: stage.id,
          stageName: stage.name,
          reason: reason.trim(),
        },
      },
    });

    const advanceResult = await advanceWorkflowOrComplete({
      tx,
      organizationId,
      instanceId,
      cycleId: activeStageInstance.cycleId,
      cycleNumber: activeStageInstance.cycleNumber,
      currentStageOrder: activeStageInstance.stageOrder,
      actorId,
    });

    return {
      outcome: advanceResult.outcome,
      decision,
      stage,
      instance: advanceResult.instance,
      nextStageInstance: advanceResult.nextStageInstance,
      finalResponsibleRoleId:
        "finalResponsibleRoleId" in advanceResult
          ? advanceResult.finalResponsibleRoleId
          : null,
      eligibleFinalUserIds:
        "eligibleFinalUserIds" in advanceResult
          ? advanceResult.eligibleFinalUserIds
          : [],
      missingEligibleUsers:
        "missingEligibleUsers" in advanceResult
          ? advanceResult.missingEligibleUsers
          : false,
    };
  };

  return callerTx ? run(callerTx) : prisma.$transaction(run);
}

/**
 * Resubmits a workflow request that had changes requested.
 * Issue #58 Section 13:
 * - Preserves all prior cycle stage instances & approval decisions untouched.
 * - Starts a brand new Approval Cycle (`cycleNumber + 1`) from Stage 1 on the pinned version.
 * - Prior decisions never count toward the new cycle.
 */
export async function resubmitWorkflowInstance(input: ResubmitWorkflowInput) {
  const {
    organizationId,
    instanceId,
    requesterId,
    comment,
    requestSnapshot,
    tx: callerTx,
  } = input;

  const run = async (tx: Prisma.TransactionClient) => {
    await lockWorkflowInstance(tx, organizationId, instanceId);

    const instance = await tx.approvalWorkflowInstance.findFirst({
      where: { id: instanceId, organizationId },
      include: {
        workflowVersion: {
          include: {
            stages: {
              where: { deletedAt: null },
              orderBy: { stageOrder: "asc" },
            },
          },
        },
        stageInstances: {
          orderBy: [{ cycleNumber: "desc" }, { stageOrder: "desc" }, { iteration: "desc" }],
          take: 1,
          include: { stage: true },
        },
      },
    });

    if (!instance) {
      throw new WorkflowNotFoundError("Workflow instance not found.");
    }

    if (instance.status !== "CHANGES_REQUESTED") {
      throw new StageNotActiveError(
        `Cannot resubmit a workflow with status "${instance.status}". Workflow must be in CHANGES_REQUESTED status.`,
      );
    }

    if (requesterId !== instance.requesterId) {
      throw new UnauthorizedWorkflowActionError(
        "Only the original requester may resubmit corrected requests.",
      );
    }

    const stages = instance.workflowVersion.stages;
    const isZeroStageEligible = isFinalResponsibilityEligibleCategory(instance.category);
    if (isZeroStageEligible && !instance.workflowVersion.finalResponsibleRoleId) {
      throw new WorkflowValidationError(
        `Pinned ${instance.category} workflow version is missing a required final responsible role.`,
      );
    }
    if ((!stages || stages.length === 0) && !isZeroStageEligible) {
      throw new StageNotActiveError(
        "No active workflow stages found on the pinned workflow version.",
      );
    }

    const firstStage = stages[0] ?? null;
    const now = new Date();
    const nextCycleNumber = instance.currentCycleNumber + 1;

    const affected = await tx.approvalWorkflowInstance.updateMany({
      where: { id: instanceId, status: "CHANGES_REQUESTED" },
      data: {
        status: "IN_PROGRESS",
        currentStageId: null,
        currentCycleNumber: nextCycleNumber,
      },
    });

    if (affected.count !== 1) {
      throw new StageNotActiveError(
        "Workflow instance is no longer in CHANGES_REQUESTED status.",
      );
    }

    const newCycle = await tx.approvalWorkflowCycle.create({
      data: {
        organizationId,
        instanceId,
        workflowVersionId: instance.workflowVersionId,
        cycleNumber: nextCycleNumber,
        status: "IN_PROGRESS",
        startedById: requesterId,
        startedAt: now,
        resubmissionComment: comment?.trim() ?? null,
        ...(requestSnapshot !== undefined ? { requestSnapshot } : {}),
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        eventType: "REQUEST_RESUBMITTED",
        actorId: requesterId,
        fromStatus: "CHANGES_REQUESTED",
        toStatus: "IN_PROGRESS",
        details: {
          cycleNumber: nextCycleNumber,
          iteration: nextCycleNumber,
          comment: comment?.trim() ?? null,
          restartedFromStageOrder: firstStage?.stageOrder ?? null,
          restartedFromStageName: firstStage?.name ?? null,
          directToFinalResponsibility: firstStage === null,
        },
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        eventType: "CYCLE_STARTED",
        actorId: requesterId,
        fromStatus: "CHANGES_REQUESTED",
        toStatus: "IN_PROGRESS",
        details: {
          cycleId: newCycle.id,
          cycleNumber: nextCycleNumber,
          workflowVersionId: instance.workflowVersionId,
        },
      },
    });

    const entryResult = await enterNextEligibleStageOrComplete({
      tx,
      organizationId,
      instanceId,
      cycleId: newCycle.id,
      cycleNumber: nextCycleNumber,
      stages,
      startIndex: 0,
      requesterId: instance.requesterId,
      departmentId: instance.departmentId,
      actorId: requesterId,
      isWorkflowStart: true,
    });

    return {
      outcome: entryResult.outcome,
      instance: entryResult.instance,
      cycle: entryResult.cycle ?? newCycle,
      stageInstance: entryResult.nextStageInstance,
      firstStage: entryResult.activeStage,
      skippedStageInstances: entryResult.skippedStageInstances,
      finalResponsibleRoleId:
        "finalResponsibleRoleId" in entryResult
          ? entryResult.finalResponsibleRoleId
          : null,
      eligibleFinalUserIds:
        "eligibleFinalUserIds" in entryResult
          ? entryResult.eligibleFinalUserIds
          : [],
      missingEligibleUsers:
        "missingEligibleUsers" in entryResult
          ? entryResult.missingEligibleUsers
          : false,
    };
  };

  return callerTx ? run(callerTx) : prisma.$transaction(run);
}

/**
 * Transitions an APPROVED workflow instance into CHANGES_REQUESTED when a Transport Manager
 * requests modifications prior to trip start/completion.
 * Preserves all prior workflow cycles, stage instances, and approval decisions untouched.
 */
export async function requestChangesFromApprovedWorkflowInstance(input: {
  organizationId: string;
  instanceId: string;
  actorId: string;
  actorName: string;
  reason: string;
  tx?: Prisma.TransactionClient;
}) {
  const { organizationId, instanceId, actorId, actorName, reason, tx: callerTx } =
    input;
  const trimmedReason = reason.trim();
  if (trimmedReason.length < 5) {
    throw new WorkflowValidationError(
      "A change-request reason of at least 5 characters is required.",
    );
  }

  const run = async (tx: Prisma.TransactionClient) => {
    await lockWorkflowInstance(tx, organizationId, instanceId);

    const instance = await tx.approvalWorkflowInstance.findFirst({
      where: { id: instanceId, organizationId },
    });

    if (!instance) {
      throw new WorkflowNotFoundError("Workflow instance not found.");
    }

    if (instance.status !== "APPROVED") {
      throw new StageNotActiveError(
        `Cannot request changes on a workflow with status "${instance.status}". Workflow must be APPROVED.`,
      );
    }

    const updated = await tx.approvalWorkflowInstance.updateMany({
      where: {
        id: instanceId,
        organizationId,
        status: "APPROVED",
      },
      data: {
        status: "CHANGES_REQUESTED",
        completedAt: null,
        currentStageId: null,
      },
    });

    if (updated.count !== 1) {
      throw new StageNotActiveError(
        "Workflow instance status changed concurrently. Please refresh and try again.",
      );
    }

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        eventType: "CHANGES_REQUESTED",
        actorId,
        fromStatus: "APPROVED",
        toStatus: "CHANGES_REQUESTED",
        details: {
          source: "TRANSPORT_MANAGER",
          actorName,
          reason: trimmedReason,
          cycleNumber: instance.currentCycleNumber,
        },
      },
    });

    return tx.approvalWorkflowInstance.findUniqueOrThrow({
      where: { id: instanceId },
    });
  };

  return callerTx ? run(callerTx) : prisma.$transaction(run);
}

/**
 * Cancels an in-flight workflow instance when permitted.
 */
export async function cancelWorkflowInstance(input: CancelWorkflowInput) {
  const { organizationId, instanceId, actorId, reason, tx: callerTx } = input;

  if (!reason || reason.trim().length < 3) {
    throw new WorkflowValidationError(
      "A cancellation reason of at least 3 characters is required.",
    );
  }

  const run = async (tx: Prisma.TransactionClient) => {
    const actor = await tx.user.findFirst({
      where: { id: actorId, organizationId, deletedAt: null },
    });
    if (!actor || actor.status !== "ACTIVE") {
      throw new WorkflowValidationError(
        "Actor not found or not active in the organization.",
      );
    }

    await lockWorkflowInstance(tx, organizationId, instanceId);

    const instance = await tx.approvalWorkflowInstance.findFirst({
      where: { id: instanceId, organizationId },
      include: {
        stageInstances: {
          where: { status: "IN_PROGRESS" },
        },
        cycles: {
          where: { status: { in: ["IN_PROGRESS", "CHANGES_REQUESTED", "PENDING"] } },
        },
      },
    });

    if (!instance) {
      throw new WorkflowNotFoundError("Workflow instance not found.");
    }

    if (
      instance.status === "APPROVED" ||
      instance.status === "REJECTED" ||
      instance.status === "CANCELLED"
    ) {
      throw new StageNotActiveError(
        `Cannot cancel workflow instance in terminal status "${instance.status}".`,
      );
    }

    const now = new Date();

    for (const activeStage of instance.stageInstances) {
      await tx.approvalStageInstance.update({
        where: { id: activeStage.id },
        data: {
          status: "CANCELLED",
          completedAt: now,
          decisionSummary: `Workflow cancelled: ${reason.trim()}`,
        },
      });
    }

    for (const activeCycle of instance.cycles) {
      await tx.approvalWorkflowCycle.update({
        where: { id: activeCycle.id },
        data: {
          status: "CANCELLED",
          completedAt: now,
        },
      });
    }

    const updatedInstance = await tx.approvalWorkflowInstance.update({
      where: { id: instanceId },
      data: {
        status: "CANCELLED",
        completedAt: now,
        cancelledById: actorId,
        cancelledAt: now,
        cancellationReason: reason.trim(),
        currentStageId: null,
      },
    });

    await tx.approvalWorkflowEvent.create({
      data: {
        organizationId,
        instanceId,
        eventType: "INSTANCE_CANCELLED",
        actorId,
        fromStatus: instance.status,
        toStatus: "CANCELLED",
        details: {
          reason: reason.trim(),
          cycleNumber: instance.currentCycleNumber,
        },
      },
    });

    return updatedInstance;
  };

  return callerTx ? run(callerTx) : prisma.$transaction(run);
}

/**
 * Retrieves the full audit history of events for a workflow instance.
 */
export async function getWorkflowHistory(params: {
  organizationId: string;
  instanceId: string;
}) {
  const { organizationId, instanceId } = params;

  return prisma.approvalWorkflowEvent.findMany({
    where: { instanceId, organizationId },
    orderBy: { createdAt: "asc" },
    include: {
      actor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      stageInstance: {
        select: {
          id: true,
          cycleNumber: true,
          stageOrder: true,
          iteration: true,
          stage: { select: { name: true } },
        },
      },
    },
  });
}
