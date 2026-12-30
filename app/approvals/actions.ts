"use server";

import { revalidatePath } from "next/cache";
import type { ApprovalDecisionType } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { issueApprovalCertificateInTx } from "@/lib/workflow/approval-certificate-service";
import {
  notifyApprovalCompletedAndTransportHandover,
  notifyChangesRequested,
  notifyFinalResponsibilityEntered,
  notifyFinalResponsibilityMissingUsers,
  notifyFinalResponsibilityRejected,
  notifyOperationalWorkflowApproved,
  notifyStageEntered,
  notifyWorkflowRejected,
  recordApprovalDecision,
  recordFinalResponsibilityDecision,
  skipOptionalStage,
} from "@/lib/workflow";
import { decodeSpecialRequirements } from "@/lib/department-auth";
import { checkUserApprovalsAccess } from "@/lib/approvals-access";
import { getAuthorizationContext } from "@/lib/rbac";

export type ApproverActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
};

function revalidateWorkflowEntityPaths(
  instanceId: string,
  entityType: string | null | undefined,
  entityRequestId: string | null,
) {
  revalidatePath("/approvals");
  revalidatePath(`/approvals/${instanceId}`);

  if (entityType === "TRANSPORTATION_REQUEST") {
    revalidatePath("/department");
    revalidatePath("/department/requests");
    revalidatePath("/organization");
    revalidatePath("/organization/requests");
    revalidatePath("/transport");
    revalidatePath("/transport/trips");
    if (entityRequestId) {
      revalidatePath(`/department/requests/${entityRequestId}`);
      revalidatePath(`/organization/requests/${entityRequestId}`);
    }
  } else if (entityType === "FUEL_REQUEST") {
    revalidatePath("/transport/fuel/requests");
    if (entityRequestId) {
      revalidatePath(`/transport/fuel/requests/${entityRequestId}`);
    }
  } else if (entityType === "MAINTENANCE_REQUEST") {
    revalidatePath("/transport/maintenance/requests");
    revalidatePath("/dashboard/maintenance");
    if (entityRequestId) {
      revalidatePath(`/transport/maintenance/requests/${entityRequestId}`);
    }
  }
}

