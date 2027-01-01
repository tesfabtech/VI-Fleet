# VI-FLEET MASTER TABLE DESIGN SPECIFICATION

**Reference Implementation:** Fleet Monitoring Table (`/transport/monitoring`)  
**Component:** `components/monitoring/modern-vehicle-table.tsx`  
**Styles:** `components/monitoring/modern-vehicle-table-redesign.css`  
**Status:** ✅ Finalized and Approved  
**Version:** 1.0  
**Last Updated:** 2025-01-29

---

## OVERVIEW

This document defines the official VI-FLEET master table design. All new tables and table redesigns must follow these exact specifications for visual consistency across the application.

The Fleet Monitoring table serves as the canonical reference implementation.

---

## 1. UNIFIED SECTION CONTAINER

### Structure
All tables must use a single unified container that includes:
1. Section title
2. Section description
3. Search and filter controls
4. Table header
5. Table body
6. Pagination (if applicable)

**Do not create separate filter and table containers.** Everything must be part of one continuous section.

### Container Styling

```css
background: #101D2D;
border-radius: 18px;
border: 1px solid #263B55;
border-top: 3px solid #3B82F6;  /* Signature blue top accent */
padding: 24px;
box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3), 0 2px 8px rgba(0, 0, 0, 0.2);
```

**Key Requirements:**
- The 3px blue top accent (`#3B82F6`) must span the complete top edge
- It must follow the rounded corners precisely
- No hover glow on the main container
- Full width within parent context
- Overflow: hidden

---

## 2. SECTION TITLE AND DESCRIPTION

### Title Styling

```css
font-size: 20px;
font-weight: 700;
color: #F8FAFC;
margin: 0 0 9px 0;
letter-spacing: -0.02em;
line-height: 1.2;
```

### Description Styling

```css
font-size: 13px;
color: #A9B9CE;
margin: 0;
line-height: 1.5;
font-weight: 400;
```

### Requirements
- Title must be visually stronger than filter labels and table text
- Clear hierarchy: Title > Description > Filters > Table
- Both left-aligned
- 9px spacing between title and description
- 22px spacing below description before filters

---

## 3. FILTER CONTROLS

### Layout
- Filters must be part of the unified container
- Positioned between description and table
- Bottom border separator: `1px solid #263B55`
- 24px padding-bottom
- 24px margin-bottom

### Input Styling

```css
background: #050E19;
border: 1px solid #263B55;
border-radius: 8px;
color: #E2E8F0;
height: 44px;
font-size: 14px;
padding: 12px 14px;
```

**Placeholder text:** `#94A3B8`

**Focus state:**
```css
border-color: #3B82F6;
box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.12);
```

### Filter Buttons

```css
background: #050E19;
border: 1px solid #263B55;
border-radius: 8px;
padding: 11px 14px;
font-size: 13px;
font-weight: 600;
color: #94A3B8;
height: 44px;
```

**Active state:**
```css
background: rgba(59, 130, 246, 0.15);
border-color: #3B82F6;
color: #3B82F6;
```

**Hover state (non-active):**
```css
background: #0F1A29;
border-color: #344A64;
color: #E2E8F0;
```

### Critical Requirement: NO APPLY BUTTON

**Filtering must happen immediately** when the user:
- Types in a search field
- Changes a filter value
- Selects/deselects options

Do not require a separate "Apply" button action.

---

## 4. TABLE HEADER

### Header Container

```css
background: #203149;
border-bottom: 1px solid #344A64;
```

### Header Cell Styling

```css
padding: 16px;
text-align: left;
font-size: 12px;
font-weight: 700;
color: #E2E8F0;
text-transform: uppercase;
letter-spacing: 0.06em;
white-space: nowrap;
```

### Requirements
- Header must be **visually stronger** than table body
- High contrast background (`#203149`) vs body rows
- Bright text (`#E2E8F0`)
- Bold weight (700)
- Uppercase with letter spacing
- Consistent height and padding
- Subtle bottom border for separation

**The table header is a critical visual anchor and must stand out.**

---

## 5. TABLE BODY

### Row Styling

```css
height: 60px;
border-bottom: 1px solid #263B55;
transition: background-color 0.15s ease;
```

**Hover state:**
```css
background: #172844;
```

**Last row:** No border-bottom

### Cell Styling

```css
padding: 16px;
font-size: 13px;
color: #E2E8F0;  /* Main text */
vertical-align: middle;
line-height: 1.4;
font-weight: 500;
```

**Secondary text color:** `#94A3B8` (for subtitles, metadata, timestamps)

### Typography Scale
- Main cell text: 13px, weight 500
- Vehicle/item names: 13px, weight 600
- Secondary details (license plates, metadata): 12px, weight 500
- Status badges: 12px, weight 600
- Action buttons: 13px, weight 600

---

## 6. COLUMN ALIGNMENT AND WIDTHS

### Principles
- **Do not force equal column widths**
- Allocate space according to actual content needs
- Use `table-layout: fixed` with explicit percentages
- Align header and body cell padding precisely
- Use column-specific padding adjustments if needed

