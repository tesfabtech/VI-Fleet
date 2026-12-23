import "server-only";

import { randomUUID } from "node:crypto";
import type {
  AlertSeverity,
  GeofenceEventType,
  GeofencePositionStatus,
  GeofencePurpose,
  GeofenceRestrictionRule,
  GeofenceStatus,
  GeofenceVehicleScope,
  Prisma,
} from "@prisma/client";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/driver-trip/types";
import type { AlertFocusDTO } from "@/lib/gps/deep-link";
import { GPS_CONFIG } from "@/lib/gps/validation";
import { prisma } from "@/lib/prisma";
import {
  classifyPointInPolygon,
  validateGeofencePolygon,
  type GeoJsonPolygonGeometry,
} from "./geometry";
import {
  GEOFENCE_NAME_MAX_LENGTH,
  type CreateGeofenceInput,
  type GeofenceAlertSeverityValue,
  type GeofenceDTO,
  type GeofenceEventDTO,
  type GeofenceEventFilters,
  type GeofenceListFilters,
  type GeofencePurposeValue,
  type GeofenceRestrictionRuleValue,
  type GeofenceStatusValue,
  type GeofenceVehicleScopeValue,
  type GeofenceVehicleSelectorItem,
  type PaginatedGeofenceEventsResult,
  type UpdateGeofenceInput,
} from "./types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_PURPOSES: readonly GeofencePurposeValue[] = [
  "OPERATIONAL",
  "RESTRICTED",
];
const ALLOWED_RESTRICTION_RULES: readonly GeofenceRestrictionRuleValue[] = [
  "NO_ENTRY",
  "NO_EXIT",
];
const ALLOWED_VEHICLE_SCOPES: readonly GeofenceVehicleScopeValue[] = [
  "ALL_ORGANIZATION_VEHICLES",
  "SELECTED_VEHICLES",
];
const ALLOWED_STATUSES: readonly GeofenceStatusValue[] = ["ACTIVE", "INACTIVE"];
const ALLOWED_SEVERITIES: readonly GeofenceAlertSeverityValue[] = [
  "INFO",
  "WARNING",
  "CRITICAL",
];

function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function normalizeName(value: unknown): string {
  if (typeof value !== "string") {
    throw new ValidationError("Geofence name is required.");
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new ValidationError("Geofence name cannot be empty.");
  }
  if (trimmed.length > GEOFENCE_NAME_MAX_LENGTH) {
    throw new ValidationError(
      `Geofence name cannot exceed ${GEOFENCE_NAME_MAX_LENGTH} characters.`,
    );
  }
  return trimmed;
}

function normalizeDescription(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new ValidationError("Geofence description must be text.");
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeBoolean(value: unknown, fieldLabel: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") {
    throw new ValidationError(`${fieldLabel} must be a boolean.`);
  }
  return value;
}

function normalizeVehicleIdsInput(rawIds: unknown): string[] {
  if (rawIds === undefined || rawIds === null) return [];
  if (!Array.isArray(rawIds)) {
    throw new ValidationError("assignedVehicleIds must be an array of vehicle IDs.");
  }
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of rawIds) {
    if (!isValidUuid(item)) {
      throw new ValidationError(`Invalid vehicle ID "${String(item)}".`);
    }
    if (!seen.has(item)) {
      seen.add(item);
      deduped.push(item);
    }
  }
  return deduped;
}

interface NormalizedGeofenceConfig {
  name: string;
  description: string | null;
  geometry: GeoJsonPolygonGeometry;
  status: GeofenceStatus;
  purpose: GeofencePurpose;
  restrictionRule: GeofenceRestrictionRule | null;
  vehicleScope: GeofenceVehicleScope;
  assignedVehicleIds: string[];
  alertOnEntry: boolean;
  alertOnExit: boolean;
  violationAlertEnabled: boolean;
  violationAlertSeverity: AlertSeverity;
}

