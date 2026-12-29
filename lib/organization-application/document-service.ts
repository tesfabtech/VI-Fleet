import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import {
  DocumentStorageError,
  DocumentValidationError,
  inspectOfficialDocumentStructure,
  MAX_IMAGE_DIMENSION,
  MAX_PDF_PAGES,
} from "./document-inspector";
import {
  noopDocumentScanner,
  scanDocument,
  type DocumentScanMeta,
  type DocumentScanResult,
  type DocumentScanStatus,
  type DocumentScanner,
} from "./document-scanner";
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
} from "./validation";

export {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_MIME_TYPES,
  DocumentStorageError,
  DocumentValidationError,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  MAX_IMAGE_DIMENSION,
  MAX_PDF_PAGES,
  noopDocumentScanner,
  scanDocument,
  type DocumentScanMeta,
  type DocumentScanResult,
  type DocumentScanStatus,
  type DocumentScanner,
};

export type AllowedDocumentExtension =
  (typeof ALLOWED_DOCUMENT_EXTENSIONS)[number];

/**
 * Strips directory paths, null bytes, control chars, and unsafe filename characters
 * while preserving the extension within the 255-character DB limit.
 */
export function sanitizeDocumentFileName(rawName: string): string {
  const base = (rawName.split(/[\\/]/).pop() ?? "").trim();
  const cleaned = base
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[<>:"|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "official-document";
  }

  if (cleaned.length <= 255) {
    return cleaned;
  }

  const lastDot = cleaned.lastIndexOf(".");
  if (lastDot > 0 && cleaned.length - lastDot <= 10) {
    const ext = cleaned.slice(lastDot);
    const stem = cleaned.slice(0, 255 - ext.length);
    return `${stem}${ext}`;
  }

  return cleaned.slice(0, 255);
}

export function computeOfficialDocumentSha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export interface DocumentValidationResult {
  valid: boolean;
  error?: string;
  detectedMimeType?: string;
  extension?: string;
}

let supabaseInstance: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient {
  if (supabaseInstance) return supabaseInstance;

  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new DocumentStorageError(
      "Document storage service is not configured on the server.",
    );
  }

  supabaseInstance = createClient(url, secretKey, {
    auth: { persistSession: false },
  });
  return supabaseInstance;
}

export function getStorageBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET || "vi-fleet-files";
}

/**
 * Detect file type based on binary signature (magic bytes).
 */
export function detectFileSignature(
  buffer: Buffer,
): { mimeType: string; extension: AllowedDocumentExtension } | null {
  if (!buffer || buffer.length < 3) {
    return null;
  }

  // PDF signature: %PDF- (0x25, 0x50, 0x44, 0x46, 0x2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: "application/pdf", extension: "pdf" };
  }

  // JPEG signature: 0xFF, 0xD8, 0xFF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  // PNG signature: 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  return null;
}

/**
 * Server-side validation of official organization documents.
 * Validates file size, extension, MIME type, and binary file signatures.
 */
export function validateOfficialDocumentBuffer(
  fileName: string,
  buffer: Buffer,
  clientMimeType?: string,
): DocumentValidationResult {
  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      error: "The uploaded document file is empty.",
    };
  }

  if (buffer.length > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `Document file size (${(buffer.length / 1024 / 1024).toFixed(1)} MB) exceeds the maximum allowed limit of 10 MB.`,
    };
  }

  const safeFileName = sanitizeDocumentFileName(fileName);
  const parts = safeFileName.split(".");
  if (parts.length < 2) {
    return {
      valid: false,
      error: "The uploaded file must have a valid extension (.pdf, .jpg, .jpeg, or .png).",
    };
  }

  const ext = parts.pop()!.toLowerCase();
  if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(ext as AllowedDocumentExtension)) {
    return {
      valid: false,
      error: "Invalid file extension. Only PDF, JPG, JPEG, and PNG files are accepted.",
    };
  }

  const detected = detectFileSignature(buffer);
  if (!detected) {
    return {
      valid: false,
      error: "The file content does not match any accepted format (PDF, JPG, PNG). Upload a valid document file.",
    };
  }

  // Check extension matches detected signature
  if (detected.extension === "pdf" && ext !== "pdf") {
    return {
      valid: false,
      error: "File extension does not match the actual PDF content.",
    };
  }

  if (detected.extension === "jpg" && ext !== "jpg" && ext !== "jpeg") {
    return {
      valid: false,
      error: "File extension does not match the actual JPEG content.",
    };
  }

  if (detected.extension === "png" && ext !== "png") {
    return {
      valid: false,
      error: "File extension does not match the actual PNG content.",
    };
  }

  // Cross-check client MIME type if provided
  if (clientMimeType) {
    const normalizedClientMime = clientMimeType.toLowerCase().trim();
    const validClientMimes: Record<string, string[]> = {
      "application/pdf": ["application/pdf", "application/x-pdf"],
      "image/jpeg": ["image/jpeg", "image/pjpeg", "image/jpg"],
      "image/png": ["image/png", "image/x-png"],
    };

    const allowedMimes = validClientMimes[detected.mimeType] || [];
    if (allowedMimes.length > 0 && !allowedMimes.includes(normalizedClientMime)) {
      return {
        valid: false,
        error: "The file MIME type does not match the detected file content.",
      };
    }
  }

  return {
    valid: true,
    detectedMimeType: detected.mimeType,
    extension: ext,
  };
}

