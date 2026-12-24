/**
 * GPS Monitoring Server Actions
 * 
 * RBAC-protected server actions for vehicle monitoring and event management.
 * All actions enforce organization isolation and permission checks.
 */

'use server';

import { revalidatePath } from 'next/cache';
import { VehicleEventType, VehicleEventStatus } from '@prisma/client';
import { requireAuthorizationContext } from '@/lib/rbac/authorization';
import {
  getFleetMonitoringStates,
  getVehicleDetailMonitoring,
  listVehicleEvents,
  acknowledgeEvent,
  dismissEvent,
  getUtilizationSummary,
  type VehicleMonitoringState,
  type VehicleDetailMonitoring,
  type EventListResult,
  type UtilizationSummary,
} from '@/lib/monitoring/query-service';

// ============================================================================
// Types
// ============================================================================

export interface GetFleetStatesInput {
  departmentIds?: string[];
  includeInactive?: boolean;
}

export interface GetVehicleDetailInput {
  vehicleId: string;
}

export interface ListEventsInput {
  vehicleIds?: string[];
  departmentIds?: string[];
  eventTypes?: VehicleEventType[];
  statuses?: VehicleEventStatus[];
  severities?: string[];
  dateFrom?: string; // ISO date string
  dateTo?: string; // ISO date string
  limit?: number;
  offset?: number;
}

export interface AcknowledgeEventInput {
  eventId: string;
}

export interface DismissEventInput {
  eventId: string;
}

export interface GetUtilizationSummaryInput {
  departmentIds?: string[];
}

// ============================================================================
// Action Results
// ============================================================================

type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

// ============================================================================
// Fleet Monitoring States
// ============================================================================

/**
 * Get current operational states for all vehicles in the organization.
 * 
 * Required permission: gps:view
 * 
 * @returns Array of vehicle monitoring states with real-time GPS data status
 */
export async function getFleetStates(
  input: GetFleetStatesInput = {}
): Promise<ActionResult<VehicleMonitoringState[]>> {
  try {
    // Require authentication and gps:view permission
    const authContext = await requireAuthorizationContext();
    
    if (!authContext.organizationId) {
      return { success: false, error: 'No organization context' };
    }
    
    await authContext.requirePermission('gps:view');

    // Get authorized department IDs if user has limited scope
    const authorizedDeptIds = authContext.getAuthorizedDepartmentIds('gps:view');
    
    // Intersect requested departments with authorized departments
    let departmentIds = input.departmentIds;
    if (authorizedDeptIds !== "ALL") {
      if (departmentIds && departmentIds.length > 0) {
        // User requested specific departments - filter to authorized only
        departmentIds = departmentIds.filter(id => authorizedDeptIds.includes(id));
      } else {
        // No specific request - use all authorized departments
        departmentIds = authorizedDeptIds;
      }
    }

    // Query fleet states (organization isolation enforced by query service)
    const states = await getFleetMonitoringStates(authContext.organizationId, {
      departmentIds,
      includeInactive: input.includeInactive ?? false,
    });

    return { success: true, data: states };
  } catch (error) {
    console.error('Failed to get fleet states:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to load fleet monitoring states',
    };
  }
}

// ============================================================================
// Vehicle Detail Monitoring
// ============================================================================

/**
 * Get detailed monitoring information for a single vehicle.
 * 
 * Required permissions: gps:view + vehicles:view
 * 
 * @returns Vehicle details, current state, recent events, and statistics
 */
export async function getVehicleDetail(
  input: GetVehicleDetailInput
): Promise<ActionResult<VehicleDetailMonitoring>> {
  try {
    // Require authentication and permissions
    const authContext = await requireAuthorizationContext();
    
    if (!authContext.organizationId) {
      return { success: false, error: 'No organization context' };
    }
    
    await authContext.requirePermission('gps:view');
    await authContext.requirePermission('vehicles:view');

    // Query vehicle detail (organization isolation enforced by query service)
    const detail = await getVehicleDetailMonitoring(
      input.vehicleId,
      authContext.organizationId
    );

    if (!detail) {
      return {
        success: false,
        error: 'Vehicle not found or access denied',
      };
    }

    // Verify vehicle access (checks organization and department scope)
    authContext.requireResourceAccess('vehicles:view', {
      organizationId: authContext.organizationId,
      departmentId: detail.vehicle.departmentId,
    });

    return { success: true, data: detail };
  } catch (error) {
    console.error('Failed to get vehicle detail:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to load vehicle monitoring detail',
    };
  }
}

// ============================================================================
// Event List
// ============================================================================

/**
 * Query vehicle events with filtering and pagination.
 * 
 * Required permission: gps:view
 * 
 * @returns Paginated list of events matching filters
 */
