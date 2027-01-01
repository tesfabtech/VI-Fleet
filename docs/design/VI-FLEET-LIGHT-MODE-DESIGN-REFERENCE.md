# VI-FLEET Light Mode Design Reference

**Last Updated:** December 31, 2026  
**Source:** Transport Overview & Live Tracking Pages

---

## DESIGN LANGUAGE LEARNED

This document captures the established VI-FLEET premium light mode design language as implemented in the Transport Manager Overview and Live Tracking pages. All future page redesigns must follow these patterns.

---

## 1. PAGE BACKGROUND

### Main Page Background
```css
background: #c7dcdd; /* Ice-blue page background */
```

**Applied to:**
- Main element containing the overview page
- Page containers

---

## 2. KPI CARDS (4-Column Grid)

### Light Mode Styling
```css
/* Pale tinted cards with colored top stripe */
background: linear-gradient(155deg, #f6faff, color-mix(in srgb, #2b7ff0 16%, #e6f0fc));
border: 1px solid color-mix(in srgb, #2b7ff0 24%, transparent);
border-top: 4px solid #2b7ff0;
border-radius: 18px;
padding: 18px 20px;
min-height: 118px;
box-shadow: 0 18px 34px -18px rgba(18, 51, 107, 0.4), inset 0 1px 0 #fff;
```

### KPI Card Structure
- **Icon:** Top-right, 40×40px rounded square
  - Background: `color-mix(in srgb, #2b7ff0 10%, #eef5fd)`
  - Color: `#2b7ff0`
  - Border-radius: `10px`

- **Label:** 14px, weight 600, color `#3b5077`

- **Value:** 34px, weight 700, color `#0e2247`

- **Note:** 13px, weight 400, color `#3b5077`

### Hover State
```css
transform: translateY(-3px);
box-shadow: 0 20px 40px -16px rgba(18, 51, 107, 0.5), 
            0 0 0 2px color-mix(in srgb, #2b7ff0 50%, transparent),
            inset 0 1px 0 #fff;
border-color: #2b7ff0;
```

### Selected State (Dark Navy in Light Mode)
```css
background: linear-gradient(135deg, #152a45, #24558f);
border-color: #3b82f6;
color: #fff;

/* Text colors when selected */
.vf-kpi-label, .vf-kpi-note: #c8d3e1;
.vf-kpi-value: #ffffff;
.vf-kpi-icon: 
  background: rgba(231, 163, 60, 0.15);
  color: #e7a33c; /* Amber accent */
```

---

## 3. ANALYTICS SECTION (Main Container)

### Outer Container
```css
background: linear-gradient(180deg, #d3e4f8, #e4effc);
border: 1px solid color-mix(in srgb, #5f8cc4 24%, transparent);
border-top: 4px solid #2b7ff0;
border-radius: 18px;
padding: 24px;
box-shadow: 0 18px 34px -20px rgba(18, 51, 107, 0.5);
```

### Section Heading
```css
font-size: 21px;
color: #0e2247;
font-weight: 600;
border-left: 5px solid #1d4ed8;
padding-left: 14px;
letter-spacing: -0.025em;
```

---

## 4. CHART PANELS (Navy - Dark Even in Light Mode)

### Individual Chart Cards
```css
background: radial-gradient(ellipse 80% 60% at 100% 100%, rgba(20, 184, 166, 0.18), transparent),
            radial-gradient(ellipse 70% 60% at 0 0, rgba(59, 130, 246, 0.2), transparent),
            linear-gradient(150deg, #132c5c, #0a1a3c 60%, #081430);
border: 1px solid rgba(127, 184, 255, 0.24);
border-top: 4px solid #2b7ff0;
border-radius: 12px;
padding: 20px;
min-height: 320px;
box-shadow: 0 18px 34px -18px rgba(0, 0, 0, 0.73), 
            inset 0 1px 0 rgba(255, 255, 255, 0.08);
```

### Chart Panel Text Colors (Navy Background)
- **Title:** `#f2f6ff`, 15px, weight 600
- **Subtitle:** `#b4c6e6`, 13px
- **Axis labels:** `#9fb4d8`, 11px
- **Bar labels:** `#9fb4d8`, 11px
- **Bar values:** `#ffffff`, 13px, weight 600
- **Legend labels:** `#9fb4d8`, 13px
- **Legend values:** `#ffffff`, weight 600

---

## 5. CHART STYLING

### Bar Chart
```css
.vf-bar-track {
  background: rgba(255, 255, 255, 0.07); /* In navy panels */
}

.vf-bar-fill {
  background: linear-gradient(90deg, #3b82f6, #2ee6c9);
  box-shadow: 0 0 8px rgba(46, 230, 201, 0.3);
  border-radius: 99px;
  height: 11px;
}
```

