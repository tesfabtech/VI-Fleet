# VI-FLEET KPI DESIGN UNIFICATION — PHASE 1 AUDIT REPORT

**Date:** 2024-12-30  
**Master Reference:** Fuel Requests (`/transport/fuel/requests`)  
**Auditor:** Kiro AI Agent

---

## EXECUTIVE SUMMARY

This audit examines 6 VI-Fleet pages against the Fuel Requests master design standard to identify all deviations in page header, action buttons, KPI card structure, icon implementation, typography, and styling.

**Key Findings:**
- All 6 pages deviate significantly from the master design
- Icon implementations vary wildly (emojis vs SVG, different positions, different colors)
- Typography hierarchies are inconsistent
- Card layouts differ (horizontal strips, centered content, different gaps)
- No page currently uses the gold/amber `#EFAE48` icon standard
- Button styling varies across pages

---

## MASTER DESIGN REFERENCE — FUEL REQUESTS

**Route:** `/transport/fuel/requests`  
**Page File:** `app/transport/fuel/requests/page.tsx`  
**KPI Component:** `components/fuel/fuel-request-summary-cards.tsx`  
**CSS File:** `app/transport/fuel/fuel-pages.css`

### Master Design Specifications

#### A. Page Header
- **Title:** `text-3xl` (30px), `font-bold`, `tracking-tight`, `text-slate-950`
- **Title Dark Mode:** `#ffffff` with `text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3)`, letter-spacing `-0.02em`
- **Description:** `mt-1`, `text-sm`, `text-slate-500` / dark: `#94a6c6`
- **Layout:** Flexbox, `flex-col` → `sm:flex-row sm:items-end`, `gap-4`, `mb-8`

#### B. Action Button
- **Classes:** `inline-flex items-center gap-2.5 rounded-lg`
- **Colors:** `bg-[#142B45] border border-[#2a4a6f]`
- **Padding:** `px-5 py-2.5`
- **Font:** `text-sm font-semibold text-white`
- **Hover:** `hover:bg-[#1a3658] hover:border-[#3d5f8a]`
- **Icon:** SVG `h-5 w-5`, stroke width `1.8`

#### C. KPI Card Structure
- **Layout:** Vertical column (`flex-direction: column`)
- **Card Dimensions:** `min-height: 140px` (light), `150px` (dark), `padding: 20px`, `border-radius: 18px`
- **Gap:** `gap: 12px` between icon and content
- **Alignment:** `align-items: flex-start`
- **Background (Light):** Radial gradient + linear gradient (`#fff` to `#e6f1fd`)
- **Background (Dark):** `#111f38` solid
- **Border:** `1px solid #e5e9ef` (light), `1px solid #223658` (dark)
- **Top Accent:** `border-top-width: 3px`, `border-top-color: #2b7ff0` (light), `#4c97ff` (dark)
- **Shadow:** `0 18px 34px -18px rgba(18,51,107,0.4), inset 0 1px 0 #fff` (light)
- **Hover:** `translateY(-2px)`, enhanced shadow, border color changes

#### D. Icon Design (MASTER STANDARD)
- **Position:** Top-left corner of card
- **Container:** `38px × 38px`, `border-radius: 10px`
- **Background:** `rgba(239, 174, 72, 0.1)` (light), `rgba(17, 31, 56, 0.9)` (dark)
- **Border:** `1.5px solid rgba(239, 174, 72, 0.3)` → `0.6` on hover
- **Icon Type:** Clean SVG outline icons
- **Icon Stroke Color:** **`#EFAE48`** (gold/amber) — MANDATORY
- **Icon Stroke Width:** `2px`
- **Icon Size:** Scales with container (padding `8px`)
- **Glow:** `box-shadow: 0 2px 6px rgba(239, 174, 72, 0.12)` → `0 3px 10px rgba(239, 174, 72, 0.2)` on hover

