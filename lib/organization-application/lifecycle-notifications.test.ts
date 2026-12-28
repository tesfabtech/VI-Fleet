import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { hash } from "bcryptjs";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  buildApplicationApprovedEmailContent,
  buildApplicationRejectedEmailContent,
  buildApplicationSubmittedEmailContent,
  buildApplicationUnderReviewEmailContent,
} from "./email-templates";
import { generateApplicationNumber } from "./reference-number";
import {
  approveOrganizationApplicationCore,
  markApplicationUnderReviewCore,
  rejectOrganizationApplicationCore,
  remindAdministratorInvitationCore,
  type ApplicationReviewEmailAdapters,
} from "./review-service";
import {
  createDefaultTrackingDependencies,
  trackOrganizationApplicationCore,
} from "./tracking-service";

test("Applicant lifecycle email templates escape HTML and exclude internal reviewNotes", () => {
  const xssOrg = `Acme <script>alert("xss")</script> & Sons "Fleet"`;
  const xssReason = `License <img src=x onerror=alert(1)> invalid & 'expired'`;

  const submitted = buildApplicationSubmittedEmailContent({
    organizationName: xssOrg,
    applicationNumber: "VF-ORG-2026-ABCD2345",
    trackingUrl: "https://vifleet.example/track-application",
  });
  assert.equal(submitted.html.includes("<script>"), false);
  assert.ok(submitted.html.includes("&lt;script&gt;"));
  assert.match(submitted.text, /does not mean your organization has been approved yet/i);
  assert.ok(submitted.html.includes("VF-ORG-2026-ABCD2345"));

  const underReview = buildApplicationUnderReviewEmailContent({
    organizationName: xssOrg,
    applicationNumber: "VF-ORG-2026-ABCD2345",
    trackingUrl: "https://vifleet.example/track-application",
  });
  assert.equal(underReview.html.includes("<script>"), false);
  assert.ok(underReview.html.includes("VF-ORG-2026-ABCD2345"));

  const approved = buildApplicationApprovedEmailContent({
    organizationName: xssOrg,
    applicationNumber: "VF-ORG-2026-ABCD2345",
    invitationUrl: "https://vifleet.example/setup-password?token=abc",
    trackingUrl: "https://vifleet.example/track-application",
  });
  assert.equal(approved.html.includes("<script>"), false);
  assert.ok(approved.html.includes("/setup-password?token=abc"));
  assert.ok(approved.html.includes("VF-ORG-2026-ABCD2345"));

  const rejected = buildApplicationRejectedEmailContent({
    organizationName: xssOrg,
    applicationNumber: "VF-ORG-2026-ABCD2345",
    rejectionReason: `  ${xssReason}  `,
    trackingUrl: "https://vifleet.example/track-application",
  });
  const expectedText = [
    "Dear Applicant,",
    "",
    "We regret to inform you that your application has been reviewed and unfortunately cannot be approved at this time.",
    "",
    "The application was rejected for the following reason:",
    "",
    `Reason: ${xssReason}`,
    "",
    "We encourage you to review the stated reason and address the identified issues before submitting a new application, if resubmission is permitted.",
    "",
    "Thank you for your interest and understanding.",
    "",
    "Best regards,",
    "Application Review Team",
  ].join("\n");
  assert.equal(rejected.text, expectedText);
  assert.ok(rejected.subject.includes("VF-ORG-2026-ABCD2345"));
  assert.ok(rejected.subject.includes(xssOrg));
  assert.equal(rejected.html.includes("<script>"), false);
  assert.equal(rejected.html.includes("<img"), false);
  assert.ok(rejected.html.includes("Dear Applicant,"));
  assert.ok(rejected.html.includes("Application Review Team"));
  assert.ok(rejected.html.includes("&lt;img"));
  assert.ok(rejected.html.includes("&#39;expired&#39;"));
});

test("Rejection stores short admin reason without boilerplate and UIs never expose reviewNotes", async () => {
  const root = process.cwd();
  const [trackPageSrc, registerFormSrc] = await Promise.all([
    fs.readFile(path.join(root, "app/track-application/page.tsx"), "utf8"),
    fs.readFile(path.join(root, "app/register/register-form.tsx"), "utf8"),
  ]);
  assert.equal(trackPageSrc.includes("reviewNotes"), false);
  assert.equal(registerFormSrc.includes("reviewNotes"), false);
  assert.equal(trackPageSrc.includes("Application Review Team"), false);
  assert.equal(registerFormSrc.includes("Application Review Team"), false);
});