/**
 * Validates file metadata/magic bytes, inspects PDF/image structure,
 * and invokes the pluggable security scan hook BEFORE any storage write.
 */
export async function inspectAndScanOfficialDocument(params: {
  fileName: string;
  fileBuffer: Buffer;
  clientMimeType?: string;
  scanner?: DocumentScanner;
}): Promise<{
  detectedMimeType: "application/pdf" | "image/jpeg" | "image/png";
  extension: string;
  sanitizedOriginalName: string;
  fileHash: string;
  scanResult: DocumentScanResult;
}> {
  const validation = validateOfficialDocumentBuffer(
    params.fileName,
    params.fileBuffer,
    params.clientMimeType,
  );

  if (!validation.valid || !validation.detectedMimeType || !validation.extension) {
    throw new DocumentValidationError(
      validation.error || "Document validation failed.",
    );
  }

  const detectedMimeType = validation.detectedMimeType as
    | "application/pdf"
    | "image/jpeg"
    | "image/png";

  await inspectOfficialDocumentStructure(params.fileBuffer, detectedMimeType);

  const sanitizedOriginalName = sanitizeDocumentFileName(params.fileName);
  const fileHash = computeOfficialDocumentSha256(params.fileBuffer);
  const scanResult = await scanDocument(
    params.fileBuffer,
    {
      mimeType: detectedMimeType,
      fileName: sanitizedOriginalName,
      sha256: fileHash,
    },
    params.scanner,
  );

  if (scanResult.status === "INFECTED") {
    throw new DocumentValidationError(
      "The uploaded document failed our security scan and was rejected.",
    );
  }

  if (scanResult.status === "ERROR") {
    throw new DocumentStorageError(
      "Document security scanning is temporarily unavailable. Please try again.",
    );
  }

  return {
    detectedMimeType,
    extension: validation.extension,
    sanitizedOriginalName,
    fileHash,
    scanResult,
  };
}

/**
 * Securely validates, inspects, scans, and uploads an official organization document
 * to private Supabase Storage.
 */
export async function uploadOfficialDocument(params: {
  applicationId: string;
  fileName: string;
  fileBuffer: Buffer;
  clientMimeType?: string;
  scanner?: DocumentScanner;
}): Promise<{
  storageKey: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
}> {
  const prepared = await inspectAndScanOfficialDocument(params);

  const supabase = getSupabaseClient();
  const bucket = getStorageBucket();

  const uniqueFileId = randomUUID();
  const storageKey = `organization-applications/${params.applicationId}/official-document/${uniqueFileId}.${prepared.extension}`;

  let uploadError: { message?: string } | null = null;
  try {
    const res = await supabase.storage
      .from(bucket)
      .upload(storageKey, params.fileBuffer, {
        contentType: prepared.detectedMimeType,
        upsert: false,
      });
    uploadError = res.error;
  } catch (networkErr) {
    console.error("Supabase official document upload network error:", networkErr);
    throw new DocumentStorageError(
      "Document upload could not complete due to a temporary storage connection error. Please try again.",
    );
  }

  if (uploadError) {
    console.error("Supabase official document upload error:", uploadError);
    throw new DocumentStorageError(
      "Failed to store your uploaded document in private storage. Please try again.",
    );
  }

  return {
    storageKey,
    originalFileName: prepared.sanitizedOriginalName,
    mimeType: prepared.detectedMimeType,
    fileSize: params.fileBuffer.byteLength,
    fileHash: prepared.fileHash,
  };
}

/**
 * Downloads private document bytes from Supabase Storage on the server.
 */
export async function downloadOfficialDocumentBytes(
  storageKey: string,
): Promise<{ buffer: Buffer; contentType: string | null } | null> {
  try {
    const supabase = getSupabaseClient();
    const bucket = getStorageBucket();
    const { data, error } = await supabase.storage
      .from(bucket)
      .download(storageKey);

    if (error || !data) {
      return null;
    }

    const buffer = Buffer.from(await data.arrayBuffer());
    return {
      buffer,
      contentType: data.type || null,
    };
  } catch {
    return null;
  }
}

/**
 * Downloads private document bytes from storage on the server and computes its SHA-256 digest
 * when comparing against a legacy application row that lacks a persisted hash.
 */
export async function downloadOfficialDocumentHash(
  storageKey: string,
): Promise<string | null> {
  const downloaded = await downloadOfficialDocumentBytes(storageKey);
  if (!downloaded) return null;
  return computeOfficialDocumentSha256(downloaded.buffer);
}

/**
 * Generates a short-lived signed URL for a System Administrator to view or download a document.
 */
export async function getOfficialDocumentSignedUrl(
  storageKey: string,
  options?: { expiresIn?: number; download?: boolean | string },
): Promise<string> {
  const supabase = getSupabaseClient();
  const bucket = getStorageBucket();
  const expiresIn = options?.expiresIn ?? 900; // 15 minutes default

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storageKey, expiresIn, {
      download: options?.download,
    });

  if (error || !data?.signedUrl) {
    console.error("Failed to generate official document signed URL:", error);
    throw new Error("Failed to generate secure document viewing link.");
  }

  return data.signedUrl;
}

/**
 * Best-effort deletion of an uploaded document if subsequent operations fail.
 */
export async function deleteOfficialDocument(storageKey: string): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const bucket = getStorageBucket();
    await supabase.storage.from(bucket).remove([storageKey]);
  } catch (error) {
    console.error("Failed to delete official document from storage:", error);
  }
}
