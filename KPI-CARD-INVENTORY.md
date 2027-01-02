# VI-Fleet Transport Manager: KPI Card Height Reduction Inventory
## Phase 1: Complete Inventory of All KPI/Count Cards

**Date:** 2024  
**Branch:** redesign-v2  
**Objective:** Reduce vertical height of ALL KPI/count cards across the entire workspace

---

## Executive Summary

**Total Pages with KPI Cards:** 11  
**Total KPI Cards Found:** 47  
**Shared Components:** 5  
**Page-Specific Implementations:** 2 (inline)  

---

## 1. TRIPS PAGE (`/transport/trips`)
**File:** `app/transport/trips/page.tsx`  
**Number of KPI Cards:** 5  
**Component:** INLINE (not using shared component)  
**Current Height/Spacing:**
- Container: `rounded-xl`, `p-4`, `shadow-2xs`
- Content: Standard Tailwind spacing
- Cards rendered inline with hardcoded structure

**Card Details:**
1. Ready to Schedule - `text-2xl` value, `text-xs` label, `text-[11px]` description
2. Scheduled Trips - `text-2xl` value, `text-xs` label, `text-[11px]` description
3. In Progress Now - `text-2xl` value, `text-xs` label, `text-[11px]` description
4. Interruptions - `text-2xl` value, `text-xs` label, `text-[11px]` description, badge system
5. Completions - `text-2xl` value, `text-xs` label, `text-[11px]` description, badge system

**CSS File:** `app/transport/trips/trips-page.css`
- `.trips-kpi-card`: `min-height: 140px`, `padding: 20px`
- `.trips-kpi-value`: `font-size: 32px`
- `.trips-kpi-label`: `font-size: 15px`
- `.trips-kpi-description`: `font-size: 12px`
- Dark mode: `min-height: 150px`

**Type:** Page-specific inline implementation

---

## 2. TRIPS DASHBOARD VIEW (`/transport/trips` - Dashboard)
**File:** `app/transport/trips/dashboard-view.tsx`  
**Number of KPI Cards:** 4  
**Component:** `TripsKPICards` from `components/trips/trips-kpi-cards.tsx`  
**Current Height/Spacing:**
- Container: `.trips-kpi-strip` grid layout
- Card: `min-height: 140px`, `padding: 20px`

**Card Details:**
1. Ready to schedule
2. Scheduled
3. In progress
4. Completed

**CSS File:** `app/transport/trips/trips-page.css` (same as above)
- `.trips-kpi-card`: `min-height: 140px`, `padding: 20px`
- `.trips-kpi-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.trips-kpi-value`: `font-size: 32px`
- Dark mode: `min-height: 150px`

**Type:** Shared component (`TripsKPICards`)

---

## 3. DRIVERS PAGE (`/transport/drivers`)
**File:** `app/transport/drivers/page.tsx`  
**Number of KPI Cards:** 4  
**Component:** INLINE (not using shared component)  
**Current Height/Spacing:**
- `.drivers-metrics-grid`: grid with `gap: 16px`
- `.drivers-metric-card`: `min-height: 140px`, `padding: 20px`

**Card Details:**
1. Total Drivers - All registered drivers
2. Active - Ready for assignment
3. Inactive - Off duty
4. Suspended - Under review

**CSS File:** `app/transport/drivers/drivers-page.css`
- `.drivers-metric-card`: `min-height: 140px`, `padding: 20px`
- `.drivers-metric-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.drivers-metric-value`: `font-size: 32px`
- Dark mode: `min-height: 150px`

**Type:** Page-specific inline implementation

---

## 4. VEHICLES PAGE (`/transport/vehicles`)
**File:** `app/transport/vehicles/page.tsx`  
**Number of KPI Cards:** 4  
**Component:** `VehicleKPICards` from `components/vehicles/vehicle-kpi-cards.tsx`  
**Current Height/Spacing:**
- `.vehicles-kpi-grid`: grid with `gap: 20px`
- `.vehicles-kpi-card`: `min-height: 140px`, `padding: 20px`

**Card Details:**
1. Total Vehicles - All registered vehicles
2. Available - Ready for assignment
3. Assigned - Currently on trips
4. Maintenance - Under service

**CSS File:** `app/transport/vehicles/vehicles-page.css`
- `.vehicles-kpi-card`: `min-height: 140px`, `padding: 20px`
- `.vehicles-kpi-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.vehicles-kpi-value`: `font-size: 32px`
- Dark mode: `min-height: 150px`

**Type:** Shared component (`VehicleKPICards`)

---

