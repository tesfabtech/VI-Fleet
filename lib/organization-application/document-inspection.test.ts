import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, PDFName } from "pdf-lib";
import {
  inspectImageStructure,
  inspectPdfStructure,
} from "./document-inspector";
import {
  DocumentStorageError,
  DocumentValidationError,
  inspectAndScanOfficialDocument,
  noopDocumentScanner,
  scanDocument,
  uploadOfficialDocument,
} from "./document-service";

async function buildPdfBuffer(pageCount: number): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    pdfDoc.addPage([600, 800]);
  }
  return Buffer.from(await pdfDoc.save());
}

function buildMinimalPng(width: number, height: number): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrLength = Buffer.alloc(4);
  ihdrLength.writeUInt32BE(13, 0);
  const ihdrType = Buffer.from("IHDR", "ascii");
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace
  const ihdrCrc = Buffer.alloc(4);
  const iend = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  return Buffer.concat([signature, ihdrLength, ihdrType, ihdrData, ihdrCrc, iend]);
}

function buildMinimalJpeg(width: number, height: number): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = Buffer.from([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00,
    0x01, 0x00, 0x01, 0x00, 0x00,
  ]);
  const sof0 = Buffer.alloc(13);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(11, 2); // segment length
  sof0[4] = 8; // precision
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  sof0[9] = 1; // components
  sof0[10] = 1;
  sof0[11] = 0x11;
  sof0[12] = 0x00;
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, app0, sof0, eoi]);
}

function buildZeroPageSamplePdf(): Buffer {
  const body = [
    "%PDF-1.4",
    "1 0 obj",
    "<< /Type /Catalog /Pages 2 0 R >>",
    "endobj",
    "2 0 obj",
    "<< /Type /Pages /Kids [] /Count 0 >>",
    "endobj",
    "trailer",
    "<< /Size 3 /Root 1 0 R >>",
    "startxref",
    "0",
    "%%EOF",
  ].join("\n");
  return Buffer.from(body, "latin1");
}

function buildEncryptedSamplePdf(): Buffer {
  // Valid minimal PDF object graph with a /Encrypt trailer reference so pdf-lib detects encryption.
  const body = [
    "%PDF-1.4",
    "1 0 obj",
    "<< /Type /Catalog /Pages 2 0 R >>",
    "endobj",
    "2 0 obj",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "endobj",
    "3 0 obj",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>",
    "endobj",
    "4 0 obj",
    "<< /Filter /Standard /V 2 /R 3 /Length 128 /P -1340 /O (AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA) /U (BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB) >>",
    "endobj",
    "trailer",
    "<< /Size 5 /Root 1 0 R /Encrypt 4 0 R >>",
    "startxref",
    "0",
    "%%EOF",
  ].join("\n");
  return Buffer.from(body, "latin1");
}

test("valid single-page and multi-page PDFs pass structural inspection", async () => {
  const onePage = await buildPdfBuffer(1);
  const fivePages = await buildPdfBuffer(5);

  await assert.doesNotReject(() =>
    inspectAndScanOfficialDocument({
      fileName: "registration-single.pdf",
      fileBuffer: onePage,
      clientMimeType: "application/pdf",
    }),
  );

  await assert.doesNotReject(() =>
    inspectAndScanOfficialDocument({
      fileName: "registration-multi.pdf",
      fileBuffer: fivePages,
      clientMimeType: "application/pdf",
    }),
  );
});

test("spoofed and truncated PDFs fail with VALIDATION_ERROR without stack traces", async () => {
  const spoofedPdf = Buffer.from("%PDF-1.4\nnot a pdf");
  await assert.rejects(
    () =>
      inspectAndScanOfficialDocument({
        fileName: "spoofed.pdf",
        fileBuffer: spoofedPdf,
        clientMimeType: "application/pdf",
      }),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      assert.doesNotMatch(err.message, /at\s+\w+\s*\(/);
      return true;
    },
  );

  const validPdf = await buildPdfBuffer(1);
  const truncatedPdf = validPdf.subarray(0, Math.floor(validPdf.length / 3));
  await assert.rejects(
    () => inspectPdfStructure(truncatedPdf),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      return true;
    },
  );
});

