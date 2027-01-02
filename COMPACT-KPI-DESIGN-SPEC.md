# VI-Fleet Transport Manager: Compact KPI Card Design Specification
## Master Design for All KPI Cards - Following Screenshot Reference

**Date:** 2024  
**Branch:** redesign-v2  
**Reference:** Screenshot provided by user  

---

## TARGET DESIGN SPECIFICATION

### Visual Structure (Based on Screenshot)

```
┌─────────────────────────────────┐
│ Label text                    → │  ← Small arrow icon (top-right)
│                                 │
│ 2                               │  ← Large value (centered left)
│                                 │
│ 0 in progress, 1 overdue        │  ← Small subtitle (bottom)
└─────────────────────────────────┘
```

### Component Breakdown:

1. **Card Container:**
   - Height: **~85-95px** (much shorter than current 140-170px)
   - Padding: **12px 16px** (reduced from 20px)
   - Border-radius: **12px** (slightly smaller than 18px)
   - Border-top: **2px solid** (reduced from 3px)
   - Display: **flex, flex-direction: column**
   - Justify-content: **space-between** (distribute content)
   - Gap: **4px** (minimal - reduced from 12px)

2. **Top Row (Label + Arrow):**
   - Display: **flex, justify-content: space-between, align-items: flex-start**
   - Label font-size: **13px** (reduced from 15px)
   - Label font-weight: **500** (medium, not bold)
   - Label color: Slightly muted (not full text color)
   - Arrow icon: **16px × 16px** (small, subtle)
   - Arrow color: Accent blue (#4c97ff)

3. **Middle Row (Value):**
   - Font-size: **36px** (keep large but balanced - was 32px)
   - Font-weight: **700** (bold)
   - Letter-spacing: **-0.03em** (tight)
   - Line-height: **1** (no extra space)
   - Color: **#4C97FF** (uniform blue)
   - Margin: **2px 0** (minimal vertical space)

4. **Bottom Row (Subtitle/Description):**
   - Font-size: **11px** (reduced from 12px)
   - Font-weight: **400** (normal)
   - Letter-spacing: **0.01em** (minimal)
   - Line-height: **1.2**
   - Color: Muted/secondary text color
   - Text-transform: **none** (remove uppercase)
   - Opacity: **0.75** (slightly faded)

5. **Icon Changes:**
   - ❌ **REMOVE:** Large 38px × 38px icon container from top-left
   - ✅ **ADD:** Small 16px × 16px arrow icon at top-right
   - Icon SVG: Simple arrow → or chevron-right

---

## EXACT MEASUREMENTS

### Light Mode:
```css
.kpi-card-compact {
  min-height: 90px;
  max-height: 95px;
  padding: 12px 16px;
  border-radius: 12px;
  border-top: 2px solid #4c97ff;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 4px;
}

.kpi-card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 2px;
}

.kpi-card-label {
  font-size: 13px;
  font-weight: 500;
  color: #475569;
  line-height: 1.2;
  letter-spacing: 0.005em;
}

.kpi-card-arrow {
  width: 16px;
  height: 16px;
  color: #4c97ff;
  flex-shrink: 0;
  opacity: 0.6;
  transition: opacity 0.2s ease;
}

.kpi-card-compact:hover .kpi-card-arrow {
  opacity: 1;
}

.kpi-card-value {
  font-size: 36px;
  font-weight: 700;
  color: #4C97FF;
  line-height: 1;
  letter-spacing: -0.03em;
  margin: 2px 0;
}

.kpi-card-subtitle {
  font-size: 11px;
  font-weight: 400;
  color: #64748b;
  line-height: 1.2;
  letter-spacing: 0.01em;
  opacity: 0.75;
  text-transform: none;
}
```

### Dark Mode:
```css
html[data-vi-theme="dark"] .kpi-card-compact {
  min-height: 90px;
  max-height: 95px;
  background: #111f38;
  border: 1px solid #223658;
  border-top: 2px solid #4c97ff;
}

html[data-vi-theme="dark"] .kpi-card-label {
  color: #cbd5e1;
}

html[data-vi-theme="dark"] .kpi-card-arrow {
  color: #60a5fa;
}

html[data-vi-theme="dark"] .kpi-card-value {
  color: #4c97ff;
}

html[data-vi-theme="dark"] .kpi-card-subtitle {
  color: #94a6c6;
}
```

---

## CHANGES SUMMARY

### What to Remove:
1. ❌ Large icon container (38px × 38px) from top-left
2. ❌ Icon background/border/padding styling
3. ❌ Large gaps (12px between elements)
4. ❌ Excessive padding (20px)
5. ❌ Tall min-height (140-170px)
6. ❌ Uppercase text-transform on descriptions
7. ❌ Heavy letter-spacing (0.05em) on descriptions

### What to Add:
1. ✅ Small arrow icon (16px) at top-right
2. ✅ Compact header row with flex space-between
3. ✅ Tighter vertical spacing (4px gaps)
4. ✅ Reduced padding (12px vertical, 16px horizontal)
5. ✅ Shorter min-height (~90px)
6. ✅ Normal case text on descriptions
7. ✅ Subtle arrow hover effect

### What to Adjust:
1. 📏 Label: 15px → **13px**, font-weight 600 → **500**
2. 📏 Value: 32px → **36px** (slightly larger for balance)
3. 📏 Description: 12px → **11px**, uppercase → **normal case**
4. 📏 Border-radius: 18px → **12px**
5. 📏 Border-top: 3px → **2px**
6. 📏 Card height: 140-170px → **90-95px**

---

## IMPLEMENTATION ORDER

### Phase 2: Master Component Creation
1. Create new compact KPI card base styles in shared CSS
2. Test single card with all variations (light/dark mode)
3. Verify hover states work properly

### Phase 3: Component Updates (Shared)
Update these shared components:
1. `components/trips/trips-kpi-cards.tsx` + CSS
2. `components/vehicles/vehicle-kpi-cards.tsx` + CSS
3. `components/monitoring/modern-fleet-overview.tsx` + CSS
4. `components/maintenance/maintenance-kpi-cards.tsx` + CSS
5. `components/fuel/fuel-analytics-kpi-cards.tsx` + CSS
6. `components/fuel/fuel-request-summary-cards.tsx` + CSS
7. `components/maintenance/cost-reports/premium-kpi-card.tsx` + CSS

### Phase 4: Inline Implementation Updates
Update inline KPI cards:
1. `app/transport/trips/page.tsx` (5 cards)
2. `app/transport/drivers/page.tsx` (4 cards)

### Phase 5: Validation
1. Test light mode on all pages
2. Test dark mode on all pages
3. Verify responsive behavior (mobile/tablet/desktop)
4. Check hover states and transitions
5. Validate with longest text labels (no overflow)
6. Accessibility check (readability, contrast)

---

## ARROW ICON SVG

```tsx
// Small arrow icon for top-right corner
<svg 
  width="16" 
  height="16" 
  viewBox="0 0 16 16" 
  fill="none" 
  stroke="currentColor" 
  strokeWidth="2" 
  strokeLinecap="round" 
  strokeLinejoin="round"
>
  <path d="M6 4L10 8L6 12" />
</svg>
```

---

## EXAMPLE IMPLEMENTATIONS

### Example 1: Trips "Ready to Schedule"
```tsx
<div className="kpi-card-compact">
  <div className="kpi-card-header">
    <span className="kpi-card-label">Ready to Schedule</span>
    <svg className="kpi-card-arrow" viewBox="0 0 16 16">
      <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="2" />
    </svg>
  </div>
  <div className="kpi-card-value">12</div>
  <div className="kpi-card-subtitle">Approved requests awaiting vehicle & driver</div>
</div>
```

### Example 2: Vehicles "Available"
```tsx
<div className="kpi-card-compact">
  <div className="kpi-card-header">
    <span className="kpi-card-label">Available</span>
    <svg className="kpi-card-arrow" viewBox="0 0 16 16">
      <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="2" />
    </svg>
  </div>
  <div className="kpi-card-value">8</div>
  <div className="kpi-card-subtitle">Ready for assignment</div>
</div>
```

### Example 3: Maintenance "Overdue"
```tsx
<div className="kpi-card-compact">
  <div className="kpi-card-header">
    <span className="kpi-card-label">Overdue</span>
    <svg className="kpi-card-arrow" viewBox="0 0 16 16">
      <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="2" />
    </svg>
  </div>
  <div className="kpi-card-value">3</div>
  <div className="kpi-card-subtitle">Vehicles past service date</div>
</div>
```

---

## SPECIAL CASES

### Fuel Analytics Cards (with footer change indicator):
- Keep footer section but reduce padding
- Change indicator font-size: 11px → **10px**
- Footer padding-top: 12px → **8px**
- Footer margin-top: 8px → **4px**

### Cards with Badges (Trips Interruptions/Completions):
- Keep badge but reduce size
- Badge font-size: 10px → **9px**
- Badge padding: 4px 10px → **3px 8px**

---

## CSS FILES TO MODIFY

All CSS files identified in Phase 1 inventory:

1. `app/transport/trips/trips-page.css`
2. `app/transport/drivers/drivers-page.css`
3. `app/transport/vehicles/vehicles-page.css`
4. `components/monitoring/monitoring-master.css`
5. `components/maintenance/maintenance-kpi-cards.css`
6. `app/transport/fuel/fuel-pages.css`

---

## RESPONSIVE BEHAVIOR

### Mobile (< 640px):
- Keep compact height (90px)
- Maintain padding (12px 16px)
- Allow label to wrap if needed
- Value size: 36px → **32px** (slightly smaller)

### Tablet (640px - 1024px):
- Standard compact dimensions
- No adjustments needed

### Desktop (> 1024px):
- Standard compact dimensions
- Hover effects enabled

---

## ACCESSIBILITY CONSIDERATIONS

1. **Contrast Ratios:**
   - Value (#4C97FF) on light bg: Check WCAG AA compliance
   - Label/subtitle colors: Maintain 4.5:1 minimum
   - Dark mode: Verify all colors meet standards

2. **Touch Targets:**
   - If cards are clickable: Ensure 90px height is sufficient (44px minimum)
   - Spacing between cards: Maintain 16-20px gaps

3. **Text Readability:**
   - 11px minimum font-size
   - Line-height sufficient for readability
   - No text truncation/overflow

---

**END OF SPECIFICATION**
