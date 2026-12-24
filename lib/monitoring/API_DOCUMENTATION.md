# GPS Monitoring API Documentation

**Part 4 of GPS Monitoring Feature Implementation**

## Overview

The GPS Monitoring APIs provide real-time vehicle operational state monitoring, event detection and management, and fleet utilization analytics. All APIs enforce organization isolation and RBAC permission checks following VI-Fleet security patterns.

## Architecture

### Implementation Pattern
- **Server Actions** (not REST endpoints) following VI-Fleet conventions
- Located in `app/admin/monitoring/actions.ts`
- Called from Next.js client components using `'use server'` directive

### Security Layers

1. **Authentication**: All actions require authenticated user session
2. **Organization Isolation**: All queries filtered by `authContext.organizationId`
3. **RBAC Permissions**: Permission checks before data access
4. **Department Scope**: Respects user's authorized department list
5. **Resource Verification**: Vehicle access verified via `requireResourceAccess()`

### Permission Mapping

| Action | Required Permissions | Notes |
|--------|---------------------|-------|
| `getFleetStates()` | `gps:view` | Read access to GPS tracking |
| `getVehicleDetail()` | `gps:view` + `vehicles:view` | Also verifies vehicle resource access |
| `listEvents()` | `gps:view` | Read access to event log |
| `acknowledgeEventAction()` | `gps:manage` | Modify event state |
| `dismissEventAction()` | `gps:manage` | Modify event state |
| `getUtilizationSummaryAction()` | `gps:reports:view` or `gps:view` | Reporting permission preferred |

---

## API Reference

### 1. Get Fleet Monitoring States

Retrieves current operational states for all vehicles in the organization.

**Server Action**: `getFleetStates(input)`

**Input**:
```typescript
interface GetFleetStatesInput {
  departmentIds?: string[];      // Filter by departments (optional)
  includeInactive?: boolean;     // Include inactive vehicles (default: false)
}
```

**Output**:
```typescript
{
  success: true,
  data: VehicleMonitoringState[]
}

interface VehicleMonitoringState {
  vehicleId: string;
  vehicleName: string;
  licensePlate: string | null;
  departmentId: string | null;
  departmentName: string | null;
  
  // Operational state
  state: 'ACTIVE' | 'IDLE' | 'OFFLINE' | 'INACTIVE' | 'UNKNOWN';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  stateContext: string;          // Human-readable explanation
  
  // GPS data (null if unavailable - NO FAKE DATA)
  lastKnownLocation: {
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: Date;
  } | null;
  currentSpeed: number | null;   // km/h
  lastUpdateTime: Date | null;
  dataAge: number | null;        // seconds since last update
  isMoving: boolean | null;
}
```

**Example Usage**:
```typescript
import { getFleetStates } from '@/app/admin/monitoring/actions';

// Get all vehicles
const result = await getFleetStates({});

// Filter by departments
const result = await getFleetStates({
  departmentIds: ['dept-id-1', 'dept-id-2'],
  includeInactive: false
});
```

**Security Notes**:
- Requires `gps:view` permission
- Automatically filters to user's authorized departments
- Returns empty array if user has no vehicle access

---

### 2. Get Vehicle Detail Monitoring

Retrieves detailed monitoring information for a single vehicle including current state, recent events, and statistics.

**Server Action**: `getVehicleDetail(input)`

**Input**:
```typescript
interface GetVehicleDetailInput {
  vehicleId: string;
}
```

**Output**:
```typescript
{
  success: true,
  data: {
    vehicle: {
      id: string;
      name: string;
      licensePlate: string | null;
      model: string | null;
      year: number | null;
      departmentId: string | null;
      departmentName: string | null;
    };
    currentState: VehicleOperationalStateResult;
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
}
```

**Example Usage**:
```typescript
import { getVehicleDetail } from '@/app/admin/monitoring/actions';

const result = await getVehicleDetail({
  vehicleId: 'vehicle-id'
});

if (result.success) {
  console.log(result.data.currentState.state); // 'ACTIVE' | 'IDLE' | ...
  console.log(result.data.statistics.activeEventsCount);
}
```

**Security Notes**:
- Requires `gps:view` + `vehicles:view` permissions
- Verifies vehicle belongs to user's organization
- Verifies vehicle is in user's authorized departments
- Returns error if vehicle not found or access denied