export async function processWorkflowDecisionAction(
  _prev: ApproverActionState,
  formData: FormData,
): Promise<ApproverActionState> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { error: "Your session has expired. Please sign in again." };
    }

    const authContext = await getAuthorizationContext();
    if (!authContext || !authContext.organizationId) {
      return { error: "User is not active in this organization." };
    }
    const canAccessApprovals = await checkUserApprovalsAccess(authContext);
    if (!canAccessApprovals) {
      return { error: "You are not authorized to access approval actions." };
    }

    const instanceId = String(formData.get("instanceId") ?? "").trim();
    const decisionType = String(
      formData.get("decisionType") ?? "",
    ).trim() as ApprovalDecisionType;
    const comment = String(formData.get("comment") ?? "").trim();

    if (!instanceId) return { error: "Invalid workflow instance ID." };
    if (!["APPROVE", "REJECT", "REQUEST_CHANGES"].includes(decisionType)) {
      return { error: `Invalid decision type "${decisionType}".` };
    }

    if (
      (decisionType === "REJECT" || decisionType === "REQUEST_CHANGES") &&
      comment.length < 3
    ) {
      return {
        error: `A comment of at least 3 characters is required for ${decisionType}.`,
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        organizationId: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
        deletedAt: true,
      },
    });

    if (
      !user ||
      user.status !== "ACTIVE" ||
      user.deletedAt !== null ||
      !user.organizationId ||
      user.organizationId !== authContext.organizationId
    ) {
      return { error: "User is not active in this organization." };
    }

    const organizationId = authContext.organizationId;
    const actorName =
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.email ||
      "Approver";

    const outcome = await prisma.$transaction(async (tx) => {
      // 1. Record decision through workflow engine (Sole creator of ApprovalDecision)
      const decisionResult = await recordApprovalDecision({
        organizationId,
        instanceId,
        approverId: user.id,
        decisionType,
        comment: comment || null,
        tx,
      });

      // 2. Load instance to inspect entityType and entityId
      const instance = await tx.approvalWorkflowInstance.findUniqueOrThrow({
        where: { id: instanceId },
      });

      // 3. Synchronize TransportationRequest status & idempotent targeted notifications atomically
      let entityRequestId: string | null = null;
      if (instance.entityType === "TRANSPORTATION_REQUEST") {
        const req = await tx.transportationRequest.findUniqueOrThrow({
          where: { id: instance.entityId },
          include: { department: { select: { name: true } } },
        });
        entityRequestId = req.id;

        const now = new Date();
        const cycleNumber = decisionResult.stageInstance.cycleNumber;
        const stageName = decisionResult.stage.name;

        if (
          decisionResult.outcome === "STAGE_ADVANCED" &&
          decisionResult.nextStageInstance
        ) {
          const nextStage = await tx.approvalWorkflowStage.findUnique({
            where: { id: decisionResult.nextStageInstance.stageId },
            select: { id: true, name: true, stageOrder: true },
          });
          if (nextStage) {
            await notifyStageEntered({
              tx,
              organizationId,
              instanceId,
              stageInstanceId: decisionResult.nextStageInstance.id,
              stageId: nextStage.id,
              stageName: nextStage.name,
              stageOrder: nextStage.stageOrder,
              cycleNumber: decisionResult.nextStageInstance.cycleNumber,
              requesterId: req.requestedById,
              departmentId: req.departmentId,
              requestPurpose: req.purpose,
              requestEntityId: req.id,
              isResubmission: false,
            });
          }
        } else if (decisionResult.outcome === "WORKFLOW_APPROVED") {
          await tx.transportationRequest.update({
            where: { id: req.id },
            data: {
              status: "APPROVED",
              reviewedById: user.id,
              reviewedAt: now,
              rejectionReason: null,
            },
          });

          const currentMeta = decodeSpecialRequirements(
            req.specialRequirements,
          );
          await notifyApprovalCompletedAndTransportHandover({
            tx,
            organizationId,
            instanceId,
            cycleNumber,
            actorName,
            requesterId: req.requestedById,
            departmentId: req.departmentId,
            departmentName: req.department.name,
            requestPurpose: req.purpose,
            origin: req.origin,
            destination: req.destination,
            passengerCount: req.passengerCount,
            isUrgent: currentMeta.priority === "URGENT",
            requestEntityId: req.id,
            comment: comment || null,
          });
        } else if (decisionResult.outcome === "REJECTED") {
          await tx.transportationRequest.update({
            where: { id: req.id },
            data: {
              status: "REJECTED",
              rejectionReason: comment,
              reviewedById: user.id,
              reviewedAt: now,
            },
          });

          await notifyWorkflowRejected({
            tx,
            organizationId,
            instanceId,
            stageInstanceId: decisionResult.stageInstance.id,
            stageName,
            cycleNumber,
            actorId: user.id,
            actorName,
            requesterId: req.requestedById,
            requestPurpose: req.purpose,
            requestEntityId: req.id,
            reason: comment,
          });
        } else if (decisionResult.outcome === "CHANGES_REQUESTED") {
          await tx.transportationRequest.update({
            where: { id: req.id },
            data: {
              status: "CHANGES_REQUESTED",
            },
          });

          await notifyChangesRequested({
            tx,
            organizationId,
            instanceId,
            stageInstanceId: decisionResult.stageInstance.id,
            stageName,
            cycleNumber,
            actorId: user.id,
            actorName,
            requesterId: req.requestedById,
            requestPurpose: req.purpose,
            requestEntityId: req.id,
            comment,
          });
        }
      } else if (instance.entityType === "FUEL_REQUEST") {
        const fuelReq = await tx.fuelRequest.findFirst({
          where: { id: instance.entityId, organizationId, deletedAt: null },
        });
        if (!fuelReq) {
          throw new Error(
            "Associated fuel request was not found in this organization or has been deleted.",
          );
        }
        entityRequestId = fuelReq.id;
        const now = new Date();
        const cycleNumber = decisionResult.stageInstance.cycleNumber;
        const stageName = decisionResult.stage.name;

        if (
          decisionResult.outcome === "STAGE_ADVANCED" &&
          decisionResult.nextStageInstance
        ) {
          const nextStage = await tx.approvalWorkflowStage.findUnique({
            where: { id: decisionResult.nextStageInstance.stageId },
            select: { id: true, name: true, stageOrder: true },
          });
          if (nextStage) {
            await notifyStageEntered({
              tx,
              organizationId,
              instanceId,
              stageInstanceId: decisionResult.nextStageInstance.id,
              stageId: nextStage.id,
              stageName: nextStage.name,
              stageOrder: nextStage.stageOrder,
              cycleNumber: decisionResult.nextStageInstance.cycleNumber,
              requesterId: fuelReq.requestedById,
              departmentId: instance.departmentId,
              requestPurpose: fuelReq.purpose,
              requestEntityId: fuelReq.id,
              entityType: "FUEL_REQUEST",
              isResubmission: false,
            });
          }
        } else if (
          decisionResult.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
          decisionResult.finalResponsibleRoleId
        ) {
          if (decisionResult.missingEligibleUsers) {
            await notifyFinalResponsibilityMissingUsers({
              tx,
              organizationId,
              instanceId,
              workflowId: instance.workflowId,
              cycleNumber,
              finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
              entityType: "FUEL_REQUEST",
              requestEntityId: fuelReq.id,
              requestTitle: fuelReq.purpose,
            });
          } else {
            await notifyFinalResponsibilityEntered({
              tx,
              organizationId,
              instanceId,
              cycleNumber,
              finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
              requesterId: fuelReq.requestedById,
              departmentId: instance.departmentId,
              entityType: "FUEL_REQUEST",
              requestEntityId: fuelReq.id,
              requestTitle: fuelReq.purpose,
              eligibleUserIds: decisionResult.eligibleFinalUserIds,
            });
          }
        } else if (decisionResult.outcome === "WORKFLOW_APPROVED") {
          await tx.fuelRequest.update({
            where: { id: fuelReq.id },
            data: {
              status: "APPROVED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: null,
            },
          });

          await issueApprovalCertificateInTx({
            tx,
            organizationId,
            domain: "FUEL_REQUEST",
            requestId: fuelReq.id,
            workflowInstanceId: instanceId,
            cycleNumber,
            issuedById: user.id,
            approvalMode: "HUMAN_APPROVAL",
            issuedAt: now,
          });

          await notifyOperationalWorkflowApproved({
            tx,
            organizationId,
            instanceId,
            cycleNumber,
            actorName,
            requesterId: fuelReq.requestedById,
            entityType: "FUEL_REQUEST",
            requestEntityId: fuelReq.id,
            requestTitle: fuelReq.purpose,
            actionUrl: `/transport/fuel/requests/${fuelReq.id}`,
          });
        } else if (decisionResult.outcome === "REJECTED") {
          await tx.fuelRequest.update({
            where: { id: fuelReq.id },
            data: {
              status: "REJECTED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: comment,
            },
          });

          await notifyWorkflowRejected({
            tx,
            organizationId,
            instanceId,
            stageInstanceId: decisionResult.stageInstance.id,
            stageName,
            cycleNumber,
            actorId: user.id,
            actorName,
            requesterId: fuelReq.requestedById,
            requestPurpose: fuelReq.purpose,
            requestEntityId: fuelReq.id,
            reason: comment,
            entityType: "FUEL_REQUEST",
            requesterActionUrl: `/transport/fuel/requests/${fuelReq.id}`,
          });
        } else if (decisionResult.outcome === "CHANGES_REQUESTED") {
          await tx.fuelRequest.update({
            where: { id: fuelReq.id },
            data: { status: "CHANGES_REQUESTED" },
          });

          await notifyChangesRequested({
            tx,
            organizationId,
            instanceId,
            stageInstanceId: decisionResult.stageInstance.id,
            stageName,
            cycleNumber,
            actorId: user.id,
            actorName,
            requesterId: fuelReq.requestedById,
            requestPurpose: fuelReq.purpose,
            requestEntityId: fuelReq.id,
            comment,
            entityType: "FUEL_REQUEST",
            requesterActionUrl: `/transport/fuel/requests/${fuelReq.id}`,
          });
        }
      } else if (instance.entityType === "MAINTENANCE_REQUEST") {
        const maintReq = await tx.maintenanceRequest.findFirst({
          where: { id: instance.entityId, organizationId, deletedAt: null },
        });
        if (!maintReq) {
          throw new Error(
            "Associated maintenance request was not found in this organization or has been deleted.",
          );
        }
        entityRequestId = maintReq.id;
        const now = new Date();
        const cycleNumber = decisionResult.stageInstance.cycleNumber;
        const stageName = decisionResult.stage.name;

        if (
          decisionResult.outcome === "STAGE_ADVANCED" &&
          decisionResult.nextStageInstance
        ) {
          const nextStage = await tx.approvalWorkflowStage.findUnique({
            where: { id: decisionResult.nextStageInstance.stageId },
            select: { id: true, name: true, stageOrder: true },
          });
          if (nextStage) {
            await notifyStageEntered({
              tx,
              organizationId,
              instanceId,
              stageInstanceId: decisionResult.nextStageInstance.id,
              stageId: nextStage.id,
              stageName: nextStage.name,
              stageOrder: nextStage.stageOrder,
              cycleNumber: decisionResult.nextStageInstance.cycleNumber,
              requesterId: maintReq.requestedById,
              departmentId: instance.departmentId,
              requestPurpose: maintReq.title,
              requestEntityId: maintReq.id,
              entityType: "MAINTENANCE_REQUEST",
              isResubmission: false,
            });
          }
        } else if (
          decisionResult.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
          decisionResult.finalResponsibleRoleId
        ) {
          if (decisionResult.missingEligibleUsers) {
            await notifyFinalResponsibilityMissingUsers({
              tx,
              organizationId,
              instanceId,
              workflowId: instance.workflowId,
              cycleNumber,
              finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
              entityType: "MAINTENANCE_REQUEST",
              requestEntityId: maintReq.id,
              requestTitle: maintReq.title,
            });
          } else {
            await notifyFinalResponsibilityEntered({
              tx,
              organizationId,
              instanceId,
              cycleNumber,
              finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
              requesterId: maintReq.requestedById,
              departmentId: instance.departmentId,
              entityType: "MAINTENANCE_REQUEST",
              requestEntityId: maintReq.id,
              requestTitle: maintReq.title,
              eligibleUserIds: decisionResult.eligibleFinalUserIds,
            });
          }
        } else if (decisionResult.outcome === "WORKFLOW_APPROVED") {
          await tx.maintenanceRequest.update({
            where: { id: maintReq.id },
            data: {
              status: "APPROVED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: null,
            },
          });

          await issueApprovalCertificateInTx({
            tx,
            organizationId,
            domain: "MAINTENANCE_REQUEST",
            requestId: maintReq.id,
            workflowInstanceId: instanceId,
            cycleNumber,
            issuedById: user.id,
            approvalMode: "HUMAN_APPROVAL",
            issuedAt: now,
          });

          await notifyOperationalWorkflowApproved({
            tx,
            organizationId,
            instanceId,
            cycleNumber,
            actorName,
            requesterId: maintReq.requestedById,
            entityType: "MAINTENANCE_REQUEST",
            requestEntityId: maintReq.id,
            requestTitle: maintReq.title,
            actionUrl: `/transport/maintenance/requests/${maintReq.id}`,
          });
        } else if (decisionResult.outcome === "REJECTED") {
          await tx.maintenanceRequest.update({
            where: { id: maintReq.id },
            data: {
              status: "REJECTED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: comment,
            },
          });

          await notifyWorkflowRejected({
            tx,
            organizationId,
            instanceId,
            stageInstanceId: decisionResult.stageInstance.id,
            stageName,
            cycleNumber,
            actorId: user.id,
            actorName,
            requesterId: maintReq.requestedById,
            requestPurpose: maintReq.title,
            requestEntityId: maintReq.id,
            reason: comment,
            entityType: "MAINTENANCE_REQUEST",
            requesterActionUrl: `/transport/maintenance/requests/${maintReq.id}`,
          });
        } else if (decisionResult.outcome === "CHANGES_REQUESTED") {
          await tx.maintenanceRequest.update({
            where: { id: maintReq.id },
            data: { status: "CHANGES_REQUESTED" },
          });

          await notifyChangesRequested({
            tx,
            organizationId,
            instanceId,
            stageInstanceId: decisionResult.stageInstance.id,
            stageName,
            cycleNumber,
            actorId: user.id,
            actorName,
            requesterId: maintReq.requestedById,
            requestPurpose: maintReq.title,
            requestEntityId: maintReq.id,
            comment,
            entityType: "MAINTENANCE_REQUEST",
            requesterActionUrl: `/transport/maintenance/requests/${maintReq.id}`,
          });
        }
      }

      return { decisionResult, entityType: instance.entityType, entityRequestId };
    });

    try {
      revalidateWorkflowEntityPaths(
        instanceId,
        outcome.entityType,
        outcome.entityRequestId,
      );
    } catch { }

    const messages: Record<string, string> = {
      WORKFLOW_APPROVED:
        "Decision recorded: Approval workflow completed and request approved!",
      FINAL_RESPONSIBILITY_PENDING:
        "Decision recorded: All intermediate stages completed. Request handed off to the final responsible role for final decision.",
      STAGE_ADVANCED:
        "Decision recorded: Stage approved and workflow advanced to next stage.",
      DECISION_RECORDED:
        "Your approval decision was recorded. Waiting for remaining required approvers.",
      REJECTED: "Decision recorded: Request rejected and workflow terminated.",
      CHANGES_REQUESTED:
        "Decision recorded: Changes requested and returned to requester.",
    };

    return {
      ok: true,
      message:
        messages[outcome.decisionResult.outcome] ??
        "Decision recorded successfully.",
    };
  } catch (err: unknown) {
    console.error("processWorkflowDecisionAction failed:", err);
    return {
      error:
        err instanceof Error && err.message
          ? err.message
          : "Failed to record approval decision. Please try again.",
    };
  }
}