test("empty (0-page) and excessive (>50-page) PDFs are rejected with VALIDATION_ERROR", async () => {
  const zeroPagePdf = buildZeroPageSamplePdf();
  await assert.rejects(
    () => inspectPdfStructure(zeroPagePdf),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.match(err.message, /no pages/i);
      return true;
    },
  );

  const oversizedPagePdf = await buildPdfBuffer(51);
  await assert.rejects(
    () => inspectPdfStructure(oversizedPagePdf),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.match(err.message, /50 pages/i);
      return true;
    },
  );
});

test("encrypted / password-protected PDF is rejected with clear password message", async () => {
  const encryptedPdf = buildEncryptedSamplePdf();
  await assert.rejects(
    () =>
      inspectAndScanOfficialDocument({
        fileName: "locked.pdf",
        fileBuffer: encryptedPdf,
        clientMimeType: "application/pdf",
      }),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      assert.equal(
        err.message,
        "The uploaded PDF is password-protected. Please upload an unlocked copy.",
      );
      return true;
    },
  );
});

test("PDFs containing /JavaScript or /Launch active-content actions are rejected", async () => {
  const jsPdfDoc = await PDFDocument.create();
  jsPdfDoc.addPage([400, 400]);
  const jsAction = jsPdfDoc.context.obj({
    Type: PDFName.of("Action"),
    S: PDFName.of("JavaScript"),
  });
  jsPdfDoc.catalog.set(PDFName.of("OpenAction"), jsAction);
  const jsPdfBuffer = Buffer.from(await jsPdfDoc.save());

  await assert.rejects(
    () => inspectPdfStructure(jsPdfBuffer),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.match(err.message, /active content|scripts/i);
      return true;
    },
  );

  const launchPdfDoc = await PDFDocument.create();
  launchPdfDoc.addPage([400, 400]);
  const launchAction = launchPdfDoc.context.obj({
    Type: PDFName.of("Action"),
    S: PDFName.of("Launch"),
  });
  launchPdfDoc.catalog.set(PDFName.of("OpenAction"), launchAction);
  const launchPdfBuffer = Buffer.from(await launchPdfDoc.save());

  await assert.rejects(
    () => inspectPdfStructure(launchPdfBuffer),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.match(err.message, /active content|scripts/i);
      return true;
    },
  );
});

test("valid PNG and JPEG images pass structural inspection", async () => {
  const pngBuffer = buildMinimalPng(800, 600);
  const jpegBuffer = buildMinimalJpeg(1024, 768);

  const pngRes = await inspectAndScanOfficialDocument({
    fileName: "certificate.png",
    fileBuffer: pngBuffer,
    clientMimeType: "image/png",
  });
  assert.equal(pngRes.detectedMimeType, "image/png");

  const jpegRes = await inspectAndScanOfficialDocument({
    fileName: "certificate.jpg",
    fileBuffer: jpegBuffer,
    clientMimeType: "image/jpeg",
  });
  assert.equal(jpegRes.detectedMimeType, "image/jpeg");
});

