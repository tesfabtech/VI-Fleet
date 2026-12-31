import { NextRequest } from "next/server";
import type { ExpenditureEvidenceCategory } from "@prisma/client";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { listEvidenceForEntity, uploadEvidence } from "@/lib/evidence/service";
import { requireAuthorizationContext } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const VALID_CATEGORIES = new Set<ExpenditureEvidenceCategory>([
  "RECEIPT",
  "BEFORE_IMAGE",
  "AFTER_IMAGE",
  "WORK_REPORT",
  "SUPPORTING_DOCUMENT",
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      throw new ValidationError("Operation requires an active organization.");
    }
    const entityType = req.nextUrl.searchParams.get("entityType")?.trim() ?? "";
    const entityId = req.nextUrl.searchParams.get("entityId")?.trim() ?? "";
    if (!entityType || !UUID_REGEX.test(entityId)) {
      throw new ValidationError("Valid entityType and entityId are required.");
    }

    const items = await listEvidenceForEntity(
      context.organizationId,
      entityType,
      entityId,
    );
    return jsonSuccess({ evidence: items });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      throw new ValidationError("Operation requires an active organization.");
    }

    const formData = await req.formData();
    const entityType = String(formData.get("entityType") ?? "").trim();
    const entityId = String(formData.get("entityId") ?? "").trim();
    const categoryRaw = String(formData.get("category") ?? "RECEIPT")
      .trim()
      .toUpperCase();
    const file = formData.get("file");

    if (!entityType || !UUID_REGEX.test(entityId)) {
      throw new ValidationError("Valid entityType and entityId are required.");
    }
    if (!VALID_CATEGORIES.has(categoryRaw as ExpenditureEvidenceCategory)) {
      throw new ValidationError(`Invalid evidence category "${categoryRaw}".`);
    }
    if (!(file instanceof File)) {
      throw new ValidationError("An evidence file is required.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const evidence = await uploadEvidence(
      context.organizationId,
      {
        userId: context.userId,
        actorLabel: context.userName || context.userEmail || "User",
      },
      {
        entityType,
        entityId,
        category: categoryRaw as ExpenditureEvidenceCategory,
        fileName: file.name,
        mimeType: file.type,
        buffer,
      },
    );

    return jsonSuccess({ evidence }, "Evidence uploaded.", 201);
  } catch (err) {
    return jsonError(err);
  }
}
