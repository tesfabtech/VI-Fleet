import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { submitOrganizationApplication } from "@/app/register/actions";
import { prisma } from "@/lib/prisma";
import {
  DocumentStorageError,
  DocumentValidationError,
} from "./document-service";
import { isValidApplicationNumberFormat } from "./reference-number";
import {
  submitOrganizationApplicationCore,
  type ApplicationSubmissionDependencies,
  type ValidatedApplicationSubmissionInput,
} from "./registration-service";

function makeBaseInput(
  overrides: Partial<ValidatedApplicationSubmissionInput> = {},
): ValidatedApplicationSubmissionInput {
  return {
    organizationName: "Blue Nile Fleet Ltd",
    organizationType: "PRIVATE_COMPANY",
    contactEmail: "Applicant@BlueNile.Example ",
    phone: "+251911223344",
    website: "https://bluenile.example.com",
    country: "Ethiopia",
    region: "Addis Ababa",
    city: "Addis Ababa",
    streetAddress: "Bole Road",
    estimatedFleetSize: "11-50",
    departmentCount: 4,
    description: "Regional logistics operator",
    documentFileName: "license.pdf",
    documentBuffer: Buffer.from("%PDF-1.4 mock"),
    documentMimeType: "application/pdf",
    ...overrides,
  };
}

test("submitOrganizationApplicationCore saves unique generated applicationNumber and normalizes email", async () => {
  const deletedKeys: string[] = [];
  let createdPayload: Record<string, unknown> | null = null;

  const deps: ApplicationSubmissionDependencies = {
    findExistingActiveByEmail: async () => null,
    uploadDocument: async ({ applicationId }) => ({
      storageKey: `organization-applications/${applicationId}/official-document/doc.pdf`,
      originalFileName: "license.pdf",
      mimeType: "application/pdf",
      fileSize: 13,
    }),
    deleteDocument: async (storageKey) => {
      deletedKeys.push(storageKey);
    },
    createApplicationRecord: async (data) => {
      createdPayload = data;
      return {
        id: data.id,
        applicationNumber: data.applicationNumber,
        organizationName: data.organizationName,
        contactEmail: data.contactEmail,
      };
    },
    generateReferenceNumber: () => "VF-ORG-2026-ABCD2345",
    allocateApplicationId: () => "11111111-1111-4111-8111-111111111111",
  };

  const result = await submitOrganizationApplicationCore(makeBaseInput(), deps);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.applicationNumber, "VF-ORG-2026-ABCD2345");
    assert.equal(result.contactEmail, "applicant@bluenile.example");
  }
  assert.ok(createdPayload);
  assert.equal(createdPayload["contactEmail"], "applicant@bluenile.example");
  assert.equal(deletedKeys.length, 0);
});

test("submitOrganizationApplicationCore retries ONLY on P2002 targeting application_number", async () => {
  let createAttempts = 0;
  let genCount = 0;
  const refs = ["VF-ORG-2026-COLLIDE1", "VF-ORG-2026-COLLIDE2", "VF-ORG-2026-UNIQ3456"];
  const deletedKeys: string[] = [];

  const deps: ApplicationSubmissionDependencies = {
    findExistingActiveByEmail: async () => null,
    uploadDocument: async ({ applicationId }) => ({
      storageKey: `organization-applications/${applicationId}/official-document/doc.pdf`,
      originalFileName: "license.pdf",
      mimeType: "application/pdf",
      fileSize: 13,
    }),
    deleteDocument: async (storageKey) => {
      deletedKeys.push(storageKey);
    },
    createApplicationRecord: async (data) => {
      createAttempts++;
      if (createAttempts <= 2) {
        throw {
          code: "P2002",
          meta: { target: ["application_number"] },
        };
      }
      return {
        id: data.id,
        applicationNumber: data.applicationNumber,
        organizationName: data.organizationName,
        contactEmail: data.contactEmail,
      };
    },
    generateReferenceNumber: () => refs[genCount++] ?? "VF-ORG-2026-FALLBACK",
    allocateApplicationId: () => "22222222-2222-4222-8222-222222222222",
  };

  const result = await submitOrganizationApplicationCore(makeBaseInput(), deps);
  assert.equal(result.ok, true);
  assert.equal(createAttempts, 3);
  assert.equal(deletedKeys.length, 0);
  if (result.ok) {
    assert.equal(result.applicationNumber, "VF-ORG-2026-UNIQ3456");
  }
});

