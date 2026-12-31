"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  cancelWorkflowInstance,
  evaluateInitiatorEligibility,
  notifyApprovalCompletedAndTransportHandover,
  notifyStageEntered,
  resolveWorkflowForTransportationRequestSubmission,
  resubmitWorkflowInstance,
  startWorkflowInstance,
} from "@/lib/workflow";
import {
  canCancelTransportationRequest,
  canDirectUpdateTransportationRequest,
  canSoftDeleteTransportationRequest,
  decodeSpecialRequirements,
  encodeSpecialRequirements,
  requireDepartmentActionContext,
  type PriorityOption,
  type TripTypeOption,
  type VehiclePreferenceOption,
} from "@/lib/department-auth";
import {
  lockTransportationRequestRow,
  lockTripRow,
  lockVehicleRows,
  recalculateVehicleAvailabilityInTx,
} from "@/lib/trips/scheduling-service";
import { recordTripStatusHistory } from "@/lib/driver-trip/history-service";
import {
  getAuthorizationContext,
  requirePermission,
  PERMISSIONS,
} from "@/lib/rbac";
import {
  canUserRestoreTransportationRequest,
  executePermanentDeleteTransportationRequest,
} from "@/lib/requests/request-deletion";
import {
  type ScheduleValidationMode,
  validateRequestSchedule,
} from "@/lib/request-schedule";
import { findCountry } from "@/lib/locations/countries";

export type RequestActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
  requestId?: string;
  deletedPermanently?: boolean;
  overlapWarning?: boolean;
  fieldErrors?: Record<string, string>;
};

const isUuid = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value.trim(),
  );

function getActionErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

const canCancelStatus = canCancelTransportationRequest;
const canSoftDeleteStatus = canSoftDeleteTransportationRequest;

function revalidateDepartmentPaths(requestId?: string) {
  try {
    revalidatePath("/department");
    revalidatePath("/department/requests");
    revalidatePath("/department/requests/archive");
    revalidatePath("/department/requests/recycle-bin");
    revalidatePath("/approvals");
    revalidatePath("/organization/requests");
    if (requestId) revalidatePath(`/department/requests/${requestId}`);
  } catch {
    // Ignore revalidate errors outside request context
  }
}

function extractRequestId(
  arg1?: RequestActionState | FormData | string,
  arg2?: FormData,
): string {
  if (typeof arg1 === "string") return arg1.trim();
  if (arg1 instanceof FormData) return String(arg1.get("requestId") ?? "").trim();
  if (arg2 instanceof FormData) return String(arg2.get("requestId") ?? "").trim();
  return "";
}