### Example Column Distribution (Fleet Monitoring reference)
```
Column 1 (Vehicle):        18%
Column 2 (Assigned Driver): 16%
Column 3 (Status):         14%
Column 4 (Current Trip):   16%
Column 5 (Last Updated):   14%
Column 6 (Action):         22% (right-aligned)
```

### Alignment Requirements
- Exact vertical alignment between each header and its data
- Consistent cell padding across rows
- Vertically centered content
- No awkward wrapping, clipping, or overlapping
- Efficient use of horizontal space
- Right-align action columns (header and cells)

**Custom padding adjustments:**
- May shift individual column padding left/right to achieve perfect visual alignment
- Document any column-specific padding in comments

---

## 7. STATUS BADGES

### Badge Styling

```css
display: inline-flex;
align-items: center;
gap: 7px;
padding: 5px 10px;
border-radius: 20px;  /* Pill shape */
font-size: 12px;
font-weight: 600;
white-space: nowrap;
line-height: 1.3;
border: none;
```

### Status Dot

```css
width: 7px;
height: 7px;
border-radius: 50%;
flex-shrink: 0;
```

### Design Intent
- **Not button-like** (no heavy borders, modest padding)
- Pill-shaped (20px border-radius)
- Colored dot + label
- Background uses `{color}22` opacity (e.g., `rgba(54, 201, 149, 0.13)`)
- Text color matches the status color
- No border

### Standard Status Colors
```
Active:   #36C995 (green)
Idle:     #EFAE48 (amber)
Offline:  #94A6C6 (gray-blue)
Inactive: #FF9B93 (red)
Unknown:  #94A6C6 (gray-blue)
```

---

## 8. ACTION BUTTONS

### Primary Action Button (View Details, Edit, etc.)

```css
display: inline-flex;
align-items: center;
justify-content: center;
gap: 6px;
background: rgba(59, 130, 246, 0.12);
border: 1px solid rgba(59, 130, 246, 0.35);
border-radius: 7px;
padding: 9px 16px;
font-size: 13px;
font-weight: 600;
color: #60a5fa;
white-space: nowrap;
line-height: 1.3;
transition: all 0.2s ease;
```

**Hover state:**
```css
background: rgba(59, 130, 246, 0.18);
border-color: #3B82F6;
color: #93c5fd;
```

### Action Column
- Right-aligned (header and cells)
- Buttons should be compact but readable
- Consistent dimensions across all action buttons
- Support for dropdown menus if needed

### Dropdown Menu Styling (if applicable)
- Background: `#172844`
- Border: `1px solid #263B55`
- Border-radius: 8px
- Shadow: `0 4px 12px rgba(0, 0, 0, 0.3)`
- Menu item padding: 10px 14px
- Menu item hover: `#203149`
- Separator: `1px solid #263B55`

---

## 9. PAGINATION

### Container

```css
display: flex;
align-items: center;
justify-content: space-between;
padding-top: 24px;
margin-top: 24px;
border-top: 1px solid #263B55;
flex-wrap: wrap;
gap: 14px;
```

**Must be inside the unified section container.**

### Info Text

```css
font-size: 13px;
color: #94A3B8;
```

**Format:** `1–10 of 25 vehicles` (use en dash, not "to")

### Pagination Buttons

```css
background: #050E19;
border: 1px solid #263B55;
border-radius: 7px;
padding: 7px 12px;
font-size: 13px;
font-weight: 600;
color: #94A3B8;
min-width: 38px;
transition: all 0.2s ease;
```

**Hover state (not disabled):**
```css
background: #0F1A29;
border-color: #344A64;
color: #E2E8F0;
```

**Active page:**
```css
background: rgba(59, 130, 246, 0.15);
border-color: #3B82F6;
color: #60a5fa;
```

**Disabled state:**
```css
opacity: 0.4;
cursor: not-allowed;
```

---

## 10. EMPTY STATE

### Layout

```css
padding: 60px 20px;
text-align: center;
```

### Icon Circle

```css
width: 64px;
height: 64px;
margin: 0 auto 20px;
background: rgba(59, 130, 246, 0.12);
border-radius: 50%;
display: flex;
align-items: center;
justify-content: center;
```

**Icon size:** 32px × 32px  
**Icon color:** `#60a5fa`

### Text

**Title:**
```css
font-size: 17px;
font-weight: 700;
color: #E2E8F0;
margin: 0 0 8px;
```

**Subtitle:**
```css
font-size: 14px;
color: #94A3B8;
margin: 0 0 20px;
```

### Clear Filters Button (if applicable)

```css
background: rgba(59, 130, 246, 0.12);
border: 1px solid rgba(59, 130, 246, 0.35);
border-radius: 7px;
padding: 10px 20px;
font-size: 13px;
font-weight: 600;
color: #60a5fa;
```

---

## 11. LINKS AND INTERACTIVE TEXT

### Link Styling

```css
color: #60a5fa;
font-size: 13px;
font-weight: 600;
text-decoration: none;
transition: color 0.2s ease;
line-height: 1.4;
```

**Hover state:**
```css
color: #93c5fd;
text-decoration: underline;
```

---

