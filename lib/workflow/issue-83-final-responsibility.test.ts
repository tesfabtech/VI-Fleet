import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import {
  FUEL_MAINTENANCE_CATEGORY_GROUP,
  isFinalResponsibilityEligibleCategory,
  isTransportationCategory,
  TRANSPORTATION_CATEGORY_GROUP,
  TRANSPORTATION_REQUEST_CATEGORY_VALUES,
} from "./categories";
import {
  evaluateFinalResponsibleEligibility,
  validateFinalResponsibleRoleForConfig,
} from "./eligibility";
import { notifyFinalResponsibilityRecoveryForRole } from "./notifications";

test("Category groups partition all 7 categories cleanly", () => {
  assert.deepEqual([...TRANSPORTATION_CATEGORY_GROUP], [
    "NORMAL",
    "EMERGENCY",
    "EXECUTIVE",
    "FIELD_OPERATION",
    "LOGISTICS",
  ]);
  assert.equal(TRANSPORTATION_CATEGORY_GROUP.length, 5);

  assert.deepEqual([...FUEL_MAINTENANCE_CATEGORY_GROUP], [
    "FUEL_REQUEST",
    "MAINTENANCE_REQUEST",
  ]);
  assert.equal(FUEL_MAINTENANCE_CATEGORY_GROUP.length, 2);

  const combined = new Set([
    ...TRANSPORTATION_CATEGORY_GROUP,
    ...FUEL_MAINTENANCE_CATEGORY_GROUP,
  ]);
  assert.equal(combined.size, 7);
  assert.equal(combined.size, TRANSPORTATION_REQUEST_CATEGORY_VALUES.length);
});

test("Final responsibility eligibility helper excludes all Transportation categories", () => {
  for (const cat of TRANSPORTATION_CATEGORY_GROUP) {
    assert.equal(
      isFinalResponsibilityEligibleCategory(cat),
      false,
      `${cat} must not allow configurable final responsibility`,
    );
    assert.equal(isTransportationCategory(cat), true);
  }

  for (const cat of FUEL_MAINTENANCE_CATEGORY_GROUP) {
    assert.equal(
      isFinalResponsibilityEligibleCategory(cat),
      true,
      `${cat} must allow configurable final responsibility`,
    );
    assert.equal(isTransportationCategory(cat), false);
  }

  assert.equal(isFinalResponsibilityEligibleCategory(null), false);
  assert.equal(isFinalResponsibilityEligibleCategory(undefined), false);
});