function validateRequestForm(formData: FormData, mode: ScheduleValidationMode) {
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const purpose = get("purpose");
  const description = get("description");
  const origin = get("origin");
  const destination = get("destination");
  const originCountryCode = get("originCountryCode").toUpperCase();
  const destinationCountryCode = get("destinationCountryCode").toUpperCase();
  const originCountry = findCountry(originCountryCode);
  const destinationCountry = findCountry(destinationCountryCode);
  const originPlaceId = get("originPlaceId") || null;
  const destinationPlaceId = get("destinationPlaceId") || null;
  const originLat = get("originLat") ? Number(get("originLat")) : null;
  const originLng = get("originLng") ? Number(get("originLng")) : null;
  const destLat = get("destLat") ? Number(get("destLat")) : null;
  const destLng = get("destLng") ? Number(get("destLng")) : null;
  const estimatedDistanceKm = get("estimatedDistanceKm") ? Number(get("estimatedDistanceKm")) : null;
  const distanceSource = get("distanceSource");
  const routeProvider = get("routeProvider");
  const passengerCount = Number(get("passengerCount"));
  const rawRequestedStart = get("requestedStart");
  const rawRequestedEnd = get("requestedEnd");
  const tripType: TripTypeOption =
    get("tripType") === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP";
  const priority: PriorityOption =
    get("priority") === "URGENT" ? "URGENT" : "STANDARD";
  const allowedVehicles: VehiclePreferenceOption[] = [
    "ANY",
    "SEDAN",
    "SUV_4X4",
    "MINIBUS",
    "BUS",
    "PICKUP_CARGO",
  ];
  const rawVeh = get("vehiclePreference") as VehiclePreferenceOption;
  const vehiclePreference = allowedVehicles.includes(rawVeh) ? rawVeh : "ANY";
  const contactName = get("contactName").slice(0, 120);
  const contactPhone = get("contactPhone").slice(0, 30);
  const cargoDetails = get("cargoDetails").slice(0, 300);
  const extraRequirements = get("extraRequirements").slice(0, 1000);
  const notes = get("notes").slice(0, 1000) || null;
  const confirmOverlap = formData.get("confirmOverlap") === "true";

  const fieldErrors: Record<string, string> = {};

  if (purpose.length < 3 || purpose.length > 200)
    fieldErrors.purpose = "Purpose must be between 3 and 200 characters.";
  if (description.length < 10 || description.length > 2000)
    fieldErrors.description =
      "Description must be between 10 and 2,000 characters.";
  if (origin.length < 2 || origin.length > 255)
    fieldErrors.origin = "Origin / pickup point is required (max 255 chars).";
  if (destination.length < 2 || destination.length > 255)
    fieldErrors.destination = "Destination is required (max 255 chars).";
  if (!originCountry) fieldErrors.originCountryCode = "Select a valid departure country.";
  if (!destinationCountry) fieldErrors.destinationCountryCode = "Select a valid destination country.";
  if (!originPlaceId || originLat === null || originLng === null)
    fieldErrors.origin = "Select a departure location from the suggestions.";
  if (!destinationPlaceId || destLat === null || destLng === null)
    fieldErrors.destination = "Select a destination location from the suggestions.";
  if (!estimatedDistanceKm || estimatedDistanceKm <= 0)
    fieldErrors.estimatedDistanceKm = "Calculate an estimated road distance before submitting.";
  if (distanceSource !== "MAP_CALCULATED" || routeProvider !== "OSRM")
    fieldErrors.estimatedDistanceKm = "The estimated distance must be calculated by the route provider.";
  if (
    !Number.isInteger(passengerCount) ||
    passengerCount < 1 ||
    passengerCount > 200
  )
    fieldErrors.passengerCount =
      "Passenger count must be a whole number (1–200).";

  const schedule = validateRequestSchedule({
    requestedStart: rawRequestedStart,
    requestedEnd: rawRequestedEnd,
    priority,
    mode,
  });
  const requestedStart = schedule.requestedStart;
  const requestedEnd = schedule.requestedEnd;
  if (schedule.errors.requestedStart) {
    fieldErrors.requestedStart = schedule.errors.requestedStart;
  }
  if (schedule.errors.requestedEnd) {
    fieldErrors.requestedEnd = schedule.errors.requestedEnd;
  }

  if (contactPhone && !/^[0-9+\-\s()]{7,30}$/.test(contactPhone))
    fieldErrors.contactPhone = "Enter a valid phone number (7–30 digits).";

  if (
    priority === "URGENT" &&
    extraRequirements.length < 5 &&
    description.length < 25
  )
    fieldErrors.extraRequirements = "Please state a brief urgency justification.";

  if (Object.keys(fieldErrors).length > 0 || !requestedStart || !requestedEnd) {
    return { fieldErrors, error: "Please fix the highlighted fields." };
  }

  return {
    data: {
      purpose,
      description,
      origin,
      destination,
      originCountryName: originCountry?.name ?? null,
      originCountryCode: originCountry?.code ?? null,
      originPlaceId,
      originLatitude: originLat,
      originLongitude: originLng,
      destinationCountryName: destinationCountry?.name ?? null,
      destinationCountryCode: destinationCountry?.code ?? null,
      destinationPlaceId,
      destinationLatitude: destLat,
      destinationLongitude: destLng,
      estimatedDistanceKm,
      distanceSource,
      routeProvider,
      routeCalculatedAt: estimatedDistanceKm ? new Date() : null,
      passengerCount,
      requestedStart,
      requestedEnd,
      notes,
      priority,
      confirmOverlap,
      specialRequirements: encodeSpecialRequirements({
        tripType,
        priority,
        vehiclePreference,
        contactName,
        contactPhone,
        cargoDetails,
        extraRequirements,
      }),
    },
  };
}

