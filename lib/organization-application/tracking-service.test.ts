import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import { generateApplicationNumber } from "./reference-number";
import {
  createDefaultTrackingDependencies,
  GENERIC_APPLICATION_LOOKUP_ERROR,
  TRACKING_RATE_LIMIT_ERROR,
  trackOrganizationApplicationCore,
} from "./tracking-service";

test("trackOrganizationApplicationCore returns only safe public fields and hides reviewNotes/docs", async () => {
  const appId = "55555555-5555-4555-8555-555555555551";
  const ref = generateApplicationNumber(2026);
  const email = `track-safe-${Date.now()}@example.com`;
  const reviewedAt = new Date("2026-12-28T11:30:00.000Z");

  try {
    await prisma.organizationApplication.create({
      data: {
        id: appId,
        applicationNumber: ref,
        organizationName: "Abyssinia Transport Co",
        contactEmail: email.toLowerCase(),
        status: "REJECTED",
        rejectionReason: "Submitted trade license expired in 2024.",
        reviewNotes: "INTERNAL ONLY: Suspected tampered seal, escalate to legal.",
        officialDocumentKey: "organization-applications/secret/doc.pdf",
        officialDocumentFileName: "secret-license.pdf",
        reviewedAt,
      },
    });

    const deps = await createDefaultTrackingDependencies();

    // Case-insensitive email & lowercase/padded reference number succeeds
    const found = await trackOrganizationApplicationCore(
      {
        rawApplicationNumber: `  ${ref.toLowerCase()}  `,
        rawContactEmail: ` ${email.toUpperCase()} `,
        clientIp: "198.51.100.10",
      },
      deps,
    );

    assert.equal(found.status, "found");
    assert.ok(found.application);
    assert.deepEqual(Object.keys(found.application).sort(), [
      "applicationNumber",
      "organizationName",
      "rejectionReason",
      "resubmittedAs",
      "reviewedAt",
      "status",
      "submittedAt",
    ]);
    assert.equal(found.application.resubmittedAs, null);
    assert.equal(found.application.applicationNumber, ref);
    assert.equal(found.application.organizationName, "Abyssinia Transport Co");
    assert.equal(found.application.status, "REJECTED");
    assert.equal(
      found.application.rejectionReason,
      "Submitted trade license expired in 2024.",
    );
    assert.equal(found.application.reviewedAt, reviewedAt.toISOString());

    const serialized = JSON.stringify(found);
    assert.equal(serialized.includes("INTERNAL ONLY"), false);
    assert.equal(serialized.includes("reviewNotes"), false);
    assert.equal(serialized.includes("reviewedById"), false);
    assert.equal(serialized.includes("officialDocument"), false);
    assert.equal(serialized.includes("secret-license.pdf"), false);

    // Mismatched email & nonexistent reference return identical generic error
    const mismatchedEmail = await trackOrganizationApplicationCore(
      {
        rawApplicationNumber: ref,
        rawContactEmail: `wrong-${email}`,
        clientIp: "198.51.100.11",
      },
      deps,
    );
    const missingRef = await trackOrganizationApplicationCore(
      {
        rawApplicationNumber: "VF-ORG-2026-NWNEXST9",
        rawContactEmail: email,
        clientIp: "198.51.100.12",
      },
      deps,
    );

    assert.equal(mismatchedEmail.status, "error");
    assert.equal(missingRef.status, "error");
    assert.equal(mismatchedEmail.error, GENERIC_APPLICATION_LOOKUP_ERROR);
    assert.equal(missingRef.error, GENERIC_APPLICATION_LOOKUP_ERROR);
    assert.equal(mismatchedEmail.application, undefined);
    assert.equal(missingRef.application, undefined);
  } finally {
    await prisma.organizationApplication.deleteMany({ where: { id: appId } });
  }
});

test("trackOrganizationApplicationCore suppresses rejectionReason when status is not REJECTED", async () => {
  const result = await trackOrganizationApplicationCore(
    {
      rawApplicationNumber: "VF-ORG-2026-ABCD2345",
      rawContactEmail: "pending@example.com",
      clientIp: "198.51.100.13",
    },
    {
      findByReferenceAndEmail: async () => ({
        applicationNumber: "VF-ORG-2026-ABCD2345",
        organizationName: "Pending Org",
        status: "UNDER_REVIEW",
        submittedAt: new Date("2026-12-28T09:00:00.000Z"),
        reviewedAt: new Date("2026-12-28T10:00:00.000Z"),
        rejectionReason: "Should never leak while under review",
      }),
    },
  );

  assert.equal(result.status, "found");
  assert.equal(result.application?.rejectionReason, null);
});

test("trackOrganizationApplicationCore enforces sliding-window rate limits per IP and reference number", async () => {
  const uniqueIp = `203.0.113.${Math.floor(10 + Math.random() * 200)}`;
  const ref = "VF-ORG-2026-RATEMT23";
  const baseNow = Date.now();
  let queryCalls = 0;

  const deps = {
    findByReferenceAndEmail: async () => {
      queryCalls++;
      return null;
    },
    nowMs: () => baseNow,
  };

  for (let i = 0; i < 5; i++) {
    const attempt = await trackOrganizationApplicationCore(
      {
        rawApplicationNumber: ref,
        rawContactEmail: "probe@example.com",
        clientIp: uniqueIp,
      },
      deps,
    );
    assert.equal(attempt.status, "error");
    assert.equal(attempt.error, GENERIC_APPLICATION_LOOKUP_ERROR);
  }
  assert.equal(queryCalls, 5);

  const blocked = await trackOrganizationApplicationCore(
    {
      rawApplicationNumber: ref,
      rawContactEmail: "probe@example.com",
      clientIp: uniqueIp,
    },
    deps,
  );
  assert.equal(blocked.status, "error");
  assert.equal(blocked.error, TRACKING_RATE_LIMIT_ERROR);
  assert.equal(queryCalls, 5, "Blocked attempt must not hit the database");
});

test("Track Application UI does not show updatedAt as decision date or accept URL search params for lookup", async () => {
  const pageSrc = await fs.readFile(
    path.join(process.cwd(), "app/track-application/page.tsx"),
    "utf8",
  );
  assert.equal(pageSrc.includes("updatedAt"), false);
  assert.equal(pageSrc.includes("useSearchParams"), false);
  assert.equal(pageSrc.includes("reviewNotes"), false);
});