function validateAndNormalizeConfig(
  raw: {
    name: unknown;
    description: unknown;
    geometry: unknown;
    status: unknown;
    purpose: unknown;
    restrictionRule: unknown;
    vehicleScope: unknown;
    assignedVehicleIds: unknown;
    alertOnEntry: unknown;
    alertOnExit: unknown;
    violationAlertEnabled: unknown;
    violationAlertSeverity: unknown;
  },
): NormalizedGeofenceConfig {
  const name = normalizeName(raw.name);
  const description = normalizeDescription(raw.description);

  const geomResult = validateGeofencePolygon(raw.geometry);
  if (!geomResult.ok) {
    throw new ValidationError(geomResult.error);
  }

  const statusRaw = raw.status ?? "ACTIVE";
  if (typeof statusRaw !== "string" || !ALLOWED_STATUSES.includes(statusRaw as GeofenceStatusValue)) {
    throw new ValidationError("Geofence status must be ACTIVE or INACTIVE.");
  }

  const purposeRaw = raw.purpose;
  if (
    typeof purposeRaw !== "string" ||
    !ALLOWED_PURPOSES.includes(purposeRaw as GeofencePurposeValue)
  ) {
    throw new ValidationError("Geofence purpose must be OPERATIONAL or RESTRICTED.");
  }
  const purpose = purposeRaw as GeofencePurpose;

  let restrictionRule: GeofenceRestrictionRule | null = null;
  if (purpose === "OPERATIONAL") {
    if (raw.restrictionRule !== undefined && raw.restrictionRule !== null && raw.restrictionRule !== "") {
      throw new ValidationError(
        "Operational geofences must not have a restrictionRule.",
      );
    }
    restrictionRule = null;
  } else {
    if (
      typeof raw.restrictionRule !== "string" ||
      !ALLOWED_RESTRICTION_RULES.includes(raw.restrictionRule as GeofenceRestrictionRuleValue)
    ) {
      throw new ValidationError(
        "Restricted geofences require restrictionRule to be NO_ENTRY or NO_EXIT.",
      );
    }
    restrictionRule = raw.restrictionRule as GeofenceRestrictionRule;
  }

  const scopeRaw = raw.vehicleScope ?? "ALL_ORGANIZATION_VEHICLES";
  if (
    typeof scopeRaw !== "string" ||
    !ALLOWED_VEHICLE_SCOPES.includes(scopeRaw as GeofenceVehicleScopeValue)
  ) {
    throw new ValidationError(
      "vehicleScope must be ALL_ORGANIZATION_VEHICLES or SELECTED_VEHICLES.",
    );
  }
  const vehicleScope = scopeRaw as GeofenceVehicleScope;

  const assignedVehicleIds =
    vehicleScope === "SELECTED_VEHICLES"
      ? normalizeVehicleIdsInput(raw.assignedVehicleIds)
      : [];

  if (vehicleScope === "SELECTED_VEHICLES" && assignedVehicleIds.length === 0) {
    throw new ValidationError(
      "Select at least one vehicle when vehicleScope is SELECTED_VEHICLES.",
    );
  }

  const alertOnEntry = normalizeBoolean(raw.alertOnEntry, "alertOnEntry", true);
  const alertOnExit = normalizeBoolean(raw.alertOnExit, "alertOnExit", true);
  const violationAlertEnabled = normalizeBoolean(
    raw.violationAlertEnabled,
    "violationAlertEnabled",
    true,
  );

  const severityRaw = raw.violationAlertSeverity ?? "CRITICAL";
  if (
    typeof severityRaw !== "string" ||
    !ALLOWED_SEVERITIES.includes(severityRaw as GeofenceAlertSeverityValue)
  ) {
    throw new ValidationError(
      "violationAlertSeverity must be INFO, WARNING, or CRITICAL.",
    );
  }

  return {
    name,
    description,
    geometry: geomResult.geometry,
    status: statusRaw as GeofenceStatus,
    purpose,
    restrictionRule,
    vehicleScope,
    assignedVehicleIds,
    alertOnEntry,
    alertOnExit,
    violationAlertEnabled,
    violationAlertSeverity: severityRaw as AlertSeverity,
  };
}

/**
 * Verifies every vehicle ID belongs to `organizationId` and is not deleted.
 */
async function assertOrganizationVehiclesExistInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleIds: string[],
): Promise<void> {
  if (vehicleIds.length === 0) return;

  const matched = await tx.vehicle.findMany({
    where: {
      organizationId,
      id: { in: vehicleIds },
      deletedAt: null,
    },
    select: { id: true },
  });

  if (matched.length !== vehicleIds.length) {
    const foundSet = new Set(matched.map((m) => m.id));
    const missing = vehicleIds.filter((id) => !foundSet.has(id));
    throw new ValidationError(
      `Selected vehicle(s) do not belong to this organization or were deleted: ${missing.join(", ")}`,
    );
  }
}

interface LatestEligibleFix {
  vehicleId: string;
  lat: number;
  lng: number;
  recordedAt: Date;
}