---

### 3. List Vehicle Events

Query vehicle events with comprehensive filtering and pagination.

**Server Action**: `listEvents(input)`

**Input**:
```typescript
interface ListEventsInput {
  vehicleIds?: string[];                    // Filter by vehicles
  departmentIds?: string[];                 // Filter by departments
  eventTypes?: VehicleEventType[];          // Filter by event type
  statuses?: VehicleEventStatus[];          // Filter by status
  severities?: string[];                    // Filter by severity (INFO, LOW, MEDIUM, HIGH, CRITICAL)
  dateFrom?: string;                        // ISO date string
  dateTo?: string;                          // ISO date string
  limit?: number;                           // Page size (default: 50, max: 100)
  offset?: number;                          // Page offset (default: 0)
}

enum VehicleEventType {
  PROLONGED_IDLE = 'PROLONGED_IDLE',
  EXTENDED_INACTIVITY = 'EXTENDED_INACTIVITY',
  UNUSUAL_STOP = 'UNUSUAL_STOP',
  SPEED_THRESHOLD_VIOLATION = 'SPEED_THRESHOLD_VIOLATION',
  GPS_OFFLINE_ALERT = 'GPS_OFFLINE_ALERT'
}

enum VehicleEventStatus {
  ACTIVE = 'ACTIVE',
  RESOLVED = 'RESOLVED',
  DISMISSED = 'DISMISSED'
}
```

**Output**:
```typescript
{
  success: true,
  data: {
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
}
```

**Example Usage**:
```typescript
import { listEvents } from '@/app/admin/monitoring/actions';

// Get active events only
const result = await listEvents({
  statuses: ['ACTIVE'],
  limit: 20,
  offset: 0
});

// Filter by event type and date range
const result = await listEvents({
  eventTypes: ['PROLONGED_IDLE', 'GPS_OFFLINE_ALERT'],
  dateFrom: '2026-12-01T00:00:00Z',
  dateTo: '2026-12-31T23:59:59Z',
  limit: 50,
  offset: 0
});

// Filter by department and severity
const result = await listEvents({
  departmentIds: ['dept-id'],
  severities: ['HIGH', 'CRITICAL'],
  limit: 100,
  offset: 0
});
```

**Security Notes**:
- Requires `gps:view` permission
- Automatically filters to user's authorized departments
- Pagination limits enforced (max 100 per request)
- Returns empty list if no events match filters

---

### 4. Acknowledge Event

Mark an event as acknowledged (seen by operator).

**Server Action**: `acknowledgeEventAction(input)`

**Input**:
```typescript
interface AcknowledgeEventInput {
  eventId: string;
}
```

**Output**:
```typescript
{
  success: true,
  data: { acknowledged: true }
}
```

**Example Usage**:
```typescript
import { acknowledgeEventAction } from '@/app/admin/monitoring/actions';

const result = await acknowledgeEventAction({
  eventId: 'event-id'
});

if (result.success) {
  console.log('Event acknowledged');
}
```

**Security Notes**:
- Requires `gps:manage` permission
- Verifies event belongs to user's organization
- Only acknowledges ACTIVE events that haven't been acknowledged yet
- Records `acknowledgedBy` user ID and timestamp
- Event remains ACTIVE after acknowledgment

---

### 5. Dismiss Event

Mark an event as dismissed (operator marks as not relevant).

**Server Action**: `dismissEventAction(input)`

**Input**:
```typescript
interface DismissEventInput {
  eventId: string;
}
```

**Output**:
```typescript
{
  success: true,
  data: { dismissed: true }
}
```

**Example Usage**:
```typescript
import { dismissEventAction } from '@/app/admin/monitoring/actions';

const result = await dismissEventAction({
  eventId: 'event-id'
});

if (result.success) {
  console.log('Event dismissed');
}
```

**Security Notes**:
- Requires `gps:manage` permission
- Verifies event belongs to user's organization
- Only dismisses ACTIVE events
- Changes status to DISMISSED and sets resolvedAt timestamp
- Records `dismissedBy` user ID and timestamp

---

### 6. Get Utilization Summary

Calculate fleet utilization summary for the current period.

**Server Action**: `getUtilizationSummaryAction(input)`