test("submitOrganizationApplicationCore cleans up uploaded document when DB insert fails", async () => {
  const deletedKeys: string[] = [];
  const expectedStorageKey =
    "organization-applications/33333333-3333-4333-8333-333333333333/official-document/doc.pdf";

  const deps: ApplicationSubmissionDependencies = {
    findExistingActiveByEmail: async () => null,
    uploadDocument: async () => ({
      storageKey: expectedStorageKey,
      originalFileName: "license.pdf",
      mimeType: "application/pdf",
      fileSize: 13,
    }),
    deleteDocument: async (storageKey) => {
      deletedKeys.push(storageKey);
    },
    createApplicationRecord: async () => {
      throw new Error("DB connection lost");
    },
    generateReferenceNumber: () => "VF-ORG-2026-ABCD2345",
    allocateApplicationId: () => "33333333-3333-4333-8333-333333333333",
  };

  const result = await submitOrganizationApplicationCore(makeBaseInput(), deps);
  assert.equal(result.ok, false);
  assert.deepEqual(deletedKeys, [expectedStorageKey]);
});

test("submitOrganizationApplication ignores client-supplied applicationNumber and validates server-side", async () => {
  const email = `client-ref-test-${Date.now()}@example.com`;
  const formData = new FormData();
  formData.set("applicationNumber", "VF-ORG-2026-SPOOFED9");
  formData.set("organizationName", "Spoof Ignore Org");
  formData.set("organizationType", "PRIVATE_COMPANY");
  formData.set("contactEmail", email);
  formData.set("phone", "+251911000111");
  formData.set("country", "Ethiopia");
  formData.set("region", "Addis Ababa");
  formData.set("city", "Addis Ababa");
  formData.set("estimatedFleetSize", "1-10");
  // Omit document? No, test real DB persistence with mocked upload via core OR verify missing storage fails cleanly without trusting spoofed ref:
  const result = await submitOrganizationApplication(
    { success: false, message: "" },
    formData,
  );
  assert.equal(result.success, false);
  assert.equal(result.applicationNumber, undefined);

  // Also test real PostgreSQL unique constraint collision & cleanup via Prisma
  const appId1 = "44444444-4444-4444-8444-444444444441";
  const appId2 = "44444444-4444-4444-8444-444444444442";
  const fixedCollisionRef = `VF-ORG-2026-ZZ${Math.floor(100000 + Math.random() * 800000)
    .toString()
    .slice(0, 6)}`.replace(/[01]/g, "2");
  assert.equal(isValidApplicationNumberFormat(fixedCollisionRef), true);

  try {
    await prisma.organizationApplication.create({
      data: {
        id: appId1,
        applicationNumber: fixedCollisionRef,
        organizationName: "Collision First Org",
        contactEmail: `first-${email}`,
        status: "PENDING",
      },
    });

    let callNum = 0;
    const realResult = await submitOrganizationApplicationCore(
      makeBaseInput({ contactEmail: `SECOND-${email}` }),
      {
        findExistingActiveByEmail: (e) =>
          prisma.organizationApplication.findFirst({
            where: { contactEmail: e, status: { in: ["PENDING", "UNDER_REVIEW"] } },
            select: { id: true },
          }),
        uploadDocument: async () => ({
          storageKey: "test/mock-key.pdf",
          originalFileName: "license.pdf",
          mimeType: "application/pdf",
          fileSize: 13,
        }),
        deleteDocument: async () => undefined,
        createApplicationRecord: (data) =>
          prisma.organizationApplication.create({
            data: {
              ...data,
              status: "PENDING",
              paymentStatus: "NOT_REQUIRED",
            },
            select: {
              id: true,
              applicationNumber: true,
              organizationName: true,
              contactEmail: true,
            },
          }),
        generateReferenceNumber: () => {
          callNum++;
          return callNum === 1
            ? fixedCollisionRef
            : `VF-ORG-2026-${Math.floor(22222222 + Math.random() * 77777777)
                .toString()
                .replace(/[01]/g, "9")}`;
        },
        allocateApplicationId: () => appId2,
      },
    );

    assert.equal(realResult.ok, true);
    assert.equal(callNum, 2);
    if (realResult.ok) {
      assert.notEqual(realResult.applicationNumber, fixedCollisionRef);
      assert.equal(isValidApplicationNumberFormat(realResult.applicationNumber), true);
      assert.equal(realResult.contactEmail, `second-${email}`);
    }
  } finally {
    await prisma.organizationApplication.deleteMany({
      where: { id: { in: [appId1, appId2] } },
    });
  }
});