### Trend Chart (Line)
```css
/* Gradient definitions */
#dark-line-gradient: #3b9dff → #2ee6c9
#dark-trend-gradient: #4da3ff (28% opacity) → #2ee6c9 (0% opacity)

.vf-line {
  stroke: url(#dark-line-gradient);
  stroke-width: 3;
  filter: drop-shadow(0 2px 6px rgba(46, 230, 201, 0.4));
}

.vf-point {
  fill: #0a1a3c;
  stroke: #3b9dff;
  stroke-width: 2.5;
}

.vf-point.is-peak {
  fill: #2ee6c9;
  stroke: #2ee6c9;
  filter: drop-shadow(0 0 6px rgba(46, 230, 201, 0.6));
}

.vf-gridline {
  stroke: rgba(255, 255, 255, 0.07);
  stroke-dasharray: 2 6;
}
```

### Donut Chart
```css
.vf-donut-track {
  stroke: rgba(255, 255, 255, 0.07);
  stroke-width: 16;
}

/* Segment colors */
blue: #4da3ff
teal: #2ee6c9
amber: #8cc8ff (light blue in dark mode)
red: #cf6b67
slate: #7d8fb3

/* Gap between segments: 1.5 degrees */

.vf-donut-total {
  fill: #ffffff;
  font-size: 26px;
  font-weight: 700;
}

.vf-donut-caption {
  fill: #b4c6e6;
  font-size: 11px;
  font-weight: 600;
}
```

---

## 6. WORKFLOW FLOW STEPS

### Light Mode (White Cards)
```css
background: #ffffff;
border: 1px solid color-mix(in srgb, #5f8cc4 24%, transparent);
border-top: 3px solid #2b7ff0;
border-radius: 10px;
padding: 18px;
box-shadow: 0 2px 6px rgba(18, 51, 107, 0.06);

/* Value */
font-size: 32px;
color: #0e2247;
font-weight: 700;
letter-spacing: -0.03em;

/* Label */
font-size: 14px;
color: #3b5077;
```

### Hover
```css
transform: translateY(-2px);
box-shadow: 0 4px 10px rgba(18, 51, 107, 0.12);
```

---

## 7. FUEL PROGRESS RING

### Container
```css
display: flex;
align-items: center;
justify-content: center;
gap: 24px;
```

### Progress Ring Text (Center - DARK)
```css
/* Inside the ring */
strong: color: #0f2847, font-weight: 700
span: color: #1a3a5c, font-size: 11px
```

### Legend Text (Outside - WHITE)
```css
/* Outside the ring */
span: color: rgba(255, 255, 255, 0.8), font-size: 12px
strong: color: #ffffff, font-size: 18px
```

---

## 8. VEHICLE CARDS (Fleet Overview)

### In Navy Panels
```css
background: rgba(255, 255, 255, 0.08);
border: 1px solid rgba(255, 255, 255, 0.12);
border-radius: 6px;
padding: 10px 12px;
min-height: 60px;

:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.2);
}
```

### Text Colors (Navy Background)
- **Registration:** `#ffffff`, 12px, weight 600
- **Type:** `rgba(255, 255, 255, 0.7)`, 10px
- **Icon:** `rgba(255, 255, 255, 0.5)`, 16px

### Status Badges (Navy Background)
```css
Available:
  background: rgba(46, 230, 201, 0.15);
  color: #2ee6c9;
  border: 1px solid rgba(46, 230, 201, 0.3);

On Trip/Assigned:
  background: rgba(76, 163, 255, 0.15);
  color: #4da3ff;
  border: 1px solid rgba(76, 163, 255, 0.3);

Maintenance:
  background: rgba(239, 174, 72, 0.15);
  color: #efae48;
  border: 1px solid rgba(239, 174, 72, 0.3);

font-size: 9px;
padding: 3px 7px;
border-radius: 3px;
font-weight: 600;
text-transform: uppercase;
```

---

## 9. TRACKING PAGE DESIGN

### KPI Cards (Tracking)
```css
background: radial-gradient(ellipse 60% 80% at 100% 100%, rgba(20, 184, 166, 0.18), transparent),
            radial-gradient(ellipse 60% 80% at 0 0, rgba(59, 130, 246, 0.17), transparent),
            linear-gradient(150deg, #fff, #e6f1fd);
border: 1px solid rgba(43, 127, 240, 0.2);
border-top: 3px solid #4c97ff;
border-radius: 18px;
padding: 20px;
min-height: 140px;
box-shadow: 0 2px 12px rgba(10, 20, 45, 0.08);

:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 20px rgba(10, 20, 45, 0.15), 
              0 0 22px -6px #4c97ff99;
  border-color: #4c97ff;
}
```