#### E. Typography
**KPI Label:**
- Font: `15px`, weight `600`, `letter-spacing: 0.01em`, `line-height: 1.3`
- Color: `#334155` (light), `#e8eefb` (dark)
- Alignment: `text-align: left`

**KPI Value:**
- Font: `32px`, weight `700`, `letter-spacing: -0.02em`, `line-height: 1`
- Color: **`#4C97FF`** (uniform blue for all KPI numbers) — changed from semantic colors
- Alignment: `text-align: left`

**KPI Subtitle:**
- Font: `12px`, weight `500`, `letter-spacing: 0.05em`, `text-transform: uppercase`
- Color: `#64748b` (light), `#94a6c6` (dark)
- Alignment: `text-align: left`

#### F. Grid Layout
- **Class:** `fuel-kpi-grid`
- **CSS:** `display: grid`, `grid-template-columns: repeat(auto-fit, minmax(220px, 1fr))`, `gap: 16px`

---

## DELIVERABLE 1 — COMPLETE AUDIT TABLE

| Page | Exact Route | KPI Count | Header Component | KPI Component | Current Design Issues |
|------|-------------|-----------|------------------|---------------|----------------------|
| **1. Drivers** | `/transport/drivers` | 4 | Inline in page.tsx | Inline metric cards | ❌ Centered card layout<br>❌ Icon at top with label beside it<br>❌ Emoji icons (▣, ✓, ◷)<br>❌ Different colors per KPI<br>❌ Title: 28px not 30px<br>❌ No mb-8 on header |
| **2. Vehicles** | `/transport/vehicles` | 4 | Inline in page.tsx | `components/vehicles/vehicle-kpi-cards.tsx` | ❌ Centered card layout<br>❌ Icon-label header structure<br>❌ Emoji icons (▣, ✓, ◷, ⚒)<br>❌ Different semantic colors<br>❌ No uniform blue values |
| **3. Trips** | `/transport/trips` (dashboard) | 5 | `app/transport/trips/dashboard-view.tsx` | `components/trips/trips-kpi-cards.tsx` | ❌ Horizontal strip layout (not cards)<br>❌ No icons at all<br>❌ Light blue background `#dbeaf6`<br>❌ 34px value (not 32px)<br>❌ 5 KPIs in row (unusual)<br>❌ Semantic colors (amber, blue, teal, red) |
| **4. Maintenance** | `/transport/maintenance/requests` | 0 | Inline in page.tsx | None | ❌ No KPI cards (tabs instead)<br>❌ Small category breadcrumb above title<br>❌ Blue action buttons<br>❌ Description below title is multi-line |
| **5. Cost Reports** | `/transport/maintenance/cost-reports` | 4 | Inline CSS classes | `components/maintenance/cost-reports/premium-kpi-card.tsx` | ❌ Horizontal layout (icon on right)<br>❌ Emoji icons (💰 type)<br>❌ Change indicators (% from previous)<br>❌ No standardized colors<br>❌ Title: "Maintenance Cost Reports" |
| **6. Fleet Monitoring** | `/transport/monitoring` | 6 | `components/monitoring/modern-page-header.tsx` | `components/monitoring/modern-fleet-overview.tsx` | ❌ Tailwind inline classes (no CSS file)<br>❌ SVG icons (but different style)<br>❌ Semantic bg colors per card<br>❌ Different value colors<br>❌ Icon at top-left but different sizing<br>❌ 6 cards (unusual count) |

---

## DELIVERABLE 2 — REDESIGN REQUIREMENTS PER PAGE

### PAGE 1: DRIVERS (`/transport/drivers`)

**File:** `app/transport/drivers/page.tsx`  
**CSS:** `app/transport/drivers/drivers-page.css`  
**KPI Component:** Inline markup in page (`.drivers-metric-card`)

#### Required Changes:

