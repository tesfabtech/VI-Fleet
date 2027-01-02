# KPI Card Master Design Specification

## Overview
This document defines the complete design system for all KPI cards across the VI-Fleet Transport Manager workspace. All KPI cards must follow this specification for consistency across light and dark modes.

---

## Structure & Layout

### HTML Structure
```html
<div class="stats">
  <div class="kpi">
    <small>Label/Title</small>
    <b>Value/Number</b>
    <em>Description/Note</em>
    <i class="icon-container">
      <span class="icon">[SVG Icon]</span>
    </i>
  </div>
</div>
```

### Element Hierarchy
1. **Label** (`<small>`) - Top
2. **Value** (`<b>`) - Middle
3. **Description** (`<em>`) - Bottom
4. **Icon** (`<i>`) - Top-right corner (absolute positioned)

---

## Dimensions

### Card Size
- **Min Height**: 100px
- **Padding**: 16px 20px
- **Border Radius**: 18px
- **Gap between cards**: 16px

### Grid Layout
- **Grid Template**: `repeat(auto-fit, minmax(210px, 1fr))`
- **Responsive (≤768px)**: minmax(180px, 1fr), gap: 12px, padding: 14px 18px, min-height: 95px
- **Responsive (≤480px)**: 1 column (full width)

### Icon Container
- **Size**: 38px × 38px
- **Position**: Absolute, top: 16px, right: 16px
- **Border Radius**: 10px
- **Icon Size**: 20px × 20px (SVG viewBox: 0 0 24 24)
- **Responsive (≤768px)**: 34px × 34px container, 18px icon

---

## Typography

### Label (Title) - `<small>`
- **Font Size**: 14px (13px on mobile)
- **Font Weight**: 600 (Semi-bold)
- **Line Height**: 1.4
- **Padding Right**: 44px (40px on mobile) - space for icon
- **Display**: block
- **Text Transform**: None

### Value (Number) - `<b>`
- **Font Size**: 34px (30px on mobile)
- **Font Weight**: 700 (Bold)
- **Line Height**: 1 (tight spacing)
- **Margin Top**: 6px (5px on mobile)
- **Letter Spacing**: -0.02em (tighter for large numbers)
- **Display**: block

### Description (Note) - `<em>`
- **Font Size**: 13px (12px on mobile)
- **Font Weight**: 400 (Regular)
- **Font Style**: normal (not italic)
- **Line Height**: 1.4
- **Display**: block
- **White Space**: nowrap (single line only)
- **Overflow**: hidden
- **Text Overflow**: ellipsis (shows ... when text is too long)
- **Max Width**: calc(100% - 44px) (respects icon space)

### Font Family
- **Primary**: "Segoe UI", system-ui, sans-serif

---

## Colors & Styling

### Light Mode

#### Card Background
```css
background: linear-gradient(155deg, #edf7f2, #d6ece2);
```
- **Gradient**: Light green, soft gradient from #edf7f2 to #d6ece2

#### Borders
- **Border**: 1px solid rgba(37, 99, 235, .24)
- **Border Top**: 3px solid #2563eb (bright blue accent)
- **Border Radius**: 18px

#### Shadow
```css
box-shadow: 0 14px 28px -18px rgba(20, 87, 67, .5);
```

#### Hover State
```css
transform: translateY(-3px);
box-shadow: 0 22px 38px -18px rgba(18, 51, 107, .5), 
            0 0 0 1px rgba(59, 130, 246, .4);
```

#### Text Colors
- **Label**: #3b5077 (dark blue-gray)
- **Value**: #0e2247 (very dark blue)
- **Description**: #3b5077 (dark blue-gray)

#### Icon Container
- **Background**: rgba(255, 255, 255, 0.4) (subtle white overlay)
- **Icon Color**: #2563EB (bright blue)

---

### Dark Mode

#### Card Background
```css
background: linear-gradient(155deg, #0d1b2a, #111f38) !important;
```
- **Gradient**: Dark blue gradient from #0d1b2a to #111f38

#### Borders
- **Border**: 1px solid rgba(59, 130, 246, .24) !important
- **Border Top**: 3px solid #3b82f6 !important (bright blue accent - must stand out)
- **Border Radius**: 18px

#### Shadow
```css
box-shadow: 0 14px 28px -18px rgba(0, 0, 0, .6) !important;
```

#### Hover State
```css
box-shadow: 0 22px 38px -18px rgba(0, 0, 0, .8), 
            0 0 0 1px rgba(96, 165, 250, .4);
```

