import { imageSize } from "image-size";
import {
  EncryptedPDFError,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFObject,
} from "pdf-lib";

export const MAX_PDF_PAGES = 50;
export const MAX_IMAGE_DIMENSION = 10_000;

export type DocumentErrorCode = "VALIDATION_ERROR" | "STORAGE_ERROR";

export class DocumentValidationError extends Error {
  readonly code: DocumentErrorCode = "VALIDATION_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

export class DocumentStorageError extends Error {
  readonly code: DocumentErrorCode = "STORAGE_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "DocumentStorageError";
  }
}

const PASSWORD_PROTECTED_PDF_MESSAGE =
  "The uploaded PDF is password-protected. Please upload an unlocked copy.";

/**
 * Defense-in-depth heuristic for high-risk PDF active-content tokens (/JavaScript, /JS, /Launch).
 * This does not replace a full external antivirus scanner.
 */
const DANGEROUS_PDF_TOKEN_PATTERN =
  /(?:^|[\s\[\]<>(){}/])\/(JavaScript|JS|Launch)(?=[\s\[\]<>(){}/]|$)/;

const DANGEROUS_PDF_NAMES = new Set(["/JavaScript", "/JS", "/Launch"]);

function isEncryptedPdfError(error: unknown, buffer: Uint8Array): boolean {
  if (error instanceof EncryptedPDFError) {
    return true;
  }
  if (error instanceof Error && /encrypt|password/i.test(error.message)) {
    return true;
  }
  // Fallback header scan if encryption metadata prevented structural parsing
  const asciiSample = Buffer.from(
    buffer.subarray(0, Math.min(buffer.byteLength, 256 * 1024)),
  ).toString("latin1");
  return /(?:^|[\s\[\]<>(){}])\/Encrypt(?=[\s\[\]<>(){}/]|$)/.test(asciiSample);
}

function visitPdfObjectForDangerousActions(
  obj: PDFObject | undefined,
  visited: Set<PDFObject>,
): boolean {
  if (!obj || visited.has(obj)) {
    return false;
  }
  visited.add(obj);

  if (obj instanceof PDFName) {
    return DANGEROUS_PDF_NAMES.has(obj.decodeText()) || DANGEROUS_PDF_NAMES.has(obj.asString());
  }

  if (obj instanceof PDFDict) {
    for (const [key, value] of obj.entries()) {
      if (
        DANGEROUS_PDF_NAMES.has(key.asString()) ||
        DANGEROUS_PDF_NAMES.has(`/${key.decodeText()}`) ||
        visitPdfObjectForDangerousActions(value, visited)
      ) {
        return true;
      }
    }
    return false;
  }

  if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) {
      if (visitPdfObjectForDangerousActions(obj.get(i), visited)) {
        return true;
      }
    }
    return false;
  }

  return false;
}

function containsDangerousPdfActions(
  pdfDoc: PDFDocument,
  buffer: Uint8Array,
): boolean {
  const visited = new Set<PDFObject>();
  for (const [, pdfObject] of pdfDoc.context.enumerateIndirectObjects()) {
    if (visitPdfObjectForDangerousActions(pdfObject, visited)) {
      return true;
    }
  }

  const latin1 = Buffer.from(buffer).toString("latin1");
  return DANGEROUS_PDF_TOKEN_PATTERN.test(latin1);
}

/**
 * Performs structural validation on a PDF file using pdf-lib.
 * Rejects encrypted, empty, oversized-page-count, corrupted/truncated,
 * and active-content (/JavaScript, /JS, /Launch) PDFs.
 */
export async function inspectPdfStructure(buffer: Uint8Array): Promise<void> {
  if (buffer.byteLength === 0) {
    throw new DocumentValidationError("Uploaded PDF file cannot be empty.");
  }

  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(buffer, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
  } catch (error) {
    if (isEncryptedPdfError(error, buffer)) {
      throw new DocumentValidationError(PASSWORD_PROTECTED_PDF_MESSAGE);
    }
    throw new DocumentValidationError(
      "The uploaded PDF file appears corrupted or invalid. Please upload a valid PDF document.",
    );
  }

  if (pdfDoc.isEncrypted) {
    throw new DocumentValidationError(PASSWORD_PROTECTED_PDF_MESSAGE);
  }

  let pageCount: number;
  try {
    pageCount = pdfDoc.getPageCount();
  } catch {
    throw new DocumentValidationError(
      "The uploaded PDF file has an invalid page structure. Please upload a valid PDF document.",
    );
  }

  if (pageCount <= 0) {
    throw new DocumentValidationError(
      "The uploaded PDF contains no pages. Please upload a valid document.",
    );
  }

  if (pageCount > MAX_PDF_PAGES) {
    throw new DocumentValidationError(
      `The uploaded PDF exceeds the maximum allowed limit of ${MAX_PDF_PAGES} pages.`,
    );
  }

  if (containsDangerousPdfActions(pdfDoc, buffer)) {
    throw new DocumentValidationError(
      "The uploaded PDF contains unsupported active content or scripts and cannot be accepted.",
    );
  }
}

/**
 * Verifies image structure, format match, and safe dimensions from headers
 * without allocating an uncompressed bitmap.
 */
export function inspectImageStructure(
  buffer: Uint8Array,
  expectedMimeType: "image/png" | "image/jpeg",
): void {
  if (buffer.byteLength === 0) {
    throw new DocumentValidationError("Uploaded image file cannot be empty.");
  }

  if (expectedMimeType === "image/png") {
    // Valid PNG requires signature (8 bytes) + IHDR length/type/data/CRC (25 bytes minimum)
    if (
      buffer.byteLength < 33 ||
      Buffer.from(buffer.subarray(12, 16)).toString("ascii") !== "IHDR"
    ) {
      throw new DocumentValidationError(
        "The uploaded PNG image appears corrupted or incomplete.",
      );
    }
  }

  let dimensions: ReturnType<typeof imageSize>;
  try {
    dimensions = imageSize(buffer);
  } catch {
    throw new DocumentValidationError(
      "The uploaded image appears corrupted or unreadable. Please upload a valid JPG or PNG file.",
    );
  }

  const decodedType = dimensions.type?.toLowerCase();
  if (!decodedType) {
    throw new DocumentValidationError(
      "The uploaded image format could not be verified.",
    );
  }

  const matchesExpected =
    (expectedMimeType === "image/png" && decodedType === "png") ||
    (expectedMimeType === "image/jpeg" &&
      (decodedType === "jpg" || decodedType === "jpeg"));

  if (!matchesExpected) {
    throw new DocumentValidationError(
      "The image file structure does not match its detected file format.",
    );
  }

  const width = dimensions.width;
  const height = dimensions.height;
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new DocumentValidationError(
      "The uploaded image has invalid or zero dimensions.",
    );
  }

  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new DocumentValidationError(
      `The uploaded image dimensions exceed the maximum allowed size (${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels).`,
    );
  }
}

/**
 * Dispatches structural inspection based on the already-verified magic-byte MIME type.
 */
export async function inspectOfficialDocumentStructure(
  buffer: Uint8Array,
  detectedMimeType: "application/pdf" | "image/jpeg" | "image/png",
): Promise<void> {
  if (detectedMimeType === "application/pdf") {
    await inspectPdfStructure(buffer);
    return;
  }
  inspectImageStructure(buffer, detectedMimeType);
}