1. **Title & Description**
   - Change title from `28px` (`drivers-title`) to `text-3xl` (30px)
   - Add `tracking-tight`, update dark mode to `#ffffff` with text-shadow

2. **Header Layout**
   - Add `mb-8` to `.drivers-header`
   - Ensure `flex-col` → `sm:flex-row sm:items-end`

3. **Action Button** (`drivers-primary-btn`)
   - Change background from `#2b7ff0` to `#142B45`
   - Add `border border-[#2a4a6f]`
   - Change padding from `11px 18px` to `px-5 py-2.5`
   - Update hover to `#1a3658` and `border-[#3d5f8a]`

4. **KPI Card Restructure**
   - Change from **centered** layout to **left-aligned vertical** layout
   - Remove `.drivers-metric-card-header` wrapper
   - Change `flex-direction` from `column` with centered items to `column` with `align-items: flex-start`
   - Change `gap` from `10px` to `12px`

5. **Icon Implementation**
   - Replace emoji icons (▣, ✓, ◷) with **SVG outline icons in gold `#EFAE48`**
   - Move icon to **top-left** (not top-center)
   - Set icon container to `38px × 38px`, `border-radius: 10px`
   - Apply gold amber background, border, and glow per master spec
   - Remove `.drivers-metric-card-icon` current styling

6. **Typography**
   - **Label:** Change from `13px` to `15px`, keep `font-weight: 600`
   - **Value:** Change from `36px` to `32px`, change weight from `800` to `700`
   - **Value Color:** Unify all to **`#4C97FF`** (remove semantic blue/teal variations)
   - **Description:** Keep `13px` → change to `12px`, add `text-transform: uppercase`, `letter-spacing: 0.05em`

7. **Card Styling**
   - Keep radial gradient background (matches master)
   - Ensure `border-radius: 18px`
   - Ensure `border-top: 3px solid #2b7ff0` (light), `#4c97ff` (dark)
   - Adjust padding to `20px` (currently `20px`, good)
   - Ensure min-height `140px` (light), `150px` (dark)

8. **Dark Mode**
   - Update icon colors to gold amber
   - Ensure label is `#e8eefb`, subtitle is `#94a6c6`
   - Ensure all values are `#4c97ff`

---

### PAGE 2: VEHICLES (`/transport/vehicles`)

**File:** `app/transport/vehicles/page.tsx`  
**Component:** `components/vehicles/vehicle-kpi-cards.tsx`  
**CSS:** `app/transport/vehicles/vehicles-page.css`

#### Required Changes:

1. **Title & Description**
   - Update page title to `text-3xl` (30px), `font-bold`, `tracking-tight`
   - Add proper dark mode styling (`#ffffff`, text-shadow)

2. **Header Button**
   - Identify and update "Add Vehicle" button to match master button spec
   - Apply `bg-[#142B45]`, `border border-[#2a4a6f]`, `px-5 py-2.5`

3. **KPI Card Layout**
   - **Component:** Rewrite `vehicle-kpi-cards.tsx` to match Fuel Requests structure
   - Change from centered to **left-aligned vertical** column
   - Remove `.vehicles-kpi-header` wrapper
   - Apply `flex-direction: column`, `align-items: flex-start`, `gap: 12px`

4. **Icon Replacement**
   - Replace emoji icons (▣, ✓, ◷, ⚒) with **SVG outline icons**
   - Apply gold `#EFAE48` stroke color
   - Position at **top-left**, `38px × 38px` container
   - Apply master icon styling (background, border, glow)

5. **Typography**
   - **Label:** `15px`, `font-weight: 600`, left-aligned
   - **Value:** `32px`, `font-weight: 700`, **uniform `#4C97FF`**
   - **Description:** `12px`, `font-weight: 500`, uppercase, `letter-spacing: 0.05em`

6. **Card Styling**
   - Apply radial gradient background (match master)
   - `border-radius: 18px`, `padding: 20px`
   - `border-top: 3px solid #2b7ff0` / `#4c97ff`
   - Hover: `translateY(-2px)`, enhanced shadow