test("spoofed, truncated, zero-dimension, and oversized-dimension PNG/JPEG images are rejected", async () => {
  const spoofedPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...Buffer.from("not actually a valid PNG body"),
  ]);
  await assert.rejects(
    () =>
      inspectAndScanOfficialDocument({
        fileName: "spoofed.png",
        fileBuffer: spoofedPng,
        clientMimeType: "image/png",
      }),
    (err: unknown) => err instanceof DocumentValidationError,
  );

  const spoofedJpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0,
    ...Buffer.from("garbage jpg payload without SOF header"),
  ]);
  await assert.rejects(
    () =>
      inspectAndScanOfficialDocument({
        fileName: "spoofed.jpg",
        fileBuffer: spoofedJpeg,
        clientMimeType: "image/jpeg",
      }),
    (err: unknown) => err instanceof DocumentValidationError,
  );

  const zeroPng = buildMinimalPng(0, 100);
  assert.throws(
    () => inspectImageStructure(zeroPng, "image/png"),
    (err: unknown) => err instanceof DocumentValidationError,
  );

  const bombPng = buildMinimalPng(10_001, 200);
  assert.throws(
    () => inspectImageStructure(bombPng, "image/png"),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.match(err.message, /10000x10000/i);
      return true;
    },
  );

  const bombJpeg = buildMinimalJpeg(500, 10_001);
  assert.throws(
    () => inspectImageStructure(bombJpeg, "image/jpeg"),
    (err: unknown) => err instanceof DocumentValidationError,
  );
});

test("mismatched image format (PNG content claimed as image/jpeg) is rejected", async () => {
  const realPng = buildMinimalPng(320, 240);

  assert.throws(
    () => inspectImageStructure(realPng, "image/jpeg"),
    (err: unknown) => err instanceof DocumentValidationError,
  );

  await assert.rejects(
    () =>
      inspectAndScanOfficialDocument({
        fileName: "disguised.jpg",
        fileBuffer: realPng,
        clientMimeType: "image/jpeg",
      }),
    (err: unknown) => err instanceof DocumentValidationError,
  );
});

test("scanDocument hook never fakes CLEAN when unconfigured and maps INFECTED/ERROR accurately", async () => {
  const validPng = buildMinimalPng(320, 240);
  const meta = {
    mimeType: "image/png",
    fileName: "license.png",
    sha256: "abc123",
  };

  const defaultResult = await scanDocument(validPng, meta);
  assert.equal(defaultResult.status, "NOT_CONFIGURED");
  assert.notEqual(defaultResult.status, "CLEAN");
  assert.equal(defaultResult.engine, "none");

  const directNoop = await noopDocumentScanner(validPng, meta);
  assert.equal(directNoop.status, "NOT_CONFIGURED");

  // Unconfigured scanner allows validation/inspection to succeed
  const prepared = await inspectAndScanOfficialDocument({
    fileName: "license.png",
    fileBuffer: validPng,
    clientMimeType: "image/png",
  });
  assert.equal(prepared.scanResult.status, "NOT_CONFIGURED");

  // INFECTED throws VALIDATION_ERROR before touching Supabase storage
  await assert.rejects(
    () =>
      uploadOfficialDocument({
        applicationId: "00000000-0000-4000-8000-000000000001",
        fileName: "infected.png",
        fileBuffer: validPng,
        clientMimeType: "image/png",
        scanner: async () => ({
          status: "INFECTED",
          engine: "mock-av",
          details: "Eicar-Test-Signature",
        }),
      }),
    (err: unknown) => {
      assert.ok(err instanceof DocumentValidationError);
      assert.equal(err.code, "VALIDATION_ERROR");
      assert.match(err.message, /failed our security scan/i);
      return true;
    },
  );

  // ERROR throws STORAGE_ERROR before writing to Supabase storage
  await assert.rejects(
    () =>
      uploadOfficialDocument({
        applicationId: "00000000-0000-4000-8000-000000000002",
        fileName: "scan-error.png",
        fileBuffer: validPng,
        clientMimeType: "image/png",
        scanner: async () => ({
          status: "ERROR",
          engine: "mock-av",
          details: "Connection refused",
        }),
      }),
    (err: unknown) => {
      assert.ok(err instanceof DocumentStorageError);
      assert.equal(err.code, "STORAGE_ERROR");
      assert.match(err.message, /security scanning is temporarily unavailable/i);
      return true;
    },
  );
});
