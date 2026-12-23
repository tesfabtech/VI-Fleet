import { NextRequest, NextResponse } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";
import { ValidationError } from "@/lib/driver-trip/types";
import { requireAuthorizationContext } from "@/lib/rbac";
import {
  getMaintenanceRequestById,
  decideMaintenanceRequest,
  completeMaintenanceRequest,
  cancelMaintenanceRequest,
  scheduleMaintenanceRequest,
  startMaintenanceWork,
  reportMaintenanceCompletion,
} from "@/lib/maintenance/request-service";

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
      throw new ValidationError("Invalid maintenance request ID.");
    }

    const request = await getMaintenanceRequestById(organizationId, id);
    return jsonSuccess({ maintenanceRequest: request });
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
      throw new ValidationError("Invalid maintenance request ID.");
    }

    const sp = new URL(req.url).searchParams;
    const action = sp.get("action");

    if (action === "decide") {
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

      const decisionAction = String(body.action || "");
      if (decisionAction !== "APPROVE" && decisionAction !== "REJECT") {
        throw new ValidationError(
          'Invalid action. Must be one of: APPROVE, REJECT.',
        );
      }

      const reason = body.reason ? String(body.reason).trim() : undefined;

      const result = await decideMaintenanceRequest(organizationId, actor, {
        requestId: id,
        action: decisionAction as "APPROVE" | "REJECT",
        reason,
      });
      return jsonSuccess(
        { maintenanceRequest: result },
        `Maintenance request ${decisionAction.toLowerCase()}.`,
      );
    }

    if (action === "complete") {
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

      const linkedRecordId = body.linkedRecordId
        ? String(body.linkedRecordId)
        : undefined;
      if (linkedRecordId && !isValidUuid(linkedRecordId)) {
        throw new ValidationError("Invalid linkedRecordId.");
      }

      const result = await completeMaintenanceRequest(
        organizationId,
        actor,
        id,
        linkedRecordId,
      );
      return jsonSuccess(
        { maintenanceRequest: result },
        "Maintenance request completed.",
      );
    }

    if (action === "cancel") {
      const result = await cancelMaintenanceRequest(organizationId, actor, id);
      return jsonSuccess(
        { maintenanceRequest: result },
        "Maintenance request cancelled.",
      );
    }

    if (action === "schedule") {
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

      const plannedServiceDate = body.plannedServiceDate
        ? new Date(String(body.plannedServiceDate))
        : undefined;
      if (plannedServiceDate && isNaN(plannedServiceDate.getTime())) {
        throw new ValidationError("Invalid plannedServiceDate.");
      }

      const workshop = body.workshop !== undefined ? String(body.workshop).trim() : undefined;
      if (workshop !== undefined && !workshop) {
        throw new ValidationError("workshop must not be empty.");
      }

      const assignedPersonnelId = body.assignedPersonnelId
        ? String(body.assignedPersonnelId)
        : undefined;
      if (assignedPersonnelId && !isValidUuid(assignedPersonnelId)) {
        throw new ValidationError("Invalid assignedPersonnelId.");
      }

      const schedulingNotes = body.schedulingNotes
        ? String(body.schedulingNotes).trim()
        : undefined;

      const result = await scheduleMaintenanceRequest(
        organizationId,
        actor,
        id,
        plannedServiceDate,
        workshop,
        assignedPersonnelId,
        schedulingNotes,
      );
      return jsonSuccess(
        { maintenanceRequest: result },
        "Maintenance request scheduled.",
      );
    }

    if (action === "start") {
      const result = await startMaintenanceWork(organizationId, actor, id);
      return jsonSuccess(
        { maintenanceRequest: result },
        "Maintenance work started.",
      );
    }

    if (action === "report-completion") {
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

      const title = String(body.title || "").trim();
      if (!title) {
        throw new ValidationError("title is required.");
      }

      const maintenanceDate = body.maintenanceDate
        ? new Date(String(body.maintenanceDate))
        : new Date();
      if (isNaN(maintenanceDate.getTime())) {
        throw new ValidationError("Invalid maintenanceDate.");
      }

      const vehicleId = body.vehicleId as string | undefined;
      if (!vehicleId || !isValidUuid(vehicleId)) {
        throw new ValidationError("vehicleId is required and must be a valid UUID.");
      }

      const result = await reportMaintenanceCompletion(
        organizationId,
        actor,
        id,
        {
          title,
          description: body.description ? String(body.description).trim() : undefined,
          maintenanceType: body.maintenanceType ? String(body.maintenanceType) : undefined,
          maintenanceDate,
          odometer: body.odometer ? Number(body.odometer) : undefined,
          serviceProvider: body.serviceProvider ? String(body.serviceProvider).trim() : undefined,
          cost: body.cost ? Number(body.cost) : undefined,
          notes: body.notes ? String(body.notes).trim() : undefined,
          vehicleId,
        },
      );

      return jsonSuccess(
        { maintenanceRequest: result.request, maintenanceRecord: result.costReport },
        "Maintenance completion reported.",
        201,
      );
    }

    throw new ValidationError(
      "Invalid action. Must be one of: decide, complete, cancel, schedule, start, report-completion.",
    );
  } catch (err) {
    return jsonError(err);
  }
}