7. **Dark Mode**
   - Background: `#111f38`
   - Border: `#223658`
   - Icon: gold amber borders/glow
   - Values: all `#4c97ff`

---

### PAGE 3: TRIPS (`/transport/trips`)

**File:** `app/transport/trips/dashboard-view.tsx`  
**Component:** `components/trips/trips-kpi-cards.tsx`  
**CSS:** `app/transport/trips/trips-page.css`

#### Required Changes:

1. **Hero Banner**
   - Keep existing hero banner (not part of KPI redesign)

2. **KPI Section Structure**
   - **Major change:** Replace horizontal strip (`.trips-kpi-strip`) with **card grid**
   - Change from `display: grid` with thin cells to full KPI cards
   - Remove light blue `#dbeaf6` background from cells

3. **Card Count**
   - Current: 5 KPIs in a horizontal strip
   - New: 5 KPI cards in auto-fit grid (like Fuel Requests)

4. **Icon Addition**
   - **Add icons** (currently no icons)
   - Create appropriate SVG outline icons for each KPI:
     - Ready to schedule → Calendar/clock icon
     - Scheduled → Calendar check icon
     - In progress → Activity/truck icon
     - Interruptions → Alert triangle icon
     - Completed → Check circle icon
   - All icons: gold `#EFAE48` stroke, `38px` container, top-left position

5. **Layout Restructure**
   - Change `.trips-kpi-cell` from thin horizontal cell to full **vertical card**
   - Apply master card styling (gradient background, border, top accent)
   - Change `min-height` from `118px` to `140px`
   - Apply `gap: 12px`, `align-items: flex-start`

6. **Typography**
   - **Label:** `13px` → `15px`, `font-weight: 600`
   - **Value:** `34px` → `32px`, `font-weight: 700`
   - **Value Colors:** Replace semantic colors (amber `#f59e0b`, blue `#3b82f6`, teal `#14b8a6`, red `#ef4444`) with **uniform `#4C97FF`**
   - **Description:** `13px` → `12px`, add uppercase and letter-spacing

7. **Card Styling**
   - Replace `background: #dbeaf6` with master radial gradient
   - Change `border-radius` from `12px` to `18px`
   - Add `border-top: 3px solid` blue accent
   - Apply master shadows and hover effects

8. **Dark Mode**
   - Background: `#111f38` (not `#1a2942`)
   - Border: `#223658` (not `#2d4a6f`)
   - Values: all `#4c97ff` (remove color variations)
   - Icon: gold amber styling

---

### PAGE 4: MAINTENANCE REQUESTS (`/transport/maintenance/requests`)

**File:** `app/transport/maintenance/requests/page.tsx`  
**CSS:** `app/transport/maintenance/maintenance-pages.css`, `maintenance-pages-dark.css`

#### Required Changes:

1. **Add KPI Cards Section**
   - **Currently:** No KPI cards exist (page starts with tabs)
   - **New:** Create KPI cards component showing maintenance summary metrics
   - Suggested metrics:
     - Total Preventive Schedules
     - Due/Overdue Schedules
     - Total Corrective Requests
     - Pending Requests

2. **Header Restructure**
   - Remove small breadcrumb ("Fleet Maintenance")
   - Change title to `text-3xl`, `font-bold`, `tracking-tight`
   - Ensure header layout matches master (`flex-col` → `sm:flex-row sm:items-end`, `mb-8`)

3. **Action Button**
   - Update "New Corrective Request" button styling
   - Apply `bg-[#142B45]`, `border border-[#2a4a6f]`, `px-5 py-2.5`
   - Update hover states

4. **Create KPI Component**
   - File: `components/maintenance/maintenance-request-kpi-cards.tsx`
   - Structure: 4 cards matching Fuel Requests design exactly
   - Icons: SVG outlines in gold `#EFAE48`
   - Layout: Vertical cards, left-aligned, top-left icons

