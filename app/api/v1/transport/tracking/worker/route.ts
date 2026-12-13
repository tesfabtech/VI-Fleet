import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WORKER_FILE_PATH = path.join(
  process.cwd(),
  "node_modules",
  "maplibre-gl",
  "dist",
  "maplibre-gl-worker.mjs",
);

let cachedWorkerSource: string | null = null;

/**
 * Serves MapLibre GL's self-contained ES module Web Worker directly from the
 * installed package so Next.js + Turbopack never falls back to broken
 * `file://` `import.meta.url` chunk paths when spawning map workers.
 */
export async function GET() {
  try {
    if (!cachedWorkerSource || process.env.NODE_ENV !== "production") {
      cachedWorkerSource = await readFile(WORKER_FILE_PATH, "utf8");
    }

    return new NextResponse(cachedWorkerSource, {
      status: 200,
      headers: {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("Failed to serve MapLibre worker bundle:", err);
    return NextResponse.json(
      { ok: false, error: "MapLibre worker script unavailable." },
      { status: 500 },
    );
  }
}