#### Text Colors
- **Label**: #e2e8f0 (bright white-gray - must stand out)
- **Value**: #e8eefb (very bright blue-white)
- **Description**: #94a6c6 (light blue-gray)

#### Icon Container
- **Background**: rgba(37, 99, 235, 0.15) (subtle blue overlay)
- **Icon Color**: #60a5fa (light blue)

---

## Transitions & Animations

### Base Transitions
```css
transition: transform .2s, box-shadow .2s;
```

### Hover Effects
- **Transform**: translateY(-3px) on hover
- **Shadow Enhancement**: Deeper, more prominent shadow
- **Border Glow**: Subtle outline using box-shadow

### Accessibility
```css
@media (prefers-reduced-motion: reduce) {
  .kpi {
    transition: none;
  }
}
```

### Focus State
```css
.kpi:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}
```

---

## Icon System

### Icon Types by Context

#### Tracking Page Icons
1. **Live Tracking**: Location pin (📍 concept)
2. **Moving Now**: Truck in motion (🚚 concept)
3. **Active Trips**: Route/map (🗺️ concept)
4. **Stale/Offline**: Alert triangle (⚠️ concept)

### Icon Implementation
- **Format**: SVG components (React)
- **Size**: 20px × 20px
- **ViewBox**: 0 0 24 24
- **Fill**: currentColor (inherits from parent color)

### Icon Container Styling
```css
.kpi i {
  position: absolute;
  top: 16px;
  right: 16px;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  font-style: normal;
  line-height: 1;
}
```

### Icon Wrapper
```css
.kpi .icon-container {
  /* Background set per mode */
}

.kpi .icon {
  display: flex;
  align-items: center;
  justify-content: center;
  /* Color set per mode */
}
```

---

## Implementation Guidelines

### CSS Class Structure
1. **Container**: `.stats` (grid container)
2. **Card**: `.kpi` (individual card)
3. **Label**: `.kpi small`
4. **Value**: `.kpi b`
5. **Description**: `.kpi em`
6. **Icon Container**: `.kpi i` and `.kpi .icon-container`
7. **Icon**: `.kpi .icon`

### Import Statement
```typescript
import '@/styles/kpi-cards-master.css';
```

### File Location
- **Master CSS**: `styles/kpi-cards-master.css`
- **Components**: Import master CSS only, no individual component CSS

---

## Design Principles

### Consistency
- All KPI cards across the workspace use the same structure
- No variations in layout, only in content and icons
- Light and dark modes maintain same structure with adjusted colors
- Compact design with single-line descriptions (ellipsis for overflow)

### Hierarchy
1. **Value** is the primary focus (largest, boldest, tight line-height)
2. **Label** provides context (semi-bold, medium size)
3. **Description** adds detail (regular weight, smaller, single line with ellipsis)
4. **Icon** provides visual identity (top-right, subtle, contextual SVG)

### Accessibility
- Sufficient color contrast in both modes
- Focus states for keyboard navigation
- Respects reduced motion preferences
- Semantic HTML structure

### Responsiveness
- Fluid grid adapts to container width
- Text sizes scale appropriately on mobile
- Icon sizes reduce on smaller screens
- Maintains readability at all breakpoints

---

## Color Contrast Ratios

### Light Mode
- **Label on Background**: ~7.2:1 ✓ AAA
- **Value on Background**: ~12.5:1 ✓ AAA
- **Description on Background**: ~7.2:1 ✓ AAA

### Dark Mode
- **Label on Background**: ~11.8:1 ✓ AAA (bright white-gray)
- **Value on Background**: ~13.2:1 ✓ AAA
- **Description on Background**: ~5.8:1 ✓ AA

---

## Spacing System

### Internal Spacing
- Label to Value: 6px (margin-top on value, 5px on mobile)
- Value to Description: Natural block spacing (tight)
- Right padding on label: 44px (icon clearance)
- Card padding: 16px 20px (14px 18px on mobile)

### External Spacing
- Grid gap: 16px
- Section margins: Defined by parent container

---

## States & Variants

### Default State
- Standard colors and shadows
- No transform

### Hover State
- Lift effect (translateY -3px)
- Enhanced shadow
- Subtle border glow

### Focus State
- Visible outline for accessibility
- 2px solid outline with 2px offset

### Link Variant
```css
a.kpi {
  text-decoration: none;
  cursor: pointer;
}
```

---

## Badge System (Optional)