5. **Typography**
   - Apply master typography hierarchy (`15px` / `32px` / `12px`)
   - All values: uniform `#4C97FF`

6. **Styling**
   - Apply master card styling (gradient, borders, shadows)
   - Ensure dark mode uses `#111f38` background

---

### PAGE 5: COST REPORTS (`/transport/maintenance/cost-reports`)

**File:** `app/transport/maintenance/cost-reports/page.tsx`  
**Component:** `components/maintenance/cost-reports/premium-kpi-card.tsx`  
**CSS:** `app/transport/maintenance/cost-reports/cost-reports.css`

#### Required Changes:

1. **Title Update**
   - Change to `text-3xl`, `font-bold`, `tracking-tight`
   - Update dark mode styling

2. **KPI Card Layout**
   - **Major change:** Currently horizontal (icon on right)
   - **New:** Vertical layout with icon at **top-left**
   - Remove `.premium-kpi-content` and `.premium-kpi-icon` split
   - Apply master card structure

3. **Icon Replacement**
   - Replace emoji icons (💰, 📊, etc.) with **SVG outline icons**
   - Financial/cost icons: coin/dollar, chart, average, checkmark
   - All gold `#EFAE48` stroke, `38px` container

4. **Remove Change Indicators**
   - Current cards show "↑ X% from previous period"
   - **Decision needed:** Keep change data but style it differently, or remove?
   - If kept: Move below description, style consistently

5. **Typography**
   - **Label:** Ensure `15px`, `font-weight: 600`
   - **Value:** Currently currency strings → ensure `32px`, `font-weight: 700`, uniform `#4C97FF`
   - **Description:** `12px`, uppercase, `letter-spacing: 0.05em`
   - **Note field:** Repurpose as subtitle/description

6. **Card Styling**
   - Apply master gradient background
   - `border-radius: 18px`, `padding: 20px`
   - Add top accent border (blue)
   - Apply master shadows and hover effects

7. **Grid Layout**
   - Ensure `.premium-kpi-grid` matches master grid spec
   - `grid-template-columns: repeat(auto-fit, minmax(220px, 1fr))`

8. **Dark Mode**
   - Background: `#111f38`
   - Icon: gold amber styling
   - Values: `#4c97ff`

---

### PAGE 6: FLEET MONITORING (`/transport/monitoring`)

**File:** `app/transport/monitoring/page.tsx`  
**Component:** `components/monitoring/modern-fleet-overview.tsx`  
**CSS:** `app/transport/monitoring/monitoring-page.css` (uses Tailwind inline)

#### Required Changes:

1. **Page Header**
   - Component: `components/monitoring/modern-page-header.tsx`
   - Update title to `text-3xl`, `font-bold`, `tracking-tight`
   - Ensure header layout and spacing match master

2. **Card Count Decision**
   - **Current:** 6 KPI cards (unusual)
   - **Options:**
     - Keep 6 cards (may break grid symmetry)
     - Consolidate to 4-5 cards
   - **Recommendation:** Keep 6 if business requires, adjust grid to 3×2 on large screens

3. **Card Structure Conversion**
   - **Major change:** Currently uses Tailwind utility classes inline
   - **New:** Create dedicated CSS file with master card classes
   - Convert from Tailwind `rounded-xl border p-5` to master CSS classes
   - File: `app/transport/monitoring/monitoring-page.css` (expand existing)

4. **Icon Conversion**
   - **Current:** SVG icons embedded in component (different style)
   - **New:** Replace with master-compliant SVG outline icons
   - **Icons needed:**
     - Total Vehicles → Truck/fleet icon
     - Active → Activity icon
     - Idle → Clock icon
     - Offline → Signal-off icon
     - Inactive → Circle-slash icon
     - Open Alerts → Alert triangle icon
   - All gold `#EFAE48` stroke, `38px` container, top-left position