## 5. FLEET MONITORING PAGE (`/transport/monitoring`)
**File:** `app/transport/monitoring/page.tsx`  
**Number of KPI Cards:** 4  
**Component:** `ModernFleetOverview` from `components/monitoring/modern-fleet-overview.tsx`  
**Current Height/Spacing:**
- `.monitoring-kpi-grid`: grid with `gap: 20px`
- `.monitoring-kpi-card`: `min-height: 160px`, `height: 100%`, `padding: 20px`

**Card Details:**
1. Active Vehicles - Currently operating or moving
2. Idle Vehicles - Stationary with operation evidence
3. Offline Vehicles - GPS communication unavailable
4. Inactive Vehicles - Prolonged non-operation

**CSS File:** `components/monitoring/monitoring-master.css`
- `.monitoring-kpi-card`: `min-height: 160px`, `padding: 20px`
- `.monitoring-kpi-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.monitoring-kpi-value`: `font-size: 32px`
- Dark mode: `min-height: 170px`

**Type:** Shared component (`ModernFleetOverview`)

---

## 6. MAINTENANCE DASHBOARD (`/transport/maintenance`)
**File:** `app/transport/maintenance/page.tsx`  
**Number of KPI Cards:** 4  
**Component:** `MaintenanceKPICards` from `components/maintenance/maintenance-kpi-cards.tsx`  
**Current Height/Spacing:**
- `.maintenance-kpi-grid`: grid with `gap: 20px`
- `.maintenance-kpi-card`: `min-height: 140px`, `padding: 20px`

**Card Details:**
1. Total Records - Records in selected period
2. Scheduled - Preventive schedules
3. Upcoming - Vehicles approaching service
4. Overdue - Vehicles past service date

**CSS File:** `components/maintenance/maintenance-kpi-cards.css`
- `.maintenance-kpi-card`: `min-height: 140px`, `padding: 20px`
- `.maintenance-kpi-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.maintenance-kpi-value`: `font-size: 32px`
- Dark mode: `min-height: 150px`

**Type:** Shared component (`MaintenanceKPICards`)

---

## 7. MAINTENANCE COST REPORTS (`/transport/maintenance/cost-reports`)
**File:** `app/transport/maintenance/cost-reports/page.tsx`  
**Number of KPI Cards:** 4  
**Component:** `PremiumKPICard` from `components/maintenance/cost-reports/premium-kpi-card.tsx`  
**Current Height/Spacing:**
- Uses `.fuel-kpi-card` classes from `app/transport/fuel/fuel-pages.css`
- Card: `min-height: 140px`, `padding: 20px`

**Card Details:**
1. Total Maintenance Cost
2. Corrective Maintenance
3. Preventive Maintenance
4. Average Cost per Vehicle

**CSS File:** `app/transport/fuel/fuel-pages.css` (reuses fuel KPI styling)
- `.fuel-kpi-card`: `min-height: 140px`, `padding: 20px`
- `.fuel-kpi-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.fuel-kpi-value`: `font-size: 32px`

**Type:** Shared component (`PremiumKPICard`) - reuses fuel KPI CSS

---

## 8. FUEL ANALYTICS PAGE (`/transport/fuel/analytics`)
**File:** Inferred from component  
**Number of KPI Cards:** 4  
**Component:** `FuelAnalyticsKPICards` from `components/fuel/fuel-analytics-kpi-cards.tsx`  
**Current Height/Spacing:**
- `.fuel-kpi-grid`: grid layout
- `.fuel-kpi-card`: `min-height: 140px`, `padding: 20px`

**Card Details:**
1. Total Fuel Expenditure - X completed purchases
2. Total Fuel Purchased - X purchase records (Liters)
3. Petrol Expenditure - X liters purchased
4. Diesel Expenditure - X liters purchased

**CSS File:** `app/transport/fuel/fuel-pages.css`
- `.fuel-kpi-card`: `min-height: 140px`, `padding: 20px`
- `.fuel-kpi-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.fuel-kpi-value`: `font-size: 32px`
- Has `.fuel-kpi-footer` section for description and change percentage

**Type:** Shared component (`FuelAnalyticsKPICards`)

---

## 9. FUEL REQUESTS PAGE (`/transport/fuel/requests`)
**File:** `app/transport/fuel/requests/page.tsx`  
**Number of KPI Cards:** 4  
**Component:** `FuelRequestSummaryCards` from `components/fuel/fuel-request-summary-cards.tsx`  
**Current Height/Spacing:**
- `.fuel-kpi-grid`: grid with `gap: 16px`
- `.fuel-kpi-card`: `min-height: 140px`, `padding: 20px`

**Card Details:**
1. Total Requests - All fuel requests
2. Pending Approval - Awaiting review
3. Approved - Ready for purchase
4. Purchased - Fuel acquired

