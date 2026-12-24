# GPS Monitoring API Testing Guide

Quick reference for testing the GPS Monitoring APIs.

## Run Integration Tests

```bash
# Run all monitoring tests
npm test lib/monitoring

# Run only API integration tests
npm test lib/monitoring/__tests__/api-integration.test.ts

# Run with coverage report
npm test -- --coverage lib/monitoring
```

## Manual Testing from Next.js Page

### 1. Test Fleet States

Add to any admin page (e.g., `app/admin/monitoring/page.tsx`):

```typescript
import { getFleetStates } from './actions';

export default async function MonitoringPage() {
  const result = await getFleetStates({});
  
  if (!result.success) {
    return <div>Error: {result.error}</div>;
  }
  
  return (
    <div>
      <h1>Fleet Monitoring</h1>
      <pre>{JSON.stringify(result.data, null, 2)}</pre>
    </div>
  );
}
```

### 2. Test Event List

```typescript
import { listEvents } from './actions';

export default async function EventsPage() {
  const result = await listEvents({
    statuses: ['ACTIVE'],
    limit: 20,
  });
  
  if (!result.success) {
    return <div>Error: {result.error}</div>;
  }
  
  return (
    <div>
      <h1>Active Events</h1>
      <div>Total: {result.data.pagination.total}</div>
      <pre>{JSON.stringify(result.data.events, null, 2)}</pre>
    </div>
  );
}
```

### 3. Test Vehicle Detail

```typescript
import { getVehicleDetail } from './actions';

export default async function VehicleDetailPage({ 
  params 
}: { 
  params: { vehicleId: string } 
}) {
  const result = await getVehicleDetail({ 
    vehicleId: params.vehicleId 
  });
  
  if (!result.success) {
    return <div>Error: {result.error}</div>;
  }
  
  const { vehicle, currentState, statistics } = result.data;
  
  return (
    <div>
      <h1>{vehicle.name}</h1>
      <div>State: {currentState.state}</div>
      <div>Confidence: {currentState.confidence}</div>
      <div>Active Events: {statistics.activeEventsCount}</div>
      <pre>{JSON.stringify(result.data, null, 2)}</pre>
    </div>
  );
}
```

### 4. Test Utilization Summary

```typescript
import { getUtilizationSummaryAction } from './actions';

export default async function UtilizationPage() {
  const result = await getUtilizationSummaryAction({});
  
  if (!result.success) {
    return <div>Error: {result.error}</div>;
  }
  
  const { totalVehicles, overallUtilizationRate, byState } = result.data;
  
  return (
    <div>
      <h1>Fleet Utilization</h1>
      <div>Total Vehicles: {totalVehicles}</div>
      <div>Utilization Rate: {(overallUtilizationRate * 100).toFixed(1)}%</div>
      <div>Active: {byState.ACTIVE}</div>
      <div>Idle: {byState.IDLE}</div>
      <div>Offline: {byState.OFFLINE}</div>
    </div>
  );
}
```

## Client Component Testing

For interactive testing with buttons:

```typescript
'use client';

import { useState } from 'react';
import { acknowledgeEventAction, dismissEventAction } from './actions';

export function EventActions({ eventId }: { eventId: string }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function handleAcknowledge() {
    setLoading(true);
    const result = await acknowledgeEventAction({ eventId });
    setMessage(result.success ? 'Acknowledged!' : result.error);
    setLoading(false);
  }

  async function handleDismiss() {
    setLoading(true);
    const result = await dismissEventAction({ eventId });
    setMessage(result.success ? 'Dismissed!' : result.error);
    setLoading(false);
  }

  return (
    <div>
      <button onClick={handleAcknowledge} disabled={loading}>
        Acknowledge
      </button>
      <button onClick={handleDismiss} disabled={loading}>
        Dismiss
      </button>
      {message && <div>{message}</div>}
    </div>
  );
}
```

## Testing Organization Isolation

### Test 1: Create Test Organizations