5. **Layout Restructure**
   - Remove Tailwind semantic bg colors (`bg-blue-100`, `bg-emerald-100`, etc.)
   - Apply master vertical card layout
   - Change icon from `h-11 w-11` to `38px × 38px` with master styling
   - Remove colored icon backgrounds, apply uniform amber-tinted background

6. **Typography**
   - **Title:** `text-xs` uppercase → change to **label** at `15px`, `font-weight: 600`, not uppercase
   - **Value:** `text-3xl` (30px) → change to `32px`, `font-weight: 700`, uniform `#4C97FF`
   - **Description:** `text-xs` → `12px`, add uppercase, letter-spacing

7. **Card Styling**
   - Remove Tailwind semantic borders (`border-blue-200`, etc.)
   - Apply master gradient background
   - Add `border-top: 3px solid` blue accent
   - Apply master shadows and hover effects
   - `border-radius: 18px`, `padding: 20px`

8. **Grid Layout**
   - Current: `sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6`
   - Consider: `grid-template-columns: repeat(auto-fit, minmax(220px, 1fr))` for consistency
   - Alternative: Keep 6-column layout but apply master card styling

9. **Dark Mode**
   - Create dark mode overrides in CSS (not Tailwind)
   - Background: `#111f38`
   - Icon: gold amber styling
   - Values: `#4c97ff`

10. **Link Behavior**
    - Current: "Open Alerts" is a link
    - **Decision:** Keep link but ensure hover doesn't conflict with card hover
    - Apply subtle indicator (arrow) on hover

---

## DELIVERABLE 3 — IMPLEMENTATION ORDER

### Implementation Sequence (Staged Approval)

**Phase 1 — Simple Pages (Structural Similarity to Master)**

1. **Drivers Page** ⭐ **START HERE**
   - Reason: Already has 4 cards, centered layout is easier to convert
   - Complexity: Medium
   - Files: 1 page, 1 CSS file (inline markup)
   - Estimated changes: Header, button, card layout, icons, typography

2. **Vehicles Page**
   - Reason: Similar to Drivers, has existing component structure
   - Complexity: Medium
   - Files: 1 page, 1 component, 1 CSS file
   - Estimated changes: Same as Drivers

**Phase 2 — Layout Transformation**

3. **Trips Page**
   - Reason: Requires major layout shift from strip to cards, 5 KPIs
   - Complexity: High
   - Files: 1 dashboard view, 1 component, 1 CSS file
   - Estimated changes: Complete KPI section restructure, add icons, change grid

**Phase 3 — Component Creation**

4. **Maintenance Requests Page**
   - Reason: No KPIs exist, must create from scratch
   - Complexity: High (creation + integration)
   - Files: 1 page, create new component, 2 CSS files
   - Estimated changes: Create KPI component, add metrics calculation, integrate

**Phase 4 — Advanced Transformations**

5. **Cost Reports Page**
   - Reason: Horizontal layout flip, currency formatting, change indicators
   - Complexity: High
   - Files: 1 page, 1 component, 1 CSS file
   - Estimated changes: Layout flip, icon replacement, change indicator handling

6. **Fleet Monitoring Page** ⭐ **END HERE**
   - Reason: Tailwind-to-CSS conversion, 6 cards, link behavior
   - Complexity: Very High
   - Files: 1 page, 1 component, 1 header component, 1 CSS file
   - Estimated changes: Complete CSS rewrite, 6 card redesign, grid adjustment

---

## IMPLEMENTATION WORKFLOW

### For Each Page:

1. **User approves page number** (e.g., "Proceed with Page 1 — Drivers")
2. **Agent confirms scope:**
   - Lists exact files to modify
   - Confirms KPI count and business logic preservation
   - States expected visual changes
