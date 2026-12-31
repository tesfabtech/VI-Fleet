# VI-FLEET MASTER TABLE IMPLEMENTATION GUIDE

**Session 1 Progress:** Reusable Components Created  
**Date:** 2025-01-29  
**Status:** Foundation Complete - Ready for Page Implementation

---

## WHAT HAS BEEN COMPLETED

### ✅ 1. Master Table CSS (`styles/master-table.css`)
Complete styling system with:
- Unified container structure
- Blue top accent
- Filter controls
- Table header and body
- Pagination
- Status badges
- Action buttons
- Light and dark mode support
- Responsive design

### ✅ 2. Reusable React Components (`components/shared/master-table-wrapper.tsx`)

**Core Components Created:**

1. **MasterTableWrapper** - Main container with title and description
2. **SearchAndFilters** - Standardized search input with filter area
3. **FilterButton** - Reusable filter button with count badge
4. **StatusBadge** - Pill-shaped status indicator
5. **ActionButton** - Blue accent button for actions
6. **ActionDropdown** - Dropdown menu for multiple actions
7. **EmptyState** - Standardized empty state display
8. **Pagination** - Complete pagination controls
9. **TableContainer** - Table wrapper with scroll handling

### ✅ 3. Example Implementation (`components/vehicles/master-vehicle-table.tsx`)

Complete vehicles table showing:
- Two-row filtering (Status + Availability)
- Multiple action buttons (View + Edit)
- Stacked cell content (Registration + Vehicle name)
- Status badges with colors
- Linked driver names
- Client-side filtering and pagination

---

## HOW TO IMPLEMENT FOR EACH PAGE

### STEP 1: Import the Master Components

```typescript
import {
  MasterTableWrapper,
  SearchAndFilters,
  FilterButton,
  StatusBadge,
  ActionButton,
  EmptyState,
  Pagination,
  TableContainer,
} from "@/components/shared/master-table-wrapper";
import "@/styles/master-table.css";
```

### STEP 2: Create Page-Specific Table Component

Create a client component (e.g., `master-trips-table.tsx`):

```typescript
"use client";

import { useState, useMemo } from "react";
import { MasterTableWrapper, SearchAndFilters, ... } from "@/components/shared/master-table-wrapper";

export function MasterTripsTable({ trips, permissions }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  // Filtering logic
  const filteredTrips = useMemo(() => {
    return trips.filter(trip => {
      // Apply filters...
    });
  }, [trips, statusFilter, searchQuery]);

  // Pagination logic
  const totalPages = Math.ceil(filteredTrips.length / itemsPerPage);
  const paginatedTrips = filteredTrips.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <MasterTableWrapper
      title="Your Table Title"
      description="Your table description"
    >
      <SearchAndFilters
        searchValue={searchQuery}
        searchPlaceholder="Search..."
        onSearchChange={setSearchQuery}
      >
        {/* Filter buttons */}
        <FilterButton
          label="All"
          count={trips.length}
          active={statusFilter === "ALL"}
          onClick={() => setStatusFilter("ALL")}
        />
        {/* Add more filters */}
      </SearchAndFilters>

      {paginatedTrips.length === 0 ? (
        <EmptyState
          title="No results"
          subtitle="Try different filters"
        />
      ) : (
        <>
          <TableContainer>
            <thead>
              <tr>
                <th>Column 1</th>
                <th>Column 2</th>
                {/* More columns */}
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedTrips.map(trip => (
                <tr key={trip.id}>
                  <td>{trip.data}</td>
                  {/* More cells */}
                  <td className="text-right">
                    <ActionButton
                      label="View"
                      href={`/path/${trip.id}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableContainer>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredTrips.length}
            itemsPerPage={itemsPerPage}
            startItem={(currentPage - 1) * itemsPerPage + 1}
            endItem={Math.min(currentPage * itemsPerPage, filteredTrips.length)}
            onPageChange={setCurrentPage}
          />
        </>
      )}
    </MasterTableWrapper>
  );
}
```

### STEP 3: Use in Page Component

```typescript
import { MasterTripsTable } from "@/components/trips/master-trips-table";