export async function createTransportationRequest(
  _prev: RequestActionState,
  formData: FormData,
): Promise<RequestActionState> {
  try {
    const rawDepartmentId = String(formData.get("departmentId") ?? "").trim();
    if (rawDepartmentId && !isUuid(rawDepartmentId)) {
      return { error: "Invalid department selection." };
    }

    const authRes = await requireDepartmentActionContext(
      PERMISSIONS.REQUESTS_CREATE,
      rawDepartmentId || null,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    if (rawDepartmentId && ctx.departmentId !== rawDepartmentId) {
      return {
        error: "You are not authorized to submit requests for the selected department.",
      };
    }

    await requirePermission(PERMISSIONS.REQUESTS_CREATE, {
      organizationId: ctx.organizationId,
      departmentId: ctx.departmentId,
    });

    const { data, fieldErrors, error } = validateRequestForm(formData, "create");
    if (!data) return { error, fieldErrors };

    const pendingCount = await prisma.transportationRequest.count({
      where: {
        organizationId: ctx.organizationId,
        departmentId: ctx.departmentId,
        requestedById: ctx.userId,
        status: "PENDING",
        deletedAt: null,
      },
    });
    if (pendingCount >= 10) {
      return {
        error: "You have reached the maximum of 10 open pending requests.",
      };
    }

    if (!data.confirmOverlap) {
      const overlap = await prisma.transportationRequest.findFirst({
        where: {
          organizationId: ctx.organizationId,
          departmentId: ctx.departmentId,
          requestedById: ctx.userId,
          status: { in: ["PENDING", "APPROVED"] },
          deletedAt: null,
          requestedStart: { lt: data.requestedEnd },
          requestedEnd: { gt: data.requestedStart },
        },
        select: { purpose: true, destination: true },
      });
      if (overlap) {
        return {
          overlapWarning: true,
          error: `Overlaps with your active request "${overlap.purpose}" (${overlap.destination}). Check "Confirm overlapping schedule" below to submit anyway.`,
        };
      }
    }

    const rawCategory = formData.get("category");

    const created = await prisma.$transaction(async (tx) => {
      // Server-side authoritative category + workflow resolution (ignores any client workflowId)
      const resolution = await resolveWorkflowForTransportationRequestSubmission({
        organizationId: ctx.organizationId,
        rawCategory:
          typeof rawCategory === "string" && rawCategory.trim().length > 0
            ? rawCategory
            : null,
        userId: ctx.userId,
        departmentId: ctx.departmentId,
        tx,
      });

      const req = await tx.transportationRequest.create({
        data: {
          organizationId: ctx.organizationId,
          departmentId: ctx.departmentId,
          requestedById: ctx.userId,
          category: resolution.category,
          purpose: data.purpose,
          description: data.description,
          origin: data.origin,
          destination: data.destination,
          originCountryName: data.originCountryName,
          originCountryCode: data.originCountryCode,
          originPlaceId: data.originPlaceId,
          originLatitude: data.originLatitude,
          originLongitude: data.originLongitude,
          destinationCountryName: data.destinationCountryName,
          destinationCountryCode: data.destinationCountryCode,
          destinationPlaceId: data.destinationPlaceId,
          destinationLatitude: data.destinationLatitude,
          destinationLongitude: data.destinationLongitude,
          estimatedDistanceKm: data.estimatedDistanceKm,
          distanceSource: data.distanceSource,
          routeProvider: data.routeProvider,
          routeCalculatedAt: data.routeCalculatedAt,
          passengerCount: data.passengerCount,
          requestedStart: data.requestedStart,
          requestedEnd: data.requestedEnd,
          specialRequirements: data.specialRequirements,
          notes: data.notes,
          status: "PENDING",
        },
        select: { id: true },
      });

      const requestSnapshot = {
        category: resolution.category,
        purpose: data.purpose,
        description: data.description,
        origin: data.origin,
        destination: data.destination,
        originCountryName: data.originCountryName,
        originCountryCode: data.originCountryCode,
        originPlaceId: data.originPlaceId,
        originLatitude: data.originLatitude,
        originLongitude: data.originLongitude,
        destinationCountryName: data.destinationCountryName,
        destinationCountryCode: data.destinationCountryCode,
        destinationPlaceId: data.destinationPlaceId,
        destinationLatitude: data.destinationLatitude,
        destinationLongitude: data.destinationLongitude,
        estimatedDistanceKm: data.estimatedDistanceKm,
        distanceSource: data.distanceSource,
        routeProvider: data.routeProvider,
        routeCalculatedAt: data.routeCalculatedAt,
        passengerCount: data.passengerCount,
        requestedStart: data.requestedStart.toISOString(),
        requestedEnd: data.requestedEnd.toISOString(),
        notes: data.notes,
      };

      const started = await startWorkflowInstance({
        organizationId: ctx.organizationId,
        workflowType: "TRANSPORTATION_REQUEST",
        category: resolution.category,
        initiatingRoleId: resolution.matchedInitiatingRoleId,
        entityType: "TRANSPORTATION_REQUEST",
        entityId: req.id,
        requesterId: ctx.userId,
        departmentId: ctx.departmentId,
        requestSnapshot,
        tx,
        resolvedWorkflow: resolution.workflow,
      });

      if (started.stageInstance && started.firstStage) {
        await notifyStageEntered({
          tx,
          organizationId: ctx.organizationId,
          instanceId: started.instance.id,
          stageInstanceId: started.stageInstance.id,
          stageId: started.firstStage.id,
          stageName: started.firstStage.name,
          stageOrder: started.firstStage.stageOrder,
          cycleNumber: started.cycle.cycleNumber,
          requesterId: ctx.userId,
          departmentId: ctx.departmentId,
          requestPurpose: data.purpose,
          requestEntityId: req.id,
          isResubmission: false,
        });
      } else if (started.outcome === "WORKFLOW_APPROVED") {
        await tx.transportationRequest.update({
          where: { id: req.id },
          data: {
            status: "APPROVED",
            reviewedById: null,
            reviewedAt: started.instance.completedAt ?? new Date(),
            rejectionReason: null,
          },
        });

        const currentMeta = decodeSpecialRequirements(data.specialRequirements);
        await notifyApprovalCompletedAndTransportHandover({
          tx,
          organizationId: ctx.organizationId,
          instanceId: started.instance.id,
          cycleNumber: started.cycle.cycleNumber,
          actorName: "System (automatic self-approval prevention)",
          requesterId: ctx.userId,
          departmentId: ctx.departmentId,
          departmentName: ctx.departmentName,
          requestPurpose: data.purpose,
          origin: data.origin,
          destination: data.destination,
          passengerCount: data.passengerCount,
          isUrgent: currentMeta.priority === "URGENT",
          requestEntityId: req.id,
          comment:
            "All workflow stages were automatically skipped to prevent requester self-approval.",
        });
      }

      return req;
    });

    revalidateDepartmentPaths(created.id);
    return { ok: true, requestId: created.id, message: "Request submitted." };
  } catch (err: unknown) {
    console.error("createTransportationRequest failed:", err);
    return {
      error: getActionErrorMessage(
        err,
        "Could not submit your transportation request. Please try again.",
      ),
    };
  }
}

export async function updateTransportationRequest(
  _prev: RequestActionState,
  formData: FormData,
): Promise<RequestActionState> {
  try {
    const authRes = await requireDepartmentActionContext(
      PERMISSIONS.REQUESTS_CREATE,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    const requestId = String(formData.get("requestId") ?? "").trim();
    if (!isUuid(requestId)) return { error: "Invalid request ID." };

    const { data, fieldErrors, error } = validateRequestForm(formData, "edit");
    if (!data) return { error, fieldErrors };

    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.transportationRequest.findFirst({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          requestedById: ctx.userId,
          deletedAt: null,
        },
        select: {
          id: true,
          departmentId: true,
          status: true,
          deletedAt: true,
        },
      });

      if (!existing) {
        return {
          ok: false as const,
          error:
            "This request was not found or was moved to the Archive.",
        };
      }

      await requirePermission(PERMISSIONS.REQUESTS_CREATE, {
        organizationId: ctx.organizationId,
        departmentId: existing.departmentId,
      });

      const workflowInstance = await tx.approvalWorkflowInstance.findFirst({
        where: {
          organizationId: ctx.organizationId,
          entityType: "TRANSPORTATION_REQUEST",
          entityId: requestId,
        },
        select: { id: true, status: true },
      });

      if (workflowInstance) {
        return {
          ok: false as const,
          error:
            existing.status === "CHANGES_REQUESTED"
              ? "Please use the Resubmit Request workflow to submit changes after a reviewer requests revisions."
              : "Editing is locked once an approval workflow has started.",
        };
      }

      if (
        !canDirectUpdateTransportationRequest(
          existing.status,
          existing.deletedAt,
          Boolean(workflowInstance),
        )
      ) {
        return {
          ok: false as const,
          error:
            "This request has already been reviewed or cancelled and cannot be edited.",
        };
      }

      const updated = await tx.transportationRequest.updateMany({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          departmentId: existing.departmentId,
          requestedById: ctx.userId,
          status: "PENDING",
          deletedAt: null,
        },
        data: {
          purpose: data.purpose,
          description: data.description,
          origin: data.origin,
          destination: data.destination,
          originCountryName: data.originCountryName,
          originCountryCode: data.originCountryCode,
          originPlaceId: data.originPlaceId,
          originLatitude: data.originLatitude,
          originLongitude: data.originLongitude,
          destinationCountryName: data.destinationCountryName,
          destinationCountryCode: data.destinationCountryCode,
          destinationPlaceId: data.destinationPlaceId,
          destinationLatitude: data.destinationLatitude,
          destinationLongitude: data.destinationLongitude,
          estimatedDistanceKm: data.estimatedDistanceKm,
          distanceSource: data.distanceSource,
          routeProvider: data.routeProvider,
          routeCalculatedAt: data.routeCalculatedAt,
          passengerCount: data.passengerCount,
          requestedStart: data.requestedStart,
          requestedEnd: data.requestedEnd,
          specialRequirements: data.specialRequirements,
          notes: data.notes,
        },
      });

      if (updated.count === 0) {
        return {
          ok: false as const,
          error:
            "This request was already reviewed, cancelled, or moved to the Archive.",
        };
      }

      return { ok: true as const };
    });

    if (!outcome.ok) return { error: outcome.error };

    revalidateDepartmentPaths(requestId);
    return {
      ok: true,
      requestId,
      message: "Transportation request updated.",
    };
  } catch (err: unknown) {
    console.error("updateTransportationRequest failed:", err);
    return {
      error: getActionErrorMessage(
        err,
        "Could not save your changes. Please try again.",
      ),
    };
  }
}