3. **User confirms** ("Approved, proceed")
4. **Agent implements:**
   - Reads existing files
   - Applies Fuel Requests master design
   - Preserves all data, functionality, calculations
   - Updates light mode and dark mode
   - Verifies no syntax errors
5. **Agent reports completion:**
   - Lists modified files
   - Summarizes changes
   - Requests user verification: "Please restart dev server and verify Drivers page"
6. **User verifies and approves** ("Verified, looks good")
7. **Move to next page**

### Wait Points:
- After **every page completion** → user must verify before proceeding
- If user reports issues → agent investigates and fixes before moving forward
- No batching — one page at a time

---

## MASTER DESIGN FILES REFERENCE

**DO NOT MODIFY:**
- `app/transport/fuel/requests/page.tsx` (master page)
- `components/fuel/fuel-request-summary-cards.tsx` (master component)
- `app/transport/fuel/fuel-pages.css` (master CSS)
- `app/transport/page.tsx` (Transport Manager Overview — explicitly excluded)

---

## RESTRICTIONS CONFIRMED

✅ Code modifications only after individual page approval  
✅ Preserve all business logic, KPI calculations, data fetching  
✅ Do not modify Fuel Requests master page  
✅ Do not touch Transport Manager Overview  
✅ Do not modify API routes, database models  
✅ Do not redesign charts, tables, filters  
✅ One page at a time, wait for user verification  
✅ No global theme changes during this phase  

---

## ICON MASTER STANDARD SUMMARY

**Mandatory for all 6 pages:**

- **Icon Type:** Clean SVG outline icons (not emojis, not filled icons)
- **Stroke Color:** `#EFAE48` (gold/amber) — MANDATORY across all pages
- **Stroke Width:** `2px` — consistent
- **Container Size:** `38px × 38px`
- **Container Position:** Top-left corner of KPI card
- **Container Radius:** `10px`
- **Container Background:** `rgba(239, 174, 72, 0.1)` (light), `rgba(17, 31, 56, 0.9)` (dark)
- **Container Border:** `1.5px solid rgba(239, 174, 72, 0.3)` → `0.6` on hover
- **Container Glow:** `box-shadow: 0 2px 6px rgba(239, 174, 72, 0.12)` → `0 3px 10px` on hover
- **Icon Alignment:** Centered within container (padding `8px`)

**No variations allowed:** All 6 pages must use this exact icon standard.

---

## TYPOGRAPHY MASTER STANDARD SUMMARY

**Mandatory for all 6 pages:**

| Element | Size | Weight | Color (Light) | Color (Dark) | Alignment | Transform |
|---------|------|--------|---------------|--------------|-----------|-----------|
| **Page Title** | 30px (`text-3xl`) | 700 (bold) | `#152943` / `text-slate-950` | `#ffffff` + shadow | Left | `tracking-tight`, `-0.02em` |
| **Page Description** | 14px (`text-sm`) | 400-500 | `#64748b` / `text-slate-500` | `#94a6c6` | Left | — |
| **KPI Label** | 15px | 600 (semibold) | `#334155` | `#e8eefb` | Left | `letter-spacing: 0.01em` |
| **KPI Value** | 32px | 700 (bold) | **`#4C97FF`** | **`#4C97FF`** | Left | `letter-spacing: -0.02em` |
| **KPI Subtitle** | 12px | 500 (medium) | `#64748b` | `#94a6c6` | Left | `uppercase`, `letter-spacing: 0.05em` |

**Critical:** All KPI numerical values must use **`#4C97FF`** (uniform blue). No semantic color variations.

---

## NEXT STEPS

**Awaiting user command to begin implementation.**

User should reply with one of:
- **"Proceed with Page 1 — Drivers"** (recommended start)
- **"Proceed with Page X — [Name]"** (custom order)
- **Questions or clarifications about the audit**

Once approved, agent will implement one page at a time and wait for verification before proceeding.

---

**END OF PHASE 1 AUDIT REPORT**