```sql
-- Create two test organizations
INSERT INTO organizations (id, name, code)
VALUES 
  ('test-org-1', 'Test Org 1', 'TEST1'),
  ('test-org-2', 'Test Org 2', 'TEST2');

-- Create vehicles in each org
INSERT INTO vehicles (id, name, license_plate, organization_id, status)
VALUES 
  ('vehicle-1', 'Vehicle 1', 'TEST-001', 'test-org-1', 'ACTIVE'),
  ('vehicle-2', 'Vehicle 2', 'TEST-002', 'test-org-2', 'ACTIVE');
```

### Test 2: Verify Isolation

Log in as user from `test-org-1`:

```typescript
const result = await getFleetStates({});
// Should only return vehicles from test-org-1
// Should NOT return vehicles from test-org-2
```

## Testing Permission Checks

### Test 1: User Without gps:view

Log in as user without `gps:view` permission:

```typescript
const result = await getFleetStates({});
// Should return: { success: false, error: "Permission denied: gps:view required" }
```

### Test 2: User Without gps:manage

Log in as user with only `gps:view` (not `gps:manage`):

```typescript
const result = await acknowledgeEventAction({ eventId: 'some-id' });
// Should return: { success: false, error: "Permission denied: gps:manage required" }
```

## Testing Department Scope

### Test 1: User with Limited Department Access

```sql
-- Create user with access only to dept-1
-- User should not see vehicles from dept-2
```

```typescript
const result = await getFleetStates({});
// Should only return vehicles from authorized departments
```

### Test 2: Filter by Unauthorized Department

```typescript
const result = await getFleetStates({
  departmentIds: ['unauthorized-dept-id']
});
// Should return empty array (intersection with authorized depts = empty)
```

## Testing Data Quality

### Test: Vehicle Without GPS Data

```sql
-- Create vehicle without tracking state
INSERT INTO vehicles (id, name, organization_id, status)
VALUES ('no-gps-vehicle', 'No GPS Vehicle', 'test-org-1', 'ACTIVE');
-- Do NOT create vehicleTrackingState for this vehicle
```

```typescript
const result = await getFleetStates({});
const noGpsVehicle = result.data.find(v => v.vehicleId === 'no-gps-vehicle');

// Verify data quality
expect(noGpsVehicle.state).toBe('UNKNOWN');
expect(noGpsVehicle.confidence).toBe('LOW');
expect(noGpsVehicle.lastKnownLocation).toBeNull();
expect(noGpsVehicle.currentSpeed).toBeNull();
// NEVER: { latitude: 0, longitude: 0 } or fake data
```

## Testing Pagination

### Test: Multiple Pages

```typescript
// Get first page
const page1 = await listEvents({
  limit: 10,
  offset: 0
});

console.log('Page 1:', page1.data.pagination);
// { total: 25, limit: 10, offset: 0, hasMore: true }

// Get second page
const page2 = await listEvents({
  limit: 10,
  offset: 10
});

console.log('Page 2:', page2.data.pagination);
// { total: 25, limit: 10, offset: 10, hasMore: true }

// Get third page
const page3 = await listEvents({
  limit: 10,
  offset: 20
});

console.log('Page 3:', page3.data.pagination);
// { total: 25, limit: 10, offset: 20, hasMore: false }
```

## Testing Event Filters

### Test: Multiple Filters Combined

```typescript
const result = await listEvents({
  vehicleIds: ['vehicle-1', 'vehicle-2'],
  eventTypes: ['PROLONGED_IDLE', 'GPS_OFFLINE_ALERT'],
  statuses: ['ACTIVE'],
  severities: ['HIGH', 'CRITICAL'],
  dateFrom: '2026-12-01T00:00:00Z',
  dateTo: '2026-12-31T23:59:59Z',
  limit: 50,
  offset: 0
});

// Verify all events match ALL filters
result.data.events.forEach(event => {
  expect(['vehicle-1', 'vehicle-2']).toContain(event.vehicleId);
  expect(['PROLONGED_IDLE', 'GPS_OFFLINE_ALERT']).toContain(event.eventType);
  expect(event.status).toBe('ACTIVE');
  expect(['HIGH', 'CRITICAL']).toContain(event.severity);
  // date checks...
});
```