**Input**:
```typescript
interface GetUtilizationSummaryInput {
  departmentIds?: string[];      // Filter by departments (optional)
}
```

**Output**:
```typescript
{
  success: true,
  data: {
    organizationId: string;
    periodStart: Date;             // Start of current day
    periodEnd: Date;               // Current time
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
      utilizationRate: number;     // 0.0 to 1.0
    }>;
    
    overallUtilizationRate: number; // 0.0 to 1.0
  }
}
```

**Example Usage**:
```typescript
import { getUtilizationSummaryAction } from '@/app/admin/monitoring/actions';

// Get organization-wide summary
const result = await getUtilizationSummaryAction({});

if (result.success) {
  const { data } = result;
  console.log(`Utilization: ${(data.overallUtilizationRate * 100).toFixed(1)}%`);
  console.log(`Active vehicles: ${data.byState.ACTIVE} / ${data.totalVehicles}`);
}

// Filter by department
const result = await getUtilizationSummaryAction({
  departmentIds: ['dept-id-1', 'dept-id-2']
});
```

**Security Notes**:
- Requires `gps:reports:view` permission (falls back to `gps:view`)
- Automatically filters to user's authorized departments
- Snapshot-in-time calculation based on current vehicle states

---

## Data Quality Guarantees

### No Fake Data Policy

The monitoring APIs **never** return fabricated GPS data:

❌ **NEVER**:
- Zero/null coordinates when data is missing
- Fake speed values (e.g., 0 when unknown)
- Placeholder timestamps
- Default/hardcoded locations

✅ **ALWAYS**:
- `null` for unavailable fields
- Real coordinates from GPS device or `null`
- Real speed from GPS device or `null`
- Real timestamps from GPS device or `null`
- State marked as `UNKNOWN` with `LOW` confidence when data is stale/missing

### Data Freshness Indicators

Every response includes data quality indicators:

```typescript
{
  state: 'IDLE',
  confidence: 'HIGH',  // Data quality indicator
  dataAge: 120,        // Seconds since last update (or null)
  lastUpdateTime: Date, // Last GPS update (or null)
  stateContext: "Vehicle stationary for 15 minutes with recent GPS data"
}
```

**Confidence Levels**:
- `HIGH`: Fresh data (< 5 minutes old)
- `MEDIUM`: Recent data (5-30 minutes old)
- `LOW`: Stale data (> 30 minutes old) or missing data

---

## Error Handling

All server actions return a consistent error format:

```typescript
{
  success: false,
  error: string  // Human-readable error message
}
```

**Common Error Scenarios**:

1. **Permission Denied**:
```typescript
{
  success: false,
  error: "Permission denied: gps:view required"
}
```

2. **Resource Not Found**:
```typescript
{
  success: false,
  error: "Vehicle not found or access denied"
}
```

3. **Invalid Input**:
```typescript
{
  success: false,
  error: "Invalid event ID format"
}
```

4. **Organization Isolation**:
```typescript
{
  success: false,
  error: "Event not found, not active, or access denied"
}
```

---

## Organization Isolation Strategy

### Enforcement Layers

1. **Query Service Layer** (`lib/monitoring/query-service.ts`)
   - Every function requires `organizationId` parameter
   - All Prisma queries include `where: { organizationId }`
   - No cross-organization data leakage possible

2. **Server Action Layer** (`app/admin/monitoring/actions.ts`)
   - Extracts `organizationId` from authenticated user context
   - Never trusts client-supplied organization IDs
   - Passes context org ID to query service

3. **RBAC Layer** (`lib/rbac/authorization.ts`)
   - `requireAuthorizationContext()` validates user session
   - `getAuthorizedDepartmentIds()` restricts department scope
   - `requireResourceAccess()` validates vehicle ownership

### Example Flow

```
Client Request: getFleetStates({ departmentIds: ['dept-1'] })
     ↓
Server Action: getFleetStates()
     ↓
Auth Context: requireAuthorizationContext()
     → organizationId: 'org-123' (from session)
     → authorizedDepartmentIds: ['dept-1', 'dept-2']
     ↓
Intersection: Requested ['dept-1'] ∩ Authorized ['dept-1', 'dept-2'] = ['dept-1']
     ↓
Query Service: getFleetMonitoringStates('org-123', { departmentIds: ['dept-1'] })
     ↓
Database Query:
     WHERE organizationId = 'org-123'
     AND departmentId IN ('dept-1')
     ↓
Response: Vehicles from org-123 in dept-1 only
```