**CSS File:** `app/transport/fuel/fuel-pages.css`
- `.fuel-kpi-card`: `min-height: 140px`, `padding: 20px`
- `.fuel-kpi-icon`: `width: 38px`, `height: 38px`, `padding: 8px`
- `.fuel-kpi-value`: `font-size: 32px`

**Type:** Shared component (`FuelRequestSummaryCards`)

---

## 10. FUEL PURCHASE REPORTS (`/transport/fuel/purchase-reports`)
**File:** Inferred from route structure  
**Number of KPI Cards:** 4 (estimated)  
**Component:** Likely uses `FuelAnalyticsKPICards` or similar  
**Current Height/Spacing:**
- Expected to use `.fuel-kpi-card` classes
- `min-height: 140px`, `padding: 20px`

**Card Details:** (Need verification)
- Likely similar to fuel analytics cards

**CSS File:** `app/transport/fuel/fuel-pages.css`

**Type:** Likely shared component

---

## 11. TRANSPORT OVERVIEW PAGE (`/transport`)
**File:** `app/transport/page.tsx` → delegates to `TransportManagerOverview`  
**Number of KPI Cards:** 6-8 (estimated)  
**Component:** `TransportManagerOverview` from `components/dashboard/TransportManagerOverview`  
**Current Height/Spacing:** (Need verification)

**Card Details:** (Need verification)
- Aggregated metrics from various transport subsystems

**Type:** Shared component (likely)

---

## COMPONENT SUMMARY

### Shared KPI Components (Master Design System)

1. **`TripsKPICards`** (`components/trips/trips-kpi-cards.tsx`)
   - Uses: Trips dashboard view
   - CSS: `app/transport/trips/trips-page.css`
   - Cards: 4
   - Height: `min-height: 140px` (light), `150px` (dark)

2. **`VehicleKPICards`** (`components/vehicles/vehicle-kpi-cards.tsx`)
   - Uses: Vehicles page
   - CSS: `app/transport/vehicles/vehicles-page.css`
   - Cards: 4
   - Height: `min-height: 140px` (light), `150px` (dark)

3. **`ModernFleetOverview`** (`components/monitoring/modern-fleet-overview.tsx`)
   - Uses: Fleet monitoring page
   - CSS: `components/monitoring/monitoring-master.css`
   - Cards: 4
   - Height: `min-height: 160px` (light), `170px` (dark)

4. **`MaintenanceKPICards`** (`components/maintenance/maintenance-kpi-cards.tsx`)
   - Uses: Maintenance dashboard
   - CSS: `components/maintenance/maintenance-kpi-cards.css`
   - Cards: 4
   - Height: `min-height: 140px` (light), `150px` (dark)

5. **`FuelAnalyticsKPICards`** (`components/fuel/fuel-analytics-kpi-cards.tsx`)
   - Uses: Fuel analytics page
   - CSS: `app/transport/fuel/fuel-pages.css`
   - Cards: 4
   - Height: `min-height: 140px`
   - Special: Has footer section with description/change percentage

6. **`FuelRequestSummaryCards`** (`components/fuel/fuel-request-summary-cards.tsx`)
   - Uses: Fuel requests page
   - CSS: `app/transport/fuel/fuel-pages.css`
   - Cards: 4
   - Height: `min-height: 140px`

7. **`PremiumKPICard`** (`components/maintenance/cost-reports/premium-kpi-card.tsx`)
   - Uses: Maintenance cost reports
   - CSS: `app/transport/fuel/fuel-pages.css` (reuses fuel styling)
   - Cards: 4 instances
   - Height: `min-height: 140px`

### Page-Specific Inline Implementations

1. **Trips Page KPI Strip** (`app/transport/trips/page.tsx`)
   - Cards: 5
   - Inline hardcoded structure
   - CSS: `app/transport/trips/trips-page.css`
   - Height: `min-height: 140px` (light), `150px` (dark)

2. **Drivers Page Metrics** (`app/transport/drivers/page.tsx`)
   - Cards: 4
   - Inline hardcoded structure
   - CSS: `app/transport/drivers/drivers-page.css`
   - Height: `min-height: 140px` (light), `150px` (dark)

---

## CSS FILES TO MODIFY

1. **`app/transport/trips/trips-page.css`**
   - Classes: `.trips-kpi-card`, `.trips-kpi-icon`, `.trips-kpi-value`, `.trips-kpi-label`, `.trips-kpi-description`
   - Current: `min-height: 140px` / `150px` (dark)
   - Affects: Trips page inline + TripsKPICards component

2. **`app/transport/drivers/drivers-page.css`**
   - Classes: `.drivers-metric-card`, `.drivers-metric-icon`, `.drivers-metric-value`, `.drivers-metric-label`, `.drivers-metric-description`
   - Current: `min-height: 140px` / `150px` (dark)
   - Affects: Drivers page inline

