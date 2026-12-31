# ✅ MASTER TABLE TEMPLATE - FINAL APPROVED VERSION

## Overview
This is the **APPROVED MASTER TEMPLATE** based on the Vehicle Management page.
Use this exact structure, styling, and behavior for all 9 pages.

---

## Page Structure (DO NOT DEVIATE)

```
1. Master Page Navigation Component
   ├─ Eyebrow: {Organization} • Fleet Operations
   ├─ Title: {Page Title}
   ├─ Description: {Page Description}
   ├─ Action Button: {Primary Action} (top right, if applicable)
   └─ Nav Tabs: Fleet Monitoring | Vehicles | Drivers | Trips

2. Admin/Context Notices (if applicable)

3. Success/Error Messages (if applicable)

4. KPI Cards Section (if applicable)

5. [24px spacing between KPI and Table]

6. Master Table Container
   ├─ Blue top accent: 3px solid #3B82F6
   ├─ Table title and description
   ├─ Search bar (full width)
   ├─ Filter buttons (NO "All" buttons, toggle on/off)
   ├─ "Clear All" button (appears only when filters/search active)
   ├─ Table header (bold, uppercase, strong)
   ├─ Table body (10 rows maximum per page)
   └─ Pagination (compact format: "1–10 of 45 vehicles")
```

---

## Critical Design Requirements

### 1. Filter System (EXACT IMPLEMENTATION)
✅ **DO:**
- Remove ALL "All" buttons ("All Status", "All Availability", etc.)
- Implement toggle behavior: click to activate, click again to deactivate
- Default state: no filter selected = show all records
- Add "Clear All" button that appears ONLY when any filter or search is active
- Separate filter groups with vertical divider: `<div style={{ width: "1px", height: "24px", background: "#263B55" }} />`

❌ **DON'T:**
- Include "All Status" or "All Availability" buttons
- Use "Apply" buttons
- Keep filters active after clear

**Code Pattern:**
```tsx
const [statusFilter, setStatusFilter] = useState<Status | null>(null);

// In filter logic
if (statusFilter !== null && item.status !== statusFilter) return false;

// In button onClick
onClick={() => setStatusFilter(statusFilter === "ACTIVE" ? null : "ACTIVE")}

// Clear All button
{(statusFilter !== null || searchQuery) && (
  <button onClick={() => { setStatusFilter(null); setSearchQuery(""); }}>
    Clear All
  </button>
)}
```

### 2. Compactness & Spacing
✅ **Critical Measurements:**
- Row height: **56px**
- Cell padding: **12px**
- Header padding: **14px 12px**
- Font sizes: **11.5-13px**
- Status badge padding: **4px 10px**
- Column padding-left: **8px** (most columns), **16px** (first column)
- Table top accent: **3px solid #3B82F6**
- KPI to Table spacing: **24px**

✅ **Column Alignment:**
- Left-align all text columns
- Right-align Actions column
- Use tight padding (8px) between columns
- Add extra space (20px) where needed for visual separation

### 3. Table Row Limit
✅ **Fixed Requirements:**
- Maximum 10 rows per page
- No page size selector
- Pagination format: "1–10 of 45 {items}"
- Previous/Next buttons
- Reset to page 1 when filters change

**Code:**
```tsx
const itemsPerPage = 10; // Master design requirement: 10 rows per page
```

### 4. Navigation Component
✅ **Props Pattern:**
```tsx
<MasterPageNavigation
  items={navItems}
  title="Page Title"
  description="Page description text"
  organizationName={context.organizationName ?? undefined}
  actionButton={canCreate ? {
    label: "Action Label",
    href: "/path/to/action",
    icon: <svg>...</svg>,
  } : undefined}
/>
```

✅ **Navigation Items (Standard Transport Pages):**
```tsx
const navItems = [
  {
    label: "Fleet Monitoring",
    href: "/transport/monitoring",
    icon: <svg>...</svg>,
  },
  {
    label: "Vehicles",
    href: "/transport/vehicles",
    icon: <svg>...</svg>,
  },
  {
    label: "Drivers",
    href: "/transport/drivers",
    icon: <svg>...</svg>,
  },
  {
    label: "Trips",
    href: "/transport/trips",
    icon: <svg>...</svg>,
  },
];
```

---

## Color System

