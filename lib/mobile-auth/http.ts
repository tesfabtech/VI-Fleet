import { NextResponse } from "next/server";
import { ServiceError } from "@/lib/driver-trip/types";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;

export async function readJsonObject(
  req: Request,
): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function jsonNoStoreSuccess<T>(data: T, status = 200) {
  return NextResponse.json(
    { ok: true, data },
    { status, headers: NO_STORE_HEADERS },
  );
}

export function jsonNoStoreError(err: unknown, fallbackStatus = 500) {
  if (err instanceof ServiceError) {
    return NextResponse.json(
      {
        ok: false,
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      },
      { status: err.statusCode, headers: NO_STORE_HEADERS },
    );
  }

  if (err instanceof Error) {
    console.error("Unhandled mobile auth API error:", err);
    return NextResponse.json(
      {
        ok: false,
        error: "Authentication service error.",
        code: "INTERNAL_SERVER_ERROR",
      },
      { status: fallbackStatus, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: false,
      error: "An unexpected error occurred.",
      code: "UNKNOWN_ERROR",
    },
    { status: fallbackStatus, headers: NO_STORE_HEADERS },
  );
}