export default async function TripsPage() {
  // Fetch data
  const trips = await prisma.trip.findMany({...});
  
  return (
    <main>
      {/* Page header */}
      {/* KPI cards if any */}
      
      {/* Master Table */}
      <MasterTripsTable
        trips={trips}
        permissions={permissions}
      />
    </main>
  );
}
```

---

## COMMON PATTERNS

### Pattern 1: Two-Line Cell (Name + Detail)

```tsx
<td>
  <div className="master-table-cell-stack">
    <p className="master-table-cell-primary">Main Text</p>
    <p className="master-table-cell-secondary">Secondary Detail</p>
  </div>
</td>
```

### Pattern 2: Status Badge

```tsx
<td>
  <StatusBadge
    label="Active"
    color="#36C995"
    showDot={true}
  />
</td>
```

### Pattern 3: Multiple Action Buttons

```tsx
<td className="text-right">
  <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
    <ActionButton label="View" href={`/items/${item.id}`} />
    <ActionButton label="Edit" href={`/items/${item.id}/edit`} />
  </div>
</td>
```

### Pattern 4: Linked Text

```tsx
<td>
  <Link href={`/drivers/${driver.id}`} className="master-table-link">
    {driver.name}
  </Link>
</td>
```

### Pattern 5: Muted Text

```tsx
<td>
  <span className="master-table-cell-muted">
    {value || "—"}
  </span>