### Tracking Icon Container
```css
width: 38px;
height: 38px;
background: rgba(239, 174, 72, 0.1);
border: 1.5px solid rgba(239, 174, 72, 0.3);
border-radius: 10px;
color: #EFAE48;

:hover {
  transform: scale(1.05);
  background: rgba(239, 174, 72, 0.15);
  border-color: rgba(239, 174, 72, 0.5);
  box-shadow: 0 0 16px rgba(239, 174, 72, 0.2);
}
```

### Tracking Value (Uniform Blue)
```css
color: #4C97FF !important;
font-weight: 700;
font-size: 32px;
letter-spacing: -0.02em;
```

### Tracking Workspace Section
```css
/* Same gradient as KPI cards */
background: radial-gradient(ellipse 60% 80% at 100% 100%, rgba(20, 184, 166, 0.18), transparent),
            radial-gradient(ellipse 60% 80% at 0 0, rgba(59, 130, 246, 0.17), transparent),
            linear-gradient(150deg, #fff, #e6f1fd) !important;
border: 1px solid rgba(43, 127, 240, 0.2) !important;
border-top: 3px solid #4c97ff !important;
border-radius: 18px !important;
padding: 24px !important;
box-shadow: 0 2px 12px rgba(10, 20, 45, 0.08) !important;
```

### Tracking Vehicle Panel (Left)
```css
background: #ffffff !important;
border: 2px solid rgba(71, 85, 105, 0.4);
border-radius: 12px;
box-shadow: 0 2px 8px rgba(14, 34, 71, 0.08);

/* Header */
.tracking-workspace-vehicle-header {
  background: #c7dcdd !important;
  border-bottom: 2px solid rgba(71, 85, 105, 0.3);
  padding: 14px 16px;
}
```

### Tracking Search & Filters
```css
/* Search Input */
background: #ffffff;
border: 2px solid rgba(71, 85, 105, 0.4);
border-radius: 10px;
padding: 10px 12px 10px 38px;
height: 42px;
box-shadow: 0 1px 3px rgba(71, 85, 105, 0.1);

:focus {
  border-color: rgba(51, 65, 85, 0.7);
  box-shadow: 0 0 0 3px rgba(71, 85, 105, 0.15);
}

/* Filter Buttons */
background: #ffffff;
border: 2px solid rgba(43, 127, 240, 0.4);
border-radius: 8px;
padding: 10px 14px;
height: 42px;
box-shadow: 0 1px 3px rgba(43, 127, 240, 0.1);

:hover {
  background: #f4f8fe;
  border-color: rgba(29, 78, 216, 0.6);
  box-shadow: 0 2px 6px rgba(43, 127, 240, 0.15);
}

.active {
  background: linear-gradient(135deg, rgba(29, 78, 216, 0.1), rgba(15, 118, 110, 0.08));
  border-color: rgba(29, 78, 216, 0.6);
  color: #1d4ed8;
  font-weight: 700;
}
```

### Vehicle Row (List Item)
```css
background: transparent !important;
border-bottom: 1px solid rgba(226, 232, 240, 0.8);
padding: 12px 14px;
min-height: 60px;

:hover {
  background: rgba(241, 245, 249, 0.8) !important;
  border-bottom-color: rgba(71, 85, 105, 0.4);
}

/* Selected */
.tracking-workspace-vehicle-row-selected {
  background: linear-gradient(to right, rgba(71, 85, 105, 0.08), transparent) !important;
  border-left: 4px solid #475569 !important;
  padding-left: 10px !important;
  box-shadow: inset 0 0 20px rgba(71, 85, 105, 0.08) !important;
  border-bottom: 1px solid rgba(71, 85, 105, 0.5) !important;
}

/* Registration */
color: #000000 !important;
font-size: 15px;
font-weight: 700;

/* Model */
color: #1e293b !important;
font-size: 12px;
font-weight: 500;
```

### Tracking Status Badges (Brighter, More Visible)
```css
Live:
  background: #d1fae5 !important;
  color: #065f46 !important;
  border: 1px solid #10b981;

Stale:
  background: #fef3c7 !important;
  color: #92400e !important;
  border: 1px solid #f59e0b;

Disconnected:
  background: #fee2e2 !important;
  color: #991b1b !important;
  border: 1px solid #ef4444;

Untracked:
  background: #e2e8f0 !important;
  color: #334155 !important;
  border: 1px solid #94a3b8;

font-size: 10px;
padding: 4px 10px;
border-radius: 6px;
font-weight: 700;
text-transform: uppercase;
```