export async function cancelTransportationRequest(
  _prev: RequestActionState,
  formData: FormData,
): Promise<RequestActionState> {
  try {
    const authRes = await requireDepartmentActionContext(
      PERMISSIONS.REQUESTS_CANCEL,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    await requirePermission(PERMISSIONS.REQUESTS_CANCEL, {
      organizationId: ctx.organizationId,
      departmentId: ctx.departmentId,
    });

    const requestId = String(formData.get("requestId") ?? "").trim();
    const cancellationReason = String(
      formData.get("cancellationReason") ?? "",
    ).trim();
    if (!isUuid(requestId)) return { error: "Invalid request ID." };
    if (cancellationReason.length < 5 || cancellationReason.length > 500) {
      return {
        error: "Please enter a cancellation reason (5–500 characters).",
      };
    }

    const res = await prisma.$transaction(async (tx) => {
      await lockTransportationRequestRow(tx, ctx.organizationId, requestId);

      const req = await tx.transportationRequest.findFirst({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          departmentId: ctx.departmentId,
          requestedById: ctx.userId,
          deletedAt: null,
        },
        include: {
          trip: { select: { id: true, status: true, vehicleId: true, notes: true } },
        },
      });

      if (!req) return { ok: false as const, error: "Request not found." };
      if (!canCancelStatus(req.status, req.trip?.status, req.deletedAt)) {
        return {
          ok: false as const,
          error: `Cannot cancel request when status is ${req.status}${req.trip ? ` (Trip: ${req.trip.status})` : ""}.`,
        };
      }

      if (req.trip) {
        await lockTripRow(tx, ctx.organizationId, req.trip.id);
        await lockVehicleRows(tx, ctx.organizationId, [req.trip.vehicleId]);
      }

      const updated = await tx.transportationRequest.updateMany({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          departmentId: ctx.departmentId,
          requestedById: ctx.userId,
          status: req.status,
          deletedAt: null,
        },
        data: { status: "CANCELLED", cancellationReason },
      });

      if (updated.count === 0) {
        return {
          ok: false as const,
          error: "Request status changed concurrently. Please refresh.",
        };
      }

      // If there is an in-flight workflow instance, cancel it atomically
      const workflowInstance = await tx.approvalWorkflowInstance.findFirst({
        where: {
          organizationId: ctx.organizationId,
          entityType: "TRANSPORTATION_REQUEST",
          entityId: requestId,
        },
      });

      if (
        workflowInstance &&
        workflowInstance.status !== "APPROVED" &&
        workflowInstance.status !== "REJECTED" &&
        workflowInstance.status !== "CANCELLED"
      ) {
        await cancelWorkflowInstance({
          organizationId: ctx.organizationId,
          instanceId: workflowInstance.id,
          actorId: ctx.userId,
          reason: cancellationReason,
          tx,
        });
      }

      if (req.trip?.status === "SCHEDULED") {
        const updatedNotes = await recordTripStatusHistory({
          tx,
          organizationId: ctx.organizationId,
          tripId: req.trip.id,
          changedById: ctx.userId,
          actorName: ctx.userName,
          previousStatus: "SCHEDULED",
          newStatus: "CANCELLED",
          actionLabel: "CANCELLED_BY_REQUESTER",
          detail: `Request cancelled by ${ctx.userName}: ${cancellationReason}`,
          reason: cancellationReason,
          existingNotes: req.trip.notes,
        });

        await tx.trip.update({
          where: { id: req.trip.id },
          data: {
            status: "CANCELLED",
            notes: updatedNotes,
          },
        });
        await recalculateVehicleAvailabilityInTx(
          tx,
          ctx.organizationId,
          req.trip.vehicleId,
        );
        await tx.alert.create({
          data: {
            organizationId: ctx.organizationId,
            tripId: req.trip.id,
            vehicleId: req.trip.vehicleId,
            alertType: "APPROVED_REQUEST_CANCELLED",
            severity: "WARNING",
            title: `Approved Trip Cancelled: ${req.purpose}`.slice(0, 200),
            message: `${ctx.userName} (${ctx.departmentName}) cancelled scheduled trip (${req.origin} → ${req.destination}). Reason: ${cancellationReason}`,
            status: "OPEN",
            occurredAt: new Date(),
          },
        });
      }

      return { ok: true as const };
    });

    if (!res.ok) return { error: res.error };

    revalidateDepartmentPaths(requestId);
    return { ok: true, requestId, message: "Request cancelled." };
  } catch (err: unknown) {
    console.error("cancelTransportationRequest failed:", err);
    return {
      error: getActionErrorMessage(
        err,
        "Could not cancel the request. Please try again.",
      ),
    };
  }
}

