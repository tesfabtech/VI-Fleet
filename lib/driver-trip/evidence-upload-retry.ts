import { ServiceError } from "./types";

export const MAX_STORAGE_UPLOAD_RETRIES = 2;
export const STORAGE_UPLOAD_RETRY_BASE_MS = 500;
export const STORAGE_UPLOAD_RETRY_MAX_DELAY_MS = 4000;

export const TRANSIENT_TRANSPORT_ERROR_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ECONNABORTED",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_ABORTED",
]);

export interface StorageLikeError {
  name?: string;
  message?: string;
  status?: number;
  statusCode?: string | number;
  code?: string;
  cause?: unknown;
  originalError?: unknown;
}

export interface StorageObjectMetadata {
  size?: number | null;
  contentType?: string | null;
}

export interface EvidenceUploadAttemptLog {
  event: "evidence_storage_upload";
  outcome: "succeeded" | "retrying" | "recovered_duplicate" | "failed";
  attempt: number;
  maxAttempts: number;
  fileSizeBytes: number;
  durationMs: number;
  errorName: string | null;
  httpStatus: number | null;
  networkErrorCode: string | null;
  retryable: boolean;
  recoveredFromDuplicate: boolean;
  retryDelayMs?: number;
  verificationReason?: string;
}

export interface UploadEvidenceObjectResult {
  storageKey: string;
  attempts: number;
  recoveredFromDuplicate: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

export function extractNetworkErrorCode(err: unknown): string | null {
  const seen = new Set<object>();
  let current: unknown = err;
  let depth = 0;

  while (current && typeof current === "object" && depth < 6) {
    if (seen.has(current)) break;
    seen.add(current);

    const record = asRecord(current);
    if (!record) break;

    if (typeof record.code === "string" && record.code.trim()) {
      const normalized = record.code.trim().toUpperCase();
      // Ignore numeric HTTP status strings stored in `.code` on some API error objects.
      if (!/^\d{3}$/.test(normalized)) {
        return normalized;
      }
    }

    if (record.cause && typeof record.cause === "object") {
      current = record.cause;
      depth += 1;
      continue;
    }

    if (record.originalError && typeof record.originalError === "object") {
      current = record.originalError;
      depth += 1;
      continue;
    }

    break;
  }

  return null;
}

export function extractHttpStatus(err: unknown): number | null {
  const record = asRecord(err);
  if (!record) return null;

  if (typeof record.status === "number" && Number.isFinite(record.status)) {
    return record.status;
  }

  if (typeof record.statusCode === "number" && Number.isFinite(record.statusCode)) {
    return record.statusCode;
  }

  if (typeof record.statusCode === "string" && /^\d{3}$/.test(record.statusCode.trim())) {
    return Number(record.statusCode.trim());
  }

  return null;
}

export function isDuplicateStorageError(err: unknown): boolean {
  const record = asRecord(err);
  if (!record) return false;

  const status = extractHttpStatus(record);
  if (status === 409) return true;

  if (typeof record.code === "string") {
    const code = record.code.trim();
    if (code === "ResourceAlreadyExists" || code === "Duplicate") {
      return true;
    }
  }

  if (typeof record.message === "string") {
    return /already exists|duplicate/i.test(record.message);
  }

  return false;
}

export function isTransientTransportStorageError(err: unknown): boolean {
  if (!err || isDuplicateStorageError(err)) return false;

  // Never retry structured HTTP API responses (4xx, 500, 507, etc.).
  const httpStatus = extractHttpStatus(err);
  if (httpStatus !== null) {
    return false;
  }

  const networkCode = extractNetworkErrorCode(err);
  if (!networkCode) {
    return false;
  }

  return TRANSIENT_TRANSPORT_ERROR_CODES.has(networkCode);
}

export function computeStorageRetryDelayMs(
  retryIndex: number,
  random: () => number = Math.random,
): number {
  const exponential = Math.min(
    STORAGE_UPLOAD_RETRY_BASE_MS * 2 ** Math.max(0, retryIndex),
    STORAGE_UPLOAD_RETRY_MAX_DELAY_MS,
  );
  const sample = Math.min(1, Math.max(0, random()));
  // Half-jitter ensures meaningful spacing while avoiding synchronized retries.
  return Math.round(exponential * (0.5 + 0.5 * sample));
}

function defaultLog(entry: EvidenceUploadAttemptLog): void {
  if (entry.outcome === "failed") {
    console.error("Supabase storage upload failed:", entry);
  } else if (entry.outcome === "retrying") {
    console.warn("Supabase storage upload transient error; retrying:", entry);
  } else if (entry.outcome === "recovered_duplicate") {
    console.warn("Supabase storage upload recovered via verified duplicate:", entry);
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function verifyExistingObjectMetadata(
  metadata: StorageObjectMetadata | null,
  expectedSizeBytes: number,
  expectedMimeType: string,
): { ok: true } | { ok: false; reason: string } {
  if (!metadata) {
    return { ok: false, reason: "metadata_missing" };
  }

  if (typeof metadata.size !== "number" || !Number.isFinite(metadata.size)) {
    return { ok: false, reason: "size_missing" };
  }

  if (metadata.size !== expectedSizeBytes) {
    return {
      ok: false,
      reason: `size_mismatch:${metadata.size}!=${expectedSizeBytes}`,
    };
  }

  if (typeof metadata.contentType === "string" && metadata.contentType.trim()) {
    const actualMime = metadata.contentType.split(";")[0]!.trim().toLowerCase();
    const expectedMime = expectedMimeType.split(";")[0]!.trim().toLowerCase();
    if (actualMime !== expectedMime) {
      return {
        ok: false,
        reason: `mime_mismatch:${actualMime}!=${expectedMime}`,
      };
    }
  } else {
    return { ok: false, reason: "mime_missing" };
  }

  return { ok: true };
}

export async function uploadEvidenceObjectWithRetry(params: {
  storageKey: string;
  fileSizeBytes: number;
  mimeType: string;
  uploadAttempt: (storageKey: string) => Promise<{ error: StorageLikeError | null }>;
  inspectExistingObject: (
    storageKey: string,
  ) => Promise<{ data: StorageObjectMetadata | null; error: StorageLikeError | null }>;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
  log?: (entry: EvidenceUploadAttemptLog) => void;
}): Promise<UploadEvidenceObjectResult> {
  const {
    storageKey,
    fileSizeBytes,
    mimeType,
    uploadAttempt,
    inspectExistingObject,
    maxRetries = MAX_STORAGE_UPLOAD_RETRIES,
    sleep = defaultSleep,
    now = () => Date.now(),
    random = Math.random,
    log = defaultLog,
  } = params;

  const maxAttempts = 1 + Math.max(0, maxRetries);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const startedAt = now();
    let uploadError: StorageLikeError | null = null;

    try {
      const result = await uploadAttempt(storageKey);
      uploadError = result.error ?? null;
    } catch (thrown) {
      uploadError =
        thrown && typeof thrown === "object"
          ? (thrown as StorageLikeError)
          : { name: "UnknownError", message: String(thrown) };
    }

    const durationMs = Math.max(0, now() - startedAt);

    if (!uploadError) {
      log({
        event: "evidence_storage_upload",
        outcome: "succeeded",
        attempt,
        maxAttempts,
        fileSizeBytes,
        durationMs,
        errorName: null,
        httpStatus: null,
        networkErrorCode: null,
        retryable: false,
        recoveredFromDuplicate: false,
      });

      return {
        storageKey,
        attempts: attempt,
        recoveredFromDuplicate: false,
      };
    }

    const errorName =
      typeof uploadError.name === "string" && uploadError.name.trim()
        ? uploadError.name.trim()
        : "StorageError";
    const httpStatus = extractHttpStatus(uploadError);
    const networkErrorCode = extractNetworkErrorCode(uploadError);

    // If a retry on the exact same freshly generated key receives 409/Duplicate,
    // verify the stored object's existence and metadata before accepting it.
    if (isDuplicateStorageError(uploadError)) {
      if (attempt > 1) {
        let verificationError: StorageLikeError | null = null;
        let existingData: StorageObjectMetadata | null = null;

        try {
          const info = await inspectExistingObject(storageKey);
          existingData = info.data ?? null;
          verificationError = info.error ?? null;
        } catch (thrown) {
          verificationError =
            thrown && typeof thrown === "object"
              ? (thrown as StorageLikeError)
              : { name: "UnknownError", message: String(thrown) };
        }

        if (!verificationError) {
          const check = verifyExistingObjectMetadata(
            existingData,
            fileSizeBytes,
            mimeType,
          );
          if (check.ok) {
            log({
              event: "evidence_storage_upload",
              outcome: "recovered_duplicate",
              attempt,
              maxAttempts,
              fileSizeBytes,
              durationMs,
              errorName,
              httpStatus,
              networkErrorCode,
              retryable: false,
              recoveredFromDuplicate: true,
            });
            return {
              storageKey,
              attempts: attempt,
              recoveredFromDuplicate: true,
            };
          }

          log({
            event: "evidence_storage_upload",
            outcome: "failed",
            attempt,
            maxAttempts,
            fileSizeBytes,
            durationMs,
            errorName,
            httpStatus,
            networkErrorCode,
            retryable: false,
            recoveredFromDuplicate: false,
            verificationReason: check.reason,
          });
        } else {
          log({
            event: "evidence_storage_upload",
            outcome: "failed",
            attempt,
            maxAttempts,
            fileSizeBytes,
            durationMs,
            errorName,
            httpStatus,
            networkErrorCode: extractNetworkErrorCode(verificationError) ?? networkErrorCode,
            retryable: false,
            recoveredFromDuplicate: false,
            verificationReason: "info_request_failed",
          });
        }

        throw new ServiceError(
          "Failed to upload photo evidence. Please try again.",
          502,
          "STORAGE_UPLOAD_ERROR",
        );
      }

      log({
        event: "evidence_storage_upload",
        outcome: "failed",
        attempt,
        maxAttempts,
        fileSizeBytes,
        durationMs,
        errorName,
        httpStatus,
        networkErrorCode,
        retryable: false,
        recoveredFromDuplicate: false,
        verificationReason: "duplicate_on_first_attempt",
      });

      throw new ServiceError(
        "Failed to upload photo evidence. Please try again.",
        502,
        "STORAGE_UPLOAD_ERROR",
      );
    }

    const retryable = isTransientTransportStorageError(uploadError);
    if (retryable && attempt < maxAttempts) {
      const retryDelayMs = computeStorageRetryDelayMs(attempt - 1, random);
      log({
        event: "evidence_storage_upload",
        outcome: "retrying",
        attempt,
        maxAttempts,
        fileSizeBytes,
        durationMs,
        errorName,
        httpStatus,
        networkErrorCode,
        retryable: true,
        recoveredFromDuplicate: false,
        retryDelayMs,
      });
      await sleep(retryDelayMs);
      continue;
    }

    log({
      event: "evidence_storage_upload",
      outcome: "failed",
      attempt,
      maxAttempts,
      fileSizeBytes,
      durationMs,
      errorName,
      httpStatus,
      networkErrorCode,
      retryable,
      recoveredFromDuplicate: false,
    });

    if (retryable) {
      throw new ServiceError(
        "Photo evidence upload failed due to a temporary storage connection issue. Please try again.",
        502,
        "STORAGE_TRANSIENT_ERROR",
      );
    }

    throw new ServiceError(
      "Failed to upload photo evidence. Please try again.",
      502,
      "STORAGE_UPLOAD_ERROR",
    );
  }

  throw new ServiceError(
    "Failed to upload photo evidence. Please try again.",
    502,
    "STORAGE_UPLOAD_ERROR",
  );
}

export async function persistTripEvidenceWithCleanup<T>(params: {
  storageKey: string;
  recoveredFromDuplicate: boolean;
  findExistingRecord: (storageKey: string) => Promise<T | null>;
  createRecord: () => Promise<T>;
  removeObject: (storageKey: string) => Promise<void>;
}): Promise<T> {
  const {
    storageKey,
    recoveredFromDuplicate,
    findExistingRecord,
    createRecord,
    removeObject,
  } = params;

  if (recoveredFromDuplicate) {
    const existing = await findExistingRecord(storageKey);
    if (existing) {
      return existing;
    }
  }

  try {
    return await createRecord();
  } catch (dbError) {
    // Guard against ambiguous commit failures where PostgreSQL committed the row
    // before the Prisma call threw. Only delete the object when re-querying
    // succeeds and explicitly confirms no row exists.
    let existingAfterError: T | null = null;
    try {
      existingAfterError = await findExistingRecord(storageKey);
    } catch {
      // Lookup failed; avoid deleting a potentially referenced storage object.
      throw dbError;
    }

    if (existingAfterError) {
      return existingAfterError;
    }

    // Confirmed absent: best-effort cleanup without masking the original DB error.
    await removeObject(storageKey).catch(() => {});
    throw dbError;
  }
}