### Tracking Map Container
```css
height: 480px;
border: 2px solid rgba(71, 85, 105, 0.4);
border-radius: 14px;
box-shadow: 0 2px 8px rgba(14, 34, 71, 0.08);
```

---

## 10. TYPOGRAPHY SCALE

### Headings
- **Page Title:** 22px, weight 600, color `#0e2247`, letter-spacing `-0.035em`
- **Section Heading:** 21px, weight 600, color `#0e2247`, letter-spacing `-0.025em`
- **Panel Title:** 16px, weight 700, color `#0e2247`
- **Subsection:** 15px, weight 700, color `#0e2247`

### Body Text
- **Large:** 14px, weight 400-500, color `#0e2247`
- **Regular:** 13px, weight 400-500, color `#3b5077`
- **Small:** 12px, weight 500, color `#3b5077`
- **XSmall:** 11px, weight 500-600, color `#3b5077`
- **Caption:** 10px, weight 600-750, color `#3b5077`

### Eyebrow Text
```css
font-size: 10px;
font-weight: 750;
letter-spacing: 0.13em;
text-transform: uppercase;
color: #3b5077;
```

---

## 11. BUTTONS

### Primary Button
```css
background: transparent;
border: 1.5px solid #3b82f6;
color: #60a5fa;
padding: 8px 16px;
border-radius: 10px;
font-size: 13px;
font-weight: 600;

:hover {
  background: rgba(59, 130, 246, 0.1);
  border-color: #60a5fa;
  color: #3b82f6;
}
```

### Secondary Button
```css
background: white;
border: 1px solid #cbd5e1;
color: #475569;
padding: 8px 16px;
border-radius: 10px;
font-size: 13px;
font-weight: 600;

:hover {
  background: #f8fafc;
  border-color: #94a3b8;
}
```

---

## 12. SHADOWS

### Light Shadows (Cards)
```css
/* KPI Cards */
box-shadow: 0 18px 34px -18px rgba(18, 51, 107, 0.4), 
            inset 0 1px 0 #fff;

/* Flow Steps */
box-shadow: 0 2px 6px rgba(18, 51, 107, 0.06);

/* Tracking Cards */
box-shadow: 0 2px 12px rgba(10, 20, 45, 0.08);

/* Tracking Panel */
box-shadow: 0 2px 8px rgba(14, 34, 71, 0.08);
```

### Navy Shadows (Chart Panels)
```css
box-shadow: 0 18px 34px -18px rgba(0, 0, 0, 0.73), 
            inset 0 1px 0 rgba(255, 255, 255, 0.08);
```

---

## 13. SPACING PATTERNS

### Standard Spacing
- **Small gap:** 12px
- **Medium gap:** 16px
- **Large gap:** 20px
- **XLarge gap:** 24px

### Card Padding
- **KPI cards:** 18px 20px
- **Chart panels:** 20px
- **Analytics section:** 24px
- **Tracking workspace:** 24px

### Margins
- **KPI grid bottom:** 20px
- **Analytics bottom:** 20px
- **Section bottom:** 24px

---

## 14. BORDER RADIUS

### Consistency
- **Large cards (KPI, Analytics):** 18px
- **Chart panels:** 12px
- **Buttons, inputs:** 8-10px
- **Flow steps:** 10px
- **Status badges:** 6px
- **Tracks (bars, progress):** 99px (pill shape)

---

## 15. COLOR PALETTE SUMMARY

### Page & Cards
- **Page BG:** `#c7dcdd` (ice-blue)
- **Card BG:** `#ffffff` (white)
- **Secondary BG:** `#f6f7f9` (very light blue-gray)

### Text
- **Primary:** `#0e2247` (deep navy)
- **Muted:** `#3b5077` (medium slate)
- **Light:** `#64748b` (slate)

### Borders
- **Standard:** `color-mix(in srgb, #5f8cc4 24%, transparent)` (soft blue)
- **Accent:** `color-mix(in srgb, #2b7ff0 24%, transparent)` (blue tint)
- **Tracking:** `rgba(71, 85, 105, 0.4)` (slate gray)

### Accent Colors
- **Primary Blue:** `#2b7ff0`
- **Bright Blue:** `#4c97ff`
- **Deep Blue:** `#1d4ed8`
- **Teal:** `#2ee6c9`
- **Amber:** `#e7a33c` / `#efae48`
- **Danger:** `#b42318`
- **Success:** `#10b981`