3. **`app/transport/vehicles/vehicles-page.css`**
   - Classes: `.vehicles-kpi-card`, `.vehicles-kpi-icon`, `.vehicles-kpi-value`, `.vehicles-kpi-label`, `.vehicles-kpi-description`
   - Current: `min-height: 140px` / `150px` (dark)
   - Affects: VehicleKPICards component

4. **`components/monitoring/monitoring-master.css`**
   - Classes: `.monitoring-kpi-card`, `.monitoring-kpi-icon`, `.monitoring-kpi-value`, `.monitoring-kpi-label`, `.monitoring-kpi-description`
   - Current: `min-height: 160px` / `170px` (dark)
   - Affects: ModernFleetOverview component

5. **`components/maintenance/maintenance-kpi-cards.css`**
   - Classes: `.maintenance-kpi-card`, `.maintenance-kpi-icon`, `.maintenance-kpi-value`, `.maintenance-kpi-label`, `.maintenance-kpi-description`
   - Current: `min-height: 140px` / `150px` (dark)
   - Affects: MaintenanceKPICards component

6. **`app/transport/fuel/fuel-pages.css`**
   - Classes: `.fuel-kpi-card`, `.fuel-kpi-icon`, `.fuel-kpi-value`, `.fuel-kpi-label`, `.fuel-kpi-subtitle`, `.fuel-kpi-footer`
   - Current: `min-height: 140px`
   - Affects: FuelAnalyticsKPICards, FuelRequestSummaryCards, PremiumKPICard components

---

## COMMON PATTERN ANALYSIS

### Consistent Elements Across All Cards:

1. **Icon Container** (top-left)
   - Size: `38px × 38px`
   - Padding: `8px`
   - Border: `1.5px solid`
   - Border-radius: `10px`
   - Background: `rgba(239, 174, 72, 0.1)` (light) / `rgba(17, 31, 56, 0.9)` (dark)
   - Border color: `rgba(239, 174, 72, 0.3-0.4)`

2. **Card Container**
   - Min-height: `140px` (most), `160px` (monitoring)
   - Padding: `20px`
   - Border-radius: `18px`
   - Border-top: `3px solid #4c97ff` (accent)
   - Gap between children: `12px`
   - Display: `flex`, `flex-direction: column`

3. **Label**
   - Font-size: `15px`
   - Font-weight: `600`
   - Letter-spacing: `0.01em`
   - Line-height: `1.3`

4. **Value**
   - Font-size: `32px`
   - Font-weight: `700`
   - Letter-spacing: `-0.02em`
   - Line-height: `1`
   - Color: `#4C97FF` (uniform blue)

5. **Description**
   - Font-size: `12px`
   - Font-weight: `400-500`
   - Text-transform: `uppercase`
   - Letter-spacing: `0.05em`
   - Line-height: `1.3`

### Variations:

- **Monitoring cards**: Taller (`160px` light, `170px` dark)
- **Fuel analytics cards**: Have `.fuel-kpi-footer` section with border-top
- **Trips page inline**: Includes badge system for interruptions/completions

---

## RECOMMENDATIONS FOR PHASE 2

### Target Compact Dimensions:

1. **Card min-height:**
   - Reduce from `140-160px` → **`110-120px`**
   - Monitoring: Reduce from `160-170px` → **`120-130px`**

2. **Card padding:**
   - Reduce from `20px` → **`16px`**

3. **Icon size:**
   - Reduce from `38px × 38px` → **`32px × 32px`**
   - Padding: Reduce from `8px` → **`6px`**

4. **Value font-size:**
   - Reduce from `32px` → **`28px`**

5. **Label font-size:**
   - Reduce from `15px` → **`14px`**

6. **Description font-size:**
   - Keep at `12px` or reduce to **`11px`**

7. **Gap between elements:**
   - Reduce from `12px` → **`8-10px`**

### Strategy:

1. Create master compact CSS classes that can be applied to all card types
2. Maintain light/dark mode consistency
3. Test with longest label/description text to ensure no overflow
4. Validate hover states and transitions still work properly
5. Ensure accessibility (touch targets, readability)

---

## VERIFICATION CHECKLIST

- [x] Trips page KPI strip (inline)
- [x] Trips dashboard KPI component
- [x] Drivers page metrics
- [x] Vehicles page KPI cards
- [x] Fleet monitoring overview cards
- [x] Maintenance dashboard KPI cards
- [x] Maintenance cost reports cards
- [x] Fuel analytics KPI cards
- [x] Fuel requests summary cards
- [ ] Fuel purchase reports page (needs verification)
- [ ] Transport overview dashboard (needs verification)

---

**END OF INVENTORY**
