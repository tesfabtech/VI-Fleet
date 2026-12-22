# Vehicle Odometer and Preventive Maintenance Mileage Synchronization

## Overview

This document describes the automatic synchronization system that ensures vehicle odometer updates always trigger recalculation of preventive maintenance mileage tracking fields.

## Critical Requirement

**AUTOMATIC SYNCHRONIZATION**: Whenever a vehicle's `currentOdometer` is updated, the system MUST automatically recalculate and persist `remainingMileage` and `remainingMileagePercentage` without manual intervention.

## Synchronized Fields

| Field | Description | Calculation |
|-------|-------------|-------------|
| `currentOdometer` | Current vehicle odometer reading | User input or trip odometer |
| `lastServiceOdometer` | Odometer at last preventive service | Set during service cycle reset |
| `serviceMileage` | Service interval in km | User configurable (default 5000) |
| `nextServiceOdometer` | Odometer at next service | `lastServiceOdometer + serviceMileage` |
| `remainingMileage` | Kilometers until service | `nextServiceOdometer - currentOdometer` |
| `remainingMileagePercentage` | Percentage remaining | `(remainingMileage / serviceMileage) × 100` |

## Calculation Rules

### Ordinary Odometer Update

When only `currentOdometer` changes (manual edit, trip start, trip completion):

1. ✅ Update `currentOdometer`
2. ✅ Recalculate `remainingMileage`
3. ✅ Recalculate `remainingMileagePercentage`
4. ❌ **DO NOT** change `lastServiceOdometer`
5. ❌ **DO NOT** change `nextServiceOdometer`
6. ❌ **DO NOT** reset the service cycle

**Example:**
```
Before: currentOdometer = 24000, nextServiceOdometer = 25000, serviceMileage = 5000
Update: currentOdometer = 24600 (trip completion)
After:  currentOdometer = 24600, nextServiceOdometer = 25000 (unchanged)
        remainingMileage = 400, remainingMileagePercentage = 8
```

### Service Cycle Reset (Manager Verification)

When preventive maintenance is verified:

1. ✅ Update `currentOdometer` (if newer)
2. ✅ Set `lastServiceOdometer = verifiedOdometer`
3. ✅ Calculate `nextServiceOdometer = verifiedOdometer + serviceMileage`
4. ✅ Recalculate `remainingMileage`
5. ✅ Recalculate `remainingMileagePercentage`

**Example:**
```
Before: currentOdometer = 25000, nextServiceOdometer = 25000
Verify: verifiedOdometer = 25000, serviceMileage = 5000
After:  currentOdometer = 25000, lastServiceOdometer = 25000
        nextServiceOdometer = 30000, remainingMileage = 5000
        remainingMileagePercentage = 100
```

## Authoritative Calculation Function

**Location:** `lib/vehicles/vehicle-service.ts`

```typescript
export function recalculateRemainingMileage(
  currentOdometer: Prisma.Decimal | number | string,
  existingNextServiceOdometer: Prisma.Decimal | number | string,
  existingServiceMileage: Prisma.Decimal | number | string,
): {
  remainingMileage: Prisma.Decimal;
  remainingMileagePercentage: Prisma.Decimal;
}
```

**Usage:** This function MUST be used for all ordinary odometer updates to ensure consistency.

## Odometer Update Paths

### 1. Vehicle Registration
**File:** `lib/vehicles/vehicle-service.ts` → `createVehicleWithGps()`  
**Behavior:** Initializes service cycle with `currentOdometer` as baseline  
**Fields Set:**
- `currentOdometer` (user input)
- `lastServiceOdometer = currentOdometer`
- `nextServiceOdometer = currentOdometer + serviceMileage`
- `remainingMileage = serviceMileage`
- `remainingMileagePercentage = 100`

### 2. Manual Vehicle Edit
**File:** `lib/vehicles/vehicle-service.ts` → `updateVehicleWithGps()`  
**Behavior:** Recalculates remaining mileage, preserves service cycle  
**Triggers:**
- Transport Manager edits odometer via vehicle form
- Uses `recalculateRemainingMileage()` if only odometer changed
- Full recalculation if `serviceMileage` changed

### 3. Trip Start
**File:** `lib/driver-trip/trip-execution-service.ts` → `startTrip()`  
**Behavior:** Updates odometer to max(existing, startOdometer), recalculates remaining  
**Triggers:**
- Driver submits start odometer
- Uses `recalculateRemainingMileage()`
- Preserves service cycle

