import "@/app/approvals/approvals-overview-design.css";
import "@/styles/master-table.css";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  evaluateApproverEligibility,
  getCategoryDefinition,
} from "@/lib/workflow";
import { decodeSpecialRequirements } from "@/lib/department-auth";
import { checkUserApprovalsAccess } from "@/lib/approvals-access";
import { resolveUserDashboardPath } from "@/lib/dashboard";
import { getAuthorizationContext } from "@/lib/rbac";

function formatAddisDate(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export default async function ApprovalsInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const query = await searchParams;
  const activeTab = query.tab === "history" ? "history" : "pending";

  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const authContext = await getAuthorizationContext();
  if (!authContext) {
    notFound();
  }

  if (authContext.isSystemAdministrator) {
    redirect("/admin");
  }

  if (!authContext.organizationId) {
    notFound();
  }

  const canAccessInbox = await checkUserApprovalsAccess(authContext);
  if (!canAccessInbox) {
    redirect(resolveUserDashboardPath(authContext));
  }

  const user = {
    id: authContext.userId,
    organizationId: authContext.organizationId,
  };
  const organizationId = authContext.organizationId;

  const [instances, historyRaw] = await Promise.all([
    prisma.approvalWorkflowInstance.findMany({
      where: {
        organizationId,
        status: "IN_PROGRESS",
      },
      include: {
        workflow: { select: { id: true, name: true, workflowType: true } },
        workflowVersion: { select: { versionNumber: true } },
        requester: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
          },
        },
        department: { select: { id: true, name: true } },
        stageInstances: {
          where: { status: "IN_PROGRESS" },
          include: {
            stage: {
              include: {
                approvers: true,
              },
            },
            decisions: true,
          },
        },
      },
      orderBy: { startedAt: "desc" },
    }),
    prisma.approvalWorkflowInstance.findMany({
      where: {
        organizationId,
        decisions: {
          some: {
            approverId: user.id,
          },
        },
      },
      include: {
        workflow: { select: { id: true, name: true } },
        department: { select: { name: true } },
        requester: {
          select: { firstName: true, middleName: true, lastName: true, email: true },
        },
        decisions: {
          where: { approverId: user.id },
          orderBy: { decidedAt: "desc" },
          take: 1,
          include: {
            matchedRole: { select: { name: true } },
          },
        },
      },
      orderBy: { startedAt: "desc" },
      take: 50,
    }),
  ]);

  // Filter instances where the current user is an eligible approver
  const pendingApprovals: Array<{
    instanceId: string;
    entityType: string;
    entityId: string;
    workflowName: string;
    categoryLabel: string;
    currentStageName: string;
    stageOrder: number;
    cycleNumber: number;
    approvalPolicy: string;
    isOptional: boolean;
    startedAt: Date;
    requesterName: string;
    departmentName: string;
    transportDetails?: {
      purpose: string;
      origin: string;
      destination: string;
      passengerCount: number;
      requestedStart: Date;
      requestedEnd: Date;
      priority: string;
    } | null;
  }> = [];

  for (const inst of instances) {
    const activeStage = inst.stageInstances[0];
    if (!activeStage) continue;

    // Self-approval prohibition
    if (inst.requesterId === user.id) continue;

    // Check if user already submitted decision on this active stage instance
    const alreadyDecided = activeStage.decisions.some(
      (d) => d.approverId === user.id,
    );
    if (alreadyDecided) continue;

    // Evaluate authoritative approver eligibility
    const eligibility = await evaluateApproverEligibility({
      organizationId,
      stageId: activeStage.stageId,
      userId: user.id,
      requesterId: inst.requesterId,
      departmentId: inst.departmentId,
    });

    if (!eligibility.eligible) continue;

    let transportDetails = null;
    let trCategory = inst.category ?? "NORMAL";
    if (inst.entityType === "TRANSPORTATION_REQUEST") {
      const tr = await prisma.transportationRequest.findUnique({
        where: { id: inst.entityId },
        select: {
          purpose: true,
          origin: true,
          destination: true,
          passengerCount: true,
          requestedStart: true,
          requestedEnd: true,
          specialRequirements: true,
          category: true,
          deletedAt: true,
        },
      });

      if (!tr || tr.deletedAt !== null) {
        continue;
      }

      trCategory = tr.category;
      const meta = decodeSpecialRequirements(tr.specialRequirements);
      transportDetails = {
        purpose: tr.purpose,
        origin: tr.origin,
        destination: tr.destination,
        passengerCount: tr.passengerCount,
        requestedStart: tr.requestedStart,
        requestedEnd: tr.requestedEnd,
        priority: meta.priority,
      };
    }

    const requesterName =
      [inst.requester.firstName, inst.requester.middleName, inst.requester.lastName]
        .filter(Boolean)
        .join(" ") ||
      inst.requester.email ||
      "Requester";

    pendingApprovals.push({
      instanceId: inst.id,
      entityType: inst.entityType,
      entityId: inst.entityId,
      workflowName: inst.workflow.name,
      categoryLabel: getCategoryDefinition(trCategory).label,
      currentStageName: activeStage.stage.name,
      stageOrder: activeStage.stageOrder,
      cycleNumber: activeStage.cycleNumber,
      approvalPolicy: activeStage.stage.approvalPolicy,
      isOptional: activeStage.stage.isOptional,
      startedAt: inst.startedAt,
      requesterName,
      departmentName: inst.department?.name ?? "General",
      transportDetails,
    });
  }

  const historyRequestIds = historyRaw
    .filter((h) => h.entityType === "TRANSPORTATION_REQUEST")
    .map((h) => h.entityId);

  const historyRequests = historyRequestIds.length
    ? await prisma.transportationRequest.findMany({
      where: { id: { in: historyRequestIds }, organizationId },
      select: {
        id: true,
        purpose: true,
        origin: true,
        destination: true,
        category: true,
        status: true,
      },
    })
    : [];
  const historyReqMap = new Map(historyRequests.map((r) => [r.id, r]));

  return (
    <div className="vf-approvals-page">
      {/* Header with title and tab navigation - will be added via master-page-navigation */}
      <div className="master-page-nav-wrapper">
        <div className="master-page-nav-header">
          <div className="master-page-nav-title-section">
            <h1 className="master-page-nav-title">Approvals Portal</h1>
            <p className="master-page-nav-description">
              Review pending approvals assigned to your role or track workflows you have already reviewed
            </p>
          </div>
        </div>
        
        <nav className="master-page-nav-tabs">
          <Link 
            href="/approvals" 
            className={`master-page-nav-tab ${activeTab === "pending" ? "master-page-nav-tab-active" : ""}`}
          >
            <span>Pending Inbox ({pendingApprovals.length})</span>
          </Link>
          <Link 
            href="/approvals?tab=history" 
            className={`master-page-nav-tab ${activeTab === "history" ? "master-page-nav-tab-active" : ""}`}
          >
            <span>My History ({historyRaw.length})</span>
          </Link>
        </nav>
      </div>

      {activeTab === "pending" ? (
        pendingApprovals.length === 0 ? (
          <div className="vf-empty-state">
            <div className="vf-empty-icon">
              <svg
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <h3>All caught up!</h3>
            <p>
              You have no pending approvals requiring your decision at this time.
            </p>
          </div>
        ) : (
          <div className="vf-approvals-list">
            {pendingApprovals.map((item) => (
              <div key={item.instanceId} className="vf-approval-card">
                <div className="vf-approval-card-content">
                  <div className="vf-approval-card-info">
                    <div className="vf-approval-badges">
                      <span className="vf-status-badge category">
                        {item.categoryLabel}
                      </span>
                      <span className="vf-status-badge department">
                        {item.departmentName}
                      </span>
                      {item.transportDetails?.priority === "URGENT" && (
                        <span className="vf-status-badge urgent">
                          URGENT
                        </span>
                      )}
                      <span className="vf-status-badge cycle">
                        Cycle #{item.cycleNumber} • Stage {item.stageOrder}: {item.currentStageName}
                      </span>
                      <span className="vf-status-badge policy">
                        {item.approvalPolicy === "ALL" ? "All roles required" : "Any role"}
                      </span>
                      {item.isOptional && (
                        <span className="vf-status-badge policy">
                          Optional
                        </span>
                      )}
                    </div>

                    <h2 className="vf-approval-title">
                      {item.transportDetails?.purpose ?? item.workflowName}
                    </h2>

                    {item.transportDetails && (
                      <div className="vf-approval-details">
                        <span>
                          Route: <strong>{item.transportDetails.origin}</strong> → <strong>{item.transportDetails.destination}</strong>
                        </span>
                        <span className="separator">•</span>
                        <span>
                          Passengers: <strong>{item.transportDetails.passengerCount}</strong>
                        </span>
                        <span className="separator">•</span>
                        <span>
                          Departure: <strong>{formatAddisDate(item.transportDetails.requestedStart)}</strong>
                        </span>
                      </div>
                    )}

                    <div className="vf-approval-meta">
                      Requested by <strong>{item.requesterName}</strong> • Submitted on {formatAddisDate(item.startedAt)}
                    </div>
                  </div>

                  <div className="vf-approval-card-actions">
                    <Link
                      href={`/approvals/${item.instanceId}`}
                      className="vf-action-button primary"
                    >
                      Review & Decide →
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : historyRaw.length === 0 ? (
        <div className="vf-empty-state compact">
          <h3>No approval history</h3>
          <p>
            You have not recorded any workflow approval decisions yet.
          </p>
        </div>
      ) : (
        <div className="vf-history-list">
          {historyRaw.map((inst) => {
            const tr = historyReqMap.get(inst.entityId);
            const myDecision = inst.decisions[0];
            const requesterName =
              [inst.requester.firstName, inst.requester.middleName, inst.requester.lastName]
                .filter(Boolean)
                .join(" ") ||
              inst.requester.email ||
              "Requester";
            const catLabel = getCategoryDefinition(
              tr?.category ?? inst.category ?? "NORMAL",
            ).label;

            // Map workflow status to badge class
            const statusClass = inst.status === "IN_PROGRESS" ? "workflow-in-progress" :
              inst.status === "APPROVED" ? "workflow-approved" :
              inst.status === "REJECTED" ? "workflow-rejected" :
              inst.status === "CHANGES_REQUESTED" ? "workflow-changes" :
              inst.status === "CANCELLED" ? "workflow-cancelled" : "policy";

            return (
              <div key={inst.id} className="vf-history-item">
                <div className="vf-history-item-content">
                  <div className="vf-approval-badges">
                    <span className="vf-status-badge category">
                      {catLabel}
                    </span>
                    <span className={`vf-status-badge ${statusClass}`}>
                      Workflow: {inst.status}
                    </span>
                    {myDecision && (
                      <span className="vf-status-badge policy">
                        My decision: {myDecision.decisionType} (Cycle #{myDecision.cycleNumber})
                        {myDecision.matchedRole?.name ? ` as ${myDecision.matchedRole.name}` : ""}
                      </span>
                    )}
                  </div>
                  <p className="vf-history-item-title">
                    {tr?.purpose ?? inst.workflow.name}
                  </p>
                  <p className="vf-history-item-meta">
                    {inst.department?.name ?? "General"} • Requested by {requesterName}
                    {myDecision ? ` • Decided ${formatAddisDate(myDecision.decidedAt)}` : ""}
                  </p>
                </div>
                <Link
                  href={`/approvals/${inst.id}`}
                  className="vf-action-button secondary"
                >
                  View Timeline →
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