test("Lifecycle transitions PENDING -> UNDER_REVIEW -> REJECTED notify once, isolate reviewNotes, and reflect on tracking", async () => {
  const sfx = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const adminId = randomUUID();
  const appId = randomUUID();
  const ref = generateApplicationNumber(2026);
  const email = `lifecycle-rej-${sfx}@example.com`;
  const sentEmails: Array<{ kind: string; payload: Record<string, unknown> }> = [];

  const adapters: ApplicationReviewEmailAdapters = {
    sendUnderReviewEmail: async (p) => {
      sentEmails.push({ kind: "UNDER_REVIEW", payload: p });
    },
    sendApprovedEmail: async (p) => {
      sentEmails.push({ kind: "APPROVED", payload: p });
    },
    sendRejectedEmail: async (p) => {
      sentEmails.push({ kind: "REJECTED", payload: p });
    },
    sendInvitationReminderEmail: async (p) => {
      sentEmails.push({ kind: "REMINDER", payload: p });
    },
    buildAppUrl: (p) => `https://vifleet.example${p}`,
  };

  try {
    await prisma.user.create({
      data: {
        id: adminId,
        organizationId: null,
        firstName: "Sys",
        lastName: "Admin",
        email: `sysadmin-lc-${sfx}@example.com`,
        passwordHash: await hash("SysAdmin#123", 4),
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
      },
    });

    await prisma.organizationApplication.create({
      data: {
        id: appId,
        applicationNumber: ref,
        organizationName: "Lifecycle Rej Org",
        contactEmail: email,
        status: "PENDING",
      },
    });

    const trackingDeps = await createDefaultTrackingDependencies();

    // 1. PENDING on tracking
    const pendingTrack = await trackOrganizationApplicationCore(
      { rawApplicationNumber: ref, rawContactEmail: email, clientIp: "198.51.100.40" },
      trackingDeps,
    );
    assert.equal(pendingTrack.status, "found");
    assert.equal(pendingTrack.application?.status, "PENDING");

    // 2. PENDING -> UNDER_REVIEW (once + repeated click guard + fail-safe email)
    const failingUnderReviewAdapters: ApplicationReviewEmailAdapters = {
      ...adapters,
      sendUnderReviewEmail: async (p) => {
        sentEmails.push({ kind: "UNDER_REVIEW", payload: p });
        throw new Error("SMTP timeout");
      },
    };
    const reviewFirst = await markApplicationUnderReviewCore(
      { applicationId: appId, administratorId: adminId },
      { prisma, email: failingUnderReviewAdapters },
    );
    assert.equal(reviewFirst.success, true, "Under-review update must survive SMTP failure");
    assert.equal(reviewFirst.emailSent, false);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].kind, "UNDER_REVIEW");

    const reviewSecond = await markApplicationUnderReviewCore(
      { applicationId: appId, administratorId: adminId },
      { prisma, email: adapters },
    );
    assert.equal(reviewSecond.success, false);
    assert.equal(sentEmails.length, 1, "Repeated under-review click must NOT send duplicate email");

    const underReviewTrack = await trackOrganizationApplicationCore(
      { rawApplicationNumber: ref, rawContactEmail: email, clientIp: "198.51.100.41" },
      trackingDeps,
    );
    assert.equal(underReviewTrack.application?.status, "UNDER_REVIEW");

    // 3. UNDER_REVIEW -> REJECTED with separate public reason & private notes + email failure resilience
    const failingRejectAdapters: ApplicationReviewEmailAdapters = {
      ...adapters,
      sendRejectedEmail: async (p) => {
        sentEmails.push({ kind: "REJECTED_ATTEMPT", payload: p });
        throw new Error("SMTP ECONNREFUSED");
      },
    };

    const rejectFirst = await rejectOrganizationApplicationCore(
      {
        applicationId: appId,
        administratorId: adminId,
        rejectionReason: "Tax clearance certificate is blurry and incomplete.",
        reviewNotes: "INTERNAL_SECRET_NOTE_999: Possible duplicate applicant.",
      },
      { prisma, email: failingRejectAdapters },
    );
    assert.equal(rejectFirst.success, true, "Rejection must stay committed when SMTP fails");
    assert.equal(rejectFirst.emailSent, false);
    assert.equal(sentEmails.length, 2);
    assert.equal(
      JSON.stringify(sentEmails[1].payload).includes("INTERNAL_SECRET_NOTE_999"),
      false,
      "Rejection email must NEVER include internal reviewNotes",
    );

    // Repeat rejection click must be blocked and send 0 emails
    const rejectSecond = await rejectOrganizationApplicationCore(
      {
        applicationId: appId,
        administratorId: adminId,
        rejectionReason: "Another reason attempt",
        reviewNotes: "",
      },
      { prisma, email: adapters },
    );
    assert.equal(rejectSecond.success, false);
    assert.equal(sentEmails.length, 2);

    const rejectedTrack = await trackOrganizationApplicationCore(
      { rawApplicationNumber: ref, rawContactEmail: email, clientIp: "198.51.100.42" },
      trackingDeps,
    );
    assert.equal(rejectedTrack.application?.status, "REJECTED");
    assert.equal(
      rejectedTrack.application?.rejectionReason,
      "Tax clearance certificate is blurry and incomplete.",
    );
    assert.equal(
      JSON.stringify(rejectedTrack).includes("INTERNAL_SECRET_NOTE_999"),
      false,
      "Tracking response must NEVER expose internal reviewNotes",
    );
  } finally {
    await prisma.organizationApplication.deleteMany({ where: { id: appId } });
    await prisma.user.deleteMany({ where: { id: adminId } });
  }
});

