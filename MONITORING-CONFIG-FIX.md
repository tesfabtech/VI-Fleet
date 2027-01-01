# OrganizationMonitoringConfig Schema Fix

**Date:** December 31, 2024, 23:45 UTC+3  
**Issue:** Monitoring dashboard error - "column idle_threshold_minutes does not exist"  
**Status:** ✅ **RESOLVED**

---

## Problem

After fixing VehicleEvent schema issues, the monitoring dashboard encountered a new error:

```
The column `organization_monitoring_configs.idle_threshold_minutes` does not exist in the current database.
```

**Location:** `lib/monitoring/config-service.ts` line 30  
**Root Cause:** OrganizationMonitoringConfig model in Prisma schema didn't match actual database structure

---

## Database vs Schema Mismatch

### Database Had (Correct Structure):
```
prolonged_idle_threshold_minutes        Int (default 15)
max_idle_before_stop_minutes            Int (default 5)
idle_continuity_window_minutes          Int (default 10)
max_idle_duration_before_inactive_hours Int (default 2)
inactive_threshold_hours                Int (default 24)
stop_duration_threshold_minutes         Int (default 10)
unusual_stop_duration_minutes           Int (default 60)
offline_alert_threshold_minutes         Int (default 30)
min_data_duration_for_state_minutes     Int (default 5)
speed_threshold_kmh                     Int (nullable)
speed_violation_duration_seconds        Int (default 10)
```

### Schema Had (Incorrect - Redesign v1):
```
idle_threshold_minutes       Int? (default 30)
unusual_stop_threshold_hours Int? (default 2)
gps_offline_threshold_minutes Int? (default 15)
inactivity_threshold_days    Int? (default 3)
speed_threshold_kmh          Int? (default 120)
```

**Problem:** Schema fields didn't match database columns at all.

---

## Solution

Updated `OrganizationMonitoringConfig` model in `prisma/schema.prisma` to match database:

```prisma
model OrganizationMonitoringConfig {
  id             String @id @default(uuid()) @db.Uuid
  organizationId String @unique @map("organization_id") @db.Uuid

  // All fields now match database exactly
  prolongedIdleThresholdMinutes       Int  @default(15) @map("prolonged_idle_threshold_minutes")
  maxIdleBeforeStopMinutes            Int  @default(5) @map("max_idle_before_stop_minutes")
  idleContinuityWindowMinutes         Int  @default(10) @map("idle_continuity_window_minutes")
  maxIdleDurationBeforeInactiveHours  Int  @default(2) @map("max_idle_duration_before_inactive_hours")
  inactiveThresholdHours              Int  @default(24) @map("inactive_threshold_hours")
  stopDurationThresholdMinutes        Int  @default(10) @map("stop_duration_threshold_minutes")
  unusualStopDurationMinutes          Int  @default(60) @map("unusual_stop_duration_minutes")
  offlineAlertThresholdMinutes        Int  @default(30) @map("offline_alert_threshold_minutes")
  minDataDurationForStateMinutes      Int  @default(5) @map("min_data_duration_for_state_minutes")
  speedThresholdKmh                   Int? @map("speed_threshold_kmh")
  speedViolationDurationSeconds       Int  @default(10) @map("speed_violation_duration_seconds")

  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt DateTime @default(now()) @map("updated_at") @db.Timestamptz(6)

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Restrict)

  @@map("organization_monitoring_configs")
}
```

### Key Changes:

1. **Field Names:** All 11 configuration fields updated to match database
2. **Required vs Nullable:** Changed from nullable (Int?) to required (Int) with defaults
3. **Default Values:** Updated to match database defaults
4. **onDelete:** Changed from Cascade to Restrict (matches database constraint)
5. **updatedAt:** Added @default(now()) (matches database)

---

## Code Compatibility

**No code changes required!**

The `lib/monitoring/config-service.ts` was already using the correct field names that match the database. The error occurred because the Prisma schema was out of sync.

```typescript
// config-service.ts already had correct field access:
const config: MonitoringConfig = {
  prolongedIdleThresholdMinutes: orgConfig?.prolongedIdleThresholdMinutes ?? ...,
  maxIdleBeforeStopMinutes: orgConfig?.maxIdleBeforeStopMinutes ?? ...,
  idleContinuityWindowMinutes: orgConfig?.idleContinuityWindowMinutes ?? ...,
  // ... etc
};
```

✅ No modifications needed in lib/monitoring/config-service.ts  
✅ No modifications needed in other monitoring services  

---

## Verification

✅ **Prisma schema valid:** Schema passes validation  
✅ **Prisma Client regenerated:** Version 7.10.1  
✅ **TypeScript compilation:** No OrganizationMonitoringConfig errors  
✅ **.next cache cleared:** Fresh build ready  

---

## Files Modified

| File | Change |
|------|--------|
| `prisma/schema.prisma` | Updated OrganizationMonitoringConfig model (lines 2467-2487) |

---

## Database Impact

**None** - Schema-only change. Database already had correct structure.

---

## Testing

The monitoring dashboard should now load without the config error. After the previous VehicleEvent fix and this config fix, the monitoring system should be fully functional.

**Test checklist:**
- [ ] Start dev server: `npm run dev`
- [ ] Navigate to `/transport/monitoring`
- [ ] Verify page loads without errors
- [ ] Check fleet states display
- [ ] Verify vehicle events display
- [ ] Test monitoring configuration loading

---

## Related Fixes

This is part of the monitoring system schema reconciliation:

1. ✅ **VehicleEvent schema** - Fixed enum mismatches (EXCESSIVE_SPEED → SPEED_THRESHOLD_VIOLATION, etc.)
2. ✅ **OrganizationMonitoringConfig schema** - Fixed field name mismatches (this fix)

Both issues stemmed from the redesign-v1 branch having different schema definitions than the origin/main backend that was merged.

---

## Conclusion

**OrganizationMonitoringConfig schema mismatch: RESOLVED ✅**

The monitoring configuration model now matches the database structure. All 11 configuration fields are properly mapped and accessible through Prisma Client.

**Combined with the VehicleEvent fix, the monitoring dashboard backend should now be fully operational.**

---

**Resolution completed:** 2024-12-31 23:45 UTC+3  
**Resolved by:** Kiro AI Assistant  
**Integration branch:** redesign-v1
