import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { ForbiddenError, UnauthorizedError } from "@/lib/rbac/types";
import { handleAdminApplicationDocumentDownload } from "@/app/api/admin/applications/[id]/document/route";
import { prisma } from "@/lib/prisma";
import { generateApplicationNumber } from "./reference-number";
import {
  detectFileSignature,
  DocumentStorageError,
  DocumentValidationError,
  sanitizeDocumentFileName,
  uploadOfficialDocument,
  validateOfficialDocumentBuffer,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
} from "./document-service";

test("detectFileSignature correctly identifies PDF, JPEG, and PNG magic bytes", () => {
  const pdfBuffer = Buffer.from("%PDF-1.4 sample content");
  const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const pngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
  ]);
  const textBuffer = Buffer.from("Hello plain text");

  assert.deepEqual(detectFileSignature(pdfBuffer), {
    mimeType: "application/pdf",
    extension: "pdf",
  });
  assert.deepEqual(detectFileSignature(jpegBuffer), {
    mimeType: "image/jpeg",
    extension: "jpg",
  });
  assert.deepEqual(detectFileSignature(pngBuffer), {
    mimeType: "image/png",
    extension: "png",
  });
  assert.equal(detectFileSignature(textBuffer), null);
});

test("validateOfficialDocumentBuffer accepts valid PDF, JPEG, and PNG files", () => {
  const pdfBuffer = Buffer.from("%PDF-1.5 official registration document");
  const pdfResult = validateOfficialDocumentBuffer(
    "certificate.pdf",
    pdfBuffer,
    "application/pdf",
  );
  assert.equal(pdfResult.valid, true);
  assert.equal(pdfResult.detectedMimeType, "application/pdf");
  assert.equal(pdfResult.extension, "pdf");

  const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xee, 0x00]);
  const jpegResult = validateOfficialDocumentBuffer(
    "business_license.jpg",
    jpegBuffer,
    "image/jpeg",
  );
  assert.equal(jpegResult.valid, true);
  assert.equal(jpegResult.detectedMimeType, "image/jpeg");

  const jpegExtResult = validateOfficialDocumentBuffer(
    "business_license.jpeg",
    jpegBuffer,
    "image/jpeg",
  );
  assert.equal(jpegExtResult.valid, true);

  const pngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  const pngResult = validateOfficialDocumentBuffer(
    "registration.png",
    pngBuffer,
    "image/png",
  );
  assert.equal(pngResult.valid, true);
  assert.equal(pngResult.detectedMimeType, "image/png");
});

test("validateOfficialDocumentBuffer rejects empty files", () => {
  const emptyBuffer = Buffer.alloc(0);
  const result = validateOfficialDocumentBuffer("doc.pdf", emptyBuffer);
  assert.equal(result.valid, false);
  assert.match(result.error || "", /empty/i);
});

test("validateOfficialDocumentBuffer rejects files exceeding 10 MB", () => {
  // Simulate oversized buffer without allocating 11MB of memory by testing size check
  const oversizedBuffer = Buffer.alloc(MAX_DOCUMENT_FILE_SIZE_BYTES + 1);
  // Give it valid PDF signature
  oversizedBuffer[0] = 0x25;
  oversizedBuffer[1] = 0x50;
  oversizedBuffer[2] = 0x44;
  oversizedBuffer[3] = 0x46;
  oversizedBuffer[4] = 0x2d;

  const result = validateOfficialDocumentBuffer("large.pdf", oversizedBuffer);
  assert.equal(result.valid, false);
  assert.match(result.error || "", /10 MB/i);
});

test("validateOfficialDocumentBuffer rejects unsupported extensions", () => {
  const buffer = Buffer.from("%PDF-1.4");
  const result = validateOfficialDocumentBuffer("document.exe", buffer);
  assert.equal(result.valid, false);
  assert.match(result.error || "", /extension/i);
});

test("validateOfficialDocumentBuffer rejects disguised files (extension mismatch)", () => {
  // Plain text disguised as PDF
  const textBuffer = Buffer.from("This is not a real PDF file");
  const result = validateOfficialDocumentBuffer("fake.pdf", textBuffer);
  assert.equal(result.valid, false);
  assert.match(result.error || "", /not match any accepted format/i);

  // JPEG file with .pdf extension
  const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const mismatchResult = validateOfficialDocumentBuffer("image.pdf", jpegBuffer);
  assert.equal(mismatchResult.valid, false);
  assert.match(mismatchResult.error || "", /does not match/i);
});

test("validateOfficialDocumentBuffer rejects conflicting client MIME types", () => {
  const pdfBuffer = Buffer.from("%PDF-1.4 valid content");
  const result = validateOfficialDocumentBuffer(
    "valid.pdf",
    pdfBuffer,
    "image/png",
  );
  assert.equal(result.valid, false);
  assert.match(result.error || "", /MIME type does not match/i);
});