export async function skipWorkflowStageAction(
  _prev: ApproverActionState,
  formData: FormData,
): Promise<ApproverActionState> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { error: "Your session has expired. Please sign in again." };
    }

    const authContext = await getAuthorizationContext();
    if (!authContext || !authContext.organizationId) {
      return { error: "User is not active in this organization." };
    }
    const canAccessApprovals = await checkUserApprovalsAccess(authContext);
    if (!canAccessApprovals) {
      return { error: "You are not authorized to access approval actions." };
    }

    const instanceId = String(formData.get("instanceId") ?? "").trim();
    const reason = String(formData.get("reason") ?? "").trim();

    if (!instanceId) return { error: "Invalid workflow instance ID." };
    if (reason.length < 3) {
      return { error: "A skip reason of at least 3 characters is required." };
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        organizationId: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
        deletedAt: true,
      },
    });

    if (
      !user ||
      user.status !== "ACTIVE" ||
      user.deletedAt !== null ||
      !user.organizationId ||
      user.organizationId !== authContext.organizationId
    ) {
      return { error: "User is not active in this organization." };
    }

    const organizationId = authContext.organizationId;
    const actorName =
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.email ||
      "Approver";

    const outcome = await prisma.$transaction(async (tx) => {
      const skipResult = await skipOptionalStage({
        organizationId,
        instanceId,
        actorId: user.id,
        reason,
        tx,
      });

      const instance = await tx.approvalWorkflowInstance.findUniqueOrThrow({
        where: { id: instanceId },
      });

      let entityRequestId: string | null = null;
      if (instance.entityType === "TRANSPORTATION_REQUEST") {
        const req = await tx.transportationRequest.findUniqueOrThrow({
          where: { id: instance.entityId },
          include: { department: { select: { name: true } } },
        });
        entityRequestId = req.id;

        const now = new Date();

        if (skipResult.outcome === "STAGE_ADVANCED" && skipResult.nextStageInstance) {
          const nextStage = await tx.approvalWorkflowStage.findUnique({
            where: { id: skipResult.nextStageInstance.stageId },
            select: { id: true, name: true, stageOrder: true },
          });
          if (nextStage) {
            await notifyStageEntered({
              tx,
              organizationId,
              instanceId,
              stageInstanceId: skipResult.nextStageInstance.id,
              stageId: nextStage.id,
              stageName: nextStage.name,
              stageOrder: nextStage.stageOrder,
              cycleNumber: skipResult.nextStageInstance.cycleNumber,
              requesterId: req.requestedById,
              departmentId: req.departmentId,
              requestPurpose: req.purpose,
              requestEntityId: req.id,
              isResubmission: false,
            });
          }
        } else if (skipResult.outcome === "WORKFLOW_APPROVED") {
          const lastHumanApprove = await tx.approvalDecision.findFirst({
            where: {
              organizationId,
              instanceId,
              cycleNumber: instance.currentCycleNumber,
              decisionType: "APPROVE",
            },
            orderBy: { decidedAt: "desc" },
            select: { approverId: true },
          });

          await tx.transportationRequest.update({
            where: { id: req.id },
            data: {
              status: "APPROVED",
              reviewedById: lastHumanApprove?.approverId ?? null,
              reviewedAt: now,
              rejectionReason: null,
            },
          });

          const currentMeta = decodeSpecialRequirements(
            req.specialRequirements,
          );
          await notifyApprovalCompletedAndTransportHandover({
            tx,
            organizationId,
            instanceId,
            cycleNumber: instance.currentCycleNumber,
            actorName: lastHumanApprove
              ? `${actorName} (optional stage skipped)`
              : "System (no human approval decision recorded)",
            requesterId: req.requestedById,
            departmentId: req.departmentId,
            departmentName: req.department.name,
            requestPurpose: req.purpose,
            origin: req.origin,
            destination: req.destination,
            passengerCount: req.passengerCount,
            isUrgent: currentMeta.priority === "URGENT",
            requestEntityId: req.id,
            comment: `Optional stage skipped: ${reason}`,
          });
        }
      } else if (instance.entityType === "FUEL_REQUEST") {
        const fuelReq = await tx.fuelRequest.findFirst({
          where: { id: instance.entityId, organizationId, deletedAt: null },
        });
        if (!fuelReq) {
          throw new Error(
            "Associated fuel request was not found in this organization or has been deleted.",
          );
        }
        entityRequestId = fuelReq.id;
        const now = new Date();
        if (skipResult.outcome === "STAGE_ADVANCED" && skipResult.nextStageInstance) {
          const nextStage = await tx.approvalWorkflowStage.findUnique({
            where: { id: skipResult.nextStageInstance.stageId },
            select: { id: true, name: true, stageOrder: true },
          });
          if (nextStage) {
            await notifyStageEntered({
              tx,
              organizationId,
              instanceId,
              stageInstanceId: skipResult.nextStageInstance.id,
              stageId: nextStage.id,
              stageName: nextStage.name,
              stageOrder: nextStage.stageOrder,
              cycleNumber: skipResult.nextStageInstance.cycleNumber,
              requesterId: fuelReq.requestedById,
              departmentId: instance.departmentId,
              requestPurpose: fuelReq.purpose,
              requestEntityId: fuelReq.id,
              entityType: "FUEL_REQUEST",
              isResubmission: false,
            });
          }
        } else if (
          skipResult.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
          skipResult.finalResponsibleRoleId
        ) {
          if (skipResult.missingEligibleUsers) {
            await notifyFinalResponsibilityMissingUsers({
              tx,
              organizationId,
              instanceId,
              workflowId: instance.workflowId,
              cycleNumber: instance.currentCycleNumber,
              finalResponsibleRoleId: skipResult.finalResponsibleRoleId,
              entityType: "FUEL_REQUEST",
              requestEntityId: fuelReq.id,
              requestTitle: fuelReq.purpose,
            });
          } else {
            await notifyFinalResponsibilityEntered({
              tx,
              organizationId,
              instanceId,
              cycleNumber: instance.currentCycleNumber,
              finalResponsibleRoleId: skipResult.finalResponsibleRoleId,
              requesterId: fuelReq.requestedById,
              departmentId: instance.departmentId,
              entityType: "FUEL_REQUEST",
              requestEntityId: fuelReq.id,
              requestTitle: fuelReq.purpose,
              eligibleUserIds: skipResult.eligibleFinalUserIds,
            });
          }
        } else if (skipResult.outcome === "WORKFLOW_APPROVED") {
          const lastHumanApprove = await tx.approvalDecision.findFirst({
            where: {
              organizationId,
              instanceId,
              cycleNumber: instance.currentCycleNumber,
              decisionType: "APPROVE",
            },
            orderBy: { decidedAt: "desc" },
            select: { approverId: true },
          });

          await tx.fuelRequest.update({
            where: { id: fuelReq.id },
            data: {
              status: "APPROVED",
              approvedById: lastHumanApprove?.approverId ?? null,
              approvedAt: now,
              rejectionReason: null,
            },
          });
          await issueApprovalCertificateInTx({
            tx,
            organizationId,
            domain: "FUEL_REQUEST",
            requestId: fuelReq.id,
            workflowInstanceId: instanceId,
            cycleNumber: instance.currentCycleNumber,
            issuedById: lastHumanApprove?.approverId ?? null,
            approvalMode: "OPTIONAL_STAGE_SKIPPED",
            issuedAt: now,
            issuerNote: `Optional stage skipped by ${actorName}`,
          });
          await notifyOperationalWorkflowApproved({
            tx,
            organizationId,
            instanceId,
            cycleNumber: instance.currentCycleNumber,
            actorName: lastHumanApprove
              ? `${actorName} (optional stage skipped)`
              : "System (no human approval decision recorded)",
            requesterId: fuelReq.requestedById,
            entityType: "FUEL_REQUEST",
            requestEntityId: fuelReq.id,
            requestTitle: fuelReq.purpose,
            actionUrl: `/transport/fuel/requests/${fuelReq.id}`,
          });
        }
      } else if (instance.entityType === "MAINTENANCE_REQUEST") {
        const maintReq = await tx.maintenanceRequest.findFirst({
          where: { id: instance.entityId, organizationId, deletedAt: null },
        });
        if (!maintReq) {
          throw new Error(
            "Associated maintenance request was not found in this organization or has been deleted.",
          );
        }
        entityRequestId = maintReq.id;
        const now = new Date();
        if (skipResult.outcome === "STAGE_ADVANCED" && skipResult.nextStageInstance) {
          const nextStage = await tx.approvalWorkflowStage.findUnique({
            where: { id: skipResult.nextStageInstance.stageId },
            select: { id: true, name: true, stageOrder: true },
          });
          if (nextStage) {
            await notifyStageEntered({
              tx,
              organizationId,
              instanceId,
              stageInstanceId: skipResult.nextStageInstance.id,
              stageId: nextStage.id,
              stageName: nextStage.name,
              stageOrder: nextStage.stageOrder,
              cycleNumber: skipResult.nextStageInstance.cycleNumber,
              requesterId: maintReq.requestedById,
              departmentId: instance.departmentId,
              requestPurpose: maintReq.title,
              requestEntityId: maintReq.id,
              entityType: "MAINTENANCE_REQUEST",
              isResubmission: false,
            });
          }
        } else if (
          skipResult.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
          skipResult.finalResponsibleRoleId
        ) {
          if (skipResult.missingEligibleUsers) {
            await notifyFinalResponsibilityMissingUsers({
              tx,
              organizationId,
              instanceId,
              workflowId: instance.workflowId,
              cycleNumber: instance.currentCycleNumber,
              finalResponsibleRoleId: skipResult.finalResponsibleRoleId,
              entityType: "MAINTENANCE_REQUEST",
              requestEntityId: maintReq.id,
              requestTitle: maintReq.title,
            });
          } else {
            await notifyFinalResponsibilityEntered({
              tx,
              organizationId,
              instanceId,
              cycleNumber: instance.currentCycleNumber,
              finalResponsibleRoleId: skipResult.finalResponsibleRoleId,
              requesterId: maintReq.requestedById,
              departmentId: instance.departmentId,
              entityType: "MAINTENANCE_REQUEST",
              requestEntityId: maintReq.id,
              requestTitle: maintReq.title,
              eligibleUserIds: skipResult.eligibleFinalUserIds,
            });
          }
        } else if (skipResult.outcome === "WORKFLOW_APPROVED") {
          const lastHumanApprove = await tx.approvalDecision.findFirst({
            where: {
              organizationId,
              instanceId,
              cycleNumber: instance.currentCycleNumber,
              decisionType: "APPROVE",
            },
            orderBy: { decidedAt: "desc" },
            select: { approverId: true },
          });

          await tx.maintenanceRequest.update({
            where: { id: maintReq.id },
            data: {
              status: "APPROVED",
              approvedById: lastHumanApprove?.approverId ?? null,
              approvedAt: now,
              rejectionReason: null,
            },
          });
          await issueApprovalCertificateInTx({
            tx,
            organizationId,
            domain: "MAINTENANCE_REQUEST",
            requestId: maintReq.id,
            workflowInstanceId: instanceId,
            cycleNumber: instance.currentCycleNumber,
            issuedById: lastHumanApprove?.approverId ?? null,
            approvalMode: "OPTIONAL_STAGE_SKIPPED",
            issuedAt: now,
            issuerNote: `Optional stage skipped by ${actorName}`,
          });
          await notifyOperationalWorkflowApproved({
            tx,
            organizationId,
            instanceId,
            cycleNumber: instance.currentCycleNumber,
            actorName: lastHumanApprove
              ? `${actorName} (optional stage skipped)`
              : "System (no human approval decision recorded)",
            requesterId: maintReq.requestedById,
            entityType: "MAINTENANCE_REQUEST",
            requestEntityId: maintReq.id,
            requestTitle: maintReq.title,
            actionUrl: `/transport/maintenance/requests/${maintReq.id}`,
          });
        }
      }

      return { skipResult, entityType: instance.entityType, entityRequestId };
    });

    try {
      revalidateWorkflowEntityPaths(
        instanceId,
        outcome.entityType,
        outcome.entityRequestId,
      );
    } catch { }

    return {
      ok: true,
      message:
        outcome.skipResult.outcome === "WORKFLOW_APPROVED"
          ? "Optional stage skipped: Approval workflow completed and request approved!"
          : outcome.skipResult.outcome === "FINAL_RESPONSIBILITY_PENDING"
            ? "Optional stage skipped: All intermediate stages completed. Handed off to the final responsible role."
            : "Optional stage skipped: Workflow advanced to next stage.",
    };
  } catch (err: unknown) {
    console.error("skipWorkflowStageAction failed:", err);
    return {
      error:
        err instanceof Error && err.message
          ? err.message
          : "Failed to skip optional stage. Please try again.",
    };
  }
}