## Testing Event Lifecycle

### Test: Full Event Workflow

```typescript
// 1. Create event (happens automatically via event detection)
// Or manually for testing:
import { createVehicleEvent } from '@/lib/monitoring';
const event = await createVehicleEvent({
  organizationId: 'test-org-1',
  vehicleId: 'vehicle-1',
  eventType: 'PROLONGED_IDLE',
  severity: 'MEDIUM',
  metadata: { duration: 3600 }
});

// 2. Event is ACTIVE
expect(event.status).toBe('ACTIVE');

// 3. Acknowledge event
const ackResult = await acknowledgeEventAction({ eventId: event.id });
expect(ackResult.success).toBe(true);

// 4. Verify acknowledged
const listResult = await listEvents({ statuses: ['ACTIVE'] });
const acknowledgedEvent = listResult.data.events.find(e => e.id === event.id);
expect(acknowledgedEvent.acknowledgedAt).not.toBeNull();
expect(acknowledgedEvent.status).toBe('ACTIVE'); // Still active

// 5. Dismiss event
const dismissResult = await dismissEventAction({ eventId: event.id });
expect(dismissResult.success).toBe(true);

// 6. Verify dismissed
const finalResult = await listEvents({ statuses: ['DISMISSED'] });
const dismissedEvent = finalResult.data.events.find(e => e.id === event.id);
expect(dismissedEvent.status).toBe('DISMISSED');
expect(dismissedEvent.resolvedAt).not.toBeNull();
```

## Performance Testing

### Test: Large Fleet Query

```typescript
console.time('Fleet States');
const result = await getFleetStates({});
console.timeEnd('Fleet States');
// Should complete in < 1 second for fleets up to 500 vehicles

console.log(`Loaded ${result.data.length} vehicles`);
```

### Test: Pagination Performance

```typescript
console.time('Event List - Page 1');
await listEvents({ limit: 100, offset: 0 });
console.timeEnd('Event List - Page 1');

console.time('Event List - Page 10');
await listEvents({ limit: 100, offset: 900 });
console.timeEnd('Event List - Page 10');
// Performance should remain consistent across pages
```

## Troubleshooting

### Issue: "Permission denied: gps:view required"

**Solution**: Verify user role has GPS permissions:

```sql
SELECT r.role, rp.permission
FROM users u
JOIN role_permissions rp ON rp.role = u.role
WHERE u.id = 'your-user-id'
  AND rp.permission LIKE 'gps:%';
```

### Issue: "Vehicle not found or access denied"

**Solution**: Verify vehicle belongs to user's organization and department:

```sql
SELECT v.id, v.name, v.organization_id, v.department_id
FROM vehicles v
WHERE v.id = 'vehicle-id';
```

### Issue: Empty result when expecting data

**Solution**: Check organization isolation:

```typescript
// Log the auth context
const authContext = await requireAuthorizationContext();
console.log('Organization ID:', authContext.organizationId);
console.log('User ID:', authContext.userId);
console.log('Authorized Departments:', await authContext.getAuthorizedDepartmentIds());
```

### Issue: State always shows UNKNOWN

**Solution**: Verify vehicle has tracking state:

```sql
SELECT vts.*
FROM vehicle_tracking_states vts
WHERE vts.vehicle_id = 'vehicle-id';
```

If no tracking state exists, vehicle will show `UNKNOWN` state (correct behavior).

## Next Steps

After confirming APIs work correctly:

1. ✅ Integration tests pass
2. ✅ Manual testing confirms organization isolation
3. ✅ Permission checks working correctly
4. ✅ Data quality verified (no fake GPS data)
5. ✅ Pagination working
6. → Build frontend UI components
7. → Set up cron job for event detection
8. → Deploy to staging environment
9. → User acceptance testing
10. → Production deployment
