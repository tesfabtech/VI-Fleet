# Dashboard File-by-File Implementation Report

**Feature Branch:** `feature/maintenance-fuel-improvements`  
**Report Generated:** 2025-01-28  
**Analyst:** VI-Fleet Development Team

---

## 1. Overview

This report provides a complete analysis of **17 dashboard-related files** created or modified as part of the Maintenance and Fuel Management module implementation. The analysis covers:

- **Purpose and functionality** of each file
- **Internal implementation** details
- **User roles** and access patterns
- **Integration** between files
- **Classification** (CORE, SHARED, ADDITIONAL, DELETED)

The dashboard system enables drivers to:
- Access a unified driver interface at `/dashboard`
- View and complete preventive maintenance schedules
- Submit and track corrective maintenance requests
- Create and monitor fuel requests
- View trip and profile information

---

## 2. Exact File Inventory

| # | File Path | Status | Type |
|---|-----------|--------|------|
| 1 | `app/dashboard/layout.tsx` | New | Layout Component |
| 2 | `app/dashboard/page.tsx` | New | Page Component |
| 3 | `app/dashboard/route.ts` | **DELETED** | Route Handler |
| 4 | `app/dashboard/fuel-requests/page.tsx` | New | Page Component |
| 5 | `app/dashboard/fuel-requests/[id]/page.tsx` | New | Dynamic Page |
| 6 | `app/dashboard/fuel-requests/new/page.tsx` | New | Page Component |
| 7 | `app/dashboard/history/page.tsx` | New | Redirect Page |
| 8 | `app/dashboard/maintenance/actions.ts` | New | Server Actions |
| 9 | `app/dashboard/maintenance/corrective-request-panel.tsx` | New | Client Component |
| 10 | `app/dashboard/maintenance/page.tsx` | New | Page Component |
| 11 | `app/dashboard/maintenance/[id]/page.tsx` | New | Dynamic Page |
| 12 | `app/dashboard/maintenance/[id]/edit\page.tsx` | New | Dynamic Page |
| 13 | `app/dashboard/maintenance/complete/page.tsx` | New | Page Component |
| 14 | `app/dashboard/maintenance/corrective/[id]/edit/page.tsx` | New | Dynamic Page |
| 15 | `app/dashboard/maintenance/corrective/[id]/complete/page.tsx` | New | Dynamic Page |
| 16 | `app/dashboard/profile/page.tsx` | New | Redirect Page |
| 17 | `app/dashboard/trips/page.tsx` | New | Redirect Page |
| 18 | `app/department/requests/actions.ts` | Modified | Server Actions |
| 19 | `app/department/requests/request-form.tsx` | Modified | Client Component |

**Total:** 19 files (16 new, 1 deleted, 2 modified)

---

## 3. File-by-File Explanation

### 3.1 Dashboard Core Files

#### File 1: `app/dashboard/layout.tsx`