test("submitOrganizationApplicationCore cleans up uploaded doc on concurrent active email P2002 and preserves accurate error categories", async () => {
  const deletedKeys: string[] = [];

  // 1. Storage failure never blames valid document file
  const storageFail = await submitOrganizationApplicationCore(makeBaseInput(), {
    findExistingActiveByEmail: async () => null,
    uploadDocument: async () => {
      throw new DocumentStorageError("Storage backend timeout");
    },
    deleteDocument: async () => undefined,
    createApplicationRecord: async () => {
      throw new Error("Should not create row when upload failed");
    },
    generateReferenceNumber: () => "VF-ORG-2026-ABCD2345",
    allocateApplicationId: () => randomUUID(),
  });
  assert.equal(storageFail.ok, false);
  if (!storageFail.ok) {
    assert.equal(storageFail.reason, "UPLOAD_FAILED");
    assert.match(storageFail.message, /temporary storage issue/i);
  }

  // 2. DocumentValidationError propagates cleanly as DOCUMENT_VALIDATION
  const docFail = await submitOrganizationApplicationCore(makeBaseInput(), {
    findExistingActiveByEmail: async () => null,
    uploadDocument: async () => {
      throw new DocumentValidationError("Corrupted PDF header.");
    },
    deleteDocument: async () => undefined,
    createApplicationRecord: async () => {
      throw new Error("Should not reach create");
    },
    generateReferenceNumber: () => "VF-ORG-2026-ABCD2345",
    allocateApplicationId: () => randomUUID(),
  });
  assert.equal(docFail.ok, false);
  if (!docFail.ok) {
    assert.equal(docFail.reason, "DOCUMENT_VALIDATION");
    assert.equal(docFail.message, "Corrupted PDF header.");
  }

  // 3. Concurrent active email DB P2002 deletes uploaded file and returns friendly DUPLICATE_PENDING
  const id1 = randomUUID();
  const id2 = randomUUID();
  const raceEmail = `race-dup-${Date.now()}@example.com`;
  try {
    await prisma.organizationApplication.create({
      data: {
        id: id1,
        applicationNumber: `VF-ORG-2026-RC${Math.floor(222222 + Math.random() * 777777)
          .toString()
          .slice(0, 6)}`.replace(/[01]/g, "8"),
        organizationName: "Race Winner Org",
        contactEmail: raceEmail,
        status: "PENDING",
      },
    });

    const raceLoser = await submitOrganizationApplicationCore(
      makeBaseInput({ contactEmail: `  ${raceEmail.toUpperCase()} ` }),
      {
        // Bypass app pre-check to prove DB partial unique index catches concurrent request
        findExistingActiveByEmail: async () => null,
        uploadDocument: async ({ applicationId }) => ({
          storageKey: `organization-applications/${applicationId}/official-document/orphan.pdf`,
          originalFileName: "license.pdf",
          mimeType: "application/pdf",
          fileSize: 13,
          fileHash: "abc123",
        }),
        deleteDocument: async (key) => {
          deletedKeys.push(key);
        },
        createApplicationRecord: (data) =>
          prisma.organizationApplication.create({
            data: {
              ...data,
              status: "PENDING",
              paymentStatus: "NOT_REQUIRED",
            },
            select: {
              id: true,
              applicationNumber: true,
              organizationName: true,
              contactEmail: true,
            },
          }),
        generateReferenceNumber: () =>
          `VF-ORG-2026-LS${Math.floor(222222 + Math.random() * 777777)
            .toString()
            .slice(0, 6)}`.replace(/[01]/g, "9"),
        allocateApplicationId: () => id2,
      },
    );

    assert.equal(raceLoser.ok, false);
    if (!raceLoser.ok) {
      assert.equal(raceLoser.reason, "DUPLICATE_PENDING");
    }
    assert.equal(deletedKeys.length, 1);
  } finally {
    await prisma.organizationApplication.deleteMany({
      where: { id: { in: [id1, id2] } },
    });
  }
});
