/**
 * Monitoring Query Service
 * 
 * Organization-scoped queries for vehicle monitoring states and events.
 * All queries enforce organization isolation via organizationId parameter.
 */

import { prisma } from '@/lib/prisma';
import { VehicleEventType, VehicleEventStatus } from '@prisma/client';
import { detectFleetOperationalStates, detectVehicleOperationalState } from './state-detection';
import type { VehicleOperationalStateResult } from './types';

// ============================================================================
// Types
// ============================================================================

export interface VehicleMonitoringState extends VehicleOperationalStateResult {
  vehicleId: string;
  vehicleName: string;
  licensePlate: string | null;
  departmentId: string | null;
  departmentName: string | null;
  
  // Convenience fields for UI (mapped from base type)
  currentSpeed: number | null;        // Maps to lastSpeed
  lastUpdateTime: Date | null;        // Maps to lastUpdate
  dataAge: number | null;             // Maps to staleForSeconds
  isMoving: boolean | null;           // Derived from movementStatus
  stateContext: string;               // Human-readable state description
  lastKnownLocation: {                // Maps to lastPosition
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: Date;
  } | null;
}

export interface VehicleDetailMonitoring {
  vehicle: {
    id: string;
    name: string;
    licensePlate: string | null;
    model: string | null;
    year: number | null;
    departmentId: string | null;
    departmentName: string | null;
  };
  currentState: VehicleOperationalStateResult & {
    // Add convenience fields for UI
    currentSpeed: number | null;
    lastUpdateTime: Date | null;
    dataAge: number | null;
    isMoving: boolean | null;
    stateContext: string;
    lastKnownLocation: {
      latitude: number;
      longitude: number;
      accuracy: number;
      timestamp: Date;
    } | null;
  };
  recentEvents: Array<{
    id: string;
    eventType: VehicleEventType;
    status: VehicleEventStatus;
    severity: string;
    detectedAt: Date;
    resolvedAt: Date | null;
    metadata: any;
  }>;
  statistics: {
    totalEventsLast30Days: number;
    activeEventsCount: number;
  };
}

export interface EventListFilters {
  organizationId: string;
  vehicleIds?: string[];
  departmentIds?: string[];
  eventTypes?: VehicleEventType[];
  statuses?: VehicleEventStatus[];
  severities?: string[];
  dateFrom?: Date;
  dateTo?: Date;
  limit?: number;
  offset?: number;
}

