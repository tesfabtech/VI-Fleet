import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { computeOfficialDocumentSha256 } from "./document-service";
import { buildApplicationRejectedEmailContent } from "./email-templates";
import { generateApplicationNumber } from "./reference-number";
import {
  createDefaultResubmitPrefillDependencies,
  createDefaultSubmissionDependencies,
  loadRejectedApplicationPrefill,
  RESUBMISSION_EMAIL_MISMATCH_ERROR,
  submitOrganizationApplicationCore,
  UNCHANGED_RESUBMISSION_ERROR,
} from "./registration-service";
import {
  signResubmitToken,
  verifyResubmitToken,
} from "./resubmit-cookie";
import {
  createDefaultStartResubmissionDependencies,
  createDefaultTrackingDependencies,
  prepareRejectedResubmissionCore,
  trackOrganizationApplicationCore,
} from "./tracking-service";

const TEST_SECRET = "test-issue-85-hmac-signing-secret-0123456789";

test("Rejection email wraps reason in exact required plain text and HTML format without reviewNotes", () => {
  const rawReason = `Trade license <script>alert(1)</script> & "expired" 'seal'.`;
  const built = buildApplicationRejectedEmailContent({
    organizationName: `Beta <Org> & Co`,
    applicationNumber: "VF-ORG-2026-ABCD2345",
    rejectionReason: `  ${rawReason}  `,
    trackingUrl: "https://vifleet.example/track-application",
  });

  const expectedExactText = [
    "Dear Applicant,",
    "",
    "We regret to inform you that your application has been reviewed and unfortunately cannot be approved at this time.",
    "",
    "The application was rejected for the following reason:",
    "",
    `Reason: ${rawReason}`,
    "",
    "We encourage you to review the stated reason and address the identified issues before submitting a new application, if resubmission is permitted.",
    "",
    "Thank you for your interest and understanding.",
    "",
    "Best regards,",
    "Application Review Team",
  ].join("\n");

  assert.equal(built.text, expectedExactText);
  assert.match(built.subject, /Application Update: Rejected \(VF-ORG-2026-ABCD2345\)/);
  assert.equal(built.html.includes("<script>"), false);
  assert.ok(built.html.includes("Dear Applicant,"));
  assert.ok(built.html.includes("Application Review Team"));
  assert.ok(built.html.includes("Reason:"));
  assert.ok(built.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(built.html.includes("/track-application"));

  // Null/blank fallback never prints "null" or "undefined"
  const fallback = buildApplicationRejectedEmailContent({
    organizationName: "Org",
    applicationNumber: "VF-ORG-2026-ABCD2345",
    rejectionReason: null,
    trackingUrl: "https://vifleet.example/track-application",
  });
  assert.equal(fallback.text.includes("null"), false);
  assert.equal(fallback.text.includes("undefined"), false);
  assert.ok(fallback.text.includes("Reason: No specific reason provided."));
});

test("Resubmission cookie verification rejects tampered, expired, malformed, and wrong-secret tokens", () => {
  const appId = randomUUID();
  const nowMs = Date.now();
  const validToken = signResubmitToken(appId, {
    nowMs,
    ttlSeconds: 1800,
    secret: TEST_SECRET,
  });

  // Valid
  const ok = verifyResubmitToken(validToken, { nowMs: nowMs + 1000, secret: TEST_SECRET });
  assert.equal(ok?.applicationId, appId);

  // Tampered signature or payload
  const [payloadPart, sigPart] = validToken.split(".");
  assert.equal(
    verifyResubmitToken(`${payloadPart}.${sigPart.slice(0, -1)}X`, { nowMs, secret: TEST_SECRET }),
    null,
  );
  const forgedPayload = Buffer.from(
    JSON.stringify({ applicationId: randomUUID(), exp: nowMs + 60_000 }),
    "utf8",
  ).toString("base64url");
  assert.equal(
    verifyResubmitToken(`${forgedPayload}.${sigPart}`, { nowMs, secret: TEST_SECRET }),
    null,
  );

  // Expired
  assert.equal(
    verifyResubmitToken(validToken, { nowMs: nowMs + 1800 * 1000 + 1, secret: TEST_SECRET }),
    null,
  );

  // Wrong secret or malformed
  assert.equal(verifyResubmitToken(validToken, { nowMs, secret: "different-secret-0123456789" }), null);
  assert.equal(verifyResubmitToken("garbage", { nowMs, secret: TEST_SECRET }), null);
  assert.equal(verifyResubmitToken(null, { nowMs, secret: TEST_SECRET }), null);
});

test("prepareRejectedResubmissionCore rejects PENDING, UNDER_REVIEW, APPROVED, and mismatched credentials", async () => {
  const pendingId = randomUUID();
  const reviewId = randomUUID();
  const approvedId = randomUUID();
  const rejectedId = randomUUID();
  const refPending = generateApplicationNumber(2026);
  const refReview = generateApplicationNumber(2026);
  const refApproved = generateApplicationNumber(2026);
  const refRejected = generateApplicationNumber(2026);
  const sfx = Date.now();

  try {
    await prisma.organizationApplication.createMany({
      data: [
        {
          id: pendingId,
          applicationNumber: refPending,
          organizationName: "Pending Org",
          contactEmail: `p-${sfx}@example.com`,
          status: "PENDING",
        },
        {
          id: reviewId,
          applicationNumber: refReview,
          organizationName: "Review Org",
          contactEmail: `u-${sfx}@example.com`,
          status: "UNDER_REVIEW",
        },
        {
          id: approvedId,
          applicationNumber: refApproved,
          organizationName: "Approved Org",
          contactEmail: `a-${sfx}@example.com`,
          status: "APPROVED",
        },
        {
          id: rejectedId,
          applicationNumber: refRejected,
          organizationName: "Rejected Org",
          contactEmail: `r-${sfx}@example.com`,
          status: "REJECTED",
          rejectionReason: "Address missing",
        },
      ],
    });

    const baseDeps = await createDefaultStartResubmissionDependencies();
    const deps = { ...baseDeps, secret: TEST_SECRET };

    for (const [ref, email] of [
      [refPending, `p-${sfx}@example.com`],
      [refReview, `u-${sfx}@example.com`],
      [refApproved, `a-${sfx}@example.com`],
      [refRejected, `wrong-${sfx}@example.com`],
    ]) {
      const blocked = await prepareRejectedResubmissionCore(
        { rawApplicationNumber: ref, rawContactEmail: email },
        deps,
      );
      assert.equal(blocked.ok, false);
    }

    const allowed = await prepareRejectedResubmissionCore(
      { rawApplicationNumber: ` ${refRejected.toLowerCase()} `, rawContactEmail: `R-${sfx}@EXAMPLE.COM` },
      deps,
    );
    assert.equal(allowed.ok, true);
    if (allowed.ok) {
      assert.equal(allowed.applicationId, rejectedId);
      const parsed = verifyResubmitToken(allowed.token, { secret: TEST_SECRET });
      assert.equal(parsed?.applicationId, rejectedId);
    }
  } finally {
    await prisma.organizationApplication.deleteMany({
      where: { id: { in: [pendingId, reviewId, approvedId, rejectedId] } },
    });
  }
});

test("Valid resubmission loads safe prefill without reviewNotes/docs and creates a NEW PENDING row preserving REJECTED original", async () => {
  const rejectedId = randomUUID();
  const newAppId = randomUUID();
  const rejectedRef = generateApplicationNumber(2026);
  const email = `resubmit-flow-${Date.now()}@example.com`;

  try {
    await prisma.organizationApplication.create({
      data: {
        id: rejectedId,
        applicationNumber: rejectedRef,
        organizationName: "Ethio Cargo Lines",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: email,
        phone: "+251911888999",
        website: "https://ethiocargo.example.com",
        country: "Ethiopia",
        region: "Oromia",
        city: "Adama",
        streetAddress: "Industrial Park Rd",
        estimatedFleetSize: "51-100",
        departmentCount: 6,
        description: "Freight carrier",
        rejectionReason: "Trade license scan was cropped.",
        reviewNotes: "INTERNAL_ADMIN_MEMO: Watch closely on resubmission.",
        officialDocumentKey: "organization-applications/old/secret-doc.pdf",
        officialDocumentFileName: "cropped-old-license.pdf",
        officialDocumentMimeType: "application/pdf",
        officialDocumentSize: 1234,
        status: "REJECTED",
        reviewedAt: new Date("2026-12-28T10:00:00.000Z"),
      },
    });

    const startDeps = { ...(await createDefaultStartResubmissionDependencies()), secret: TEST_SECRET };
    const prefillDeps = { ...(await createDefaultResubmitPrefillDependencies()), secret: TEST_SECRET };

    const tokenRes = await prepareRejectedResubmissionCore(
      { rawApplicationNumber: rejectedRef, rawContactEmail: email },
      startDeps,
    );
    assert.equal(tokenRes.ok, true);
    if (!tokenRes.ok) throw new Error("Expected token issuance to succeed");

    // Verify tampered token yields null safely
    assert.equal(await loadRejectedApplicationPrefill(`${tokenRes.token}tamper`, prefillDeps), null);

    const prefill = await loadRejectedApplicationPrefill(tokenRes.token, prefillDeps);
    assert.ok(prefill);
    assert.equal(prefill.previousApplicationNumber, rejectedRef);
    assert.equal(prefill.rejectionReason, "Trade license scan was cropped.");
    assert.equal(prefill.organizationName, "Ethio Cargo Lines");
    assert.equal(prefill.contactEmail, email);

    const serializedPrefill = JSON.stringify(prefill);
    assert.equal(serializedPrefill.includes("INTERNAL_ADMIN_MEMO"), false);
    assert.equal(serializedPrefill.includes("cropped-old-license.pdf"), false);
    assert.equal(serializedPrefill.includes("reviewNotes"), false);
    assert.equal(serializedPrefill.includes("reviewedById"), false);

    // Submit resubmitted application -> creates NEW PENDING row with NEW applicationNumber
    const subDeps = await createDefaultSubmissionDependencies();
    const resubmitted = await submitOrganizationApplicationCore(
      {
        organizationName: prefill.organizationName,
        organizationType: prefill.organizationType ?? "PRIVATE_COMPANY",
        contactEmail: prefill.contactEmail,
        phone: prefill.phone ?? "+251911888999",
        website: prefill.website,
        country: prefill.country ?? "Ethiopia",
        region: prefill.region ?? "Oromia",
        city: prefill.city ?? "Adama",
        streetAddress: prefill.streetAddress,
        estimatedFleetSize: prefill.estimatedFleetSize ?? "51-100",
        departmentCount: prefill.departmentCount,
        description: prefill.description,
        documentFileName: "fresh-full-license.pdf",
        documentBuffer: Buffer.from("%PDF-1.4 fresh doc"),
        documentMimeType: "application/pdf",
        previousApplicationId: rejectedId,
      },
      {
        ...subDeps,
        uploadDocument: async ({ applicationId }) => ({
          storageKey: `organization-applications/${applicationId}/official-document/fresh.pdf`,
          originalFileName: "fresh-full-license.pdf",
          mimeType: "application/pdf",
          fileSize: 18,
        }),
        deleteDocument: async () => undefined,
        allocateApplicationId: () => newAppId,
      },
    );

    assert.equal(resubmitted.ok, true);
    if (resubmitted.ok) {
      assert.notEqual(resubmitted.applicationId, rejectedId);
      assert.notEqual(resubmitted.applicationNumber, rejectedRef);
    }

    // Confirm old REJECTED record is untouched
    const originalRow = await prisma.organizationApplication.findUniqueOrThrow({
      where: { id: rejectedId },
    });
    assert.equal(originalRow.status, "REJECTED");
    assert.equal(originalRow.applicationNumber, rejectedRef);
    assert.equal(originalRow.officialDocumentFileName, "cropped-old-license.pdf");

    // Confirm new PENDING record exists separately and links previousApplicationId
    const createdRow = await prisma.organizationApplication.findUniqueOrThrow({
      where: { id: newAppId },
    });
    assert.equal(createdRow.status, "PENDING");
    assert.equal(createdRow.previousApplicationId, rejectedId);
    assert.equal(createdRow.officialDocumentFileName, "fresh-full-license.pdf");

    // Confirm prefill is now blocked because rejectedId already has resubmittedAs
    assert.equal(await loadRejectedApplicationPrefill(tokenRes.token, prefillDeps), null);

    // Confirm tracking lookup surfaces resubmittedAs and second resubmission is blocked
    const trackDeps = await createDefaultTrackingDependencies();
    const trackedAfter = await trackOrganizationApplicationCore(
      { rawApplicationNumber: rejectedRef, rawContactEmail: email, clientIp: "198.51.100.77" },
      trackDeps,
    );
    assert.equal(trackedAfter.status, "found");
    assert.equal(trackedAfter.application?.status, "REJECTED");
    assert.equal(trackedAfter.application?.resubmittedAs?.applicationNumber, createdRow.applicationNumber);
    assert.equal(trackedAfter.application?.resubmittedAs?.status, "PENDING");

    const secondPrepare = await prepareRejectedResubmissionCore(
      { rawApplicationNumber: rejectedRef, rawContactEmail: email },
      startDeps,
    );
    assert.equal(secondPrepare.ok, false);

    // Direct duplicate submit attempt bypassing pre-check triggers DB @unique on previousApplicationId & cleans up file
    const deletedOrphans: string[] = [];
    const dupResubmitId = randomUUID();
    const dupAttempt = await submitOrganizationApplicationCore(
      {
        organizationName: "Dup Attempt Org",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: `dup-${email}`,
        phone: "+251911888999",
        website: null,
        country: "Ethiopia",
        region: "Oromia",
        city: "Adama",
        streetAddress: null,
        estimatedFleetSize: "51-100",
        departmentCount: 6,
        description: null,
        documentFileName: "dup.pdf",
        documentBuffer: Buffer.from("%PDF-1.4 dup doc"),
        documentMimeType: "application/pdf",
        previousApplicationId: rejectedId,
      },
      {
        ...subDeps,
        findResubmissionSource: undefined, // Force insert to test DB P2002 previousApplicationId guard
        uploadDocument: async ({ applicationId }) => ({
          storageKey: `organization-applications/${applicationId}/official-document/dup.pdf`,
          originalFileName: "dup.pdf",
          mimeType: "application/pdf",
          fileSize: 16,
        }),
        deleteDocument: async (key) => {
          deletedOrphans.push(key);
        },
        allocateApplicationId: () => dupResubmitId,
      },
    );
    assert.equal(dupAttempt.ok, false);
    if (!dupAttempt.ok) {
      assert.equal(dupAttempt.reason, "ALREADY_RESUBMITTED");
    }
    assert.equal(deletedOrphans.length, 1);

    // Chained resubmission (App 1 -> App 2 -> App 3) when App 2 is later rejected
    await prisma.organizationApplication.update({
      where: { id: newAppId },
      data: { status: "REJECTED", rejectionReason: "Second issue" },
    });
    const app3Id = randomUUID();
    try {
      const app3Res = await submitOrganizationApplicationCore(
        {
          organizationName: "Ethio Cargo Lines Updated",
          organizationType: "PRIVATE_COMPANY",
          contactEmail: email,
          phone: "+251911888999",
          website: "https://ethiocargo.example.com",
          country: "Ethiopia",
          region: "Oromia",
          city: "Adama",
          streetAddress: "Industrial Park Rd",
          estimatedFleetSize: "51-100",
          departmentCount: 6,
          description: "Freight carrier",
          documentFileName: "third-license.pdf",
          documentBuffer: Buffer.from("%PDF-1.4 third"),
          documentMimeType: "application/pdf",
          previousApplicationId: newAppId,
        },
        {
          ...subDeps,
          uploadDocument: async ({ applicationId }) => ({
            storageKey: `organization-applications/${applicationId}/official-document/third.pdf`,
            originalFileName: "third-license.pdf",
            mimeType: "application/pdf",
            fileSize: 14,
          }),
          deleteDocument: async () => undefined,
          allocateApplicationId: () => app3Id,
        },
      );
      assert.equal(app3Res.ok, true);
      const app3Row = await prisma.organizationApplication.findUniqueOrThrow({
        where: { id: app3Id },
      });
      assert.equal(app3Row.previousApplicationId, newAppId);
    } finally {
      await prisma.organizationApplication.deleteMany({ where: { id: app3Id } });
    }
  } finally {
    await prisma.organizationApplication.deleteMany({
      where: { id: { in: [rejectedId, newAppId] } },
    });
  }
});

test("Register, Track, and Admin detail pages wire resubmission links cleanly without PII in URLs", async () => {
  const root = process.cwd();
  const [pageSrc, actionsSrc, trackActionsSrc, trackPageSrc, adminDetailSrc] =
    await Promise.all([
      fs.readFile(path.join(root, "app/register/page.tsx"), "utf8"),
      fs.readFile(path.join(root, "app/register/actions.ts"), "utf8"),
      fs.readFile(path.join(root, "app/track-application/actions.ts"), "utf8"),
      fs.readFile(path.join(root, "app/track-application/page.tsx"), "utf8"),
      fs.readFile(path.join(root, "app/admin/applications/[id]/page.tsx"), "utf8"),
    ]);

  assert.ok(pageSrc.includes("RESUBMIT_COOKIE_NAME"));
  assert.ok(pageSrc.includes("loadRejectedApplicationPrefill"));
  assert.equal(pageSrc.includes("searchParams"), false);
  assert.ok(actionsSrc.includes("RESUBMIT_COOKIE_NAME"));
  assert.ok(actionsSrc.includes("getResubmitCookieOptions(0)"));
  // Cookie must only be cleared on success or ALREADY_RESUBMITTED, leaving it active on UNCHANGED_RESUBMISSION
  assert.equal(actionsSrc.includes("UNCHANGED_RESUBMISSION"), false);
  assert.ok(actionsSrc.includes("clearApplicationResubmissionCookie"));
  assert.ok(trackActionsSrc.includes("getResubmitCookieOptions"));
  assert.ok(trackActionsSrc.includes("/register?resubmit=1"));
  assert.ok(trackPageSrc.includes("This application has already been resubmitted as"));
  assert.ok(adminDetailSrc.includes("Resubmitted from"));
  assert.ok(adminDetailSrc.includes("Resubmitted as"));
});

test("Unchanged resubmission guard blocks identical text+file, allows text change OR new file, and persists document SHA-256", async () => {
  const rejectedId = randomUUID();
  const newFileAppId = randomUUID();
  const changedTextRejectedId = randomUUID();
  const changedTextAppId = randomUUID();
  const oldBytes = Buffer.from("%PDF-1.4 exact-original-license");
  const oldHash = computeOfficialDocumentSha256(oldBytes);
  const newBytes = Buffer.from("%PDF-1.4 corrected-new-license");
  const newHash = computeOfficialDocumentSha256(newBytes);
  const email = `diff-guard-${Date.now()}@example.com`;

  try {
    await prisma.organizationApplication.createMany({
      data: [
        {
          id: rejectedId,
          applicationNumber: generateApplicationNumber(2026),
          organizationName: "Nile Fleet PLC",
          organizationType: "PRIVATE_COMPANY",
          contactEmail: email,
          phone: "+251911000222",
          website: "https://nilefleet.example.com",
          country: "Ethiopia",
          region: "Addis Ababa",
          city: "Addis Ababa",
          streetAddress: "Bole Medhanialem",
          estimatedFleetSize: "11-50",
          departmentCount: 3,
          description: "Passenger & cargo fleet",
          officialDocumentKey: "organization-applications/old/nile.pdf",
          officialDocumentFileName: "nile.pdf",
          officialDocumentMimeType: "application/pdf",
          officialDocumentSize: oldBytes.byteLength,
          officialDocumentHash: oldHash,
          status: "REJECTED",
          rejectionReason: "Unclear license stamp",
        },
        {
          id: changedTextRejectedId,
          applicationNumber: generateApplicationNumber(2026),
          organizationName: "Nile Fleet Two PLC",
          organizationType: "PRIVATE_COMPANY",
          contactEmail: `two-${email}`,
          phone: "+251911000333",
          website: "https://nilefleet2.example.com",
          country: "Ethiopia",
          region: "Addis Ababa",
          city: "Addis Ababa",
          streetAddress: "Kazanchis",
          estimatedFleetSize: "11-50",
          departmentCount: 2,
          description: "Logistics",
          officialDocumentKey: "organization-applications/old/nile2.pdf",
          officialDocumentFileName: "nile2.pdf",
          officialDocumentMimeType: "application/pdf",
          officialDocumentSize: oldBytes.byteLength,
          officialDocumentHash: null, // Simulate legacy row hashed via resolveLegacyDocumentHash
          status: "REJECTED",
          rejectionReason: "Wrong street address",
        },
      ],
    });

    const subDeps = await createDefaultSubmissionDependencies();
    let uploadCount = 0;

    // 1. Same text + identical document bytes -> BLOCKED (0 uploads, 0 new rows)
    const unchangedAttempt = await submitOrganizationApplicationCore(
      {
        organizationName: "  Nile Fleet PLC ",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: email.toUpperCase(),
        phone: "+251911000222",
        website: "https://nilefleet.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Bole Medhanialem",
        estimatedFleetSize: "11-50",
        departmentCount: 3,
        description: "Passenger & cargo fleet",
        documentFileName: "nile.pdf",
        documentBuffer: oldBytes,
        documentMimeType: "application/pdf",
        previousApplicationId: rejectedId,
      },
      {
        ...subDeps,
        uploadDocument: async ({ applicationId }) => {
          uploadCount++;
          return {
            storageKey: `should-not-upload/${applicationId}.pdf`,
            originalFileName: "nile.pdf",
            mimeType: "application/pdf",
            fileSize: oldBytes.byteLength,
            fileHash: oldHash,
          };
        },
        deleteDocument: async () => undefined,
      },
    );

    assert.equal(unchangedAttempt.ok, false);
    if (!unchangedAttempt.ok) {
      assert.equal(unchangedAttempt.reason, "UNCHANGED_RESUBMISSION");
      assert.equal(unchangedAttempt.message, UNCHANGED_RESUBMISSION_ERROR);
    }
    assert.equal(uploadCount, 0, "Unchanged resubmission must NOT upload document");

    const linkedCheckAfterBlock = await prisma.organizationApplication.findFirst({
      where: { previousApplicationId: rejectedId },
    });
    assert.equal(linkedCheckAfterBlock, null);

    // 2. Legacy row without stored DB hash + identical document via resolveLegacyDocumentHash -> BLOCKED
    const legacyBlocked = await submitOrganizationApplicationCore(
      {
        organizationName: "Nile Fleet Two PLC",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: `two-${email}`,
        phone: "+251911000333",
        website: "https://nilefleet2.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Kazanchis",
        estimatedFleetSize: "11-50",
        departmentCount: 2,
        description: "Logistics",
        documentFileName: "nile2.pdf",
        documentBuffer: oldBytes,
        documentMimeType: "application/pdf",
        previousApplicationId: changedTextRejectedId,
      },
      {
        ...subDeps,
        resolveLegacyDocumentHash: async () => oldHash,
        uploadDocument: async () => {
          uploadCount++;
          throw new Error("Should not upload on legacy unchanged resubmission");
        },
        deleteDocument: async () => undefined,
      },
    );
    assert.equal(legacyBlocked.ok, false);
    assert.equal(uploadCount, 0);

    // 3. Same text + NEW document -> ALLOWED and persists new SHA-256 hash
    const sameTextNewDoc = await submitOrganizationApplicationCore(
      {
        organizationName: "Nile Fleet PLC",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: email,
        phone: "+251911000222",
        website: "https://nilefleet.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Bole Medhanialem",
        estimatedFleetSize: "11-50",
        departmentCount: 3,
        description: "Passenger & cargo fleet",
        documentFileName: "nile-corrected.pdf",
        documentBuffer: newBytes,
        documentMimeType: "application/pdf",
        previousApplicationId: rejectedId,
      },
      {
        ...subDeps,
        uploadDocument: async ({ applicationId }) => {
          uploadCount++;
          return {
            storageKey: `organization-applications/${applicationId}/nile-corrected.pdf`,
            originalFileName: "nile-corrected.pdf",
            mimeType: "application/pdf",
            fileSize: newBytes.byteLength,
            fileHash: newHash,
          };
        },
        deleteDocument: async () => undefined,
        allocateApplicationId: () => newFileAppId,
      },
    );

    assert.equal(sameTextNewDoc.ok, true);
    assert.equal(uploadCount, 1);
    const savedNewFileRow = await prisma.organizationApplication.findUniqueOrThrow({
      where: { id: newFileAppId },
    });
    assert.equal(savedNewFileRow.officialDocumentHash, newHash);
    assert.equal(savedNewFileRow.previousApplicationId, rejectedId);

    // 4. Changed text + SAME document -> ALLOWED
    const changedTextSameDoc = await submitOrganizationApplicationCore(
      {
        organizationName: "Nile Fleet Two PLC",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: `two-${email}`,
        phone: "+251911000333",
        website: "https://nilefleet2.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Kazanchis Suite 204", // Updated address
        estimatedFleetSize: "11-50",
        departmentCount: 2,
        description: "Logistics",
        documentFileName: "nile2.pdf",
        documentBuffer: oldBytes,
        documentMimeType: "application/pdf",
        previousApplicationId: changedTextRejectedId,
      },
      {
        ...subDeps,
        resolveLegacyDocumentHash: async () => oldHash,
        uploadDocument: async ({ applicationId }) => ({
          storageKey: `organization-applications/${applicationId}/nile2.pdf`,
          originalFileName: "nile2.pdf",
          mimeType: "application/pdf",
          fileSize: oldBytes.byteLength,
          fileHash: oldHash,
        }),
        deleteDocument: async () => undefined,
        allocateApplicationId: () => changedTextAppId,
      },
    );
    assert.equal(changedTextSameDoc.ok, true);
    const savedChangedTextRow = await prisma.organizationApplication.findUniqueOrThrow({
      where: { id: changedTextAppId },
    });
    assert.equal(savedChangedTextRow.officialDocumentHash, oldHash);
    assert.equal(savedChangedTextRow.previousApplicationId, changedTextRejectedId);
  } finally {
    await prisma.organizationApplication.deleteMany({
      where: {
        id: {
          in: [newFileAppId, changedTextAppId, rejectedId, changedTextRejectedId],
        },
      },
    });
  }
});

test("Resubmission enforces matching contactEmail server-side, allows casing/whitespace and organizationName edits, and allows blank application with new email", async () => {
  const rejectedId = randomUUID();
  const orgEditAppId = randomUUID();
  const blankAppId = randomUUID();
  const originalEmail = `email-lock-${Date.now()}@example.com`;
  const rejectedRef = generateApplicationNumber(2026);
  const sampleBytes = Buffer.from("%PDF-1.4 resubmission lock test");
  const sampleHash = computeOfficialDocumentSha256(sampleBytes);

  try {
    await prisma.organizationApplication.create({
      data: {
        id: rejectedId,
        applicationNumber: rejectedRef,
        organizationName: "Abay Logistics Ltd",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: originalEmail,
        phone: "+251911777888",
        website: "https://abay.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Bole Road",
        estimatedFleetSize: "11-50",
        departmentCount: 4,
        description: "Freight operator",
        rejectionReason: "Organization name had a typo.",
        officialDocumentKey: "organization-applications/email-lock/old.pdf",
        officialDocumentFileName: "old.pdf",
        officialDocumentMimeType: "application/pdf",
        officialDocumentSize: sampleBytes.byteLength,
        officialDocumentHash: sampleHash,
        status: "REJECTED",
        reviewedAt: new Date("2026-12-28T12:00:00.000Z"),
      },
    });

    const startDeps = { ...(await createDefaultStartResubmissionDependencies()), secret: TEST_SECRET };
    const prefillDeps = { ...(await createDefaultResubmitPrefillDependencies()), secret: TEST_SECRET };
    const subDeps = await createDefaultSubmissionDependencies();
    const tokenRes = await prepareRejectedResubmissionCore(
      { rawApplicationNumber: rejectedRef, rawContactEmail: originalEmail },
      startDeps,
    );
    assert.equal(tokenRes.ok, true);
    if (!tokenRes.ok) throw new Error("Expected token issuance");

    let uploadCalls = 0;

    // 1. Different contactEmail bypassing client readOnly MUST fail without uploading or creating DB row
    const mismatchResult = await submitOrganizationApplicationCore(
      {
        organizationName: "Abay Logistics PLC",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: "different-email@example.com",
        phone: "+251911777888",
        website: "https://abay.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Bole Road",
        estimatedFleetSize: "11-50",
        departmentCount: 4,
        description: "Freight operator",
        documentFileName: "new.pdf",
        documentBuffer: sampleBytes,
        documentMimeType: "application/pdf",
        previousApplicationId: rejectedId,
      },
      {
        ...subDeps,
        uploadDocument: async ({ applicationId }) => {
          uploadCalls++;
          return {
            storageKey: `should-not-exist/${applicationId}.pdf`,
            originalFileName: "new.pdf",
            mimeType: "application/pdf",
            fileSize: sampleBytes.byteLength,
            fileHash: sampleHash,
          };
        },
        deleteDocument: async () => undefined,
      },
    );

    assert.equal(mismatchResult.ok, false);
    if (!mismatchResult.ok) {
      assert.equal(mismatchResult.reason, "RESUBMISSION_EMAIL_MISMATCH");
      assert.equal(mismatchResult.message, RESUBMISSION_EMAIL_MISMATCH_ERROR);
    }
    assert.equal(uploadCalls, 0, "Mismatched resubmission email must NOT upload a file");
    assert.equal(
      await prisma.organizationApplication.findFirst({ where: { previousApplicationId: rejectedId } }),
      null,
    );
    // Token/prefill remains valid so applicant can correct or start blank
    assert.ok(await loadRejectedApplicationPrefill(tokenRes.token, prefillDeps));

    // Verify actions.ts maps RESUBMISSION_EMAIL_MISMATCH to fieldErrors.contactEmail without clearing cookie
    const actionsSource = await fs.readFile(
      path.join(process.cwd(), "app/register/actions.ts"),
      "utf8",
    );
    assert.equal(actionsSource.includes('submission.reason === "RESUBMISSION_EMAIL_MISMATCH"'), true);
    assert.equal(actionsSource.includes("errors: { contactEmail: submission.message }"), true);

    // Verify register-form locks contactEmail readOnly (not disabled) with exact guidance
    const formSource = await fs.readFile(
      path.join(process.cwd(), "app/register/register-form.tsx"),
      "utf8",
    );
    assert.equal(formSource.includes("readOnly={Boolean(prefill)}"), true);
    assert.equal(
      formSource.includes(
        'Contact email cannot be changed during resubmission. To apply with a different email, click "Start blank application".',
      ),
      true,
    );

    // 2. Same contactEmail with different casing/whitespace + updated organizationName -> ALLOWED
    const sameEmailUpdatedOrg = await submitOrganizationApplicationCore(
      {
        organizationName: "Abay Logistics PLC",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: `  ${originalEmail.toUpperCase()}  `,
        phone: "+251911777888",
        website: "https://abay.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Bole Road",
        estimatedFleetSize: "11-50",
        departmentCount: 4,
        description: "Freight operator",
        documentFileName: "old.pdf",
        documentBuffer: sampleBytes,
        documentMimeType: "application/pdf",
        previousApplicationId: rejectedId,
      },
      {
        ...subDeps,
        uploadDocument: async ({ applicationId }) => {
          uploadCalls++;
          return {
            storageKey: `organization-applications/${applicationId}/old.pdf`,
            originalFileName: "old.pdf",
            mimeType: "application/pdf",
            fileSize: sampleBytes.byteLength,
            fileHash: sampleHash,
          };
        },
        deleteDocument: async () => undefined,
        allocateApplicationId: () => orgEditAppId,
      },
    );

    assert.equal(sameEmailUpdatedOrg.ok, true);
    assert.equal(uploadCalls, 1);
    const updatedOrgRow = await prisma.organizationApplication.findUniqueOrThrow({
      where: { id: orgEditAppId },
    });
    assert.equal(updatedOrgRow.organizationName, "Abay Logistics PLC");
    assert.equal(updatedOrgRow.contactEmail, originalEmail);
    assert.equal(updatedOrgRow.previousApplicationId, rejectedId);

    // 3. After "Start blank application" (previousApplicationId cleared to null), any new email succeeds
    const blankEmail = `brand-new-${Date.now()}@example.com`;
    const blankSubmit = await submitOrganizationApplicationCore(
      {
        organizationName: "Independent Fleet PLC",
        organizationType: "PRIVATE_COMPANY",
        contactEmail: blankEmail,
        phone: "+251911777888",
        website: "https://abay.example.com",
        country: "Ethiopia",
        region: "Addis Ababa",
        city: "Addis Ababa",
        streetAddress: "Bole Road",
        estimatedFleetSize: "11-50",
        departmentCount: 4,
        description: "Freight operator",
        documentFileName: "blank.pdf",
        documentBuffer: sampleBytes,
        documentMimeType: "application/pdf",
        previousApplicationId: null,
      },
      {
        ...subDeps,
        uploadDocument: async ({ applicationId }) => {
          uploadCalls++;
          return {
            storageKey: `organization-applications/${applicationId}/blank.pdf`,
            originalFileName: "blank.pdf",
            mimeType: "application/pdf",
            fileSize: sampleBytes.byteLength,
            fileHash: sampleHash,
          };
        },
        deleteDocument: async () => undefined,
        allocateApplicationId: () => blankAppId,
      },
    );

    assert.equal(blankSubmit.ok, true);
    const blankRow = await prisma.organizationApplication.findUniqueOrThrow({
      where: { id: blankAppId },
    });
    assert.equal(blankRow.previousApplicationId, null);
    assert.equal(blankRow.contactEmail, blankEmail);
  } finally {
    await prisma.organizationApplication.deleteMany({
      where: {
        id: {
          in: [blankAppId, orgEditAppId, rejectedId],
        },
      },
    });
  }
});