test("sanitizeDocumentFileName strips path traversal, backslashes, and control chars safely", () => {
  assert.equal(sanitizeDocumentFileName("../../secret/license.pdf"), "license.pdf");
  assert.equal(sanitizeDocumentFileName("C:\\fakepath\\cert\u0000.png"), "cert.png");
  assert.equal(sanitizeDocumentFileName(".."), "official-document");
  assert.equal(sanitizeDocumentFileName("   "), "official-document");

  const longName = `${"a".repeat(300)}.pdf`;
  const sanitizedLong = sanitizeDocumentFileName(longName);
  assert.equal(sanitizedLong.length, 255);
  assert.equal(sanitizedLong.endsWith(".pdf"), true);
});

test("uploadOfficialDocument distinguishes DocumentValidationError vs DocumentStorageError", async () => {
  await assert.rejects(
    () =>
      uploadOfficialDocument({
        applicationId: randomUUID(),
        fileName: "bad.exe",
        fileBuffer: Buffer.from("not-valid"),
        clientMimeType: "application/octet-stream",
      }),
    (err: unknown) => err instanceof DocumentValidationError,
  );

  // Valid PDF buffer when storage credentials are missing -> DocumentStorageError, never blamed on file
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
  const pdfDoc = await PDFDocument.create();
  pdfDoc.addPage([400, 400]);
  const validPdfBytes = Buffer.from(await pdfDoc.save());

  try {
    await assert.rejects(
      () =>
        uploadOfficialDocument({
          applicationId: randomUUID(),
          fileName: "valid.pdf",
          fileBuffer: validPdfBytes,
          clientMimeType: "application/pdf",
        }),
      (err: unknown) => err instanceof DocumentStorageError,
    );
  } finally {
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SECRET_KEY = prevKey;
  }
});

test("Admin document download route enforces System Admin auth and security headers", async () => {
  const validId = randomUUID();

  const unauthRes = await handleAdminApplicationDocumentDownload(validId, {
    requireAdmin: async () => {
      throw new UnauthorizedError();
    },
    findApplicationDoc: async () => null,
    downloadDoc: async () => null,
  });
  assert.equal(unauthRes.status, 401);

  const forbiddenRes = await handleAdminApplicationDocumentDownload(validId, {
    requireAdmin: async () => {
      throw new ForbiddenError();
    },
    findApplicationDoc: async () => null,
    downloadDoc: async () => null,
  });
  assert.equal(forbiddenRes.status, 403);

  const okRes = await handleAdminApplicationDocumentDownload(validId, {
    requireAdmin: async () => ({ userId: "sys-1" }),
    findApplicationDoc: async () => ({
      officialDocumentKey: "organization-applications/x/doc.pdf",
      officialDocumentFileName: "../../evil\u0007name.pdf",
      officialDocumentMimeType: "application/pdf",
    }),
    downloadDoc: async () => ({
      buffer: Buffer.from("%PDF-1.4 ok"),
      contentType: "application/pdf",
    }),
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(
    okRes.headers.get("Content-Disposition"),
    'attachment; filename="evilname.pdf"',
  );
  assert.equal(okRes.headers.get("Cache-Control"), "private, no-store");
});

test("DB partial unique index enforces single active (PENDING/UNDER_REVIEW) email while allowing REJECTED history", async () => {
  const email = `partial-idx-${Date.now()}@example.com`;
  const idRejected = randomUUID();
  const idPending1 = randomUUID();
  const idPending2 = randomUUID();
  const idReview = randomUUID();

  try {
    await prisma.organizationApplication.create({
      data: {
        id: idRejected,
        applicationNumber: generateApplicationNumber(2026),
        organizationName: "Old Rejected Org",
        contactEmail: email,
        status: "REJECTED",
      },
    });

    // Allowed after REJECTED
    await prisma.organizationApplication.create({
      data: {
        id: idPending1,
        applicationNumber: generateApplicationNumber(2026),
        organizationName: "Active Pending Org",
        contactEmail: email,
        status: "PENDING",
      },
    });

    // Second PENDING with whitespace/uppercase variant MUST fail at DB level
    await assert.rejects(
      () =>
        prisma.organizationApplication.create({
          data: {
            id: idPending2,
            applicationNumber: generateApplicationNumber(2026),
            organizationName: "Race Duplicate Org",
            contactEmail: `  ${email.toUpperCase()} `,
            status: "PENDING",
          },
        }),
      (err: unknown) => (err as { code?: string })?.code === "P2002",
    );

    // UNDER_REVIEW with same active email MUST also fail at DB level
    await assert.rejects(
      () =>
        prisma.organizationApplication.create({
          data: {
            id: idReview,
            applicationNumber: generateApplicationNumber(2026),
            organizationName: "Race Review Org",
            contactEmail: email,
            status: "UNDER_REVIEW",
          },
        }),
      (err: unknown) => (err as { code?: string })?.code === "P2002",
    );
  } finally {
    await prisma.organizationApplication.deleteMany({
      where: { id: { in: [idRejected, idPending1, idPending2, idReview] } },
    });
  }
});
