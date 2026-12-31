import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { NotFoundError, ValidationError } from "@/lib/driver-trip/types";
import {
  deleteDraftEvidence,
  getEvidenceSignedUrl,
} from "@/lib/evidence/service";
import { requireAuthorizationContext } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Issues a short-lived signed URL for an authorized evidence attachment and
 * redirects the browser directly without exposing raw private storage paths.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      throw new ValidationError("Operation requires an active organization.");
    }
    const { id } = await params;
    if (!UUID_REGEX.test(id)) {
      throw new ValidationError("Invalid evidence ID.");
    }

    const signedUrl = await getEvidenceSignedUrl(context.organizationId, id, 300);
    if (!signedUrl) {
      throw new NotFoundError("Evidence attachment not found.");
    }

    return NextResponse.redirect(signedUrl, 302);
  } catch (err) {
    return jsonError(err);
  }
}

/**
 * Removes an unbound draft attachment owned by the authenticated submitter.
 * Submitted revision attachments are rejected as immutable.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await requireAuthorizationContext();
    if (!context.organizationId) {
      throw new ValidationError("Operation requires an active organization.");
    }
    const { id } = await params;
    if (!UUID_REGEX.test(id)) {
      throw new ValidationError("Invalid evidence ID.");
    }

    await deleteDraftEvidence(context.organizationId, id);
    return jsonSuccess({ deleted: true }, "Draft attachment removed.");
  } catch (err) {
    return jsonError(err);
  }
}
