import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  getMaintenanceCostReportById,
  verifyMaintenanceCostReport,
} from "@/lib/maintenance/cost-report-service";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

async function resolveContext(req: NextRequest) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId) {
    throw new Error("Operation requires an active organization membership.");
  }
  return {
    organizationId: context.organizationId,
    actor: {
      userId: context.userId,
      actorLabel: context.userName || context.userEmail || "User",
    },
  };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { organizationId } = await resolveContext(req);
    const { id } = await params;

    if (!isValidUuid(id)) {
      throw new ValidationError("Invalid cost report ID.");
    }

    const report = await getMaintenanceCostReportById(organizationId, id);
    return jsonSuccess({ costReport: report });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { organizationId, actor } = await resolveContext(req);
    const { id } = await params;

    if (!isValidUuid(id)) {
      throw new ValidationError("Invalid cost report ID.");
    }

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Expected object");
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Malformed JSON body.", code: "BAD_REQUEST" },
        { status: 400 },
      );
    }

    const action = String(body.action || "");
    if (!["VERIFY", "RETURN", "REJECT"].includes(action)) {
      throw new ValidationError(
        'Invalid action. Must be one of: VERIFY, RETURN, REJECT.',
      );
    }

    const notes = body.notes ? String(body.notes).trim() : null;

    const result = await verifyMaintenanceCostReport(organizationId, actor, {
      reportId: id,
      action: action as "VERIFY" | "RETURN" | "REJECT",
      notes,
    });

    return jsonSuccess(
      { costReport: result },
      `Maintenance cost report ${action.toLowerCase()}.`,
    );
  } catch (err) {
    return jsonError(err);
  }
}