export interface EventListResult {
  events: Array<{
    id: string;
    organizationId: string;
    vehicleId: string;
    vehicleName: string;
    licensePlate: string | null;
    departmentName: string | null;
    eventType: VehicleEventType;
    status: VehicleEventStatus;
    severity: string;
    detectedAt: Date;
    resolvedAt: Date | null;
    acknowledgedAt: Date | null;
    acknowledgedBy: string | null;
    dismissedAt: Date | null;
    dismissedBy: string | null;
    metadata: any;
  }>;
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

export interface UtilizationSummary {
  organizationId: string;
  periodStart: Date;
  periodEnd: Date;
  totalVehicles: number;
  byState: {
    ACTIVE: number;
    IDLE: number;
    OFFLINE: number;
    INACTIVE: number;
    UNKNOWN: number;
  };
  byDepartment: Array<{
    departmentId: string;
    departmentName: string;
    totalVehicles: number;
    activeVehicles: number;
    utilizationRate: number;
  }>;
  overallUtilizationRate: number;
}

// ============================================================================
// Fleet Monitoring States
// ============================================================================

/**
 * Get current operational states for all vehicles in an organization.
 * Returns real-time computed states based on latest GPS data.
 */
export async function getFleetMonitoringStates(
  organizationId: string,
  options?: {
    departmentIds?: string[];
    includeInactive?: boolean;
  }
): Promise<VehicleMonitoringState[]> {
  // Fetch vehicles with latest tracking state
  const vehicles = await prisma.vehicle.findMany({
    where: {
      organizationId,
      ...(options?.includeInactive === false ? { status: 'ACTIVE' } : {}),
    },
    include: {
      trackingState: true,
    },
  });

  // Detect operational states for all vehicles
  const vehicleIds = vehicles.map(v => v.id);
  const states = await detectFleetOperationalStates(organizationId, { vehicleIds });

  // Create a map for quick lookup
  const statesMap = new Map(states.map(s => [s.vehicleId, s]));

  // Map to monitoring state format with convenience fields
  return vehicles.map((vehicle) => {
    const state = statesMap.get(vehicle.id);
    if (!state) {
      throw new Error(`State detection failed for vehicle ${vehicle.id}`);
    }

    // Build human-readable state context
    const stateContext = state.reason || `Vehicle is ${state.state.toLowerCase()}`;

    // Map location if available
    const lastKnownLocation = state.lastPosition && state.lastUpdate ? {
      latitude: state.lastPosition.lat,
      longitude: state.lastPosition.lon,
      accuracy: 15, // Default accuracy, could be enhanced
      timestamp: state.lastUpdate,
    } : null;

    return {
      ...state,
      vehicleId: vehicle.id,
      vehicleName: vehicle.registrationNumber, // Use registrationNumber as name
      licensePlate: vehicle.registrationNumber,
      departmentId: null, // Not available in current schema
      departmentName: null, // Not available in current schema
      
      // Convenience mappings for UI
      currentSpeed: state.lastSpeed,
      lastUpdateTime: state.lastUpdate,
      dataAge: state.staleForSeconds,
      isMoving: state.movementStatus === 'MOVING',
      stateContext,
      lastKnownLocation,
    };
  });
}

// ============================================================================
// Vehicle Detail Monitoring
// ============================================================================

/**
 * Get detailed monitoring information for a single vehicle.
 * Includes current state, recent events, and statistics.
 */
export async function getVehicleDetailMonitoring(
  vehicleId: string,
  organizationId: string
): Promise<VehicleDetailMonitoring | null> {
  // Fetch vehicle with tracking state (verify organization)
  const vehicle = await prisma.vehicle.findFirst({
    where: {
      id: vehicleId,
      organizationId, // Organization isolation
    },
    include: {
      trackingState: true,
    },
  });

  if (!vehicle) {
    return null;
  }

  // Detect current operational state
  const currentState = await detectVehicleOperationalState(organizationId, vehicle);

  // Fetch recent events (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const recentEvents = await prisma.vehicleEvent.findMany({
    where: {
      vehicleId,
      organizationId, // Organization isolation
      detectedAt: { gte: thirtyDaysAgo },
    },
    orderBy: { detectedAt: 'desc' },
    take: 20,
    select: {
      id: true,
      eventType: true,
      status: true,
      severity: true,
      detectedAt: true,
      endedAt: true, // This is what exists in the database
      metadata: true,
    },
  });

  // Calculate statistics
  const [totalEvents, activeEvents] = await Promise.all([
    prisma.vehicleEvent.count({
      where: {
        vehicleId,
        organizationId,
        detectedAt: { gte: thirtyDaysAgo },
      },
    }),
    prisma.vehicleEvent.count({
      where: {
        vehicleId,
        organizationId,
        status: 'ACTIVE',
      },
    }),
  ]);

  // Build human-readable state context
  const stateContext = currentState.reason || `Vehicle is ${currentState.state.toLowerCase()}`;

  // Map location if available
  const lastKnownLocation = currentState.lastPosition && currentState.lastUpdate ? {
    latitude: currentState.lastPosition.lat,
    longitude: currentState.lastPosition.lon,
    accuracy: 15, // Default accuracy
    timestamp: currentState.lastUpdate,
  } : null;

  return {
    vehicle: {
      id: vehicle.id,
      name: vehicle.registrationNumber, // Use registrationNumber
      licensePlate: vehicle.registrationNumber,
      model: vehicle.model,
      year: vehicle.year,
      departmentId: null, // Not available in current schema
      departmentName: null, // Not available in current schema
    },
    currentState: {
      ...currentState,
      // Convenience mappings for UI
      currentSpeed: currentState.lastSpeed,
      lastUpdateTime: currentState.lastUpdate,
      dataAge: currentState.staleForSeconds,
      isMoving: currentState.movementStatus === 'MOVING',
      stateContext,
      lastKnownLocation,
    },
    recentEvents: recentEvents.map(e => ({
      ...e,
      resolvedAt: e.endedAt, // Map endedAt to resolvedAt for consistency with interface
    })),
    statistics: {
      totalEventsLast30Days: totalEvents,
      activeEventsCount: activeEvents,
    },
  };
}

// ============================================================================
// Event List with Filters
// ============================================================================

/**
 * Query vehicle events with comprehensive filtering and pagination.
 * Always scoped to organization.
 */