/**
 * Resolves each vehicle's latest credible official GPS fix (<= MAX_CREDIBLE_ACCURACY_METERS,
 * excluding SMARTPHONE sources) for zero-false-alert re-baselining.
 */
async function resolveLatestEligibleVehicleFixesInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleIds: string[],
): Promise<Map<string, LatestEligibleFix>> {
  const result = new Map<string, LatestEligibleFix>();
  if (vehicleIds.length === 0) return result;

  const states = await tx.vehicleTrackingState.findMany({
    where: {
      organizationId,
      vehicleId: { in: vehicleIds },
    },
    select: {
      vehicleId: true,
      latitude: true,
      longitude: true,
      accuracy: true,
      lastRecordedAt: true,
    },
  });

  for (const st of states) {
    if (st.latitude === null || st.longitude === null || st.lastRecordedAt === null) {
      continue;
    }
    const accuracyNum = st.accuracy !== null ? Number(st.accuracy) : null;
    if (
      accuracyNum !== null &&
      accuracyNum > GPS_CONFIG.MAX_CREDIBLE_ACCURACY_METERS
    ) {
      continue;
    }
    result.set(st.vehicleId, {
      vehicleId: st.vehicleId,
      lat: Number(st.latitude),
      lng: Number(st.longitude),
      recordedAt: st.lastRecordedAt,
    });
  }

  // Fallback / reconciliation against latest official GPSLocation rows for vehicles
  // whose VehicleTrackingState was unset or lagged behind a direct GPSLocation write.
  const latestLocations = await tx.$queryRaw<
    Array<{
      vehicle_id: string;
      latitude: Prisma.Decimal;
      longitude: Prisma.Decimal;
      recorded_at: Date;
    }>
  >`
    SELECT DISTINCT ON ("vehicle_id")
      "vehicle_id",
      "latitude",
      "longitude",
      "recorded_at"
    FROM "gps_locations"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "vehicle_id" = ANY(${vehicleIds}::uuid[])
      AND "source_type" <> 'SMARTPHONE'::"GPSSourceType"
      AND ("accuracy" IS NULL OR "accuracy" <= ${GPS_CONFIG.MAX_CREDIBLE_ACCURACY_METERS})
    ORDER BY "vehicle_id" ASC, "recorded_at" DESC, "id" DESC
  `;

  for (const loc of latestLocations) {
    const existing = result.get(loc.vehicle_id);
    if (!existing || loc.recorded_at.getTime() > existing.recordedAt.getTime()) {
      result.set(loc.vehicle_id, {
        vehicleId: loc.vehicle_id,
        lat: Number(loc.latitude),
        lng: Number(loc.longitude),
        recordedAt: loc.recorded_at,
      });
    }
  }

  return result;
}

async function resolveTargetVehicleIdsInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleScope: GeofenceVehicleScope,
  assignedVehicleIds: string[],
): Promise<string[]> {
  if (vehicleScope === "SELECTED_VEHICLES") {
    return [...assignedVehicleIds].sort();
  }

  const orgVehicles = await tx.vehicle.findMany({
    where: {
      organizationId,
      deletedAt: null,
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });

  return orgVehicles.map((v) => v.id);
}

/**
 * Re-baselines GeofenceVehicleState rows for `targetVehicleIds` from their latest eligible
 * GPS fixes (or UNKNOWN if none exist), without emitting any retroactive events or alerts.
 */
export async function rebaselineGeofenceStatesInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  geofenceId: string,
  polygon: GeoJsonPolygonGeometry,
  targetVehicleIds: string[],
): Promise<void> {
  if (targetVehicleIds.length === 0) return;

  const sortedIds = Array.from(new Set(targetVehicleIds)).sort();

  for (const vehicleId of sortedIds) {
    await tx.$executeRaw`
      INSERT INTO "geofence_vehicle_states" (
        "id",
        "organization_id",
        "geofence_id",
        "vehicle_id",
        "position_status",
        "updated_at"
      )
      VALUES (
        ${randomUUID()}::uuid,
        ${organizationId}::uuid,
        ${geofenceId}::uuid,
        ${vehicleId}::uuid,
        'UNKNOWN'::"GeofencePositionStatus",
        NOW()
      )
      ON CONFLICT ("organization_id", "geofence_id", "vehicle_id") DO NOTHING
    `;
  }

  // Deterministic row locking order matching GPS evaluation
  await tx.$queryRaw`
    SELECT "id"
    FROM "geofence_vehicle_states"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "geofence_id" = ${geofenceId}::uuid
      AND "vehicle_id" = ANY(${sortedIds}::uuid[])
    ORDER BY "organization_id" ASC, "geofence_id" ASC, "vehicle_id" ASC
    FOR UPDATE
  `;

  const latestFixes = await resolveLatestEligibleVehicleFixesInTx(
    tx,
    organizationId,
    sortedIds,
  );

  for (const vehicleId of sortedIds) {
    const fix = latestFixes.get(vehicleId);
    const nextStatus: GeofencePositionStatus = fix
      ? classifyPointInPolygon({ lng: fix.lng, lat: fix.lat }, polygon)
      : "UNKNOWN";

    await tx.geofenceVehicleState.update({
      where: {
        organizationId_geofenceId_vehicleId: {
          organizationId,
          geofenceId,
          vehicleId,
        },
      },
      data: {
        positionStatus: nextStatus,
        lastEvaluatedAt: fix ? fix.recordedAt : null,
        lastEvaluatedLat: fix ? fix.lat : null,
        lastEvaluatedLng: fix ? fix.lng : null,
      },
    });
  }
}

