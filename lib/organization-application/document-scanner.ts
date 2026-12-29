export type DocumentScanStatus = "CLEAN" | "INFECTED" | "NOT_CONFIGURED" | "ERROR";

export interface DocumentScanResult {
  status: DocumentScanStatus;
  engine: string;
  details?: string;
}

export interface DocumentScanMeta {
  mimeType: string;
  fileName: string;
  sha256: string;
}

export type DocumentScanner = (
  buffer: Uint8Array,
  meta: DocumentScanMeta,
) => Promise<DocumentScanResult>;

/**
 * Honest default scanner hook when no external malware scanning engine
 * (e.g., ClamAV or cloud scanning API) is configured. Never fakes "CLEAN".
 */
export const noopDocumentScanner: DocumentScanner = async (): Promise<DocumentScanResult> => {
  return {
    status: "NOT_CONFIGURED",
    engine: "none",
  };
};

const activeScanner: DocumentScanner = noopDocumentScanner;

/**
 * Pluggable document security scan entrypoint.
 * Callers can inject a real scanner implementation without changing upload code.
 */
export async function scanDocument(
  buffer: Uint8Array,
  meta: DocumentScanMeta,
  scanner: DocumentScanner = activeScanner,
): Promise<DocumentScanResult> {
  try {
    return await scanner(buffer, meta);
  } catch {
    return {
      status: "ERROR",
      engine: "unknown",
      details: "Scanner execution failed.",
    };
  }
}
