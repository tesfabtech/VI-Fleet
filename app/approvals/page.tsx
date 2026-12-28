import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  evaluateApproverEligibility,
  evaluateFinalResponsibleEligibility,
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

const INSTANCE_STATUS_STYLE: Record<string, string> = {
  IN_PROGRESS: "bg-blue-100 text-blue-800",
  FINAL_RESPONSIBILITY_PENDING: "bg-indigo-100 text-indigo-800",
  CHANGES_REQUESTED: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-rose-100 text-rose-800",
  CANCELLED: "bg-slate-200 text-slate-700",
  PENDING: "bg-slate-100 text-slate-700",
};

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
        status: { in: ["IN_PROGRESS", "FINAL_RESPONSIBILITY_PENDING"] },
      },
      include: {
        workflow: { select: { id: true, name: true, workflowType: true } },
        workflowVersion: { select: { versionNumber: true } },
        finalResponsibleRole: { select: { id: true, name: true } },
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
        OR: [
          {
            decisions: {
              some: {
                approverId: user.id,
              },
            },
          },
          {
            finalDecisionById: user.id,
          },
        ],
      },
      include: {
        workflow: { select: { id: true, name: true } },
        department: { select: { name: true } },
        finalResponsibleRole: { select: { name: true } },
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
    stageOrder: number | null;
    cycleNumber: number;
    approvalPolicy: string | null;
    isOptional: boolean;
    isFinalResponsibility: boolean;
    finalResponsibleRoleName: string | null;
    startedAt: Date;
    requesterName: string;
    departmentName: string;
    title: string;
    transportDetails?: {
      purpose: string;
      origin: string;
      destination: string;
      passengerCount: number;
      requestedStart: Date;
      requestedEnd: Date;
      priority: string;
    } | null;
    fuelDetails?: {
      vehicleRegistration: string;
      fuelType: string;
      estimatedLiters: string;
      estimatedTotalCost: string;
      requestType: string;
    } | null;
    maintenanceDetails?: {
      vehicleRegistration: string;
      urgency: string;
      issueCategory: string | null;
      estimatedCost: string | null;
    } | null;
  }> = [];

  for (const inst of instances) {
    // Self-approval prohibition
    if (inst.requesterId === user.id) continue;

    let currentStageName: string;
    let stageOrder: number | null;
    let approvalPolicy: string | null;
    let isOptional: boolean;
    let isFinalResponsibility = false;
    let finalResponsibleRoleName: string | null = null;

    if (inst.status === "FINAL_RESPONSIBILITY_PENDING") {
      if (!inst.finalResponsibleRoleId) continue;
      const finalCheck = await evaluateFinalResponsibleEligibility({
        organizationId,
        roleId: inst.finalResponsibleRoleId,
        userId: user.id,
        requesterId: inst.requesterId,
        departmentId: inst.departmentId,
      });
      if (!finalCheck.eligible) continue;

      finalResponsibleRoleName =
        inst.finalResponsibleRole?.name ?? finalCheck.roleName ?? "Configured Role";
      currentStageName = finalResponsibleRoleName;
      stageOrder = null;
      approvalPolicy = null;
      isOptional = false;
      isFinalResponsibility = true;
    } else {
      const activeStage = inst.stageInstances[0];
      if (!activeStage) continue;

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

      currentStageName = activeStage.stage.name;
      stageOrder = activeStage.stageOrder;
      approvalPolicy = activeStage.stage.approvalPolicy;
      isOptional = activeStage.stage.isOptional;
    }

    let transportDetails = null;
    let fuelDetails = null;
    let maintenanceDetails = null;
    let title = inst.workflow.name;
    let trCategory = inst.category ?? "NORMAL";
    if (inst.entityType === "TRANSPORTATION_REQUEST") {
      const tr = await prisma.transportationRequest.findFirst({
        where: { id: inst.entityId, organizationId },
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
      title = tr.purpose;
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
    } else if (inst.entityType === "FUEL_REQUEST") {
      const fr = await prisma.fuelRequest.findFirst({
        where: { id: inst.entityId, organizationId, deletedAt: null },
        select: {
          purpose: true,
          fuelType: true,
          requestType: true,
          estimatedLiters: true,
          estimatedTotalCost: true,
          vehicle: { select: { registrationNumber: true } },
        },
      });
      if (!fr) continue;

      trCategory = "FUEL_REQUEST";
      title = fr.purpose;
      fuelDetails = {
        vehicleRegistration: fr.vehicle.registrationNumber,
        fuelType: fr.fuelType,
        estimatedLiters: fr.estimatedLiters.toString(),
        estimatedTotalCost: fr.estimatedTotalCost.toString(),
        requestType: fr.requestType,
      };
    } else if (inst.entityType === "MAINTENANCE_REQUEST") {
      const mr = await prisma.maintenanceRequest.findFirst({
        where: { id: inst.entityId, organizationId, deletedAt: null },
        select: {
          title: true,
          urgency: true,
          issueCategory: true,
          estimatedCost: true,
          vehicle: { select: { registrationNumber: true } },
        },
      });
      if (!mr) continue;

      trCategory = "MAINTENANCE_REQUEST";
      title = mr.title;
      maintenanceDetails = {
        vehicleRegistration: mr.vehicle.registrationNumber,
        urgency: mr.urgency,
        issueCategory: mr.issueCategory,
        estimatedCost: mr.estimatedCost ? mr.estimatedCost.toString() : null,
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
      currentStageName,
      stageOrder,
      cycleNumber: inst.currentCycleNumber,
      approvalPolicy,
      isOptional,
      isFinalResponsibility,
      finalResponsibleRoleName,
      startedAt: inst.startedAt,
      requesterName,
      departmentName: inst.department?.name ?? "General",
      title,
      transportDetails,
      fuelDetails,
      maintenanceDetails,
    });
  }

  const historyRequestIds = historyRaw
    .filter((h) => h.entityType === "TRANSPORTATION_REQUEST")
    .map((h) => h.entityId);
  const historyFuelIds = historyRaw
    .filter((h) => h.entityType === "FUEL_REQUEST")
    .map((h) => h.entityId);
  const historyMaintIds = historyRaw
    .filter((h) => h.entityType === "MAINTENANCE_REQUEST")
    .map((h) => h.entityId);

  const [historyRequests, historyFuelRequests, historyMaintRequests] =
    await Promise.all([
      historyRequestIds.length
        ? prisma.transportationRequest.findMany({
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
        : Promise.resolve([]),
      historyFuelIds.length
        ? prisma.fuelRequest.findMany({
            where: { id: { in: historyFuelIds }, organizationId },
            select: {
              id: true,
              purpose: true,
              status: true,
            },
          })
        : Promise.resolve([]),
      historyMaintIds.length
        ? prisma.maintenanceRequest.findMany({
            where: { id: { in: historyMaintIds }, organizationId },
            select: {
              id: true,
              title: true,
              status: true,
            },
          })
        : Promise.resolve([]),
    ]);
  const historyReqMap = new Map(historyRequests.map((r) => [r.id, r]));
  const historyFuelMap = new Map(historyFuelRequests.map((r) => [r.id, r]));
  const historyMaintMap = new Map(historyMaintRequests.map((r) => [r.id, r]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Approvals Portal
            </h1>
            <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
              {pendingApprovals.length} awaiting decision
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Review pending approvals assigned to your role or track workflows you have already reviewed.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
          <Link
            href="/approvals"
            className={`rounded-lg px-3.5 py-1.5 transition ${activeTab === "pending"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
              }`}
          >
            Pending Inbox ({pendingApprovals.length})
          </Link>
          <Link
            href="/approvals?tab=history"
            className={`rounded-lg px-3.5 py-1.5 transition ${activeTab === "history"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
              }`}
          >
            My Approval History ({historyRaw.length})
          </Link>
        </div>
      </div>

      {activeTab === "pending" ? (
        pendingApprovals.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-sm">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 mb-4">
              <svg
                className="h-8 w-8"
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
            <h3 className="text-base font-semibold text-slate-900">
              All caught up!
            </h3>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              You have no pending approvals requiring your decision at this time.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingApprovals.map((item) => (
              <div
                key={item.instanceId}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-800">
                        {item.categoryLabel}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {item.departmentName}
                      </span>
                      {item.transportDetails?.priority === "URGENT" && (
                        <span className="rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                          URGENT
                        </span>
                      )}
                      {item.isFinalResponsibility ? (
                        <>
                          <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-900">
                            Final Responsibility
                          </span>
                          {item.finalResponsibleRoleName && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              Role: {item.finalResponsibleRoleName}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            Cycle #{item.cycleNumber} • Stage {item.stageOrder}: {item.currentStageName}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                            {item.approvalPolicy === "ALL" ? "All roles required" : "Any role"}
                          </span>
                          {item.isOptional && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                              Optional
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    <h2 className="text-base font-semibold text-slate-900">
                      {item.title}
                    </h2>

                    {item.transportDetails && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                        <span>
                          Route: <strong>{item.transportDetails.origin}</strong> → <strong>{item.transportDetails.destination}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Passengers: <strong>{item.transportDetails.passengerCount}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Departure: <strong>{formatAddisDate(item.transportDetails.requestedStart)}</strong>
                        </span>
                      </div>
                    )}

                    {item.fuelDetails && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                        <span>
                          Vehicle: <strong>{item.fuelDetails.vehicleRegistration}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Fuel: <strong>{item.fuelDetails.fuelType}</strong> ({item.fuelDetails.estimatedLiters} L)
                        </span>
                        <span>•</span>
                        <span>
                          Est. Cost: <strong>{item.fuelDetails.estimatedTotalCost}</strong>
                        </span>
                      </div>
                    )}

                    {item.maintenanceDetails && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                        <span>
                          Vehicle: <strong>{item.maintenanceDetails.vehicleRegistration}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Urgency: <strong>{item.maintenanceDetails.urgency}</strong>
                        </span>
                        {item.maintenanceDetails.issueCategory && (
                          <>
                            <span>•</span>
                            <span>
                              Category: <strong>{item.maintenanceDetails.issueCategory}</strong>
                            </span>
                          </>
                        )}
                        {item.maintenanceDetails.estimatedCost && (
                          <>
                            <span>•</span>
                            <span>
                              Est. Cost: <strong>{item.maintenanceDetails.estimatedCost}</strong>
                            </span>
                          </>
                        )}
                      </div>
                    )}

                    <div className="text-xs text-slate-500">
                      Requested by <span className="font-medium text-slate-700">{item.requesterName}</span> • Submitted on {formatAddisDate(item.startedAt)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/approvals/${item.instanceId}`}
                      className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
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
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          You have not recorded any workflow approval decisions yet.
        </div>
      ) : (
        <div className="space-y-3">
          {historyRaw.map((inst) => {
            const tr = inst.entityType === "TRANSPORTATION_REQUEST"
              ? historyReqMap.get(inst.entityId)
              : undefined;
            const fr = inst.entityType === "FUEL_REQUEST"
              ? historyFuelMap.get(inst.entityId)
              : undefined;
            const mr = inst.entityType === "MAINTENANCE_REQUEST"
              ? historyMaintMap.get(inst.entityId)
              : undefined;
            const myDecision = inst.decisions[0];
            const isMyFinalDecision = Boolean(
              inst.finalDecisionById === user.id &&
                inst.finalDecisionAt &&
                inst.finalDecisionType,
            );
            const requesterName =
              [inst.requester.firstName, inst.requester.middleName, inst.requester.lastName]
                .filter(Boolean)
                .join(" ") ||
              inst.requester.email ||
              "Requester";
            const catLabel = getCategoryDefinition(
              inst.entityType === "FUEL_REQUEST"
                ? "FUEL_REQUEST"
                : inst.entityType === "MAINTENANCE_REQUEST"
                  ? "MAINTENANCE_REQUEST"
                  : tr?.category ?? inst.category ?? "NORMAL",
            ).label;
            const itemTitle = tr?.purpose ?? fr?.purpose ?? mr?.title ?? inst.workflow.name;

            return (
              <div
                key={inst.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-800">
                      {catLabel}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${INSTANCE_STATUS_STYLE[inst.status] ?? "bg-slate-100 text-slate-700"
                        }`}
                    >
                      Workflow: {inst.status}
                    </span>
                    {isMyFinalDecision && (
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-900">
                        Final responsibility: {inst.finalDecisionType}
                        {inst.finalResponsibleRole?.name
                          ? ` as ${inst.finalResponsibleRole.name}`
                          : ""}
                      </span>
                    )}
                    {myDecision && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        My last decision: {myDecision.decisionType} (Cycle #{myDecision.cycleNumber})
                        {myDecision.matchedRole?.name ? ` as ${myDecision.matchedRole.name}` : ""}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {itemTitle}
                  </p>
                  <p className="text-xs text-slate-500">
                    {inst.department?.name ?? "General"} • Requested by {requesterName}
                    {isMyFinalDecision && inst.finalDecisionAt
                      ? ` • Final decision ${formatAddisDate(inst.finalDecisionAt)}`
                      : myDecision
                        ? ` • Decided ${formatAddisDate(myDecision.decidedAt)}`
                        : ""}
                  </p>
                </div>
                <Link
                  href={`/approvals/${inst.id}`}
                  className="shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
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