test("Approval transition sends email once even on repeat click, survives SMTP failure, and supports invitation reminder", async () => {
  const sfx = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const adminId = randomUUID();
  const appId = randomUUID();
  const ref = generateApplicationNumber(2026);
  const email = `lifecycle-app-${sfx}@example.com`;
  let createdOrgId: string | null = null;
  const approvedCalls: Array<Record<string, unknown>> = [];
  const reminderCalls: Array<Record<string, unknown>> = [];

  try {
    await prisma.user.create({
      data: {
        id: adminId,
        organizationId: null,
        firstName: "Sys",
        lastName: "Admin2",
        email: `sysadmin-app-${sfx}@example.com`,
        passwordHash: await hash("SysAdmin#123", 4),
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
      },
    });

    await prisma.organizationApplication.create({
      data: {
        id: appId,
        applicationNumber: ref,
        organizationName: `Lifecycle Approved Org ${sfx}`,
        contactEmail: email,
        status: "PENDING",
      },
    });

    const failingApproveAdapters: ApplicationReviewEmailAdapters = {
      sendUnderReviewEmail: async () => undefined,
      sendApprovedEmail: async (p) => {
        approvedCalls.push(p);
        throw new Error("Simulated Gmail outage");
      },
      sendRejectedEmail: async () => undefined,
      sendInvitationReminderEmail: async (p) => {
        reminderCalls.push(p);
      },
      buildAppUrl: (p) => `https://vifleet.example${p}`,
    };

    const approveFirst = await approveOrganizationApplicationCore(
      {
        applicationId: appId,
        administratorId: adminId,
        reviewNotes: "Verified business registration.",
      },
      { prisma, email: failingApproveAdapters },
    );
    assert.equal(approveFirst.success, true, "Approval must commit despite SMTP failure");
    assert.equal(approveFirst.emailSent, false);
    assert.equal(approvedCalls.length, 1);
    assert.equal(approvedCalls[0]["applicationNumber"], ref);
    assert.match(String(approvedCalls[0]["invitationUrl"]), /\/setup-password\?token=/);

    const savedApp = await prisma.organizationApplication.findUniqueOrThrow({
      where: { id: appId },
    });
    assert.equal(savedApp.status, "APPROVED");
    assert.ok(savedApp.organizationId);
    createdOrgId = savedApp.organizationId;

    // Concurrent/repeat approve call fails cleanly without duplicate org or email
    const approveSecond = await approveOrganizationApplicationCore(
      { applicationId: appId, administratorId: adminId, reviewNotes: "" },
      { prisma, email: failingApproveAdapters },
    );
    assert.equal(approveSecond.success, false);
    assert.equal(approvedCalls.length, 1);

    // Optional reminder works while invitation is unconsumed & active
    const reminderRes = await remindAdministratorInvitationCore(
      { applicationId: appId },
      { prisma, email: failingApproveAdapters },
    );
    assert.equal(reminderRes.success, true);
    assert.equal(reminderCalls.length, 1);
    assert.equal(reminderCalls[0]["applicationNumber"], ref);
  } finally {
    await prisma.organizationApplication.deleteMany({ where: { id: appId } });
    if (createdOrgId) {
      await prisma.organizationInvitation.deleteMany({
        where: { user: { organizationId: createdOrgId } },
      });
      await prisma.userRoleAssignment.deleteMany({
        where: { organizationId: createdOrgId },
      });
      await prisma.organizationRole.deleteMany({
        where: { organizationId: createdOrgId, roleType: "CUSTOM" },
      });
      await prisma.user.deleteMany({ where: { organizationId: createdOrgId } });
      await prisma.organization.update({
        where: { id: createdOrgId },
        data: { status: "INACTIVE", deletedAt: new Date() },
      });
    }
    await prisma.user.deleteMany({ where: { id: adminId } });
  }
});