### Pending Badge
```css
.kpi-badge-pending {
  background: rgba(251, 191, 36, 0.2);
  color: #92400e;
}
```

### Alert Badge
```css
.kpi-badge-alert {
  background: rgba(239, 68, 68, 0.2);
  color: #991b1b;
}
```

### Badge Sizing
- Padding: 2px 8px
- Border Radius: 12px
- Font Size: 10px
- Font Weight: 600
- Vertical Align: middle

---

## Do's and Don'ts

### ✓ Do
- Use the master CSS file (`styles/kpi-cards-master.css`)
- Follow the exact structure (small, b, em, i with .icon span)
- Use semantic HTML elements
- Provide meaningful labels and single-line descriptions
- Use contextual SVG icons that match the KPI meaning
- Test in both light and dark modes
- Ensure text is readable and descriptions don't wrap
- Keep card content concise to fit compact 100px height

### ✗ Don't
- Create custom KPI card styles
- Change the font sizes, weights, or spacing
- Use multi-line descriptions (use ellipsis for long text)
- Modify the dimensions (100px height, 16px padding)
- Use inline styles (except for dynamic content)
- Skip the icon structure (<i><span className="icon">)
- Use generic arrow icons - use contextual SVG icons
- Forget to test accessibility
- Override master styles without !important (for dark mode)

---

## Browser Support

- **Modern Browsers**: Chrome 90+, Firefox 88+, Safari 14+, Edge 90+
- **CSS Features Used**: CSS Grid, Flexbox, Custom Properties, Gradients, Transforms
- **Fallbacks**: System fonts if Segoe UI unavailable

---

## Version History

### v2.1 - Current (Compact Master Design)
- Reduced height: 100px (from 118px)
- Tighter padding: 16px 20px (from 18px 20px)
- Single-line descriptions with ellipsis overflow
- Value line-height: 1 (tight, from 1.2)
- Reduced spacing: value margin-top 6px (from 8px)
- Light green gradient background (#edf7f2 to #d6ece2)
- 3px top border accent (#2563eb light, #3b82f6 dark with !important)
- Bold titles (font-weight: 600)
- Bright titles in dark mode (#e2e8f0)
- Contextual SVG icons (20x20px)
- Subtle icon container backgrounds
- Unified compact design across all pages

### v2.0 - Master Design (Superseded)
- Light green gradient background
- 118px minimum height
- Compact structure with small arrow/icon top-right
- Bold titles
- Bright titles in dark mode
- Removed large 38px icons from card body
- Unified design across all pages

### v1.0 - Legacy (Deprecated)
- Individual component CSS files
- Varied designs per page
- Large icons in card body
- Different color schemes

---

## Maintenance Notes

### When to Update
- New design requirements from UI/UX team
- Accessibility improvements needed
- Browser compatibility issues
- Performance optimizations

### How to Update
1. Update `styles/kpi-cards-master.css`
2. Test across all pages using KPI cards
3. Verify light and dark modes
4. Check responsive breakpoints
5. Test accessibility with screen readers
6. Update this specification document
7. Communicate changes to team

---

## Related Files

### CSS Files
- `styles/kpi-cards-master.css` - Master design (single source of truth)
- `components/tracking/tracking-kpi-cards.css` - DEPRECATED (do not use)

### Component Files
- `components/trips/trips-kpi-cards.tsx`
- `components/vehicles/vehicle-kpi-cards.tsx`
- `components/monitoring/modern-fleet-overview.tsx`
- `components/maintenance/maintenance-kpi-cards.tsx`
- `components/fuel/fuel-analytics-kpi-cards.tsx`
- `components/fuel/fuel-request-summary-cards.tsx`
- `components/maintenance/cost-reports/premium-kpi-card.tsx`
- `components/tracking/tracking-kpi-cards.tsx`
- `app/transport/trips/page.tsx` (inline KPI cards)
- `app/transport/drivers/page.tsx` (inline KPI cards)

### Documentation Files
- `KPI-CARD-INVENTORY.md` - Complete list of all KPI cards
- `COMPACT-KPI-DESIGN-SPEC.md` - Additional design notes
- `kpi-card-design.md` - Original design specification

---

## Support & Questions

For design questions or issues with KPI card implementation, refer to this specification first. If clarification is needed, consult the design team or review the master CSS file directly.

**Last Updated**: 2024 (v2.1 - Compact Design)
**Maintained By**: VI-Fleet Development Team
**Status**: Active - Current Design Standard (Compact 100px height with single-line descriptions)