export async function listEvents(
  input: ListEventsInput = {}
): Promise<ActionResult<EventListResult>> {
  try {
    // Require authentication and gps:view permission
    const authContext = await requireAuthorizationContext();
    
    if (!authContext.organizationId) {
      return { success: false, error: 'No organization context' };
    }
    
    await authContext.requirePermission('gps:view');

    // Get authorized department IDs if user has limited scope
    const authorizedDeptIds = authContext.getAuthorizedDepartmentIds('gps:view');
    
    // Intersect requested departments with authorized departments
    let departmentIds = input.departmentIds;
    if (authorizedDeptIds !== "ALL") {
      if (departmentIds && departmentIds.length > 0) {
        departmentIds = departmentIds.filter(id => authorizedDeptIds.includes(id));
      } else {
        departmentIds = authorizedDeptIds;
      }
    }

    // Parse date strings
    const dateFrom = input.dateFrom ? new Date(input.dateFrom) : undefined;
    const dateTo = input.dateTo ? new Date(input.dateTo) : undefined;

    // Validate pagination
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 100); // Clamp to 1-100
    const offset = Math.max(input.offset ?? 0, 0);

    // Query events (organization isolation enforced by query service)
    const result = await listVehicleEvents({
      organizationId: authContext.organizationId,
      vehicleIds: input.vehicleIds,
      departmentIds,
      eventTypes: input.eventTypes,
      statuses: input.statuses,
      severities: input.severities,
      dateFrom,
      dateTo,
      limit,
      offset,
    });

    return { success: true, data: result };
  } catch (error) {
    console.error('Failed to list events:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to load vehicle events',
    };
  }
}

// ============================================================================
// Event Actions
// ============================================================================

/**
 * Acknowledge an event (mark as seen by operator).
 * 
 * Required permission: gps:manage
 * 
 * @returns Success status
 */
export async function acknowledgeEventAction(
  input: AcknowledgeEventInput
): Promise<ActionResult<{ acknowledged: boolean }>> {
  try {
    // Require authentication and gps:manage permission
    const authContext = await requireAuthorizationContext();
    
    if (!authContext.organizationId) {
      return { success: false, error: 'No organization context' };
    }
    
    await authContext.requirePermission('gps:manage');

    // Acknowledge event (organization isolation enforced by query service)
    const acknowledged = await acknowledgeEvent(
      input.eventId,
      authContext.organizationId,
      authContext.userId
    );

    if (!acknowledged) {
      return {
        success: false,
        error: 'Event not found, already acknowledged, or access denied',
      };
    }

    // Revalidate monitoring pages
    revalidatePath('/transport/monitoring');
    revalidatePath('/transport/gps-diagnostics');

    return { success: true, data: { acknowledged: true } };
  } catch (error) {
    console.error('Failed to acknowledge event:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to acknowledge event',
    };
  }
}

/**
 * Dismiss an event (operator marks as not relevant).
 * 
 * Required permission: gps:manage
 * 
 * @returns Success status
 */
export async function dismissEventAction(
  input: DismissEventInput
): Promise<ActionResult<{ dismissed: boolean }>> {
  try {
    // Require authentication and gps:manage permission
    const authContext = await requireAuthorizationContext();
    
    if (!authContext.organizationId) {
      return { success: false, error: 'No organization context' };
    }
    
    await authContext.requirePermission('gps:manage');

    // Dismiss event (organization isolation enforced by query service)
    const dismissed = await dismissEvent(
      input.eventId,
      authContext.organizationId,
      authContext.userId
    );

    if (!dismissed) {
      return {
        success: false,
        error: 'Event not found, not active, or access denied',
      };
    }

    // Revalidate monitoring pages
    revalidatePath('/transport/monitoring');
    revalidatePath('/transport/gps-diagnostics');

    return { success: true, data: { dismissed: true } };
  } catch (error) {
    console.error('Failed to dismiss event:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to dismiss event',
    };
  }
}

// ============================================================================
// Utilization Summary
// ============================================================================

/**
 * Get fleet utilization summary for the current period.
 * 
 * Required permission: gps:reports:view (or gps:view as fallback)
 * 
 * @returns Utilization statistics by state and department
 */
export async function getUtilizationSummaryAction(
  input: GetUtilizationSummaryInput = {}
): Promise<ActionResult<UtilizationSummary>> {
  try {
    // Require authentication and reporting permission (or gps:view)
    const authContext = await requireAuthorizationContext();
    
    if (!authContext.organizationId) {
      return { success: false, error: 'No organization context' };
    }
    
    // Check for reporting permission, fall back to basic gps:view
    const hasReportingPermission = authContext.hasPermission('gps:reports:view');
    const permissionToUse = hasReportingPermission ? 'gps:reports:view' : 'gps:view';
    
    if (!hasReportingPermission) {
      await authContext.requirePermission('gps:view');
    }

    // Get authorized department IDs if user has limited scope
    const authorizedDeptIds = authContext.getAuthorizedDepartmentIds(permissionToUse);
    
    // Intersect requested departments with authorized departments
    let departmentIds = input.departmentIds;
    if (authorizedDeptIds !== "ALL") {
      if (departmentIds && departmentIds.length > 0) {
        departmentIds = departmentIds.filter(id => authorizedDeptIds.includes(id));
      } else {
        departmentIds = authorizedDeptIds;
      }
    }

    // Query utilization summary (organization isolation enforced by query service)
    const summary = await getUtilizationSummary(authContext.organizationId, {
      departmentIds,
    });

    return { success: true, data: summary };
  } catch (error) {
    console.error('Failed to get utilization summary:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to load utilization summary',
    };
  }
}
