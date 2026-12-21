import type { ExpoPushMessagePayload } from "./push-validation";

const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const REQUEST_TIMEOUT_MS = 10_000;

export const EXPO_MAX_SEND_CHUNK = 100;
export const EXPO_MAX_RECEIPT_CHUNK = 300;

export const PERMANENT_EXPO_ERROR_CODES = new Set<string>([
  "DeviceNotRegistered",
  "InvalidCredentials",
  "MessageTooBig",
  "MismatchSenderId",
  "InvalidProviderToken",
]);

export interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: {
    error?: string;
    [key: string]: unknown;
  };
}

export interface ExpoPushReceipt {
  status: "ok" | "error";
  message?: string;
  details?: {
    error?: string;
    [key: string]: unknown;
  };
}

export interface ExpoPushClientOptions {
  fetchImpl?: typeof fetch;
  accessToken?: string | null;
  timeoutMs?: number;
}

function buildHeaders(accessToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  const token = accessToken?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function isPermanentExpoErrorCode(code?: string | null): boolean {
  return Boolean(code && PERMANENT_EXPO_ERROR_CODES.has(code));
}

export async function sendExpoPushMessagesChunk(
  messages: readonly ExpoPushMessagePayload[],
  options?: ExpoPushClientOptions,
): Promise<ExpoPushTicket[]> {
  if (messages.length === 0) return [];
  if (messages.length > EXPO_MAX_SEND_CHUNK) {
    throw new Error(
      `Expo push chunk exceeds maximum size of ${EXPO_MAX_SEND_CHUNK}.`,
    );
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const accessToken =
    options?.accessToken !== undefined
      ? options.accessToken
      : process.env.EXPO_ACCESS_TOKEN;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;

  const response = await fetchWithTimeout(
    fetchImpl,
    EXPO_SEND_URL,
    {
      method: "POST",
      headers: buildHeaders(accessToken),
      body: JSON.stringify(messages),
    },
    timeoutMs,
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Expo Push API send failed (HTTP ${response.status})${errText ? `: ${errText.slice(0, 200)}` : ""}`,
    );
  }

  const json = (await response.json()) as { data?: unknown };
  if (!json || !Array.isArray(json.data)) {
    throw new Error("Invalid Expo Push API ticket response format.");
  }

  return json.data as ExpoPushTicket[];
}

export async function fetchExpoPushReceiptsChunk(
  ticketIds: readonly string[],
  options?: ExpoPushClientOptions,
): Promise<Record<string, ExpoPushReceipt>> {
  if (ticketIds.length === 0) return {};
  if (ticketIds.length > EXPO_MAX_RECEIPT_CHUNK) {
    throw new Error(
      `Expo receipts chunk exceeds maximum size of ${EXPO_MAX_RECEIPT_CHUNK}.`,
    );
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const accessToken =
    options?.accessToken !== undefined
      ? options.accessToken
      : process.env.EXPO_ACCESS_TOKEN;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;

  const response = await fetchWithTimeout(
    fetchImpl,
    EXPO_RECEIPTS_URL,
    {
      method: "POST",
      headers: buildHeaders(accessToken),
      body: JSON.stringify({ ids: ticketIds }),
    },
    timeoutMs,
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Expo Push API receipts failed (HTTP ${response.status})${errText ? `: ${errText.slice(0, 200)}` : ""}`,
    );
  }

  const json = (await response.json()) as { data?: unknown };
  if (!json || typeof json.data !== "object" || json.data === null || Array.isArray(json.data)) {
    throw new Error("Invalid Expo Push API receipts response format.");
  }

  return json.data as Record<string, ExpoPushReceipt>;
}