</td>
```

---

## 9 PAGES TO IMPLEMENT

### 1. Trip Management (/transport/trips/page.tsx)
**Columns:** Trip ID, Purpose, Vehicle, Driver, Status, Scheduled Start, Actions  
**Filters:** Status (Scheduled, In Progress, Completed, Cancelled), Search  
**Actions:** View Details, possibly Edit/Cancel

### 2. Vehicle Management (/transport/vehicles/page.tsx)
**Status:** ✅ Example component created  
**Columns:** Vehicle (Reg + Name), Category, Powertrain, Capacity, Driver, Mileage, Status, Availability, Actions  
**Filters:** Status, Availability, Search  
**Actions:** View, Edit

### 3. Driver Management (/transport/drivers/page.tsx)
**Columns:** Driver Name, License #, License Status, Account Status, Phone, Status, Actions  
**Filters:** Driver Status, License Status, Account Status, Search  
**Actions:** View Profile, possibly Edit

### 4. Fuel Requests (/transport/fuel/requests/page.tsx)
**Columns:** Request ID, Vehicle, Requested By, Fuel Type, Amount, Status, Date, Actions  
**Filters:** Status, Search  
**Actions:** View, Approve/Reject (conditional)

### 5. Fuel Purchase Reports (/transport/fuel/purchase-reports/page.tsx)
**Columns:** Report ID, Vehicle, Driver, Fuel Type, Quantity, Cost, Date, Actions  
**Filters:** Date range, Fuel type, Search  
**Actions:** View Details

### 6. Fuel Prices (/transport/fuel/prices/page.tsx)
**Columns:** Fuel Type, Current Price, Effective Date, Last Updated, Status, Actions  
**Filters:** Fuel Type, Status, Search  
**Actions:** View, Edit, possibly Add New

### 7. Maintenance Dashboard (/transport/maintenance/page.tsx)
**Columns:** Vehicle, Maintenance Type, Scheduled Date, Status, Cost, Actions  
**Filters:** Status, Type, Search  
**Actions:** View, possibly Complete/Update

### 8. Maintenance Requests (/transport/maintenance/requests/page.tsx)
**Columns:** Request ID, Vehicle, Type, Priority, Requested By, Status, Date, Actions  
**Filters:** Status, Priority, Type, Search  
**Actions:** View, Approve/Process

### 9. Maintenance Cost Reports (/transport/maintenance/cost-reports/page.tsx)
**Columns:** Period, Vehicle, Maintenance Type, Cost, Date, Actions  
**Filters:** Date range, Type, Search  
**Actions:** View Details, Export

---

## STATUS COLORS REFERENCE

Use these consistent colors across all tables:

```typescript
// Status colors
Active: "#36C995" (green)
Idle: "#EFAE48" (amber)
Offline/Inactive: "#94A6C6" (gray-blue)
Inactive/Cancelled: "#FF9B93" (red)
In Progress: "#4C97FF" (blue)
Completed: "#36C995" (green)
Maintenance: "#EFAE48" (amber)
Pending: "#EFAE48" (amber)
Approved: "#36C995" (green)
Rejected: "#FF9B93" (red)
```

---

## COLUMN WIDTH STRATEGY

Allocate widths based on content:
- Short values (status badges, counts): 10-14%
- Medium text (names, types): 15-20%
- Actions column: 18-22%
- Descriptive text: 20-25%

Always ensure total ≈ 100%

---

## NEXT STEPS

### For Each Page:

1. **Analyze existing table**
   - Identify columns
   - Note existing filters
   - Check actions and permissions

2. **Create master table component**
   - Use pattern above
   - Define data type
   - Implement filters
   - Add action buttons

3. **Update page component**
   - Import master table
   - Pass data
   - Remove old table/filters
   - Remove Apply button

4. **Test**
   - Check filtering works immediately
   - Verify pagination
   - Test actions
   - Check both light and dark modes
   - Verify responsive behavior

5. **Verify Build**
   ```bash
   npm run build
   ```

---

## IMPLEMENTATION ORDER (RECOMMENDED)

**Session 1 (Complete):**
- ✅ Reusable components
- ✅ Master CSS
- ✅ Vehicles example

**Session 2 (Next):**
1. Drivers (similar to vehicles)
2. Fuel Prices (simpler structure)
3. Fuel Requests (approval actions)

**Session 3 (Final):**
4. Trips (complex, multiple tabs)
5. Fuel Purchase Reports
6. Maintenance Dashboard
7. Maintenance Requests
8. Maintenance Cost Reports

---

## TROUBLESHOOTING

### Issue: Filters not working immediately
**Solution:** Ensure no form submission, use `onChange` handlers

### Issue: Columns misaligned
**Solution:** Check `th` and `td` have same `nth-child` selectors

### Issue: Pagination not resetting
**Solution:** Add `useMemo` or `useEffect` to reset `currentPage` when filters change

### Issue: Light mode looks broken
**Solution:** Verify `html[data-vi-theme="light"]` overrides are applied

### Issue: Table horizontally scrolling
**Solution:** Adjust column width percentages, use `table-layout: fixed`

---

## COMPLETION CHECKLIST

For each implemented page, verify:

- [ ] One unified container (no separate filter/table cards)
- [ ] Blue 3px top accent
- [ ] Title and description at top
- [ ] Search input with icon
- [ ] Filter buttons (no Apply button)
- [ ] Strong table header (prominent visual)
- [ ] Proper column alignment
- [ ] Status badges (pill-shaped)
- [ ] Action buttons (consistent style)
- [ ] Pagination inside container
- [ ] Empty state design
- [ ] Light mode works
- [ ] Dark mode works
- [ ] Responsive on mobile
- [ ] TypeScript compiles
- [ ] Existing functionality preserved

---

## FILES CREATED SO FAR

1. `styles/master-table.css` - Complete styling system
2. `components/shared/master-table-wrapper.tsx` - Reusable components
3. `components/vehicles/master-vehicle-table.tsx` - Vehicles example
4. `docs/MASTER-TABLE-DESIGN.md` - Design specification
5. `docs/MASTER-TABLE-IMPLEMENTATION-SUMMARY.md` - Phase 1 & 2 summary
6. `docs/MASTER-TABLE-IMPLEMENTATION-GUIDE.md` - This guide

---

**You now have all the tools to implement the remaining 8 pages!**

Each page should take 30-60 minutes following this guide.