function mapGeofenceRecordToDto(record: {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  geometry: Prisma.JsonValue;
  status: GeofenceStatus;
  purpose: GeofencePurpose;
  restrictionRule: GeofenceRestrictionRule | null;
  vehicleScope: GeofenceVehicleScope;
  alertOnEntry: boolean;
  alertOnExit: boolean;
  violationAlertEnabled: boolean;
  violationAlertSeverity: AlertSeverity;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  vehicleAssignments: Array<{
    vehicle: {
      id: string;
      registrationNumber: string;
      make: string | null;
      model: string | null;
      status: string;
    };
  }>;
  _count: {
    events: number;
    vehicleStates: number;
  };
}): GeofenceDTO {
  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    description: record.description,
    geometry: record.geometry as unknown as GeoJsonPolygonGeometry,
    status: record.status,
    purpose: record.purpose,
    restrictionRule: record.restrictionRule,
    vehicleScope: record.vehicleScope,
    assignedVehicles: record.vehicleAssignments.map((a) => ({
      vehicleId: a.vehicle.id,
      registrationNumber: a.vehicle.registrationNumber,
      make: a.vehicle.make,
      model: a.vehicle.model,
      status: a.vehicle.status,
    })),
    alertOnEntry: record.alertOnEntry,
    alertOnExit: record.alertOnExit,
    violationAlertEnabled: record.violationAlertEnabled,
    violationAlertSeverity: record.violationAlertSeverity,
    insideVehicleCount: record._count.vehicleStates,
    eventCount: record._count.events,
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    deletedAt: record.deletedAt ? record.deletedAt.toISOString() : null,
  };
}

const GEOFENCE_DETAIL_INCLUDE = {
  vehicleAssignments: {
    where: {
      vehicle: { deletedAt: null },
    },
    select: {
      vehicle: {
        select: {
          id: true,
          registrationNumber: true,
          make: true,
          model: true,
          status: true,
        },
      },
    },
    orderBy: {
      vehicle: { registrationNumber: "asc" as const },
    },
  },
  _count: {
    select: {
      events: true,
      vehicleStates: {
        where: { positionStatus: "INSIDE" as const },
      },
    },
  },
} satisfies Prisma.GeofenceInclude;