test("validateFinalResponsibleRoleForConfig accepts active same-org role and rejects missing/inactive/blank", async () => {
  const validTx = {
    organizationRole: {
      findFirst: async () => ({ id: "role-1", name: "Finance Director", status: "ACTIVE" }),
    },
  } as unknown as Prisma.TransactionClient;

  const ok = await validateFinalResponsibleRoleForConfig({
    organizationId: "org-1",
    roleId: "role-1",
    tx: validTx,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.role?.name, "Finance Director");

  const blank = await validateFinalResponsibleRoleForConfig({
    organizationId: "org-1",
    roleId: "   ",
    tx: validTx,
  });
  assert.equal(blank.valid, false);

  const crossOrgTx = {
    organizationRole: {
      findFirst: async () => null,
    },
  } as unknown as Prisma.TransactionClient;
  const crossOrg = await validateFinalResponsibleRoleForConfig({
    organizationId: "org-1",
    roleId: "role-other-org",
    tx: crossOrgTx,
  });
  assert.equal(crossOrg.valid, false);
  assert.match(crossOrg.error ?? "", /not found in this organization/i);

  const inactiveTx = {
    organizationRole: {
      findFirst: async () => ({ id: "role-2", name: "Old Role", status: "INACTIVE" }),
    },
  } as unknown as Prisma.TransactionClient;
  const inactive = await validateFinalResponsibleRoleForConfig({
    organizationId: "org-1",
    roleId: "role-2",
    tx: inactiveTx,
  });
  assert.equal(inactive.valid, false);
  assert.match(inactive.error ?? "", /inactive/i);
});

test("evaluateFinalResponsibleEligibility enforces self-approval, sysadmin exclusion, active status, and exact role", async () => {
  const baseTx = (overrides?: {
    user?: Record<string, unknown> | null;
    role?: Record<string, unknown> | null;
    assignments?: Array<Record<string, unknown>>;
  }) =>
    ({
      user: {
        findFirst: async () =>
          overrides?.user === undefined
            ? {
                id: "user-2",
                role: "DEPARTMENT_USER",
                status: "ACTIVE",
                organization: { status: "ACTIVE", deletedAt: null },
              }
            : overrides.user,
      },
      organizationRole: {
        findFirst: async () =>
          overrides?.role === undefined
            ? { id: "role-final", name: "VP Operations", status: "ACTIVE" }
            : overrides.role,
      },
      userRoleAssignment: {
        findMany: async () =>
          overrides?.assignments === undefined
            ? [{ departmentId: null, department: null }]
            : overrides.assignments,
      },
    }) as unknown as Prisma.TransactionClient;

  // Self-approval blocked
  const self = await evaluateFinalResponsibleEligibility({
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-1",
    requesterId: "user-1",
    tx: baseTx(),
  });
  assert.equal(self.eligible, false);
  assert.match(self.reason ?? "", /self-approval/i);

  // System administrator excluded
  const sysAdmin = await evaluateFinalResponsibleEligibility({
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-sys",
    requesterId: "user-1",
    tx: baseTx({
      user: {
        id: "user-sys",
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
        organization: { status: "ACTIVE", deletedAt: null },
      },
    }),
  });
  assert.equal(sysAdmin.eligible, false);
  assert.match(sysAdmin.reason ?? "", /system administrators/i);

  // Inactive user blocked
  const inactiveUser = await evaluateFinalResponsibleEligibility({
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
    requesterId: "user-1",
    tx: baseTx({
      user: {
        id: "user-2",
        role: "DEPARTMENT_USER",
        status: "INACTIVE",
        organization: { status: "ACTIVE", deletedAt: null },
      },
    }),
  });
  assert.equal(inactiveUser.eligible, false);

  // User without exact role blocked
  const missingRole = await evaluateFinalResponsibleEligibility({
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
    requesterId: "user-1",
    tx: baseTx({ assignments: [] }),
  });
  assert.equal(missingRole.eligible, false);

  // Dept-scoped role matches same dept, rejects other dept
  const deptScoped = baseTx({
    assignments: [
      {
        departmentId: "dept-a",
        department: { id: "dept-a", status: "ACTIVE", deletedAt: null },
      },
    ],
  });
  assert.equal(
    (
      await evaluateFinalResponsibleEligibility({
        organizationId: "org-1",
        roleId: "role-final",
        userId: "user-2",
        requesterId: "user-1",
        departmentId: "dept-a",
        tx: deptScoped,
      })
    ).eligible,
    true,
  );
  assert.equal(
    (
      await evaluateFinalResponsibleEligibility({
        organizationId: "org-1",
        roleId: "role-final",
        userId: "user-2",
        requesterId: "user-1",
        departmentId: "dept-b",
        tx: deptScoped,
      })
    ).eligible,
    false,
  );
});

test("notifyFinalResponsibilityRecoveryForRole clears blocked reason and creates idempotent recovery alert", async () => {
  const updatedWhere: Array<unknown> = [];
  const createdAlerts: Array<Record<string, unknown>> = [];

  const mockTx = {
    approvalWorkflowInstance: {
      findMany: async () => [
        {
          id: "inst-1",
          entityType: "FUEL_REQUEST",
          entityId: "fuel-1",
          requesterId: "req-1",
          departmentId: null,
          currentCycleNumber: 1,
          finalResponsibilityBlockedReason: "No eligible active users.",
        },
      ],
      updateMany: async (args: unknown) => {
        updatedWhere.push(args);
        return { count: 1 };
      },
    },
    user: {
      findFirst: async () => ({
        id: "user-2",
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
        organization: { status: "ACTIVE", deletedAt: null },
      }),
    },
    organizationRole: {
      findFirst: async () => ({ id: "role-final", name: "Finance Head", status: "ACTIVE" }),
    },
    userRoleAssignment: {
      findMany: async () => [{ departmentId: null, department: null }],
    },
    fuelRequest: {
      findFirst: async () => ({ purpose: "Generator diesel refill" }),
    },
    alert: {
      createMany: async (args: { data: Array<Record<string, unknown>> }) => {
        createdAlerts.push(...args.data);
        return { count: args.data.length };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const result = await notifyFinalResponsibilityRecoveryForRole({
    tx: mockTx,
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
    departmentId: null,
  });

  assert.deepEqual(result, {
    scannedCount: 1,
    recoveredCount: 1,
    notifiedCount: 1,
    failedCount: 0,
    failedInstanceIds: [],
    hasMore: false,
    nextCursorId: null,
  });
  assert.equal(updatedWhere.length, 1);
  assert.equal(createdAlerts.length, 1);
  assert.equal(createdAlerts[0].recipientUserId, "user-2");
  assert.equal(
    createdAlerts[0].idempotencyKey,
    "wf:inst-1:c1:final:recover:role-final:user-2",
  );
});

test("notifyFinalResponsibilityRecoveryForRole paginates beyond 50 pending instances using cursor pagination", async () => {
  const totalInstances = 120;
  const dataset = Array.from({ length: totalInstances }, (_, i) => ({
    id: `inst-${String(i + 1).padStart(3, "0")}`,
    organizationId: "org-1",
    status: "FINAL_RESPONSIBILITY_PENDING",
    finalResponsibleRoleId: "role-final",
    category: "FUEL_REQUEST",
    entityType: "FUEL_REQUEST",
    entityId: `fuel-${i + 1}`,
    requesterId: "req-1",
    departmentId: null,
    currentCycleNumber: 1,
    finalResponsibilityBlockedReason: "No eligible users",
  }));

  const seenAlertKeys = new Set<string>();
  const clearedIds: string[] = [];
  let queryCalls = 0;

  const mockTx = {
    approvalWorkflowInstance: {
      findMany: async (args: {
        take: number;
        cursor?: { id: string };
        skip?: number;
        where: { organizationId: string; finalResponsibleRoleId: string };
      }) => {
        queryCalls++;
        const filtered = dataset.filter(
          (row) =>
            row.organizationId === args.where.organizationId &&
            row.finalResponsibleRoleId === args.where.finalResponsibleRoleId,
        );
        let startIdx = 0;
        if (args.cursor) {
          const cursorPos = filtered.findIndex((r) => r.id === args.cursor!.id);
          startIdx = cursorPos >= 0 ? cursorPos + (args.skip ?? 0) : filtered.length;
        }
        return filtered.slice(startIdx, startIdx + args.take);
      },
      updateMany: async (args: { where: { id: string } }) => {
        clearedIds.push(args.where.id);
        return { count: 1 };
      },
    },
    user: {
      findFirst: async () => ({
        id: "user-2",
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
        organization: { status: "ACTIVE", deletedAt: null },
      }),
    },
    organizationRole: {
      findFirst: async () => ({ id: "role-final", name: "Finance Head", status: "ACTIVE" }),
    },
    userRoleAssignment: {
      findMany: async () => [{ departmentId: null, department: null }],
    },
    fuelRequest: {
      findFirst: async () => ({ purpose: "Diesel refill" }),
    },
    alert: {
      createMany: async (args: { data: Array<{ idempotencyKey: string }> }) => {
        for (const item of args.data) seenAlertKeys.add(item.idempotencyKey);
        return { count: args.data.length };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const result = await notifyFinalResponsibilityRecoveryForRole({
    tx: mockTx,
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
  });

  assert.equal(queryCalls, 3, "120 instances with batch size 50 must run across 3 batches");
  assert.deepEqual(result, {
    scannedCount: 120,
    recoveredCount: 120,
    notifiedCount: 120,
    failedCount: 0,
    failedInstanceIds: [],
    hasMore: false,
    nextCursorId: null,
  });
  assert.equal(seenAlertKeys.size, 120);
  assert.equal(clearedIds.length, 120);

  // Unrelated role produces zero notifications
  const unrelated = await notifyFinalResponsibilityRecoveryForRole({
    tx: mockTx,
    organizationId: "org-1",
    roleId: "role-other",
    userId: "user-2",
  });
  assert.deepEqual(unrelated, {
    scannedCount: 0,
    recoveredCount: 0,
    notifiedCount: 0,
    failedCount: 0,
    failedInstanceIds: [],
    hasMore: false,
    nextCursorId: null,
  });

  // Cross-organization isolation produces zero notifications
  const crossOrg = await notifyFinalResponsibilityRecoveryForRole({
    tx: mockTx,
    organizationId: "org-other",
    roleId: "role-final",
    userId: "user-2",
  });
  assert.deepEqual(crossOrg, {
    scannedCount: 0,
    recoveredCount: 0,
    notifiedCount: 0,
    failedCount: 0,
    failedInstanceIds: [],
    hasMore: false,
    nextCursorId: null,
  });
});

test("notifyFinalResponsibilityRecoveryForRole returns nextCursorId for continuation beyond maxBatches", async () => {
  const dataset = Array.from({ length: 7 }, (_, i) => ({
    id: `inst-${i + 1}`,
    organizationId: "org-1",
    status: "FINAL_RESPONSIBILITY_PENDING",
    finalResponsibleRoleId: "role-final",
    category: "FUEL_REQUEST",
    entityType: "FUEL_REQUEST",
    entityId: `fuel-${i + 1}`,
    requesterId: "req-1",
    departmentId: null,
    currentCycleNumber: 1,
    finalResponsibilityBlockedReason: "No eligible users",
  }));

  const seenAlertKeys = new Set<string>();
  const mockTx = {
    approvalWorkflowInstance: {
      findMany: async (args: { take: number; cursor?: { id: string }; skip?: number }) => {
        let startIdx = 0;
        if (args.cursor) {
          const idx = dataset.findIndex((r) => r.id === args.cursor!.id);
          startIdx = idx >= 0 ? idx + (args.skip ?? 0) : dataset.length;
        }
        return dataset.slice(startIdx, startIdx + args.take);
      },
      updateMany: async () => ({ count: 1 }),
    },
    user: {
      findFirst: async () => ({
        id: "user-2",
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
        organization: { status: "ACTIVE", deletedAt: null },
      }),
    },
    organizationRole: {
      findFirst: async () => ({ id: "role-final", name: "Finance Head", status: "ACTIVE" }),
    },
    userRoleAssignment: {
      findMany: async () => [{ departmentId: null, department: null }],
    },
    fuelRequest: {
      findFirst: async () => ({ purpose: "Fuel" }),
    },
    alert: {
      createMany: async (args: { data: Array<{ idempotencyKey: string }> }) => {
        for (const item of args.data) seenAlertKeys.add(item.idempotencyKey);
        return { count: args.data.length };
      },
    },
  } as unknown as Prisma.TransactionClient;

  // Sweep 1 stops at maxBatches=2, batchSize=2 (4 items) and returns nextCursorId
  const first = await notifyFinalResponsibilityRecoveryForRole({
    tx: mockTx,
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
    batchSize: 2,
    maxBatches: 2,
  });
  assert.equal(first.scannedCount, 4);
  assert.equal(first.hasMore, true);
  assert.equal(first.nextCursorId, "inst-4");

  // Sweep 2 continues from nextCursorId and finishes remaining 3 items
  const second = await notifyFinalResponsibilityRecoveryForRole({
    tx: mockTx,
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
    batchSize: 2,
    maxBatches: 2,
    cursorId: first.nextCursorId,
  });
  assert.equal(second.scannedCount, 3);
  assert.equal(second.hasMore, false);
  assert.equal(second.nextCursorId, null);
  assert.equal(seenAlertKeys.size, 7);
});

test("notifyFinalResponsibilityRecoveryForRole retries transient alert failures idempotently and does NOT clear blocked reason on permanent failure", async () => {
  let clearedCount = 0;
  let attempts = 0;
  const createdKeys = new Set<string>();

  const retrySuccessTx = {
    approvalWorkflowInstance: {
      findMany: async () => [
        {
          id: "inst-retry",
          entityType: "MAINTENANCE_REQUEST",
          entityId: "maint-1",
          requesterId: "req-1",
          departmentId: null,
          currentCycleNumber: 1,
          finalResponsibilityBlockedReason: "No eligible active users.",
        },
      ],
      updateMany: async () => {
        clearedCount++;
        return { count: 1 };
      },
    },
    user: {
      findFirst: async () => ({
        id: "user-2",
        role: "DEPARTMENT_USER",
        status: "ACTIVE",
        organization: { status: "ACTIVE", deletedAt: null },
      }),
    },
    organizationRole: {
      findFirst: async () => ({ id: "role-final", name: "Maintenance Director", status: "ACTIVE" }),
    },
    userRoleAssignment: {
      findMany: async () => [{ departmentId: null, department: null }],
    },
    maintenanceRequest: {
      findFirst: async () => ({ title: "Brake repair" }),
    },
    alert: {
      createMany: async (args: { data: Array<{ idempotencyKey: string }> }) => {
        attempts++;
        if (attempts === 1) {
          throw new Error("Transient alert write error");
        }
        for (const item of args.data) createdKeys.add(item.idempotencyKey);
        return { count: args.data.length };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const retried = await notifyFinalResponsibilityRecoveryForRole({
    tx: retrySuccessTx,
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
    maxAlertRetries: 2,
  });
  assert.equal(attempts, 2);
  assert.equal(retried.notifiedCount, 1);
  assert.equal(retried.recoveredCount, 1);
  assert.equal(retried.failedCount, 0);
  assert.equal(clearedCount, 1);
  assert.equal(createdKeys.size, 1);

  // Permanent failure across all retries leaves blocked reason intact and reports failedInstanceIds
  let permanentCleared = 0;
  const failingTx = {
    ...retrySuccessTx,
    approvalWorkflowInstance: {
      ...retrySuccessTx.approvalWorkflowInstance,
      updateMany: async () => {
        permanentCleared++;
        return { count: 1 };
      },
    },
    alert: {
      createMany: async () => {
        throw new Error("Permanent alert write failure");
      },
    },
  } as unknown as Prisma.TransactionClient;

  const failedRes = await notifyFinalResponsibilityRecoveryForRole({
    tx: failingTx,
    organizationId: "org-1",
    roleId: "role-final",
    userId: "user-2",
    maxAlertRetries: 2,
  });
  assert.equal(failedRes.notifiedCount, 0);
  assert.equal(failedRes.recoveredCount, 0);
  assert.equal(failedRes.failedCount, 1);
  assert.deepEqual(failedRes.failedInstanceIds, ["inst-retry"]);
  assert.equal(permanentCleared, 0, "Blocked reason must stay set when notification dispatch fails");
});

test("assignment.ts dispatches recovery post-commit for both assignRolesToUser and activateAssignment", () => {
  const assignmentSource = readFileSync(
    path.join(process.cwd(), "lib/rbac/assignment.ts"),
    "utf8",
  );
  const calls = assignmentSource.match(/await dispatchFinalResponsibilityRecovery\(/g) ?? [];
  assert.equal(
    calls.length,
    2,
    "Both assignRolesToUser and activateAssignment must call the shared post-commit recovery dispatcher",
  );
  assert.match(assignmentSource, /if \(targetAssignmentStatus === "ACTIVE"\) \{\s*recoveryTargets\.push\(/);
});

test("Migration SQL identifiers fit PostgreSQL 63-byte limit and match Prisma schema", () => {
  const schema = readFileSync(path.join(process.cwd(), "prisma/schema.prisma"), "utf8");
  const schemaMigration = readFileSync(
    path.join(
      process.cwd(),
      "prisma/migrations/20261228163100_issue_83_final_responsibility_schema/migration.sql",
    ),
    "utf8",
  );

  for (const idxName of ["wf_ver_org_final_role_idx", "wf_inst_org_final_role_idx"]) {
    assert.ok(Buffer.byteLength(idxName, "utf8") <= 63);
    assert.ok(schema.includes(`map: "${idxName}"`), `schema.prisma must map ${idxName}`);
    assert.ok(schemaMigration.includes(`"${idxName}"`), `migration.sql must create ${idxName}`);
  }

  assert.ok(schemaMigration.includes("wf_inst_final_decision_consistency_chk"));
  assert.ok(Buffer.byteLength("wf_inst_final_decision_consistency_chk", "utf8") <= 63);
  assert.doesNotMatch(schemaMigration, /DROP TABLE|DROP COLUMN|TRUNCATE/i);
});

test("Supplementary static checks: mandatory role, fail-closed guards, admin visibility, and clean inbox metadata", () => {
  const serviceSource = readFileSync(path.join(process.cwd(), "lib/workflow/service.ts"), "utf8");
  const engineSource = readFileSync(path.join(process.cwd(), "lib/workflow/engine.ts"), "utf8");
  const resolutionSource = readFileSync(path.join(process.cwd(), "lib/workflow/resolution.ts"), "utf8");
  const fuelSource = readFileSync(path.join(process.cwd(), "lib/fuel/request-service.ts"), "utf8");
  const maintSource = readFileSync(path.join(process.cwd(), "lib/maintenance/request-service.ts"), "utf8");
  const inboxSource = readFileSync(path.join(process.cwd(), "app/approvals/page.tsx"), "utf8");
  const detailSource = readFileSync(path.join(process.cwd(), "app/approvals/[id]/page.tsx"), "utf8");

  // Phase 2 zero-stage allowance is restricted strictly to Fuel & Maintenance with mandatory final role
  assert.match(serviceSource, /version\.stages\.length === 0 &&\s*!isFinalResponsibilityEligibleCategory\(wf\.category\)/);
  assert.match(engineSource, /if \(activeStages\.length === 0 && !isZeroStageEligible\)/);
  assert.match(resolutionSource, /if \(wf\.currentVersion\.stages\.length === 0 && !isFinalRespCategory\)/);
  assert.match(engineSource, /if \(isZeroStageEligible && !version\.finalResponsibleRoleId\)/);

  // Mandatory final role & fail-closed engine
  assert.match(serviceSource, /if \(isFinalResponsibilityEligibleCategory\(wf\.category\)\) \{\s*if \(!version\.finalResponsibleRoleId\)/);
  assert.match(engineSource, /if \(!configuredFinalRoleId\) \{\s*throw new WorkflowValidationError/);

  // Legacy decision services fail closed
  assert.match(fuelSource, /wfInstance\.status === "FINAL_RESPONSIBILITY_PENDING"/);
  assert.match(maintSource, /wfInstance\.status === "FINAL_RESPONSIBILITY_PENDING"/);

  // Admin-only blocked reason banner & timeline entry
  assert.match(detailSource, /instance\.finalResponsibilityBlockedReason && isWorkflowAdmin/);
  assert.match(detailSource, /Final Responsibility Decision/);

  // No synthetic Stage 999 in inbox
  assert.doesNotMatch(inboxSource, /stageOrder\s*=\s*999/);
  assert.match(inboxSource, /isFinalResponsibility/);
});