### Dark Mode (Default)
```css
Primary Blue: #3B82F6
Light Blue: #60A5FA
Background: #111F38
Table Header: #203149
Container Background: #0F1E34
Text Primary: #E2E8F0
Text Secondary: #94A3B8
Text Muted: #64748B
Borders: #263B55
Hover: #172844
```

### Light Mode
```css
Primary Blue: #3B82F6
Background: #FFFFFF
Table Header: #F8FAFC
Text Primary: #0F172A
Text Secondary: #64748B
Borders: #E2E8F0
```

---

## Typography

```css
/* Page Title */
font-size: 30px
font-weight: 700
line-height: 1.2

/* Table Title */
font-size: 18px
font-weight: 700
line-height: 1.4

/* Table Headers */
font-size: 12px
font-weight: 700
text-transform: uppercase
letter-spacing: 0.06em

/* Table Body */
font-size: 13px
font-weight: 500
line-height: 1.4

/* Table Secondary Text */
font-size: 11.5px
font-weight: 500
color: #94A3B8

/* Filter Buttons */
font-size: 13px
font-weight: 600

/* Status Badges */
font-size: 11.5px
font-weight: 600
padding: 4px 10px
border-radius: 6px
```

---

## Component Files

### Required Imports
```tsx
import "@/styles/master-table.css";
import { MasterPageNavigation } from "@/components/shared/master-page-navigation";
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
```

### File Structure
```
✅ styles/master-table.css (global styles)
✅ components/shared/master-page-navigation.tsx
✅ components/shared/master-page-navigation.css
✅ components/shared/master-table-wrapper.tsx
✅ components/{page}/master-{page}-table.tsx (page-specific table)
✅ app/transport/{page}/page.tsx (page component)
```

---

## Implementation Checklist

For each new page:

- [ ] Import `MasterPageNavigation` component
- [ ] Define navigation items array (4 transport tabs)
- [ ] Add page title, description, organization name
- [ ] Add action button (if page has primary action)
- [ ] Add 24px spacing between sections
- [ ] Import all master table components
- [ ] Set `itemsPerPage = 10`
- [ ] Remove all "All" filter buttons
- [ ] Implement toggle filter behavior (`null` = show all)
- [ ] Add "Clear All" button with conditional rendering
- [ ] Use vertical dividers between filter groups
- [ ] Apply compactness measurements (56px rows, 12px padding, etc.)
- [ ] Left-align columns, right-align Actions
- [ ] Test filter toggle behavior
- [ ] Test "Clear All" functionality
- [ ] Test pagination (10 rows max)
- [ ] Test light/dark mode
- [ ] Verify active nav tab indicator

---

## Example: Vehicle Page (REFERENCE)

**Location:** `app/transport/vehicles/page.tsx`

**Key Features:**
1. ✅ Master page navigation with 4 tabs
2. ✅ "Register Vehicle" button (top right)
3. ✅ 24px spacing between KPI cards and table
4. ✅ Clean filter system (no "All" buttons)
5. ✅ Toggle filter behavior
6. ✅ "Clear All" appears when filters active
7. ✅ 10 rows per page
8. ✅ Compact spacing (56px rows, 12px padding)
9. ✅ Proper column alignment

**This is the GOLD STANDARD.**

---

## Notes for Implementation

### What Makes This Template Good:
1. **Clean filters** - No confusing "All" buttons, intuitive toggle behavior
2. **Smart UI** - "Clear All" appears only when needed
3. **Consistent spacing** - 24px between sections, 56px rows, 12px padding
4. **Proper alignment** - Left for data, right for actions
5. **Compact design** - Maximum information density without clutter
6. **10 rows max** - Standard pagination across all pages
7. **Action button** - Always top right, consistent placement
8. **Navigation tabs** - Active indicator, smooth transitions

### Critical Success Factors:
- **Compactness:** Tight spacing, efficient use of space
- **Alignment:** Columns properly aligned, headers match data
- **Filters:** Toggle on/off, no "All" buttons, "Clear All" when needed
- **Consistency:** Every page follows exact same pattern

---

## Approved By
✅ User confirmed: "what a page please save this page as the good template"
✅ User loved: Filter system, compactness, spacing, everything about the table
✅ User wants: Exact same filter format for all pages

**Last Updated:** 2025-01-29
**Status:** APPROVED - DO NOT MODIFY CORE DESIGN