## 12. RESPONSIVE BEHAVIOR

### Mobile/Tablet (<= 768px)

```css
.section-wrapper {
  padding: 20px;
  border-radius: 16px;
}

.filter-search-row {
  flex-direction: column;
  align-items: stretch;
}

.search-wrapper {
  max-width: 100%;
  min-width: 100%;
}

.pagination-wrapper {
  flex-direction: column;
  align-items: flex-start;
}

.table-scroll {
  margin: 0 -20px;
  padding: 0 20px;
}

.table {
  table-layout: auto;
}
```

### Requirements
- Stack filters vertically on small screens
- Allow horizontal scroll for table if needed
- Maintain readability
- No horizontal page scroll
- Pagination stacks vertically

---

## 13. COLOR PALETTE REFERENCE

### Container & Backgrounds
- Page background: `#0A1426`
- Main container: `#101D2D`
- Input background: `#050E19`
- Table header: `#203149`
- Hover row: `#172844`

### Borders & Separators
- Main border: `#263B55`
- Table header bottom: `#344A64`
- Filter separator: `#263B55`

### Text Colors
- Primary headings: `#F8FAFC`
- Main text: `#E2E8F0`
- Secondary text: `#94A3B8`
- Description: `#A9B9CE`

### Accent & Interactive
- Primary blue: `#3B82F6`
- Link color: `#60a5fa`
- Link hover: `#93c5fd`

### Status Colors
- Active (green): `#36C995`
- Idle (amber): `#EFAE48`
- Offline (gray-blue): `#94A6C6`
- Inactive (red): `#FF9B93`
- Unknown (gray-blue): `#94A6C6`

---

## 14. REUSABLE IMPLEMENTATION APPROACH

### Component Structure
The master table design can be reused via:

1. **CSS Class Naming Convention**
   - Use descriptive, reusable class names
   - Prefix with section context (e.g., `monitoring-`, `vehicle-`, `trip-`)
   - Share common table classes across implementations

2. **Shared Styling File** (Recommended)
   - Create `styles/master-table.css` with common table styles
   - Import into specific table components
   - Override only what's unique to each table

3. **React Component Pattern**
   ```tsx
   <div className="master-table-section">
     <div className="master-table-header">
       <h2 className="master-table-title">{title}</h2>
       <p className="master-table-description">{description}</p>
     </div>
     
     <div className="master-table-filters">
       {/* Filters specific to this table */}
     </div>
     
     <div className="master-table-container">
       <table className="master-table">
         <thead>{/* Headers */}</thead>
         <tbody>{/* Rows */}</tbody>
       </table>
     </div>
     
     {pagination && (
       <div className="master-table-pagination">
         {/* Pagination controls */}
       </div>
     )}
   </div>
   ```

### What to Reuse vs. Customize

**Always Reuse:**
- Container structure and blue top accent
- Title and description hierarchy
- Filter control styling
- Table header appearance
- Row height and hover states
- Status badge design
- Action button styling
- Pagination design
- Empty state design

**Customize Per Table:**
- Section title and description text
- Filter options and logic
- Column names and count
- Column widths (based on content)
- Specific cell content
- Business logic and data sources

---

## 15. IMPLEMENTATION CHECKLIST

When creating or redesigning a table, verify:

- [ ] One unified section container (not separate filter/table cards)
- [ ] Blue 3px top accent spanning full width with rounded corners
- [ ] Title: 20px, bold, `#F8FAFC`
- [ ] Description: 13px, `#A9B9CE`
- [ ] No Apply button (immediate filtering)
- [ ] Filter inputs: `#050E19` background, `#263B55` border, 44px height
- [ ] Table header: `#203149` background, bold, uppercase, `#E2E8F0` text
- [ ] Table rows: 60px height, `#263B55` separator, hover `#172844`
- [ ] Main text: 13px, `#E2E8F0`
- [ ] Secondary text: `#94A3B8`
- [ ] Column alignment: headers match data precisely
- [ ] Status badges: pill-shaped, 20px radius, no border
- [ ] Action buttons: blue accent, consistent dimensions
- [ ] Pagination inside container, 24px top spacing
- [ ] Empty state with icon, title, subtitle
- [ ] Responsive: stacks on mobile, allows table scroll if needed

---

## 16. MODIFICATION POLICY

**The Fleet Monitoring table is the master reference.**

Any changes to the master design specifications must:
1. Be explicitly approved
2. Update this documentation
3. Update the Fleet Monitoring reference implementation
4. Cascade to other tables as a coordinated effort

Do not modify the master design without explicit authorization.

---

## REFERENCE FILES

**Component:** `components/monitoring/modern-vehicle-table.tsx`  
**Styles:** `components/monitoring/modern-vehicle-table-redesign.css`  
**Page:** `app/transport/monitoring/page.tsx` (`http://localhost:3000/transport/monitoring`)

---

## VERSION HISTORY

**v1.0** - 2025-01-29
- Initial master table design specification
- Based on finalized Fleet Monitoring table
- All design requirements documented
- Reusable implementation approach defined

---

**END OF MASTER TABLE DESIGN SPECIFICATION**