export async function resubmitTransportationRequest(
  _prev: RequestActionState,
  formData: FormData,
): Promise<RequestActionState> {
  try {
    const authRes = await requireDepartmentActionContext(
      PERMISSIONS.REQUESTS_CREATE,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    const requestId = String(formData.get("requestId") ?? "").trim();
    if (!isUuid(requestId)) return { error: "Invalid request ID." };

    const comment = String(
      formData.get("comment") ?? formData.get("resubmitComment") ?? "",
    ).trim();

    const { data, fieldErrors, error } = validateRequestForm(formData, "resubmit");
    if (!data) return { error, fieldErrors };

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.transportationRequest.findFirst({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          requestedById: ctx.userId,
          deletedAt: null,
        },
        include: {
          department: { select: { name: true } },
        },
      });

      if (!existing) {
        return { ok: false as const, error: "Transportation request not found." };
      }

      await requirePermission(PERMISSIONS.REQUESTS_CREATE, {
        organizationId: ctx.organizationId,
        departmentId: existing.departmentId,
      });

      if (existing.status !== "CHANGES_REQUESTED") {
        return {
          ok: false as const,
          error: `Cannot resubmit request with status "${existing.status}". Request must be in CHANGES_REQUESTED status.`,
        };
      }

      const workflowInstance = await tx.approvalWorkflowInstance.findFirst({
        where: {
          organizationId: ctx.organizationId,
          entityType: "TRANSPORTATION_REQUEST",
          entityId: requestId,
        },
        include: {
          workflowVersion: {
            include: { initiatingRoles: true },
          },
        },
      });

      if (!workflowInstance) {
        return {
          ok: false as const,
          error: "No approval workflow instance found for this request.",
        };
      }

      const initCheck = await evaluateInitiatorEligibility({
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        departmentId: existing.departmentId,
        restrictToInitiatingRoles:
          workflowInstance.workflowVersion.restrictToInitiatingRoles,
        initiatingRoleIds:
          workflowInstance.workflowVersion.initiatingRoles.map((r) => r.roleId),
        tx,
      });

      if (!initCheck.eligible) {
        return {
          ok: false as const,
          error:
            initCheck.reason ??
            "Your role is not authorized to resubmit this workflow request.",
        };
      }

      const existingMeta = decodeSpecialRequirements(existing.specialRequirements);
      const nextMeta = decodeSpecialRequirements(data.specialRequirements);
      const mergedSpecialRequirements = encodeSpecialRequirements({
        ...nextMeta,
        adminReviewNote: existingMeta.adminReviewNote || "",
        transportFlagReason: "",
        transportChangeReason: "",
      });

      // Category remains locked to existing.category during resubmission
      await tx.transportationRequest.update({
        where: { id: requestId },
        data: {
          purpose: data.purpose,
          description: data.description,
          origin: data.origin,
          destination: data.destination,
          originCountryName: data.originCountryName,
          originCountryCode: data.originCountryCode,
          originPlaceId: data.originPlaceId,
          originLatitude: data.originLatitude,
          originLongitude: data.originLongitude,
          destinationCountryName: data.destinationCountryName,
          destinationCountryCode: data.destinationCountryCode,
          destinationPlaceId: data.destinationPlaceId,
          destinationLatitude: data.destinationLatitude,
          destinationLongitude: data.destinationLongitude,
          estimatedDistanceKm: data.estimatedDistanceKm,
          distanceSource: data.distanceSource,
          routeProvider: data.routeProvider,
          routeCalculatedAt: data.routeCalculatedAt,
          passengerCount: data.passengerCount,
          requestedStart: data.requestedStart,
          requestedEnd: data.requestedEnd,
          specialRequirements: mergedSpecialRequirements,
          notes: data.notes,
          status: "PENDING",
        },
      });

      const requestSnapshot = {
        category: existing.category,
        purpose: data.purpose,
        description: data.description,
        origin: data.origin,
        destination: data.destination,
        passengerCount: data.passengerCount,
        requestedStart: data.requestedStart.toISOString(),
        requestedEnd: data.requestedEnd.toISOString(),
        notes: data.notes,
      };

      const resubmitted = await resubmitWorkflowInstance({
        organizationId: ctx.organizationId,
        instanceId: workflowInstance.id,
        requesterId: ctx.userId,
        comment: comment || undefined,
        requestSnapshot,
        tx,
      });

      if (resubmitted.stageInstance && resubmitted.firstStage) {
        await notifyStageEntered({
          tx,
          organizationId: ctx.organizationId,
          instanceId: workflowInstance.id,
          stageInstanceId: resubmitted.stageInstance.id,
          stageId: resubmitted.firstStage.id,
          stageName: resubmitted.firstStage.name,
          stageOrder: resubmitted.firstStage.stageOrder,
          cycleNumber: resubmitted.cycle.cycleNumber,
          requesterId: ctx.userId,
          departmentId: existing.departmentId,
          requestPurpose: data.purpose,
          requestEntityId: requestId,
          isResubmission: true,
        });
      } else if (resubmitted.outcome === "WORKFLOW_APPROVED") {
        await tx.transportationRequest.update({
          where: { id: requestId },
          data: {
            status: "APPROVED",
            reviewedById: null,
            reviewedAt: resubmitted.instance.completedAt ?? new Date(),
            rejectionReason: null,
          },
        });

        const dept = await tx.department.findUnique({
          where: { id: existing.departmentId },
          select: { name: true },
        });
        const currentMeta = decodeSpecialRequirements(mergedSpecialRequirements);
        await notifyApprovalCompletedAndTransportHandover({
          tx,
          organizationId: ctx.organizationId,
          instanceId: workflowInstance.id,
          cycleNumber: resubmitted.cycle.cycleNumber,
          actorName: "System (automatic self-approval prevention)",
          requesterId: ctx.userId,
          departmentId: existing.departmentId,
          departmentName: dept?.name ?? "Department",
          requestPurpose: data.purpose,
          origin: data.origin,
          destination: data.destination,
          passengerCount: data.passengerCount,
          isUrgent: currentMeta.priority === "URGENT",
          requestEntityId: requestId,
          comment:
            "All workflow stages were automatically skipped to prevent requester self-approval.",
        });
      }

      return { ok: true as const };
    });

    if (!result.ok) return { error: result.error };

    revalidateDepartmentPaths(requestId);
    return {
      ok: true,
      requestId,
      message: "Transportation request resubmitted for approval.",
    };
  } catch (err: unknown) {
    console.error("resubmitTransportationRequest failed:", err);
    return {
      error: getActionErrorMessage(
        err,
        "Could not resubmit your request. Please try again.",
      ),
    };
  }
}