---

## Testing

### Integration Tests

Run comprehensive API tests:

```bash
npm test lib/monitoring/__tests__/api-integration.test.ts
```

**Test Coverage**:
- ✅ Organization isolation
- ✅ RBAC permission checks
- ✅ Data quality (no fake coordinates)
- ✅ Pagination
- ✅ Event lifecycle (create → acknowledge → dismiss)
- ✅ Filter combinations
- ✅ Department scope restrictions

### Manual Testing Checklist

1. **Fleet States**:
   - [ ] Returns all vehicles in organization
   - [ ] Filters by department correctly
   - [ ] Does not return fake GPS data for vehicles without tracking
   - [ ] Respects department scope for limited users

2. **Vehicle Detail**:
   - [ ] Shows complete monitoring information
   - [ ] Includes recent events (last 30 days)
   - [ ] Rejects access to vehicles in other organizations
   - [ ] Rejects access to vehicles outside user's departments

3. **Event List**:
   - [ ] Pagination works correctly
   - [ ] All filters work (type, status, severity, date, vehicle, department)
   - [ ] No cross-organization event leakage
   - [ ] Events sorted by detection time (newest first)

4. **Event Actions**:
   - [ ] Can acknowledge active events
   - [ ] Can dismiss active events
   - [ ] Cannot modify events from other organizations
   - [ ] Records correct user ID and timestamp

5. **Utilization Summary**:
   - [ ] Calculates rates correctly
   - [ ] Department breakdown matches fleet states
   - [ ] Filters by department correctly

---

## Implementation Notes

### Why Server Actions, Not REST?

Following VI-Fleet conventions:
1. Type-safe client-server communication
2. No need for separate API route definitions
3. Automatic serialization/deserialization
4. Easier to co-locate with UI components
5. Built-in CSRF protection

### Why Not Vehicle-Specific Thresholds?

Decision made in Part 2:
- Organization-level configuration simplifies management
- 1-hour cache reduces database load
- Falls back to system defaults automatically
- Can be extended to vehicle-specific later if needed

### Event Deduplication

Partial unique index ensures only one ACTIVE event per vehicle/type:
```sql
CREATE UNIQUE INDEX idx_vehicle_events_active_unique
ON vehicle_events (organization_id, vehicle_id, event_type, status)
WHERE status = 'ACTIVE';
```

This prevents duplicate alerts while allowing historical records.

---

## Next Steps

### For Frontend Integration

1. **Dashboard Widget**:
   - Use `getFleetStates()` to show vehicle status overview
   - Use `listEvents({ statuses: ['ACTIVE'] })` for active alerts

2. **Vehicle Detail Page**:
   - Use `getVehicleDetail()` for complete monitoring view
   - Add acknowledge/dismiss buttons calling respective actions

3. **Events Log Page**:
   - Use `listEvents()` with filter UI
   - Implement pagination controls
   - Add event action buttons

4. **Utilization Report**:
   - Use `getUtilizationSummaryAction()` for dashboard charts
   - Display by-department breakdown

### For Background Processing

Already implemented in Part 3:
- Cron endpoint: `/api/internal/maintenance/event-detection`
- Recommended interval: 5 minutes
- Processes all organizations in batches

### For Configuration UI

Future enhancement:
- Admin page to adjust organization monitoring thresholds
- Use `lib/monitoring/config-service.ts`: `upsertMonitoringConfig()`
- UI can expose duration thresholds and severity settings

---

## API Summary

| Action | Permission | Purpose |
|--------|-----------|---------|
| `getFleetStates()` | `gps:view` | Real-time vehicle states |
| `getVehicleDetail()` | `gps:view` + `vehicles:view` | Single vehicle monitoring |
| `listEvents()` | `gps:view` | Event log with filters |
| `acknowledgeEventAction()` | `gps:manage` | Mark event as seen |
| `dismissEventAction()` | `gps:manage` | Mark event as irrelevant |
| `getUtilizationSummaryAction()` | `gps:reports:view` | Fleet utilization stats |

All APIs enforce organization isolation and department scope automatically.