### Navy Backgrounds (Chart Panels - Dark in Light Mode)
```css
linear-gradient(150deg, #132c5c, #0a1a3c 60%, #081430)
```

### Gradients
```css
/* KPI Cards */
linear-gradient(155deg, #f6faff, color-mix(in srgb, #2b7ff0 16%, #e6f0fc))

/* Analytics Section */
linear-gradient(180deg, #d3e4f8, #e4effc)

/* Tracking Cards */
radial-gradient(ellipse 60% 80% at 100% 100%, rgba(20, 184, 166, 0.18), transparent),
radial-gradient(ellipse 60% 80% at 0 0, rgba(59, 130, 246, 0.17), transparent),
linear-gradient(150deg, #fff, #e6f1fd)

/* Navy Chart Panels */
radial-gradient(ellipse 80% 60% at 100% 100%, rgba(20, 184, 166, 0.18), transparent),
radial-gradient(ellipse 70% 60% at 0 0, rgba(59, 130, 246, 0.2), transparent),
linear-gradient(150deg, #132c5c, #0a1a3c 60%, #081430)

/* Bar Fill */
linear-gradient(90deg, #3b82f6, #2ee6c9)

/* Line Chart (Navy) */
linear-gradient(0deg, #3b9dff, #2ee6c9)
```

---

## 16. ORGANIZATION OVERVIEW PAGE DESIGN

### Page Structure
- **Header Card:** White with rounded corners, border, shadow
- **KPI Strip:** 4-column grid, white cards with colored accents
- **Management Tools:** Grid of clickable cards

### Header Card
```css
background: white;
border: 1px solid #e2e8f0;
border-radius: 16px;
padding: 24px;
box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
```

### KPI Cards (Organization)
```css
background: white;
border: 1px solid #e2e8f0;
border-radius: 16px;
padding: 20px;
box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);

/* Number */
font-size: 30px;
font-weight: 700;
/* Colored based on status (amber, emerald, blue) */

/* Label */
font-size: 11px;
font-weight: 600;
text-transform: uppercase;
letter-spacing: 0.05em;
color: #64748b;

:hover {
  border-color: /* accent color (amber-300, emerald-300, blue-300) */;
}
```

### Management Tool Cards
```css
background: white;
border: 1px solid #e2e8f0;
border-radius: 12px;
padding: 24px;
box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);

:hover {
  border-color: #93c5fd; /* blue-300 */
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}
```

---

## APPLICATION RULES

### When Redesigning Pages

1. **Page Background:** Use `#c7dcdd` for main page container

2. **KPI Cards:** Use the established gradient + border-top stripe pattern
   - 4-column grid on desktop
   - Rounded corners (18px)
   - Hover lift effect
   - Selected state with navy gradient

3. **Chart Sections:** Use navy gradient backgrounds even in light mode
   - Apply teal + blue radial gradients
   - White/light text
   - Proper contrast for readability

4. **Tables & Lists:** Use white backgrounds with subtle borders
   - Tracking-style borders (2px slate)
   - Hover states
   - Selected row highlighting

5. **Buttons & Inputs:** Match tracking page style
   - Visible blue borders
   - White backgrounds
   - Clear hover states
   - Proper focus rings

6. **Status Badges:** Use bright, saturated colors
   - Green for success/live
   - Amber for warning/stale
   - Red for error/disconnected
   - Gray for inactive/untracked

7. **Typography:** Follow established scale
   - Navy for headings
   - Slate for body text
   - Proper weights

8. **Shadows:** Use established shadow patterns
   - Light for white cards
   - Deep for navy panels
   - Hover shadow enhancements

9. **Spacing:** Maintain consistency
   - 16px-24px gaps
   - 18px-24px padding
   - Consistent margins

10. **Borders:** Use theme-aware borders
    - Soft blue tints for light elements
    - Slate grays for neutral elements
    - Accent colors for active/selected states

---

## CRITICAL REMINDERS

1. **Dark Mode is LOCKED** - Never modify dark mode styling
2. **Navy Stays Navy** - Chart panels remain dark navy even in light mode
3. **Ice-Blue Background** - Main page uses `#c7dcdd`
4. **Visible Borders** - Tracking-style visible borders (not too subtle)
5. **Bright Status Badges** - Use saturated, visible colors
6. **Consistent Gradients** - Apply established gradient patterns
7. **Proper Contrast** - Ensure text readability on all backgrounds
8. **Hover Effects** - Lift cards, brighten borders, enhance shadows
9. **Typography Scale** - Follow established sizes and weights
10. **Preserve Functionality** - UI-only changes, no business logic modifications

---

*End of VI-FLEET Light Mode Design Reference*