/**
 * Records the final responsibility decision (APPROVE or REJECT) for a Fuel or
 * Maintenance request currently in FINAL_RESPONSIBILITY_PENDING status.
 *
 * Approval transitions the business request to APPROVED only (never PURCHASED,
 * FULFILLED, or COMPLETED). Operational fulfillment remains separate.
 */
export async function processFinalResponsibilityDecisionAction(
  _prev: ApproverActionState,
  formData: FormData,
): Promise<ApproverActionState> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { error: "Your session has expired. Please sign in again." };
    }

    const authContext = await getAuthorizationContext();
    if (!authContext || !authContext.organizationId) {
      return { error: "User is not active in this organization." };
    }
    const canAccessApprovals = await checkUserApprovalsAccess(authContext);
    if (!canAccessApprovals) {
      return { error: "You are not authorized to access approval actions." };
    }

    const instanceId = String(formData.get("instanceId") ?? "").trim();
    const decisionType = String(formData.get("decisionType") ?? "").trim();
    const comment = String(formData.get("comment") ?? "").trim();

    if (!instanceId) return { error: "Invalid workflow instance ID." };
    if (decisionType !== "APPROVE" && decisionType !== "REJECT") {
      return {
        error: `Final responsibility only supports APPROVE or REJECT (received "${decisionType}").`,
      };
    }
    if (decisionType === "REJECT" && comment.length < 3) {
      return {
        error: "A rejection reason of at least 3 characters is required.",
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        organizationId: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
        deletedAt: true,
      },
    });

    if (
      !user ||
      user.status !== "ACTIVE" ||
      user.deletedAt !== null ||
      !user.organizationId ||
      user.organizationId !== authContext.organizationId
    ) {
      return { error: "User is not active in this organization." };
    }

    const organizationId = authContext.organizationId;
    const actorName =
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.email ||
      "Final Responsible Approver";

    const outcome = await prisma.$transaction(async (tx) => {
      const decisionResult = await recordFinalResponsibilityDecision({
        organizationId,
        instanceId,
        approverId: user.id,
        decisionType,
        comment: comment || null,
        tx,
      });

      const instance = decisionResult.instance;
      const now = new Date();
      let entityRequestId: string | null = null;

      if (instance.entityType === "FUEL_REQUEST") {
        const fuelReq = await tx.fuelRequest.findFirst({
          where: { id: instance.entityId, organizationId, deletedAt: null },
        });
        if (!fuelReq) {
          throw new Error(
            "Associated fuel request was not found in this organization or has been deleted.",
          );
        }
        entityRequestId = fuelReq.id;

        if (decisionResult.outcome === "WORKFLOW_APPROVED") {
          await tx.fuelRequest.update({
            where: { id: fuelReq.id },
            data: {
              status: "APPROVED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: null,
            },
          });

          await issueApprovalCertificateInTx({
            tx,
            organizationId,
            domain: "FUEL_REQUEST",
            requestId: fuelReq.id,
            workflowInstanceId: instanceId,
            cycleNumber: instance.currentCycleNumber,
            issuedById: user.id,
            approvalMode: "HUMAN_APPROVAL",
            issuedAt: now,
          });

          await notifyOperationalWorkflowApproved({
            tx,
            organizationId,
            instanceId,
            cycleNumber: instance.currentCycleNumber,
            actorName,
            requesterId: fuelReq.requestedById,
            entityType: "FUEL_REQUEST",
            requestEntityId: fuelReq.id,
            requestTitle: fuelReq.purpose,
            actionUrl: `/transport/fuel/requests/${fuelReq.id}`,
          });
        } else {
          await tx.fuelRequest.update({
            where: { id: fuelReq.id },
            data: {
              status: "REJECTED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: comment,
            },
          });

          await notifyFinalResponsibilityRejected({
            tx,
            organizationId,
            instanceId,
            cycleNumber: instance.currentCycleNumber,
            actorId: user.id,
            actorName,
            requesterId: fuelReq.requestedById,
            entityType: "FUEL_REQUEST",
            requestEntityId: fuelReq.id,
            requestTitle: fuelReq.purpose,
            reason: comment,
            requesterActionUrl: `/transport/fuel/requests/${fuelReq.id}`,
          });
        }
      } else if (instance.entityType === "MAINTENANCE_REQUEST") {
        const maintReq = await tx.maintenanceRequest.findFirst({
          where: { id: instance.entityId, organizationId, deletedAt: null },
        });
        if (!maintReq) {
          throw new Error(
            "Associated maintenance request was not found in this organization or has been deleted.",
          );
        }
        entityRequestId = maintReq.id;

        if (decisionResult.outcome === "WORKFLOW_APPROVED") {
          await tx.maintenanceRequest.update({
            where: { id: maintReq.id },
            data: {
              status: "APPROVED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: null,
            },
          });

          await issueApprovalCertificateInTx({
            tx,
            organizationId,
            domain: "MAINTENANCE_REQUEST",
            requestId: maintReq.id,
            workflowInstanceId: instanceId,
            cycleNumber: instance.currentCycleNumber,
            issuedById: user.id,
            approvalMode: "HUMAN_APPROVAL",
            issuedAt: now,
          });

          await notifyOperationalWorkflowApproved({
            tx,
            organizationId,
            instanceId,
            cycleNumber: instance.currentCycleNumber,
            actorName,
            requesterId: maintReq.requestedById,
            entityType: "MAINTENANCE_REQUEST",
            requestEntityId: maintReq.id,
            requestTitle: maintReq.title,
            actionUrl: `/transport/maintenance/requests/${maintReq.id}`,
          });
        } else {
          await tx.maintenanceRequest.update({
            where: { id: maintReq.id },
            data: {
              status: "REJECTED",
              approvedById: user.id,
              approvedAt: now,
              rejectionReason: comment,
            },
          });

          await notifyFinalResponsibilityRejected({
            tx,
            organizationId,
            instanceId,
            cycleNumber: instance.currentCycleNumber,
            actorId: user.id,
            actorName,
            requesterId: maintReq.requestedById,
            entityType: "MAINTENANCE_REQUEST",
            requestEntityId: maintReq.id,
            requestTitle: maintReq.title,
            reason: comment,
            requesterActionUrl: `/transport/maintenance/requests/${maintReq.id}`,
          });
        }
      } else {
        throw new Error(
          `Unsupported entity type "${instance.entityType}" for final responsibility decision.`,
        );
      }

      return { decisionResult, entityType: instance.entityType, entityRequestId };
    });

    try {
      revalidateWorkflowEntityPaths(
        instanceId,
        outcome.entityType,
        outcome.entityRequestId,
      );
    } catch { }

    return {
      ok: true,
      message:
        outcome.decisionResult.outcome === "WORKFLOW_APPROVED"
          ? "Final responsibility decision recorded: Request approved and ready for operational fulfillment."
          : "Final responsibility decision recorded: Request rejected and workflow terminated.",
    };
  } catch (err: unknown) {
    console.error("processFinalResponsibilityDecisionAction failed:", err);
    return {
      error:
        err instanceof Error && err.message
          ? err.message
          : "Failed to record final responsibility decision. Please try again.",
    };
  }
}