export async function listVehicleEvents(
  filters: EventListFilters
): Promise<EventListResult> {
  const {
    organizationId,
    vehicleIds,
    departmentIds,
    eventTypes,
    statuses,
    severities,
    dateFrom,
    dateTo,
    limit = 50,
    offset = 0,
  } = filters;

  // Build where clause
  const where: any = {
    organizationId, // Organization isolation - always enforced
  };

  if (vehicleIds && vehicleIds.length > 0) {
    where.vehicleId = { in: vehicleIds };
  }

  // Department filtering is not available in current schema
  // if (departmentIds && departmentIds.length > 0) {
  //   where.vehicle = {
  //     departmentId: { in: departmentIds },
  //   };
  // }

  if (eventTypes && eventTypes.length > 0) {
    where.eventType = { in: eventTypes };
  }

  if (statuses && statuses.length > 0) {
    where.status = { in: statuses };
  }

  if (severities && severities.length > 0) {
    where.severity = { in: severities };
  }

  if (dateFrom || dateTo) {
    where.detectedAt = {};
    if (dateFrom) where.detectedAt.gte = dateFrom;
    if (dateTo) where.detectedAt.lte = dateTo;
  }

  // Execute queries in parallel
  const [events, total] = await Promise.all([
    prisma.vehicleEvent.findMany({
      where,
      select: {
        id: true,
        organizationId: true,
        vehicleId: true,
        eventType: true,
        status: true,
        severity: true,
        startedAt: true,
        detectedAt: true,
        endedAt: true,
        acknowledgedAt: true,
        acknowledgedBy: true,
        dismissedAt: true,
        dismissedBy: true,
        dismissedReason: true,
        metadata: true,
        vehicle: {
          select: {
            registrationNumber: true,
          },
        },
      },
      orderBy: { detectedAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.vehicleEvent.count({ where }),
  ]);

  return {
    events: events.map((event: typeof events[number]) => ({
      id: event.id,
      organizationId: event.organizationId,
      vehicleId: event.vehicleId,
      vehicleName: event.vehicle.registrationNumber,
      licensePlate: event.vehicle.registrationNumber,
      departmentName: null, // Not available in current schema
      eventType: event.eventType,
      status: event.status,
      severity: event.severity,
      detectedAt: event.detectedAt,
      resolvedAt: event.endedAt, // Use endedAt as resolvedAt
      acknowledgedAt: event.acknowledgedAt,
      acknowledgedBy: event.acknowledgedBy,
      dismissedAt: event.dismissedAt,
      dismissedBy: event.dismissedBy,
      metadata: event.metadata,
    })),
    pagination: {
      total,
      limit,
      offset,
      hasMore: offset + events.length < total,
    },
  };
}

// ============================================================================
// Event Actions
// ============================================================================

/**
 * Acknowledge an event (mark as seen by operator).
 * Verifies organization ownership.
 */
export async function acknowledgeEvent(
  eventId: string,
  organizationId: string,
  userId: string
): Promise<boolean> {
  const result = await prisma.vehicleEvent.updateMany({
    where: {
      id: eventId,
      organizationId, // Organization isolation
      status: 'ACTIVE', // Can only acknowledge active events
      acknowledgedAt: null, // Not already acknowledged
    },
    data: {
      acknowledgedAt: new Date(),
      acknowledgedBy: userId,
    },
  });

  return result.count > 0;
}

/**
 * Dismiss an event (operator marks as not relevant).
 * Verifies organization ownership.
 */
export async function dismissEvent(
  eventId: string,
  organizationId: string,
  userId: string
): Promise<boolean> {
  const result = await prisma.vehicleEvent.updateMany({
    where: {
      id: eventId,
      organizationId, // Organization isolation
      status: 'ACTIVE', // Can only dismiss active events
    },
    data: {
      status: 'DISMISSED',
      dismissedAt: new Date(),
      dismissedBy: userId,
      resolvedAt: new Date(), // Also mark as resolved
    },
  });

  return result.count > 0;
}

// ============================================================================
// Utilization Summary
// ============================================================================

/**
 * Calculate fleet utilization summary for a time period.
 * Based on current operational states (snapshot in time).
 */
export async function getUtilizationSummary(
  organizationId: string,
  options?: {
    departmentIds?: string[];
  }
): Promise<UtilizationSummary> {
  const now = new Date();
  const periodStart = new Date(now);
  periodStart.setHours(0, 0, 0, 0); // Start of today

  // Get current fleet states
  const fleetStates = await getFleetMonitoringStates(organizationId, {
    departmentIds: options?.departmentIds,
    includeInactive: false, // Only active vehicles
  });

  // Count by state
  const byState = {
    ACTIVE: 0,
    IDLE: 0,
    OFFLINE: 0,
    INACTIVE: 0,
    UNKNOWN: 0,
  };

  fleetStates.forEach((state) => {
    byState[state.state]++;
  });

  // Calculate by department
  const departmentMap = new Map<string, {
    departmentId: string;
    departmentName: string;
    totalVehicles: number;
    activeVehicles: number;
  }>();

  fleetStates.forEach((state) => {
    if (!state.departmentId) return;

    if (!departmentMap.has(state.departmentId)) {
      departmentMap.set(state.departmentId, {
        departmentId: state.departmentId,
        departmentName: state.departmentName ?? 'Unknown',
        totalVehicles: 0,
        activeVehicles: 0,
      });
    }

    const dept = departmentMap.get(state.departmentId)!;
    dept.totalVehicles++;
    if (state.state === 'ACTIVE') {
      dept.activeVehicles++;
    }
  });

  const byDepartment = Array.from(departmentMap.values()).map((dept) => ({
    ...dept,
    utilizationRate: dept.totalVehicles > 0
      ? dept.activeVehicles / dept.totalVehicles
      : 0,
  }));

  // Overall utilization rate
  const totalVehicles = fleetStates.length;
  const activeVehicles = byState.ACTIVE;
  const overallUtilizationRate = totalVehicles > 0
    ? activeVehicles / totalVehicles
    : 0;

  return {
    organizationId,
    periodStart,
    periodEnd: now,
    totalVehicles,
    byState,
    byDepartment,
    overallUtilizationRate,
  };
}
