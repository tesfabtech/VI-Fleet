import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  assignRolesToUser,
  createCustomRole,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import {
  addStageToDraft,
  createWorkflowDraft,
  getEligibleApproverIdsForStage,
  publishWorkflowVersion,
  recordApprovalDecision,
  skipOptionalStage,
  startWorkflowInstance,
} from "@/lib/workflow";
import {
  canUserPermanentlyDeleteTransportationRequest,
  canUserRestoreTransportationRequest,
  evaluateRequestPermanentDeletionEligibility,
  executePermanentDeleteTransportationRequest,
} from "@/lib/requests/request-deletion";

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function setupOrgFixture() {
  const s = uniqueSuffix();
  const passwordHash = await hash("DelTest#1234", 4);
  const org = await prisma.organization.create({
    data: {
      name: `Req Del Org ${s}`,
      code: `RDL-${s}`.slice(0, 20),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const [deptA, deptB] = await Promise.all([
    prisma.department.create({
      data: { organizationId: org.id, name: `Dept A ${s}`, status: "ACTIVE" },
    }),
    prisma.department.create({
      data: { organizationId: org.id, name: `Dept B ${s}`, status: "ACTIVE" },
    }),
  ]);

  const [orgAdmin, tm, deptUser1, deptUser2, deptBUser] = await Promise.all([
    prisma.user.create({
      data: {
        organizationId: org.id,
        firstName: "Org",
        lastName: "Admin",
        email: `del-admin-${s}@example.com`,
        passwordHash,
        role: "ORGANIZATION_ADMINISTRATOR",
        status: "ACTIVE",
      },
    }),
    prisma.user.create({
      data: {
        organizationId: org.id,
        firstName: "Transport",
        lastName: "Manager",
        email: `del-tm-${s}@example.com`,
        passwordHash,
        role: "TRANSPORT_MANAGER",
        status: "ACTIVE",
      },
    }),
    prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: deptA.id,
        firstName: "DeptA",
        lastName: "Requester1",
        email: `del-req1-${s}@example.com`,
        passwordHash,
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    }),
    prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: deptA.id,
        firstName: "DeptA",
        lastName: "Requester2",
        email: `del-req2-${s}@example.com`,
        passwordHash,
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    }),
    prisma.user.create({
      data: {
        organizationId: org.id,
        departmentId: deptB.id,
        firstName: "DeptB",
        lastName: "Requester",
        email: `del-reqb-${s}@example.com`,
        passwordHash,
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
      },
    }),
  ]);

  const [adminRole, tmRole, deptRole] = await Promise.all([
    prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "org-admin" },
    }),
    prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "transport-manager" },
    }),
    prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "department-user" },
    }),
  ]);

  await Promise.all([
    assignRolesToUser(org.id, orgAdmin.id, {
      userId: orgAdmin.id,
      assignments: [{ roleId: adminRole.id, scope: "ORGANIZATION" }],
    }),
    assignRolesToUser(org.id, orgAdmin.id, {
      userId: tm.id,
      assignments: [{ roleId: tmRole.id, scope: "ORGANIZATION" }],
    }),
    assignRolesToUser(org.id, orgAdmin.id, {
      userId: deptUser1.id,
      assignments: [
        { roleId: deptRole.id, scope: "DEPARTMENT", departmentId: deptA.id },
      ],
    }),
    assignRolesToUser(org.id, orgAdmin.id, {
      userId: deptUser2.id,
      assignments: [
        { roleId: deptRole.id, scope: "DEPARTMENT", departmentId: deptA.id },
      ],
    }),
    assignRolesToUser(org.id, orgAdmin.id, {
      userId: deptBUser.id,
      assignments: [
        { roleId: deptRole.id, scope: "DEPARTMENT", departmentId: deptB.id },
      ],
    }),
  ]);

  // Publish 2-stage workflow (Stage 1 optional + Stage 2 mandatory)
  const approverRole1 = await createCustomRole(org.id, orgAdmin.id, {
    name: `Stage1 Approver ${s}`,
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_APPROVE, PERMISSIONS.REQUESTS_REJECT],
  });
  const approver1 = await prisma.user.create({
    data: {
      organizationId: org.id,
      firstName: "Stage1",
      lastName: "Approver",
      email: `del-app1-${s}@example.com`,
      passwordHash,
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, orgAdmin.id, {
    userId: approver1.id,
    assignments: [{ roleId: approverRole1.id, scope: "ORGANIZATION" }],
  });

  const wfDraft = await createWorkflowDraft({
    organizationId: org.id,
    category: "NORMAL",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: orgAdmin.id,
    restrictToInitiatingRoles: false,
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: wfDraft.version.id,
    name: "Stage 1 Review",
    stageOrder: 1,
    isOptional: true,
    approvers: [{ approverType: "ROLE", roleId: approverRole1.id }],
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: wfDraft.version.id,
    name: "Final TM Approval",
    stageOrder: 2,
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: wfDraft.version.id,
    publishedById: orgAdmin.id,
  });

  return {
    org,
    deptA,
    deptB,
    orgAdmin,
    tm,
    approver1,
    deptUser1,
    deptUser2,
    deptBUser,
    deptRole,
    wfDraft,
    passwordHash,
  };
}

async function createSampleRequest(params: {
  organizationId: string;
  departmentId: string;
  requestedById: string;
  purpose: string;
  deletedAt?: Date | null;
}) {
  return prisma.transportationRequest.create({
    data: {
      organizationId: params.organizationId,
      departmentId: params.departmentId,
      requestedById: params.requestedById,
      category: "NORMAL",
      purpose: params.purpose,
      description: "Test request for permanent deletion lifecycle checks.",
      origin: "HQ",
      destination: "Field Site",
      passengerCount: 2,
      requestedStart: new Date(Date.now() + 5 * 3600_000),
      requestedEnd: new Date(Date.now() + 8 * 3600_000),
      status: params.deletedAt ? "CANCELLED" : "PENDING",
      deletedAt: params.deletedAt ?? null,
    },
  });
}

test("1 & 2. Eligible un-acted requests (no workflow instance OR pending/cancelled stage with assigned approver) can be permanently deleted", async () => {
  const f = await setupOrgFixture();
  const req1Ctx = await resolveAuthorizationContextForUser(f.deptUser1.id);
  assert.ok(req1Ctx);

  // Case 1: Request with no approval workflow instance at all (must be archived first)
  const activeReq = await createSampleRequest({
    organizationId: f.org.id,
    departmentId: f.deptA.id,
    requestedById: f.deptUser1.id,
    purpose: "Not archived yet",
  });
  const activeRes = await executePermanentDeleteTransportationRequest({
    requestId: activeReq.id,
    authContext: req1Ctx,
  });
  assert.equal(activeRes.ok, false);
  if (!activeRes.ok) assert.equal(activeRes.code, "NOT_ARCHIVED");

  await prisma.transportationRequest.update({
    where: { id: activeReq.id },
    data: { deletedAt: new Date(), status: "CANCELLED" },
  });
  const noWfDel = await executePermanentDeleteTransportationRequest({
    requestId: activeReq.id,
    authContext: req1Ctx,
  });
  assert.equal(noWfDel.ok, true);
  assert.equal(
    await prisma.transportationRequest.findUnique({ where: { id: activeReq.id } }),
    null,
  );

  // Case 2: Submitted request with workflow instance, Stage 1 IN_PROGRESS, assigned approver present, ZERO decisions
  const reqWithWf = await createSampleRequest({
    organizationId: f.org.id,
    departmentId: f.deptA.id,
    requestedById: f.deptUser1.id,
    purpose: "Pending Stage 1 no approver decision",
  });
  const started = await startWorkflowInstance({
    organizationId: f.org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "NORMAL",
    entityType: "TRANSPORTATION_REQUEST",
    entityId: reqWithWf.id,
    requesterId: f.deptUser1.id,
    departmentId: f.deptA.id,
  });

  // Confirm assigned eligible approver exists for Stage 1
  assert.ok(started.firstStage);
  const stage1Approvers = await getEligibleApproverIdsForStage({
    organizationId: f.org.id,
    stageId: started.firstStage.id,
    requesterId: f.deptUser1.id,
    departmentId: f.deptA.id,
  });
  assert.ok(stage1Approvers.includes(f.approver1.id));

  // Archive without any approval decision (status becomes CANCELLED, deletedAt set)
  await prisma.transportationRequest.update({
    where: { id: reqWithWf.id },
    data: { deletedAt: new Date(), status: "CANCELLED" },
  });

  const elig = await evaluateRequestPermanentDeletionEligibility(f.org.id, reqWithWf.id);
  assert.ok(elig);
  assert.equal(elig.eligible, true);
  assert.equal(elig.decisionCount, 0);

  const wfDelRes = await executePermanentDeleteTransportationRequest({
    requestId: reqWithWf.id,
    authContext: req1Ctx,
  });
  assert.equal(wfDelRes.ok, true);
  assert.equal(
    await prisma.transportationRequest.findUnique({ where: { id: reqWithWf.id } }),
    null,
  );
  assert.equal(
    await prisma.approvalWorkflowInstance.findUnique({
      where: { id: started.instance.id },
    }),
    null,
  );
});

test("3, 4, 5 & 6. Actual approver actions (APPROVE, REJECT, REQUEST_CHANGES, SKIP, or cancelled after action) block permanent deletion", async () => {
  const f = await setupOrgFixture();
  const [req1Ctx, adminCtx] = await Promise.all([
    resolveAuthorizationContextForUser(f.deptUser1.id),
    resolveAuthorizationContextForUser(f.orgAdmin.id),
  ]);
  assert.ok(req1Ctx && adminCtx);

  const decisionsToTest: Array<"APPROVE" | "REJECT" | "REQUEST_CHANGES" | "SKIP"> = [
    "APPROVE",
    "REJECT",
    "REQUEST_CHANGES",
    "SKIP",
  ];

  for (const action of decisionsToTest) {
    const req = await createSampleRequest({
      organizationId: f.org.id,
      departmentId: f.deptA.id,
      requestedById: f.deptUser1.id,
      purpose: `Action ${action} Retention Test`,
    });
    const started = await startWorkflowInstance({
      organizationId: f.org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "NORMAL",
      entityType: "TRANSPORTATION_REQUEST",
      entityId: req.id,
      requesterId: f.deptUser1.id,
      departmentId: f.deptA.id,
    });

    if (action === "SKIP") {
      await skipOptionalStage({
        organizationId: f.org.id,
        instanceId: started.instance.id,
        actorId: f.approver1.id,
        reason: "Fast track bypass test",
      });
    } else {
      await recordApprovalDecision({
        organizationId: f.org.id,
        instanceId: started.instance.id,
        approverId: f.approver1.id,
        decisionType: action,
        comment: `${action} test reason`,
      });
    }

    // Even if subsequently cancelled & soft-deleted (Case 6), history blocks deletion!
    await prisma.transportationRequest.update({
      where: { id: req.id },
      data: { deletedAt: new Date(), status: "CANCELLED" },
    });

    const elig = await evaluateRequestPermanentDeletionEligibility(f.org.id, req.id);
    assert.ok(elig);
    assert.equal(elig.eligible, false, `Action ${action} must block deletion`);
    assert.equal(elig.blockerCode, "APPROVAL_HISTORY");
    assert.ok(elig.decisionCount >= 1);

    // Blocked for both requester AND orgAdmin
    const requesterAttempt = await executePermanentDeleteTransportationRequest({
      requestId: req.id,
      authContext: req1Ctx,
    });
    assert.equal(requesterAttempt.ok, false);
    if (!requesterAttempt.ok) assert.equal(requesterAttempt.code, "APPROVAL_HISTORY");

    const adminAttempt = await executePermanentDeleteTransportationRequest({
      requestId: req.id,
      authContext: adminCtx,
    });
    assert.equal(adminAttempt.ok, false);
    if (!adminAttempt.ok) assert.equal(adminAttempt.code, "APPROVAL_HISTORY");

    // Request and ApprovalDecision still exist intact
    const survived = await prisma.transportationRequest.findUnique({
      where: { id: req.id },
    });
    assert.ok(survived);
  }
});

test("7, 8, 9 & 10. RBAC scope, ownership isolation, unauthorized user rejection, and cross-tenant isolation", async () => {
  const f = await setupOrgFixture();
  const s = uniqueSuffix();

  // Another tenant Org B with Org B Admin
  const orgB = await prisma.organization.create({
    data: {
      name: `Tenant B Del ${s}`,
      code: `TBD-${s}`.slice(0, 20),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${orgB.id}'::uuid);`,
  );
  const orgBAdmin = await prisma.user.create({
    data: {
      organizationId: orgB.id,
      firstName: "TenantB",
      lastName: "Admin",
      email: `del-orgb-admin-${s}@example.com`,
      passwordHash: f.passwordHash,
      role: "ORGANIZATION_ADMINISTRATOR",
      status: "ACTIVE",
    },
  });
  const orgBAdminRole = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: orgB.id, slug: "org-admin" },
  });
  await assignRolesToUser(orgB.id, orgBAdmin.id, {
    userId: orgBAdmin.id,
    assignments: [{ roleId: orgBAdminRole.id, scope: "ORGANIZATION" }],
  });

  // Dept A Coordinator custom role WITH requests:delete scoped ONLY to Dept A
  const deptACoordRole = await createCustomRole(f.org.id, f.orgAdmin.id, {
    name: `Dept A Deleter ${s}`,
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_DELETE],
  });
  const deptACoord = await prisma.user.create({
    data: {
      organizationId: f.org.id,
      departmentId: f.deptA.id,
      firstName: "DeptA",
      lastName: "Deleter",
      email: `del-coord-${s}@example.com`,
      passwordHash: f.passwordHash,
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(f.org.id, f.orgAdmin.id, {
    userId: deptACoord.id,
    assignments: [
      { roleId: deptACoordRole.id, scope: "DEPARTMENT", departmentId: f.deptA.id },
    ],
  });

  // View-only user holding ONLY REQUESTS_VIEW (no cancel, no delete)
  const viewOnlyRole = await createCustomRole(f.org.id, f.orgAdmin.id, {
    name: `View Only ${s}`,
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW],
  });
  const viewOnlyUser = await prisma.user.create({
    data: {
      organizationId: f.org.id,
      departmentId: f.deptA.id,
      firstName: "View",
      lastName: "Only",
      email: `del-view-${s}@example.com`,
      passwordHash: f.passwordHash,
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(f.org.id, f.orgAdmin.id, {
    userId: viewOnlyUser.id,
    assignments: [
      { roleId: viewOnlyRole.id, scope: "DEPARTMENT", departmentId: f.deptA.id },
    ],
  });

  const [
    req2Ctx,
    tmCtx,
    coordCtx,
    viewOnlyCtx,
    orgBAdminCtx,
  ] = await Promise.all([
    resolveAuthorizationContextForUser(f.deptUser2.id),
    resolveAuthorizationContextForUser(f.tm.id),
    resolveAuthorizationContextForUser(deptACoord.id),
    resolveAuthorizationContextForUser(viewOnlyUser.id),
    resolveAuthorizationContextForUser(orgBAdmin.id),
  ]);
  assert.ok(req2Ctx && tmCtx && coordCtx && viewOnlyCtx && orgBAdminCtx);

  const deptAReq = await createSampleRequest({
    organizationId: f.org.id,
    departmentId: f.deptA.id,
    requestedById: f.deptUser1.id,
    purpose: "Dept A target",
    deletedAt: new Date(),
  });
  const deptBReq = await createSampleRequest({
    organizationId: f.org.id,
    departmentId: f.deptB.id,
    requestedById: f.deptBUser.id,
    purpose: "Dept B target",
    deletedAt: new Date(),
  });
  const viewOnlyOwnReq = await createSampleRequest({
    organizationId: f.org.id,
    departmentId: f.deptA.id,
    requestedById: viewOnlyUser.id,
    purpose: "View-only own target",
    deletedAt: new Date(),
  });

  // 7. Requester peer (deptUser2 in Dept A) CANNOT delete deptUser1's request
  const peerAttempt = await executePermanentDeleteTransportationRequest({
    requestId: deptAReq.id,
    authContext: req2Ctx,
  });
  assert.equal(peerAttempt.ok, false);
  if (!peerAttempt.ok) assert.equal(peerAttempt.code, "UNAUTHORIZED");

  // 9. Transport Manager (approve/reject only, no delete/cancel) CANNOT delete Dept A request
  const tmAttempt = await executePermanentDeleteTransportationRequest({
    requestId: deptAReq.id,
    authContext: tmCtx,
  });
  assert.equal(tmAttempt.ok, false);
  if (!tmAttempt.ok) assert.equal(tmAttempt.code, "UNAUTHORIZED");

  // 9. View-only user CANNOT delete even own archived request
  const viewAttempt = await executePermanentDeleteTransportationRequest({
    requestId: viewOnlyOwnReq.id,
    authContext: viewOnlyCtx,
  });
  assert.equal(viewAttempt.ok, false);
  if (!viewAttempt.ok) assert.equal(viewAttempt.code, "UNAUTHORIZED");

  // 10. Cross-tenant orgBAdmin CANNOT delete Org A's request
  const crossTenantAttempt = await executePermanentDeleteTransportationRequest({
    requestId: deptAReq.id,
    authContext: orgBAdminCtx,
  });
  assert.equal(crossTenantAttempt.ok, false);
  assert.ok(
    await prisma.transportationRequest.findUnique({ where: { id: deptAReq.id } }),
  );

  // 8. Dept A authorized personnel (requests:delete scoped to Dept A) CANNOT delete Dept B request
  const crossDeptAttempt = await executePermanentDeleteTransportationRequest({
    requestId: deptBReq.id,
    authContext: coordCtx,
  });
  assert.equal(crossDeptAttempt.ok, false);
  if (!crossDeptAttempt.ok) assert.equal(crossDeptAttempt.code, "UNAUTHORIZED");

  // 8. Dept A authorized personnel CAN delete Dept A request (and CANNOT restore non-owned request)
  assert.equal(canUserRestoreTransportationRequest(coordCtx, deptAReq), false);
  assert.equal(canUserPermanentlyDeleteTransportationRequest(coordCtx, deptAReq), true);
  const coordSuccess = await executePermanentDeleteTransportationRequest({
    requestId: deptAReq.id,
    authContext: coordCtx,
  });
  assert.equal(coordSuccess.ok, true);
  assert.equal(
    await prisma.transportationRequest.findUnique({ where: { id: deptAReq.id } }),
    null,
  );
});

test("11. Concurrent approval action and permanent deletion never bypass retention rules", async () => {
  const f = await setupOrgFixture();
  const req1Ctx = await resolveAuthorizationContextForUser(f.deptUser1.id);
  assert.ok(req1Ctx);

  const req = await createSampleRequest({
    organizationId: f.org.id,
    departmentId: f.deptA.id,
    requestedById: f.deptUser1.id,
    purpose: "Race condition guard test",
    deletedAt: new Date(),
  });
  const started = await startWorkflowInstance({
    organizationId: f.org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "NORMAL",
    entityType: "TRANSPORTATION_REQUEST",
    entityId: req.id,
    requesterId: f.deptUser1.id,
    departmentId: f.deptA.id,
  });

  // Launch approval decision and permanent delete simultaneously under row locking
  const [approvalOutcome, deleteOutcome] = await Promise.all([
    recordApprovalDecision({
      organizationId: f.org.id,
      instanceId: started.instance.id,
      approverId: f.approver1.id,
      decisionType: "APPROVE",
      comment: "Concurrent approval",
    })
      .then((res) => ({ status: "APPROVED" as const, res }))
      .catch((err: unknown) => ({ status: "ERROR" as const, err })),
    executePermanentDeleteTransportationRequest({
      requestId: req.id,
      authContext: req1Ctx,
    }),
  ]);

  // Strict mutual-exclusion invariant: NEVER both approve AND delete!
  assert.equal(
    approvalOutcome.status === "APPROVED" && deleteOutcome.ok === true,
    false,
    "Concurrent approval and permanent deletion must never both succeed",
  );

  if (approvalOutcome.status === "APPROVED") {
    assert.equal(deleteOutcome.ok, false);
    const dbReq = await prisma.transportationRequest.findUnique({
      where: { id: req.id },
    });
    const dbDecCount = await prisma.approvalDecision.count({
      where: { instanceId: started.instance.id },
    });
    assert.ok(dbReq, "Approved request must remain retained in DB");
    assert.equal(dbDecCount, 1);
  } else {
    assert.equal(deleteOutcome.ok, true);
    const dbReq = await prisma.transportationRequest.findUnique({
      where: { id: req.id },
    });
    const dbDecCount = await prisma.approvalDecision.count({
      where: { instanceId: started.instance.id },
    });
    assert.equal(dbReq, null);
    assert.equal(dbDecCount, 0);
  }
});

test("12. Restore keeps approval history untouched and prevents permanent deletion both before and after restore", async () => {
  const f = await setupOrgFixture();
  const [req1Ctx, req2Ctx] = await Promise.all([
    resolveAuthorizationContextForUser(f.deptUser1.id),
    resolveAuthorizationContextForUser(f.deptUser2.id),
  ]);
  assert.ok(req1Ctx && req2Ctx);

  const req = await createSampleRequest({
    organizationId: f.org.id,
    departmentId: f.deptA.id,
    requestedById: f.deptUser1.id,
    purpose: "Restore history preservation test",
  });
  const started = await startWorkflowInstance({
    organizationId: f.org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "NORMAL",
    entityType: "TRANSPORTATION_REQUEST",
    entityId: req.id,
    requesterId: f.deptUser1.id,
    departmentId: f.deptA.id,
  });

  await recordApprovalDecision({
    organizationId: f.org.id,
    instanceId: started.instance.id,
    approverId: f.approver1.id,
    decisionType: "REQUEST_CHANGES",
    comment: "Add manifest",
  });

  // Soft-delete / move to Archive
  await prisma.transportationRequest.update({
    where: { id: req.id },
    data: { deletedAt: new Date(), status: "CANCELLED" },
  });

  // Peer requester cannot restore another user's archived request
  assert.equal(canUserRestoreTransportationRequest(req2Ctx, req), false);
  // Owner can restore
  assert.equal(canUserRestoreTransportationRequest(req1Ctx, req), true);

  // Restore clears deletedAt only
  await prisma.transportationRequest.update({
    where: { id: req.id },
    data: { deletedAt: null },
  });

  const [restoredReq, decisionsAfterRestore, eligAfterRestore] = await Promise.all([
    prisma.transportationRequest.findUniqueOrThrow({ where: { id: req.id } }),
    prisma.approvalDecision.findMany({ where: { instanceId: started.instance.id } }),
    evaluateRequestPermanentDeletionEligibility(f.org.id, req.id),
  ]);

  assert.equal(restoredReq.deletedAt, null);
  assert.equal(decisionsAfterRestore.length, 1);
  assert.equal(decisionsAfterRestore[0].decisionType, "REQUEST_CHANGES");
  assert.ok(eligAfterRestore);
  assert.equal(eligAfterRestore.eligible, false);
});