export async function listOrganizationGeofences(
  organizationId: string,
  filters?: GeofenceListFilters,
): Promise<GeofenceDTO[]> {
  const where: Prisma.GeofenceWhereInput = {
    organizationId,
    deletedAt: null,
  };

  if (filters?.status && filters.status !== "ALL") {
    where.status = filters.status;
  }

  if (filters?.purpose && filters.purpose !== "ALL") {
    where.purpose = filters.purpose;
  }

  const search = filters?.search?.trim();
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.geofence.findMany({
    where,
    include: GEOFENCE_DETAIL_INCLUDE,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  return rows.map(mapGeofenceRecordToDto);
}

export async function getOrganizationGeofenceById(
  organizationId: string,
  geofenceId: string,
): Promise<GeofenceDTO | null> {
  if (!isValidUuid(geofenceId)) {
    return null;
  }

  const row = await prisma.geofence.findFirst({
    where: {
      id: geofenceId,
      organizationId,
      deletedAt: null,
    },
    include: GEOFENCE_DETAIL_INCLUDE,
  });

  return row ? mapGeofenceRecordToDto(row) : null;
}

export async function listOrganizationVehiclesForGeofenceSelector(
  organizationId: string,
): Promise<GeofenceVehicleSelectorItem[]> {
  const vehicles = await prisma.vehicle.findMany({
    where: {
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      registrationNumber: true,
      make: true,
      model: true,
      status: true,
      trackingState: {
        select: {
          trackingStatus: true,
        },
      },
    },
    orderBy: { registrationNumber: "asc" },
  });

  return vehicles.map((v) => ({
    id: v.id,
    registrationNumber: v.registrationNumber,
    make: v.make,
    model: v.model,
    status: v.status,
    trackingStatus: v.trackingState?.trackingStatus ?? "UNTRACKED",
  }));
}

export async function createGeofence(
  organizationId: string,
  createdById: string | null,
  input: CreateGeofenceInput,
): Promise<GeofenceDTO> {
  const normalized = validateAndNormalizeConfig({
    name: input.name,
    description: input.description,
    geometry: input.geometry,
    status: input.status ?? "ACTIVE",
    purpose: input.purpose,
    restrictionRule: input.restrictionRule ?? null,
    vehicleScope: input.vehicleScope ?? "ALL_ORGANIZATION_VEHICLES",
    assignedVehicleIds: input.assignedVehicleIds ?? [],
    alertOnEntry: input.alertOnEntry,
    alertOnExit: input.alertOnExit,
    violationAlertEnabled: input.violationAlertEnabled,
    violationAlertSeverity: input.violationAlertSeverity,
  });

  return prisma.$transaction(async (tx) => {
    if (normalized.vehicleScope === "SELECTED_VEHICLES") {
      await assertOrganizationVehiclesExistInTx(
        tx,
        organizationId,
        normalized.assignedVehicleIds,
      );
    }

    const created = await tx.geofence.create({
      data: {
        organizationId,
        name: normalized.name,
        description: normalized.description,
        geometry: normalized.geometry as unknown as Prisma.InputJsonValue,
        status: normalized.status,
        purpose: normalized.purpose,
        restrictionRule: normalized.restrictionRule,
        vehicleScope: normalized.vehicleScope,
        alertOnEntry: normalized.alertOnEntry,
        alertOnExit: normalized.alertOnExit,
        violationAlertEnabled: normalized.violationAlertEnabled,
        violationAlertSeverity: normalized.violationAlertSeverity,
        createdById,
      },
    });

    if (
      normalized.vehicleScope === "SELECTED_VEHICLES" &&
      normalized.assignedVehicleIds.length > 0
    ) {
      await tx.geofenceVehicleAssignment.createMany({
        data: normalized.assignedVehicleIds.map((vehicleId) => ({
          organizationId,
          geofenceId: created.id,
          vehicleId,
        })),
      });
    }

    const targetVehicleIds = await resolveTargetVehicleIdsInTx(
      tx,
      organizationId,
      normalized.vehicleScope,
      normalized.assignedVehicleIds,
    );

    await rebaselineGeofenceStatesInTx(
      tx,
      organizationId,
      created.id,
      normalized.geometry,
      targetVehicleIds,
    );

    const detail = await tx.geofence.findFirstOrThrow({
      where: { id: created.id, organizationId },
      include: GEOFENCE_DETAIL_INCLUDE,
    });

    return mapGeofenceRecordToDto(detail);
  });
}

export async function updateGeofence(
  organizationId: string,
  geofenceId: string,
  input: UpdateGeofenceInput,
): Promise<GeofenceDTO> {
  if (!isValidUuid(geofenceId)) {
    throw new NotFoundError("Geofence not found.");
  }

  return prisma.$transaction(async (tx) => {
    // Lock geofence row first to serialize concurrent edits and maintain lock hierarchy
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "geofences"
      WHERE "id" = ${geofenceId}::uuid
        AND "organization_id" = ${organizationId}::uuid
        AND "deleted_at" IS NULL
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new NotFoundError("Geofence not found.");
    }

    const existing = await tx.geofence.findFirstOrThrow({
      where: {
        id: geofenceId,
        organizationId,
        deletedAt: null,
      },
      include: {
        vehicleAssignments: {
          select: { vehicleId: true },
        },
      },
    });

    const existingVehicleIds = existing.vehicleAssignments.map((a) => a.vehicleId);
    const nextPurpose =
      input.purpose !== undefined ? input.purpose : existing.purpose;
    const nextRestrictionRule =
      input.restrictionRule !== undefined
        ? input.restrictionRule
        : nextPurpose === "OPERATIONAL"
          ? null
          : existing.restrictionRule;

    const nextVehicleScope =
      input.vehicleScope !== undefined ? input.vehicleScope : existing.vehicleScope;
    const nextVehicleIds =
      input.assignedVehicleIds !== undefined
        ? input.assignedVehicleIds
        : nextVehicleScope === "SELECTED_VEHICLES"
          ? existingVehicleIds
          : [];

    const normalized = validateAndNormalizeConfig({
      name: input.name !== undefined ? input.name : existing.name,
      description:
        input.description !== undefined ? input.description : existing.description,
      geometry: input.geometry !== undefined ? input.geometry : existing.geometry,
      status: input.status !== undefined ? input.status : existing.status,
      purpose: nextPurpose,
      restrictionRule: nextRestrictionRule,
      vehicleScope: nextVehicleScope,
      assignedVehicleIds: nextVehicleIds,
      alertOnEntry:
        input.alertOnEntry !== undefined ? input.alertOnEntry : existing.alertOnEntry,
      alertOnExit:
        input.alertOnExit !== undefined ? input.alertOnExit : existing.alertOnExit,
      violationAlertEnabled:
        input.violationAlertEnabled !== undefined
          ? input.violationAlertEnabled
          : existing.violationAlertEnabled,
      violationAlertSeverity:
        input.violationAlertSeverity !== undefined
          ? input.violationAlertSeverity
          : existing.violationAlertSeverity,
    });

    if (normalized.vehicleScope === "SELECTED_VEHICLES") {
      await assertOrganizationVehiclesExistInTx(
        tx,
        organizationId,
        normalized.assignedVehicleIds,
      );
    }

    const previousGeometrySerialized = JSON.stringify(existing.geometry);
    const nextGeometrySerialized = JSON.stringify(normalized.geometry);

    const activated =
      existing.status === "INACTIVE" && normalized.status === "ACTIVE";
    const purposeOrRuleChanged =
      existing.purpose !== normalized.purpose ||
      existing.restrictionRule !== normalized.restrictionRule;
    const geometryChanged = previousGeometrySerialized !== nextGeometrySerialized;

    const previousSet = new Set(existingVehicleIds);
    const nextSet = new Set(normalized.assignedVehicleIds);

    // Sync GeofenceVehicleAssignment rows
    if (normalized.vehicleScope === "ALL_ORGANIZATION_VEHICLES") {
      if (existingVehicleIds.length > 0) {
        await tx.geofenceVehicleAssignment.deleteMany({
          where: { organizationId, geofenceId },
        });
      }
    } else {
      const toRemove = existingVehicleIds.filter((id) => !nextSet.has(id));
      const toAdd = normalized.assignedVehicleIds.filter((id) => !previousSet.has(id));

      if (toRemove.length > 0) {
        await tx.geofenceVehicleAssignment.deleteMany({
          where: {
            organizationId,
            geofenceId,
            vehicleId: { in: toRemove },
          },
        });
        await tx.geofenceVehicleState.deleteMany({
          where: {
            organizationId,
            geofenceId,
            vehicleId: { in: toRemove },
          },
        });
      }

      if (toAdd.length > 0) {
        await tx.geofenceVehicleAssignment.createMany({
          data: toAdd.map((vehicleId) => ({
            organizationId,
            geofenceId,
            vehicleId,
          })),
          skipDuplicates: true,
        });
      }
    }

    await tx.geofence.update({
      where: { id: geofenceId },
      data: {
        name: normalized.name,
        description: normalized.description,
        geometry: normalized.geometry as unknown as Prisma.InputJsonValue,
        status: normalized.status,
        purpose: normalized.purpose,
        restrictionRule: normalized.restrictionRule,
        vehicleScope: normalized.vehicleScope,
        alertOnEntry: normalized.alertOnEntry,
        alertOnExit: normalized.alertOnExit,
        violationAlertEnabled: normalized.violationAlertEnabled,
        violationAlertSeverity: normalized.violationAlertSeverity,
      },
    });

    // Determine vehicles needing baseline initialization/reset without false events
    const targetVehicleIds = await resolveTargetVehicleIdsInTx(
      tx,
      organizationId,
      normalized.vehicleScope,
      normalized.assignedVehicleIds,
    );

    if (activated || purposeOrRuleChanged || geometryChanged) {
      await rebaselineGeofenceStatesInTx(
        tx,
        organizationId,
        geofenceId,
        normalized.geometry,
        targetVehicleIds,
      );
    } else if (
      normalized.vehicleScope === "ALL_ORGANIZATION_VEHICLES" &&
      existing.vehicleScope === "SELECTED_VEHICLES"
    ) {
      // Widened from SELECTED_VEHICLES to ALL_ORGANIZATION_VEHICLES -> baseline newly included org vehicles
      const addedOrgVehicles = targetVehicleIds.filter((id) => !previousSet.has(id));
      await rebaselineGeofenceStatesInTx(
        tx,
        organizationId,
        geofenceId,
        normalized.geometry,
        addedOrgVehicles,
      );
    } else if (normalized.vehicleScope === "SELECTED_VEHICLES") {
      // Any vehicles newly added to SELECTED_VEHICLES (or switched from ALL without prior state)
      const addedVehicles =
        existing.vehicleScope === "SELECTED_VEHICLES"
          ? normalized.assignedVehicleIds.filter((id) => !previousSet.has(id))
          : normalized.assignedVehicleIds;

      if (addedVehicles.length > 0) {
        await rebaselineGeofenceStatesInTx(
          tx,
          organizationId,
          geofenceId,
          normalized.geometry,
          addedVehicles,
        );
      }
    }

    const detail = await tx.geofence.findFirstOrThrow({
      where: { id: geofenceId, organizationId },
      include: GEOFENCE_DETAIL_INCLUDE,
    });

    return mapGeofenceRecordToDto(detail);
  });
}

export async function setGeofenceStatus(
  organizationId: string,
  geofenceId: string,
  status: GeofenceStatusValue,
): Promise<GeofenceDTO> {
  if (!ALLOWED_STATUSES.includes(status)) {
    throw new ValidationError("Invalid geofence status.");
  }
  return updateGeofence(organizationId, geofenceId, { status });
}

export async function softDeleteGeofence(
  organizationId: string,
  geofenceId: string,
): Promise<{ id: string; deletedAt: string }> {
  if (!isValidUuid(geofenceId)) {
    throw new NotFoundError("Geofence not found.");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.geofence.findFirst({
      where: {
        id: geofenceId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError("Geofence not found.");
    }

    const now = new Date();
    await tx.geofence.update({
      where: { id: geofenceId },
      data: {
        status: "INACTIVE",
        deletedAt: now,
      },
    });

    return {
      id: geofenceId,
      deletedAt: now.toISOString(),
    };
  });
}

export async function hardDeleteGeofence(
  organizationId: string,
  geofenceId: string,
): Promise<{ id: string }> {
  if (!isValidUuid(geofenceId)) {
    throw new NotFoundError("Geofence not found.");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.geofence.findFirst({
      where: {
        id: geofenceId,
        organizationId,
      },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError("Geofence not found.");
    }

    const [eventCount, alertCount] = await Promise.all([
      tx.geofenceEvent.count({
        where: { organizationId, geofenceId },
      }),
      tx.alert.count({
        where: { organizationId, geofenceId },
      }),
    ]);

    if (eventCount > 0 || alertCount > 0) {
      throw new ConflictError(
        "Cannot permanently delete geofence because historical geofence events or alerts exist. Deactivate or soft-delete it instead.",
      );
    }

    await tx.geofenceVehicleState.deleteMany({
      where: { organizationId, geofenceId },
    });
    await tx.geofenceVehicleAssignment.deleteMany({
      where: { organizationId, geofenceId },
    });
    await tx.geofence.delete({
      where: { id: geofenceId },
    });

    return { id: geofenceId };
  });
}

export async function listOrganizationGeofenceEvents(
  organizationId: string,
  filters: GeofenceEventFilters = {},
): Promise<PaginatedGeofenceEventsResult> {
  const page = Math.max(1, Number.isFinite(filters.page) ? Math.floor(filters.page!) : 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.isFinite(filters.pageSize) ? Math.floor(filters.pageSize!) : 25),
  );

  const where: Prisma.GeofenceEventWhereInput = {
    organizationId,
  };

  if (filters.geofenceId && filters.geofenceId !== "ALL") {
    if (!isValidUuid(filters.geofenceId)) {
      throw new ValidationError("Invalid geofenceId filter.");
    }
    where.geofenceId = filters.geofenceId;
  }

  if (filters.vehicleId && filters.vehicleId !== "ALL") {
    if (!isValidUuid(filters.vehicleId)) {
      throw new ValidationError("Invalid vehicleId filter.");
    }
    where.vehicleId = filters.vehicleId;
  }

  if (filters.eventType && filters.eventType !== "ALL") {
    if (filters.eventType !== "ENTRY" && filters.eventType !== "EXIT") {
      throw new ValidationError("eventType must be ENTRY or EXIT.");
    }
    where.eventType = filters.eventType as GeofenceEventType;
  }

  if (filters.violationType && filters.violationType !== "ALL") {
    if (filters.violationType === "VIOLATIONS_ONLY") {
      where.violationType = { not: null };
    } else if (
      filters.violationType === "NO_ENTRY" ||
      filters.violationType === "NO_EXIT"
    ) {
      where.violationType = filters.violationType;
    } else {
      throw new ValidationError("Invalid violationType filter.");
    }
  }

  if (filters.from || filters.to) {
    const occurredAtFilter: Prisma.DateTimeFilter = {};
    if (filters.from) {
      const fromDate = new Date(filters.from);
      if (Number.isNaN(fromDate.getTime())) {
        throw new ValidationError("Invalid 'from' date filter.");
      }
      occurredAtFilter.gte = fromDate;
    }
    if (filters.to) {
      const toDate = new Date(filters.to);
      if (Number.isNaN(toDate.getTime())) {
        throw new ValidationError("Invalid 'to' date filter.");
      }
      occurredAtFilter.lte = toDate;
    }
    where.occurredAt = occurredAtFilter;
  }

  const [totalCount, rows] = await Promise.all([
    prisma.geofenceEvent.count({ where }),
    prisma.geofenceEvent.findMany({
      where,
      include: {
        geofence: {
          select: {
            id: true,
            name: true,
            purpose: true,
            deletedAt: true,
          },
        },
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
          },
        },
        gpsLocation: {
          select: {
            id: true,
            latitude: true,
            longitude: true,
            speed: true,
          },
        },
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const events: GeofenceEventDTO[] = rows.map((row) => ({
    id: row.id.toString(),
    organizationId: row.organizationId,
    geofenceId: row.geofenceId,
    geofenceName: row.geofence.name,
    geofencePurpose: row.geofence.purpose,
    geofenceDeleted: row.geofence.deletedAt !== null,
    vehicleId: row.vehicleId,
    vehicleRegistrationNumber: row.vehicle.registrationNumber,
    vehicleMake: row.vehicle.make,
    vehicleModel: row.vehicle.model,
    gpsLocationId: row.gpsLocationId !== null ? row.gpsLocationId.toString() : null,
    latitude:
      row.gpsLocation?.latitude !== undefined && row.gpsLocation?.latitude !== null
        ? Number(row.gpsLocation.latitude)
        : null,
    longitude:
      row.gpsLocation?.longitude !== undefined && row.gpsLocation?.longitude !== null
        ? Number(row.gpsLocation.longitude)
        : null,
    speedKmh:
      row.gpsLocation?.speed !== undefined && row.gpsLocation?.speed !== null
        ? Number(row.gpsLocation.speed)
        : null,
    eventType: row.eventType,
    violationType: row.violationType,
    isInferredPassThrough: row.isInferredPassThrough,
    occurredAt: row.occurredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }));

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    events,
    totalCount,
    page,
    pageSize,
    totalPages,
  };
}

/**
 * Resolves an Alert deep-link strictly scoped to the authenticated organization and recipient/org-wide alert.
 * Gracefully returns null for malformed UUIDs, missing, deleted, or cross-org alert IDs.
 */
export async function getOrganizationAlertFocusContext(
  organizationId: string,
  userId: string,
  alertId: string,
): Promise<AlertFocusDTO | null> {
  if (!isValidUuid(alertId)) {
    return null;
  }

  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      organizationId,
      deletedAt: null,
      OR: [{ recipientUserId: userId }, { recipientUserId: null }],
    },
    select: {
      id: true,
      alertType: true,
      severity: true,
      title: true,
      message: true,
      vehicleId: true,
      geofenceId: true,
      occurredAt: true,
      geofence: {
        select: {
          name: true,
          purpose: true,
          restrictionRule: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!alert) {
    return null;
  }

  const validGeofence =
    alert.geofence && alert.geofence.deletedAt === null ? alert.geofence : null;

  return {
    id: alert.id,
    alertType: alert.alertType,
    severity: alert.severity,
    title: alert.title,
    message: alert.message,
    vehicleId: alert.vehicleId,
    geofenceId: validGeofence ? alert.geofenceId : null,
    geofenceName: validGeofence?.name ?? null,
    purpose: validGeofence?.purpose ?? null,
    restrictionRule: validGeofence?.restrictionRule ?? null,
    occurredAt: alert.occurredAt.toISOString(),
  };
}