### 4. Trip Completion
**File:** `lib/driver-trip/trip-execution-service.ts` → `completeTrip()`  
**Behavior:** Updates odometer to max(existing, endOdometer), recalculates remaining  
**Triggers:**
- Driver submits end odometer
- Uses `recalculateRemainingMileage()`
- Preserves service cycle

### 5. Preventive Maintenance Verification
**File:** `lib/maintenance/cost-report-service.ts` → `verifyMaintenanceCostReport()`  
**Behavior:** Resets service cycle with new baseline  
**Triggers:**
- Manager verifies preventive maintenance cost report
- Establishes new service cycle
- Uses `recalculateRemainingMileage()` for final calculation

## Database Consistency

All odometer updates are performed within database transactions to ensure:
- ✅ Atomic updates of `currentOdometer` and remaining mileage fields
- ✅ No partial updates (odometer changed but mileage stale)
- ✅ Rollback on error preserves data integrity
- ✅ Concurrent updates properly serialized via row locks

## Frontend Synchronization

After successful odometer update, the system automatically revalidates:

| Update Source | Revalidated Paths |
|--------------|-------------------|
| Vehicle Edit | `/transport/vehicles`, `/transport/vehicles/[id]`, `/transport/maintenance/schedule/eligible` |
| Trip Start/Complete | `/driver/trips`, `/transport/trips`, `/transport/vehicles`, `/transport/maintenance/schedule/eligible` |
| Maintenance Verification | `/transport/maintenance/requests`, `/transport/maintenance/scheduled`, `/transport/vehicles`, `/transport/maintenance/schedule/eligible` |

**Result:** All pages display synchronized, up-to-date mileage data immediately.

## Preventive Maintenance Eligibility

The eligibility determination uses the automatically synchronized mileage values:

```typescript
const isEligible =
  vehicle.currentOdometer !== null &&
  vehicle.nextServiceOdometer !== null &&
  vehicle.serviceMileage !== null &&
  vehicle.nextServiceOdometer.sub(vehicle.currentOdometer).toNumber() <= 500;
```

**Thresholds:**
- `remainingMileage > 500` → NOT ELIGIBLE
- `0 < remainingMileage ≤ 500` → ELIGIBLE (DUE)
- `remainingMileage ≤ 0` → ELIGIBLE (OVERDUE)
- Any field `null` → NOT_CONFIGURED (not eligible)

## Implementation Guarantees

✅ **No odometer update can leave mileage fields stale**  
✅ **All update paths use centralized calculation**  
✅ **Service cycle preserved during ordinary updates**  
✅ **Service cycle reset only on manager verification**  
✅ **Frontend always displays latest synchronized data**  
✅ **Database transactions ensure atomic updates**  
✅ **Null values handled safely (vehicles without tracking)**  
✅ **Decimal precision maintained throughout calculations**  

## Testing

Run mileage synchronization tests:
```bash
npm test lib/vehicles/mileage-sync.test.ts
```

Covers:
- Remaining mileage calculation accuracy
- Percentage calculation accuracy
- Overdue scenarios (negative remaining)
- Edge cases (zero remaining, full interval)
- Input type flexibility (Decimal, number, string)
- Eligibility threshold validation

## Maintenance Notes

**When adding new odometer update paths:**
1. Import `recalculateRemainingMileage` from `lib/vehicles/vehicle-service`
2. Fetch existing `nextServiceOdometer` and `serviceMileage` from database
3. Call `recalculateRemainingMileage()` with new odometer
4. Update `remainingMileage` and `remainingMileagePercentage` in same transaction
5. Add appropriate path revalidation including `/transport/maintenance/schedule/eligible`
6. Add test coverage for new path

**DO NOT:**
- ❌ Update `currentOdometer` without recalculating remaining mileage
- ❌ Implement custom mileage calculation logic (use centralized function)
- ❌ Reset `nextServiceOdometer` during ordinary odometer updates
- ❌ Allow stale data to be displayed after updates
- ❌ Skip transaction wrapping for atomic updates

## Related Documentation

- [Preventive Maintenance Business Logic](../lib/maintenance/business-logic.ts)
- [Vehicle Service](../lib/vehicles/vehicle-service.ts)
- [Trip Execution Service](../lib/driver-trip/trip-execution-service.ts)
- [Maintenance Cost Report Service](../lib/maintenance/cost-report-service.ts)