export async function softDeleteTransportationRequest(
  arg1?: RequestActionState | FormData | string,
  arg2?: FormData,
): Promise<RequestActionState> {
  try {
    const authRes = await requireDepartmentActionContext(
      PERMISSIONS.REQUESTS_CANCEL,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    const requestId = extractRequestId(arg1, arg2);
    if (!isUuid(requestId)) return { error: "Invalid request ID." };

    const outcome = await prisma.$transaction(async (tx) => {
      const req = await tx.transportationRequest.findFirst({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          requestedById: ctx.userId,
          deletedAt: null,
        },
        include: { trip: { select: { status: true } } },
      });

      if (!req) {
        return {
          ok: false as const,
          error: "Request not found or already in the Archive.",
        };
      }

      await requirePermission(PERMISSIONS.REQUESTS_CANCEL, {
        organizationId: ctx.organizationId,
        departmentId: req.departmentId,
      });

      if (!canSoftDeleteStatus(req.status, req.trip?.status, req.deletedAt)) {
        return {
          ok: false as const,
          error:
            "Approved requests with a scheduled or active trip must be cancelled before moving to the Archive.",
        };
      }

      // Prevent orphaned active workflow instances upon soft-delete
      const workflowInstance = await tx.approvalWorkflowInstance.findFirst({
        where: {
          organizationId: ctx.organizationId,
          entityType: "TRANSPORTATION_REQUEST",
          entityId: requestId,
        },
      });

      if (
        workflowInstance &&
        workflowInstance.status !== "APPROVED" &&
        workflowInstance.status !== "REJECTED" &&
        workflowInstance.status !== "CANCELLED"
      ) {
        await cancelWorkflowInstance({
          organizationId: ctx.organizationId,
          instanceId: workflowInstance.id,
          actorId: ctx.userId,
          reason: "Request moved to Archive.",
          tx,
        });
      }

      const nextStatus =
        req.status === "PENDING" || req.status === "CHANGES_REQUESTED"
          ? "CANCELLED"
          : req.status;

      const updated = await tx.transportationRequest.updateMany({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          departmentId: req.departmentId,
          requestedById: ctx.userId,
          deletedAt: null,
        },
        data: {
          deletedAt: new Date(),
          status: nextStatus,
        },
      });

      if (updated.count === 0) {
        return {
          ok: false as const,
          error: "Could not move request to the Archive. Please refresh.",
        };
      }

      return { ok: true as const };
    });

    if (!outcome.ok) return { error: outcome.error };

    revalidateDepartmentPaths(requestId);
    return {
      ok: true,
      requestId,
      message: "Request moved to the Archive.",
    };
  } catch (err: unknown) {
    console.error("softDeleteTransportationRequest failed:", err);
    return {
      error: getActionErrorMessage(
        err,
        "Failed to move request to the Archive. Please try again.",
      ),
    };
  }
}