[View source](../app/dashboard/layout.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Provides shared layout wrapper for all `/dashboard/*` routes with driver authentication, header, and bottom navigation |
| **Main responsibility** | Authenticate user as driver, fetch driver profile, render persistent UI chrome (DriverHeader, DriverBottomNav) |
| **Implementation** | Server component that validates session → checks RBAC → resolves dashboard path → queries driver record → renders layout with driver info |
| **User role** | DRIVER (enforced via `resolveUserDashboardPath` - redirects non-drivers to their appropriate dashboard) |
| **Integration** | Used by all dashboard pages; imports `DriverHeader` and `DriverBottomNav` from `components/driver/`; calls `getAuthorizationContext` and `resolveUserDashboardPath` from `lib/rbac` and `lib/dashboard` |
| **Classification** | **SHARED** - Provides navigation infrastructure for maintenance and fuel modules |

**Key functions:**
- **Authentication check:** `auth()` → redirect to `/login` if no session
- **Authorization:** `getAuthorizationContext()` → `resolveUserDashboardPath()` → redirect if not driver
- **Driver lookup:** `prisma.driver.findFirst()` with organization and user filters
- **Layout rendering:** DriverHeader (name, org, license), main content area, DriverBottomNav (basePath `/dashboard`)

**Data flow:**
```
Session → AuthContext → Dashboard Path Resolution → Driver Query → Layout Props → Header + Nav
```

---

#### File 2: `app/dashboard/page.tsx`

[View source](../app/dashboard/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Replaces deleted `route.ts`; landing page for `/dashboard` that renders driver dashboard content |
| **Main responsibility** | Authorize driver access and render `DriverDashboardContent` component |
| **Implementation** | Checks auth context → validates driver role (legacy or RBAC assignment) → redirects non-drivers → imports and renders `DriverDashboardContent` from `/app/driver/page` |
| **User role** | DRIVER |
| **Integration** | Consumes `DriverDashboardContent` from existing `/app/driver/page.tsx`; enables nested routes for maintenance and fuel under `/dashboard` |
| **Classification** | **SHARED** - Entry point for driver dashboard experience |

**Why route.ts was replaced:**
- **OLD:** `app/dashboard/route.ts` was a Route Handler that only performed `redirect("/driver")` - cannot render content
- **NEW:** `app/dashboard/page.tsx` is a Page Component that renders `DriverDashboardContent` inline, enabling nested routes like `/dashboard/maintenance` and `/dashboard/fuel-requests`

---

#### File 3: `app/dashboard/route.ts` (DELETED)

| Aspect | Details |
|--------|---------|
| **Why deleted** | Route Handlers cannot render UI; replaced with `page.tsx` to enable nested dashboard routes |
| **Previous function** | Redirected all `/dashboard` traffic to `/driver` |
| **Replacement** | `app/dashboard/page.tsx` now renders dashboard content directly |
| **Classification** | **DELETED** |

---

### 3.2 Fuel Request Files

#### File 4: `app/dashboard/fuel-requests/page.tsx`

[View source](../app/dashboard/fuel-requests/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Provides driver access to fuel request list under `/dashboard` hierarchy |
| **Main responsibility** | Wrapper page that imports and renders `DriverFuelRequestsContent` |
| **Implementation** | Simple component delegation: `export default function() { return <DriverFuelRequestsContent /> }` |
| **User role** | DRIVER |
| **Integration** | Consumes `DriverFuelRequestsContent` from `app/driver/fuel-requests/page.tsx`; accessible via DriverBottomNav |
| **Classification** | **CORE** - Direct fuel module integration |

---

#### File 5: `app/dashboard/fuel-requests/[id]/page.tsx`

[View source](../app/dashboard/fuel-requests/[id]/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Dynamic route for viewing individual fuel request details |
| **Main responsibility** | Wrapper for `TrackDriverFuelRequestContent` with dashboard path context |
| **Implementation** | Receives `params: Promise<{ id: string }>` and passes to `TrackDriverFuelRequestContent` |
| **User role** | DRIVER |
| **Integration** | Consumes `TrackDriverFuelRequestContent` from `app/driver/fuel-requests/[id]/page.tsx` |
| **Classification** | **CORE** - Fuel request tracking |

---

#### File 6: `app/dashboard/fuel-requests/new/page.tsx`

[View source](../app/dashboard/fuel-requests/new/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Fuel request creation form under `/dashboard/fuel-requests/new` |
| **Main responsibility** | Wrapper for `NewDriverFuelRequestContent` |
| **Implementation** | Receives `searchParams` (for pre-filled trip context) and passes to `NewDriverFuelRequestContent` |
| **User role** | DRIVER |
| **Integration** | Consumes `NewDriverFuelRequestContent` from `app/driver/fuel-requests/new/page.tsx` |
| **Classification** | **CORE** - Fuel request creation |

---

### 3.3 History, Profile, Trips (Redirects)

#### File 7: `app/dashboard/history/page.tsx`

[View source](../app/dashboard/history/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Redirect convenience route for history navigation |
| **Main responsibility** | `redirect("/driver/history")` |
| **Implementation** | Simple Next.js redirect |
| **User role** | DRIVER |
| **Integration** | Points to existing driver history page |
| **Classification** | **ADDITIONAL** - Navigation convenience, not maintenance/fuel specific |

---

#### File 16: `app/dashboard/profile/page.tsx`

[View source](../app/dashboard/profile/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Redirect to driver profile page |
| **Main responsibility** | `redirect("/driver/profile")` |
| **User role** | DRIVER |
| **Integration** | Points to existing driver profile page |
| **Classification** | **ADDITIONAL** - Navigation convenience |

---

#### File 17: `app/dashboard/trips/page.tsx`

[View source](../app/dashboard/trips/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Redirect to driver trips page |
| **Main responsibility** | `redirect("/driver/trips")` |
| **User role** | DRIVER |
| **Integration** | Points to existing driver trips page |
| **Classification** | **ADDITIONAL** - Navigation convenience |

---

### 3.4 Maintenance Module

#### File 8: `app/dashboard/maintenance/actions.ts`

[View source](../app/dashboard/maintenance/actions.ts)

| Aspect | Details |
|--------|---------|
| **Why created** | Server actions for driver maintenance workflows (preventive completion, corrective submission) |
| **Main responsibility** | Handle form submissions for maintenance completion and corrective requests with RBAC validation, database transactions, and notification dispatch |
| **Implementation** | Six exported server actions with authentication, validation, Prisma transactions, and alert creation |
| **User role** | DRIVER |
| **Integration** | Called from maintenance forms; creates MaintenanceRequest, MaintenanceCostReport, MaintenanceRecord; notifies transport managers via `createIdempotentAlert` |
| **Classification** | **CORE** - Maintenance module backend |

**Exported actions:**

1. **`submitMaintenanceCompletionAction`**  
   Driver submits completion details for a SCHEDULED preventive maintenance.
   
   **Flow:**
   ```
   Form Data → Auth Check → Schedule Validation → Transaction Start
     → Create MaintenanceRecord (status: COMPLETED)
     → Create MaintenanceRequest (linked to schedule + record)
     → Create MaintenanceCostReport (status: SUBMITTED, verificationStatus: PENDING)
     → Notify Transport Managers → Revalidate Paths → Redirect
   ```

2. **`editMaintenanceCompletionAction`**  
   Driver edits and resubmits SUBMITTED or RETURNED completion.
   
   **Flow:**
   ```
   Form Data → Auth Check → Cost Report Validation (editable guard)
     → Update MaintenanceCostReport → Update MaintenanceRecord
     → Reset verificationStatus to PENDING → Notify Managers → Redirect
   ```

3. **`submitCorrectiveRequestAction`**  
   Driver creates a new corrective maintenance request.
   
   **Flow:**
   ```
   Form Data → Auth Check → Vehicle Assignment Validation
     → Create MaintenanceRequest (maintenanceType: CORRECTIVE, status: PENDING)
     → Notify Transport Managers → Redirect
   ```

4. **`editCorrectiveRequestAction`**  
   Driver edits a PENDING corrective request.
   
   **Flow:**
   ```
   Form Data → Auth Check → Status Guard (PENDING only)
     → Update MaintenanceRequest fields → Redirect
   ```

5. **`submitCorrectiveCompletionAction`**  
   Driver submits completion for an APPROVED corrective request.
   
   **Flow:**
   ```
   Form Data → Auth Check → Request Status Guard (APPROVED)
     → Create MaintenanceRecord → Update MaintenanceRequest (status: COMPLETED)
     → Create MaintenanceCostReport (PENDING verification)
     → Notify Managers → Redirect
   ```

**Key functions:**
- `text(formData, key)` - Extract trimmed string
- `decimal(raw)` - Parse Prisma.Decimal from string
- `createIdempotentAlert()` - Notify transport managers with duplicate prevention

---

#### File 9: `app/dashboard/maintenance/corrective-request-panel.tsx`

[View source](../app/dashboard/maintenance/corrective-request-panel.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Interactive client component for submitting corrective maintenance requests |
| **Main responsibility** | Multi-step form UI: vehicle selection → category selection → full form submission |
| **Implementation** | Client component with useState for form step management; calls `submitCorrectiveRequestAction` |
| **User role** | DRIVER |
| **Integration** | Rendered on `/dashboard/maintenance?tab=corrective`; receives `assignedVehicles` as prop; submits via server action |
| **Classification** | **CORE** - Corrective maintenance UX |

**UI flow:**
1. **Hidden state:** Shows "New Corrective Request" button
2. **Selecting state:** Dropdowns for maintenance category + assigned vehicle
3. **Form state:** Auto-populated vehicle info + driver input fields (priority, date, title, odometer, description)

**Maintenance categories:**
- Engine, Brake System, Tyres, Electrical System, Transmission, Suspension, Cooling System, Body & Exterior, Other

**Form fields:**
- `issueCategory` (hidden, from dropdown)
- `vehicleId` (hidden, from dropdown)
- `urgency` (LOW/MEDIUM/HIGH/URGENT)
- `preferredServiceDate` (date picker, defaults to today)
- `title` (required, 3-200 chars)
- `odometer` (pre-filled from vehicle.currentOdometer)
- `description` (optional, additional details)

---

#### File 10: `app/dashboard/maintenance/page.tsx`

[View source](../app/dashboard/maintenance/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Main maintenance dashboard with preventive and corrective tabs |
| **Main responsibility** | Display driver's scheduled maintenance, corrective requests, and submission panel |
| **Implementation** | Server component with tab switching (preventive/corrective), filters, pagination, action cells |
| **User role** | DRIVER |
| **Integration** | Fetches data via `getDriverMaintenanceSchedules`, `getDriverCorrectiveRequests`, `getDriverAssignedVehicles` from `lib/maintenance/queries`; renders `CorrectiveRequestPanel` |
| **Classification** | **CORE** - Maintenance dashboard hub |

**Key features:**
- **Tab system:** Preventive (scheduled maintenance) vs Corrective (reported issues)
- **Preventive filters:** Search, status (SCHEDULED/SUBMITTED/RETURNED/VERIFIED/REJECTED/COMPLETED)
- **Corrective filters:** Search, status (PENDING/APPROVED/COMPLETED/VERIFIED/REJECTED/CANCELLED)
- **Pagination:** 10 items per page
- **Action cells:**
  - Preventive: "Complete" button (SCHEDULED) → Edit/View (SUBMITTED) → Resubmit/View (RETURNED)
  - Corrective: Edit/Track (PENDING) → Complete/Track (APPROVED) → View (COMPLETED/VERIFIED)

**Data flow:**
```
Auth Check → Parallel Queries (schedules, requests, vehicles)
  → Tab Rendering → Table with Action Cells → Links to Detail/Form Pages
```

---

#### File 11: `app/dashboard/maintenance/[id]/page.tsx`

[View source](../app/dashboard/maintenance/[id]/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | View details of a submitted maintenance cost report |
| **Main responsibility** | Display read-only report with vehicle, maintenance info, cost breakdown, verification status |
| **Implementation** | Server component that queries `MaintenanceCostReport` by ID with authorization check |
| **User role** | DRIVER (must own the submission) |
| **Integration** | Linked from maintenance list action cells; provides Edit link if editable |
| **Classification** | **CORE** - Maintenance report details |

**Display sections:**
1. **Vehicle:** Registration, make/model
2. **Maintenance Information:** Type, description, service date, odometer, provider, submitted timestamp
3. **Cost Breakdown:** Parts, labour, other charges, total actual cost (ETB)
4. **Verification:** Status (PENDING/VERIFIED/RETURNED), verifier, timestamp, notes

**Edit eligibility:**
- Status: SUBMITTED
- Verification: PENDING or RETURNED

---

#### File 12: `app/dashboard/maintenance/[id]/edit/page.tsx`

[View source](../app/dashboard/maintenance/[id]/edit/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Edit and resubmit maintenance cost report (PENDING or RETURNED) |
| **Main responsibility** | Pre-filled form for correcting submission errors flagged by transport manager |
| **Implementation** | Server component with editable guard → form → `editMaintenanceCompletionAction` |
| **User role** | DRIVER |
| **Integration** | Calls `editMaintenanceCompletionAction`; linked from detail page when RETURNED |
| **Classification** | **CORE** - Maintenance correction workflow |

**Edit guard:** Only allows editing if:
- `status === "SUBMITTED"`
- `verificationStatus === "PENDING" OR "RETURNED"`

**Form fields:**
- Completion date, actual odometer, work performed (required)
- Service provider, parts/labour/other costs, notes (optional)

---

#### File 13: `app/dashboard/maintenance/complete/page.tsx`

[View source](../app/dashboard/maintenance/complete/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Form for driver to submit preventive maintenance completion |
| **Main responsibility** | Record actual service performed for a SCHEDULED maintenance |
| **Implementation** | Receives `scheduleId` via query param → validates schedule → renders form → `submitMaintenanceCompletionAction` |
| **User role** | DRIVER |
| **Integration** | Linked from maintenance list "Complete" button; queries `MaintenanceSchedule` |
| **Classification** | **CORE** - Preventive completion workflow |

**Validation:**
- Schedule must exist, belong to driver, status SCHEDULED, maintenanceType PREVENTIVE
- Prevents duplicate submission (checks for existing MaintenanceRequest with linkedScheduleId)

**Form fields:**
- Completion date, actual odometer, work performed (required)
- Service provider, parts/labour/other costs, notes (optional)

---

#### File 14: `app/dashboard/maintenance/corrective/[id]/edit/page.tsx`

[View source](../app/dashboard/maintenance/corrective/[id]/edit/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Edit a PENDING corrective maintenance request before manager review |
| **Main responsibility** | Allow driver to update request details before approval |
| **Implementation** | Queries MaintenanceRequest → guards edit permission → renders pre-filled form → `editCorrectiveRequestAction` |
| **User role** | DRIVER |
| **Integration** | Linked from corrective list "Edit" action; only available for PENDING requests |
| **Classification** | **CORE** - Corrective request editing |

**Edit guard:** Request must be:
- Owned by driver (`requestedById === userId`)
- maintenanceType: CORRECTIVE
- status: PENDING

**Form fields:**
- Title, issue category, priority (LOW/MEDIUM/HIGH/URGENT), description, preferred service date

---

#### File 15: `app/dashboard/maintenance/corrective/[id]/complete/page.tsx`

[View source](../app/dashboard/maintenance/corrective/[id]/complete/page.tsx)

| Aspect | Details |
|--------|---------|
| **Why created** | Submit completion for an APPROVED corrective maintenance request |
| **Main responsibility** | Record work performed and costs for transport manager verification |
| **Implementation** | Queries MaintenanceRequest (status: APPROVED) → shows original request → renders completion form → `submitCorrectiveCompletionAction` |
| **User role** | DRIVER |
| **Integration** | Linked from corrective list "Complete" button; prevents duplicate submission |
| **Classification** | **CORE** - Corrective completion workflow |

**Display sections:**
1. **Approved Request:** Vehicle, problem, category, approver, approval date, original description
2. **Completion Form:** Completion date, odometer, work performed, costs, notes

---

### 3.5 Department Request Integration

#### File 18: `app/department/requests/actions.ts` (MODIFIED)

[View source](../app/department/requests/actions.ts)

| Aspect | Details |
|--------|---------|
| **Why modified** | Added location geocoding and route calculation fields for geofencing integration |
| **Main changes** | Import `findCountry` from `lib/locations/countries`; added validation and persistence for country codes, place IDs, lat/lng coordinates, estimated distance, route provider |
| **Functionality** | Validates that origin and destination have valid country, place ID, and coordinates before submission; enforces route calculation |
| **User role** | DEPARTMENT_HEAD, PROGRAM_COORDINATOR (request initiators) |
| **Integration** | Used by `request-form.tsx`; validates input from `SmartRouteFields` component |
| **Classification** | **SHARED** - Geofencing/location tracking infrastructure (not maintenance/fuel specific) |

**New validation fields:**
- `originCountryCode`, `destinationCountryCode` - must resolve to valid country via `findCountry()`
- `originPlaceId`, `destinationPlaceId` - must be present (from place autocomplete)
- `originLat`, `originLng`, `destLat`, `destLng` - must be numeric (from geocoding)
- `estimatedDistanceKm` - must be > 0 and calculated
- `distanceSource` - must be "MAP_CALCULATED"
- `routeProvider` - must be "OSRM"

**Persistence:** All fields saved to `TransportationRequest` table for geofence evaluation.

---

#### File 19: `app/department/requests/request-form.tsx` (MODIFIED)

[View source](../app/department/requests/request-form.tsx)

| Aspect | Details |
|--------|---------|
| **Why modified** | Replaced simple origin/destination text inputs with `SmartRouteFields` component for location autocomplete and route calculation |
| **Main changes** | Imports `SmartRouteFields` from `components/locations/smart-route-fields`; passes `initialOrigin` and `initialDestination` props |
| **Functionality** | Provides Google Places autocomplete, country selection, geocoding, and OSRM route calculation |
| **User role** | DEPARTMENT_HEAD, PROGRAM_COORDINATOR |
| **Integration** | Used on `/department/requests/new` and `/department/requests/[id]/edit`; validates against `actions.ts` |
| **Classification** | **SHARED** - Geofencing/location tracking UX (not maintenance/fuel specific) |

**SmartRouteFields features:**
- Country selector with flag icons
- Place autocomplete with debounced API calls
- Geocoding (place ID → lat/lng)
- Route calculation button (OSRM integration)
- Distance display and hidden form fields for submission

---

## 4. Dashboard Implementation

### 4.1 Architecture

The dashboard system uses a **nested route structure** with shared layout:

```
/dashboard (layout.tsx + page.tsx)
  ├─ /fuel-requests (page.tsx)
  │   ├─ /new (page.tsx)
  │   └─ /[id] (page.tsx)
  ├─ /maintenance (page.tsx + actions.ts)
  │   ├─ /complete?scheduleId=... (page.tsx)
  │   ├─ /[id] (page.tsx)
  │   │   └─ /edit (page.tsx)
  │   └─ /corrective
  │       └─ /[id]
  │           ├─ /edit (page.tsx)
  │           └─ /complete (page.tsx)
  ├─ /history (redirect to /driver/history)
  ├─ /profile (redirect to /driver/profile)
  └─ /trips (redirect to /driver/trips)
```

### 4.2 Navigation

**DriverBottomNav** (rendered in `layout.tsx`) provides quick access:
- Dashboard (Home)
- Fuel Requests
- Maintenance
- Trips
- Profile

**Base path:** `/dashboard` ensures all navigation links use the dashboard hierarchy.

### 4.3 Authentication Flow

```
Request → Session Check (auth()) → Authorization Context (getAuthorizationContext())
  → Dashboard Path Resolution (resolveUserDashboardPath())
  → Role Validation (driver check) → Driver Query (prisma.driver.findFirst())
  → Layout Render → Page Content
```

Non-drivers are redirected to their appropriate dashboard (e.g., `/transport`, `/department`, `/organization`).

---

## 5. Fuel Request Implementation

### 5.1 Workflow

1. **List View** (`/dashboard/fuel-requests`)  
   Displays driver's fuel requests with status badges.

2. **Create Request** (`/dashboard/fuel-requests/new`)  
   Form to submit new fuel request (linked to active trip or standalone).

3. **Track Request** (`/dashboard/fuel-requests/[id]`)  
   View request details, approval status, and fulfillment tracking.

### 5.2 Integration Points

- **Content components:** Reuses `DriverFuelRequestsContent`, `NewDriverFuelRequestContent`, `TrackDriverFuelRequestContent` from `/app/driver/fuel-requests/`
- **Data layer:** Fuel request queries and actions defined in `lib/fuel/`
- **Workflow:** Fuel requests trigger FUEL_REQUEST category approval workflow

---

## 6. Maintenance Implementation

### 6.1 Preventive Maintenance Workflow

```
Transport Manager assigns schedule (MaintenanceSchedule)
  → Driver sees SCHEDULED item in /dashboard/maintenance
  → Driver clicks "Complete" → /dashboard/maintenance/complete?scheduleId=...
  → Driver fills completion form (date, odometer, work, costs)
  → submitMaintenanceCompletionAction
  → Creates MaintenanceRecord + MaintenanceRequest + MaintenanceCostReport (PENDING verification)
  → Notifies Transport Managers
  → Transport Manager verifies or returns for correction
  → If RETURNED: Driver edits via /dashboard/maintenance/[reportId]/edit
  → resubmitMaintenanceCompletionAction → resets to PENDING
  → Transport Manager re-verifies → VERIFIED
```

### 6.2 Corrective Maintenance Workflow

```
Driver experiences vehicle issue
  → Navigates to /dashboard/maintenance?tab=corrective
  → Clicks "New Corrective Request"
  → Selects vehicle + issue category
  → Fills form (title, priority, description, odometer)
  → submitCorrectiveRequestAction
  → Creates MaintenanceRequest (maintenanceType: CORRECTIVE, status: PENDING)
  → Notifies Transport Managers
  → Transport Manager reviews and APPROVES or REJECTS
  → If APPROVED: Driver sees "Complete" button
  → Driver clicks → /dashboard/maintenance/corrective/[requestId]/complete
  → Driver fills completion form (date, work, costs)
  → submitCorrectiveCompletionAction
  → Creates MaintenanceRecord + MaintenanceCostReport (PENDING verification)
  → Transport Manager verifies → VERIFIED
```

### 6.3 State Transitions

**Preventive (MaintenanceCostReport verification):**
- SCHEDULED → (Complete) → SUBMITTED (PENDING verification)
- SUBMITTED → (Returned) → RETURNED (needs correction)
- RETURNED → (Edit & Resubmit) → SUBMITTED (PENDING re-verification)
- SUBMITTED → (Verified) → VERIFIED

**Corrective (MaintenanceRequest status):**
- (Submit) → PENDING (awaiting approval)
- PENDING → (Edit allowed) → PENDING
- PENDING → (Manager approves) → APPROVED
- APPROVED → (Complete) → COMPLETED (awaiting verification)
- COMPLETED → (Manager verifies cost report) → VERIFIED

### 6.4 Key Components

- **CorrectiveRequestPanel:** Interactive client component with 3-step form
- **PreventiveBadge, CorrectiveBadge, UrgencyBadge:** Status indicators
- **Action cells:** Contextual buttons based on current status (Complete, Edit, Resubmit, View, Track)

---

## 7. History, Profile, and Trips

These are **convenience redirect routes** that maintain URL consistency under `/dashboard` while reusing existing driver page implementations:

| Route | Redirects To | Purpose |
|-------|-------------|---------|
| `/dashboard/history` | `/driver/history` | Trip history view |
| `/dashboard/profile` | `/driver/profile` | Driver profile management |
| `/dashboard/trips` | `/driver/trips` | Active and upcoming trips |

**Classification:** ADDITIONAL (not core to maintenance/fuel, but improve driver UX)

---

## 8. Department Request Integration

### 8.1 Changes Summary

**Modified files:** `app/department/requests/actions.ts`, `app/department/requests/request-form.tsx`

**Purpose:** Add geofencing and location tracking infrastructure to transportation requests.

### 8.2 New Location Fields

| Field | Type | Purpose |
|-------|------|---------|
| `originCountryCode` | String | Departure country (2-letter ISO code) |
| `originPlaceId` | String | Google Places ID for origin |
| `originLatitude` | Decimal | Origin geocoded latitude |
| `originLongitude` | Decimal | Origin geocoded longitude |
| `destinationCountryCode` | String | Arrival country |
| `destinationPlaceId` | String | Google Places ID for destination |
| `destinationLatitude` | Decimal | Destination geocoded latitude |
| `destinationLongitude` | Decimal | Destination geocoded longitude |
| `estimatedDistanceKm` | Decimal | Road distance from OSRM routing |
| `distanceSource` | String | Must be "MAP_CALCULATED" |
| `routeProvider` | String | Must be "OSRM" |
| `routeCalculatedAt` | DateTime | Timestamp of route calculation |

### 8.3 Validation Logic

```typescript
// actions.ts - validateRequestForm()

const originCountry = findCountry(originCountryCode);
const destinationCountry = findCountry(destinationCountryCode);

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
```

### 8.4 SmartRouteFields Component

Replaces simple text inputs with:
- **Country selector:** Dropdown with flag icons
- **Place autocomplete:** Google Places API with debounce
- **Geocoding:** Automatic lat/lng resolution on place selection
- **Route calculation button:** Calls OSRM API, displays distance, populates hidden fields

**Integration:** Used in `request-form.tsx` for both create and edit modes.

---

## 9. Internal Implementation and Data Flow

### 9.1 Authentication & Authorization

```
1. Session validation (NextAuth)
   ↓
2. Authorization context (lib/rbac)
   ↓
3. Dashboard path resolution (lib/dashboard)
   ↓
4. Driver entity query (Prisma)
   ↓
5. Layout rendering with driver props
```

### 9.2 Maintenance Data Flow

#### Preventive Completion

```
UI Form (complete/page.tsx)
  → Server Action (submitMaintenanceCompletionAction)
  → Auth Check (resolveAuthContext)
  → Schedule Validation (Prisma query)
  → Transaction Start
    → Create MaintenanceRecord (status: COMPLETED)
    → Create MaintenanceRequest (linkedScheduleId, linkedRecordId, driverId)
    → Create MaintenanceCostReport (verificationStatus: PENDING)
    → Notify Transport Managers (createIdempotentAlert)
  → Transaction Commit
  → Revalidate Paths (revalidatePath)
  → Redirect (/dashboard/maintenance?success=submitted)
```

#### Corrective Request

```
UI Panel (corrective-request-panel.tsx)
  → Server Action (submitCorrectiveRequestAction)
  → Auth Check
  → Vehicle Assignment Validation (getDriverAssignedVehicles)
  → Transaction Start
    → Create MaintenanceRequest (maintenanceType: CORRECTIVE, status: PENDING)
    → Notify Transport Managers
  → Transaction Commit
  → Revalidate
  → Redirect
```

### 9.3 Fuel Request Data Flow

```
UI Form (fuel-requests/new/page.tsx → NewDriverFuelRequestContent)
  → Server Action (lib/fuel/actions.ts)
  → Auth Check
  → Validation (vehicle, quantity, trip linkage)
  → Create FuelRequest
  → Trigger FUEL_REQUEST workflow
  → Notify approvers
  → Redirect to tracking page
```

### 9.4 Notification System

All maintenance actions use `createIdempotentAlert()` from `lib/workflow/notifications`:

```typescript
await createIdempotentAlert({
  tx,
  organizationId: auth.organizationId,
  recipientUserId: manager.id,
  alertType: "MAINTENANCE_COMPLETION_SUBMITTED",
  severity: "INFO",
  title: "Maintenance completion submitted",
  message: `${auth.userName} submitted completion for schedule ${scheduleId}.`,
  entityType: "MAINTENANCE_SCHEDULE",
  entityId: scheduleId,
  actionUrl: `/transport/maintenance/scheduled/verify?scheduleId=${scheduleId}`,
  idempotencyKey: `maint-complete:${scheduleId}:${driver.id}`,
});
```

**Alert types:**
- `MAINTENANCE_COMPLETION_SUBMITTED`
- `MAINTENANCE_COMPLETION_RESUBMITTED`
- `CORRECTIVE_MAINTENANCE_REQUESTED`
- `CORRECTIVE_MAINTENANCE_COMPLETED`

---

## 10. Direct Source Code Links

### Dashboard Core
- [app/dashboard/layout.tsx](../app/dashboard/layout.tsx)
- [app/dashboard/page.tsx](../app/dashboard/page.tsx)

### Fuel Requests
- [app/dashboard/fuel-requests/page.tsx](../app/dashboard/fuel-requests/page.tsx)
- [app/dashboard/fuel-requests/new/page.tsx](../app/dashboard/fuel-requests/new/page.tsx)
- [app/dashboard/fuel-requests/[id]/page.tsx](../app/dashboard/fuel-requests/[id]/page.tsx)

### Maintenance
- [app/dashboard/maintenance/page.tsx](../app/dashboard/maintenance/page.tsx)
- [app/dashboard/maintenance/actions.ts](../app/dashboard/maintenance/actions.ts)
- [app/dashboard/maintenance/corrective-request-panel.tsx](../app/dashboard/maintenance/corrective-request-panel.tsx)
- [app/dashboard/maintenance/complete/page.tsx](../app/dashboard/maintenance/complete/page.tsx)
- [app/dashboard/maintenance/[id]/page.tsx](../app/dashboard/maintenance/[id]/page.tsx)
- [app/dashboard/maintenance/[id]/edit/page.tsx](../app/dashboard/maintenance/[id]/edit/page.tsx)
- [app/dashboard/maintenance/corrective/[id]/edit/page.tsx](../app/dashboard/maintenance/corrective/[id]/edit/page.tsx)
- [app/dashboard/maintenance/corrective/[id]/complete/page.tsx](../app/dashboard/maintenance/corrective/[id]/complete/page.tsx)

### Redirects
- [app/dashboard/history/page.tsx](../app/dashboard/history/page.tsx)
- [app/dashboard/profile/page.tsx](../app/dashboard/profile/page.tsx)
- [app/dashboard/trips/page.tsx](../app/dashboard/trips/page.tsx)

### Department Integration
- [app/department/requests/actions.ts](../app/department/requests/actions.ts)
- [app/department/requests/request-form.tsx](../app/department/requests/request-form.tsx)

---

## 11. Final Classification and Summary

### 11.1 Classification by Purpose

| Classification | Count | Files |
|----------------|-------|-------|
| **CORE** | 11 | Fuel requests (3), Maintenance pages (6), Maintenance actions (1), Corrective panel (1) |
| **SHARED** | 3 | Dashboard layout, Dashboard page, Department actions |
| **ADDITIONAL** | 4 | History/Profile/Trips redirects, Department form |
| **DELETED** | 1 | Dashboard route.ts |

### 11.2 Core Module Distribution

**Maintenance Module (10 files):**
- 1 server actions file
- 1 client component (corrective panel)
- 5 preventive workflow pages (list, complete, detail, edit)
- 3 corrective workflow pages (edit, complete)

**Fuel Module (3 files):**
- 3 wrapper pages (list, new, detail)

**Dashboard Infrastructure (2 files):**
- 1 shared layout
- 1 landing page

### 11.3 Key Architectural Decisions

1. **Route structure change:**  
   Replaced redirect-only Route Handler (`route.ts`) with Page Component (`page.tsx`) to enable nested routes while maintaining shared layout.

2. **Component reuse:**  
   Fuel request pages reuse existing `DriverFuelRequestsContent`, `NewDriverFuelRequestContent`, `TrackDriverFuelRequestContent` from `/app/driver/fuel-requests/`.

3. **Server actions pattern:**  
   All form submissions use server actions with:
   - Authentication via `resolveAuthContext()`
   - Prisma transactions for data consistency
   - Idempotent alert creation for manager notifications
   - Path revalidation and redirect on success

4. **Tab-based UI:**  
   Maintenance page uses query param `?tab=preventive|corrective` for switching between workflows without full page reload.

5. **Status-driven actions:**  
   Action cells render contextual buttons based on current state (SCHEDULED → Complete, PENDING → Edit, RETURNED → Resubmit).

6. **Geofencing integration:**  
   Department request form modified to capture geocoded coordinates and route data for future geofence evaluation (not maintenance/fuel specific).

### 11.4 Data Model Summary

**Key tables:**
- `MaintenanceSchedule` - Transport Manager assigns preventive maintenance
- `MaintenanceRequest` - Driver-submitted requests (preventive completion OR corrective issue)
- `MaintenanceRecord` - Canonical record of completed maintenance
- `MaintenanceCostReport` - Driver cost submission awaiting Transport Manager verification
- `FuelRequest` - Driver fuel request with trip linkage
- `TransportationRequest` - Department transportation requests (modified for geofencing)

**Key relationships:**
- MaintenanceRequest ↔ MaintenanceSchedule (via `linkedScheduleId`)
- MaintenanceRequest ↔ MaintenanceRecord (via `linkedRecordId`)
- MaintenanceCostReport ↔ MaintenanceRequest (via `maintenanceRequestId`)
- MaintenanceRequest ↔ Driver (via `driverId`)
- FuelRequest ↔ Driver, Vehicle, Trip

### 11.5 Verification Workflow

Both preventive and corrective maintenance completions follow a **PENDING → VERIFIED/RETURNED** verification cycle:

1. Driver submits completion → `MaintenanceCostReport` created with `verificationStatus: PENDING`
2. Transport Manager reviews → Verifies (VERIFIED) or Returns (RETURNED with notes)
3. If RETURNED → Driver edits via `/[id]/edit` → Resubmits → Back to PENDING
4. Transport Manager re-verifies → VERIFIED

---

## 12. Conclusion

The 19 files analyzed represent a **complete driver-facing dashboard implementation** for the VI-Fleet Maintenance and Fuel Management modules. The architecture follows Next.js App Router conventions with:

- **Nested routing** under `/dashboard`
- **Shared layout** (DriverHeader + DriverBottomNav)
- **Server actions** for form handling
- **Role-based access control** via RBAC
- **Transaction-safe database operations**
- **Idempotent notification system**

**Primary business value:**
- Drivers can **complete preventive maintenance** and submit cost reports for verification
- Drivers can **report corrective issues** and track approval/completion
- Drivers can **create and track fuel requests**
- Transport Managers receive **real-time alerts** for all driver submissions

**Additional enhancements:**
- Geofencing-ready location capture in transportation requests
- Unified navigation experience under `/dashboard`

**Next steps before merge:**
1. Merge `origin/main` into feature branch (12 commits behind)
2. Resolve merge conflicts in dashboard routing (PR #69)
3. Test all maintenance and fuel workflows end-to-end
4. Verify Transport Manager verification screens work with driver submissions

---

**Report Status:** ✅ Complete  
**Files Analyzed:** 19/19  
**Unidentified Files:** 0  
**Classification Coverage:** 100%