export async function restoreTransportationRequest(
  arg1?: RequestActionState | FormData | string,
  arg2?: FormData,
): Promise<RequestActionState> {
  try {
    const authRes = await requireDepartmentActionContext(
      PERMISSIONS.REQUESTS_CREATE,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    const requestId = extractRequestId(arg1, arg2);
    if (!isUuid(requestId)) return { error: "Invalid request ID." };

    const authContext = await getAuthorizationContext();
    if (!authContext || authContext.organizationId !== ctx.organizationId) {
      return { error: "You are not authorized to restore requests." };
    }

    const existing = await prisma.transportationRequest.findFirst({
      where: {
        id: requestId,
        organizationId: ctx.organizationId,
        deletedAt: { not: null },
      },
      select: {
        id: true,
        organizationId: true,
        departmentId: true,
        requestedById: true,
      },
    });

    if (!existing) {
      return { error: "Request was not found in your Archive." };
    }

    if (!canUserRestoreTransportationRequest(authContext, existing)) {
      return {
        error: "You are not authorized to restore this transportation request.",
      };
    }

    const updated = await prisma.transportationRequest.updateMany({
      where: {
        id: requestId,
        organizationId: ctx.organizationId,
        departmentId: existing.departmentId,
        requestedById: ctx.userId,
        deletedAt: { not: null },
      },
      data: { deletedAt: null },
    });

    if (updated.count === 0) {
      return { error: "Request was not found in your Archive." };
    }

    revalidateDepartmentPaths(requestId);
    return {
      ok: true,
      requestId,
      message: "Request restored from the Archive.",
    };
  } catch (err: unknown) {
    console.error("restoreTransportationRequest failed:", err);
    return {
      error: getActionErrorMessage(
        err,
        "Failed to restore request. Please try again.",
      ),
    };
  }
}

export async function permanentlyDeleteTransportationRequest(
  arg1?: RequestActionState | FormData | string,
  arg2?: FormData,
): Promise<RequestActionState> {
  try {
    let authContext = null;
    try {
      authContext = await getAuthorizationContext();
    } catch {
      authContext = null;
    }

    if (!authContext) {
      return {
        error: "You are not authorized to delete transportation requests.",
      };
    }

    const requestId = extractRequestId(arg1, arg2);

    const res = await executePermanentDeleteTransportationRequest({
      requestId,
      authContext,
    });

    if (!res.ok) {
      return { error: res.error };
    }

    revalidateDepartmentPaths(res.requestId);
    return {
      ok: true,
      requestId: res.requestId,
      deletedPermanently: true,
      message: "Transportation request permanently deleted.",
    };
  } catch (err: unknown) {
    console.error("permanentlyDeleteTransportationRequest failed:", err);
    return {
      error: getActionErrorMessage(
        err,
        "Failed to permanently delete transportation request. Please try again.",
      ),
    };
  }
}

export async function emptyDepartmentRecycleBin(
  _prev?: RequestActionState,
  _formData?: FormData,
): Promise<RequestActionState> {
  // Policy Issue #49: The permission catalog has no dedicated request-delete permission (requests:delete).
  // Cancellation authority (REQUESTS_CANCEL) must not be assumed to grant permanent deletion authority.
  // Emptying the department recycle bin is disabled for department users until an explicit organization data retention policy is approved.
  // Rejection occurs immediately before any database reads, writes, transactions, mutations, or side effects.
  return {
    error:
      "Emptying the department recycle bin is disabled pending organization data retention policy approval.",
  };
}
