# VI-FLEET VEHICLE DETAIL PAGE - DESIGN REFERENCE

**Last Updated:** January 2025  
**Status:** ✅ APPROVED - Use as reference for all other pages

This document defines the approved design system based on the vehicle detail page. Use this as the template when redesigning or creating new pages.

---

## 📋 SECTION DESIGN PATTERN

### Light Mode Sections
```tsx
<section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
```

**Breakdown:**
- **Border:** `border-slate-200/60` (60% opacity, subtle)
- **Background:** Gradient from `slate-50/50` → `white` → `blue-50/30`
- **Padding:** `p-8` (generous spacing)
- **Border radius:** `rounded-2xl`
- **Shadow:** `shadow-sm` (subtle)

### Dark Mode Sections
- **Border:** `dark:border-slate-700/60` (60% opacity)
- **Background:** Gradient from `slate-900/90` → `slate-800` → `slate-900/60`
- **Shadow:** `dark:shadow-lg dark:shadow-black/30` (deeper, more dramatic)

### Section Header Pattern
```tsx
<div className="mb-6">
  <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Section Title</h2>
  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Descriptive subtitle explaining the section content</p>
</div>
```

**No icon badges** - Clean title + subtitle only

---

## 🎨 COLOR PALETTE

### Light Mode
| Element | Color | Usage |
|---------|-------|-------|
| Section Border | `border-slate-200/60` | Subtle separation |
| Section Background | Gradient: `from-slate-50/50 via-white to-blue-50/30` | Soft, clean |
| Title Text | `text-slate-800` | Strong, readable |
| Subtitle Text | `text-slate-600` | Muted, secondary |
| Label Text (dt) | `text-slate-500` | Data labels |
| Value Text (dd) | `text-slate-900` | Data values |
| Icon Background | `bg-blue-100/40` | Very subtle |
| Icon Color | `text-blue-600` | Brand blue |

### Dark Mode
| Element | Color | Usage |
|---------|-------|-------|
| Section Border | `border-slate-700/60` | Visible but subtle |
| Section Background | Gradient: `from-slate-900/90 via-slate-800 to-slate-900/60` | Rich depth |
| Title Text | `text-slate-100` | High contrast |
| Subtitle Text | `text-slate-400` | Muted but visible |
| Label Text (dt) | `text-slate-400` | Data labels |
| Value Text (dd) | `text-slate-100` | High contrast values |
| Icon Background | `bg-blue-900/20` | Very subtle |
| Icon Color | `text-blue-400` | Lighter blue |

---

## 🔘 BUTTON DESIGN SYSTEM

### Primary Button (e.g., Edit Vehicle)
```tsx
className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 hover:brightness-110 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/30"
```

**Key Properties:**
- **Gradient:** `from-[#1d4ed8]` (blue) → `to-[#0f766e]` (teal)
- **Works in BOTH light and dark modes** (no dark: variants needed)
- **Padding:** `px-6 py-3` (42px height)
- **Font:** `font-bold`
- **Border radius:** `rounded-lg` (9px)
- **Shadow:** `shadow-lg shadow-blue-600/25`
- **Hover:** Lift animation `hover:-translate-y-0.5` + brightness increase
- **Icon:** `h-4 w-4`, `stroke-width={2.5}`

### Secondary Button (e.g., Back to Vehicles, Open Live Tracking)
```tsx
className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
```

**Key Properties:**
- **Background:** Solid `#475569` (blue-gray)
- **Hover:** Darker `#334155`
- **Text:** White (always)
- **Works in BOTH light and dark modes** (no dark: variants needed)
- **Padding:** `px-6 py-3` (42px height)
- **Font:** `font-semibold`
- **Border radius:** `rounded-lg`
- **Shadow:** `shadow-md shadow-slate-600/30`
- **Hover:** Lift animation `hover:-translate-y-0.5`
- **Icon:** `h-4 w-4`, `stroke-width={2.5}`

---

## 📐 SPACING & LAYOUT

### Page Container
```tsx
<main className="min-h-screen p-4 pb-12 sm:p-6 lg:p-8">
  <div className="mx-auto max-w-6xl space-y-6">
```

- **No background on main element** - Let it inherit from layout
- **Max width:** `max-w-6xl`
- **Spacing between sections:** `space-y-6`
- **Padding:** Responsive `p-4` → `sm:p-6` → `lg:p-8`

### Section Spacing
- **Outer padding:** `p-8`
- **Title margin bottom:** `mb-6`
- **Subtitle margin top:** `mt-1`
- **Content grid gap:** `gap-5`
- **Grid columns:** `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`

---

## 📊 DATA DISPLAY PATTERN

### Info Item (Label + Value)
```tsx
<div>
  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
    LABEL
  </dt>
  <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
    Value
  </dd>
</div>
```

**Layout:**
```tsx
<dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
  {/* InfoItem components */}
</dl>
```

---

## 🏷️ BADGE DESIGN

### Status Badges (Light Mode)
- **Success/Active:** `bg-emerald-50`, `text-emerald-700`, `border-current/20`
- **Warning/Pending:** `bg-amber-50`, `text-amber-700`, `border-current/20`
- **Error/Danger:** `bg-red-50`, `text-red-700`, `border-current/20`
- **Info/Available:** `bg-blue-50`, `text-blue-700`, `border-current/20`
- **Neutral:** `bg-slate-50`, `text-slate-600`, `border-current/20`

### Status Badges (Dark Mode)
- **Success/Active:** `rgba(16, 185, 129, 0.15)`, text: `#34D399`
- **Warning/Pending:** `rgba(251, 191, 36, 0.15)`, text: `#FBBF24`
- **Error/Danger:** `rgba(239, 68, 68, 0.15)`, text: `#F87171`
- **Info/Available:** `rgba(59, 130, 246, 0.15)`, text: `#60A5FA`
- **Neutral:** `rgba(148, 163, 184, 0.15)`, text: `#94A3B8`

**All badges include:**
- Rounded full: `rounded-full`
- Dot indicator: `h-1.5 w-1.5 rounded-full`
- Border: `border border-current/20` (light mode) or 40% opacity (dark mode)
- Padding: `px-3 py-1`

---

## 🎯 ICON DESIGN

### Icon Container (e.g., Vehicle Icon)
**Light Mode:**
```tsx
<div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-blue-100/40">
  <svg className="h-8 w-8 text-blue-600" ...>
```

**Dark Mode:**
```tsx
<div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-blue-900/20">
  <svg className="h-8 w-8 text-blue-400" ...>
```

**Key Points:**
- **Very subtle background** - 40% opacity (light), 20% opacity (dark)
- **Rounded:** `rounded-xl`
- **Icon size:** `h-8 w-8` for display, `h-4 w-4` for buttons
- **Stroke width:** `strokeWidth={2}` for display, `{2.5}` for buttons

---

## 📱 RESPONSIVE DESIGN

### Breakpoints
- **Mobile:** Default (single column)
- **Tablet:** `sm:` (640px) - 2 columns
- **Desktop:** `lg:` (1024px) - 3 columns

### Button Responsive Text
```tsx
<span className="hidden sm:inline">Full Text</span>
<span className="sm:hidden">Short</span>
```

---

## ✅ IMPLEMENTATION CHECKLIST

When creating or updating a page, ensure:

- [ ] Sections use the exact gradient background pattern
- [ ] Border opacity is 60% (`/60`)
- [ ] Padding is `p-8` for sections
- [ ] Section titles are `text-xl font-bold`
- [ ] Subtitles are `text-sm` and muted color
- [ ] No icon badges in section headers
- [ ] Primary buttons use blue-teal gradient
- [ ] Secondary buttons use solid `#475569`
- [ ] All buttons have lift animation on hover
- [ ] Icon backgrounds are very subtle (40% or 20%)
- [ ] Dark mode variants are included for all elements
- [ ] Badges use semi-transparent backgrounds in dark mode
- [ ] Text has proper contrast in both themes
- [ ] Spacing follows `space-y-6` pattern
- [ ] Max width is `max-w-6xl`
- [ ] No background on `<main>` element

---

## 📂 REFERENCE FILES

**Components:**
- `components/vehicles/modern-vehicle-detail-header.tsx`
- `components/vehicles/vehicle-information-cards.tsx`

**Pages:**
- `app/transport/vehicles/[id]/page.tsx`

**Styles:**
- `app/transport/transport-detail-pages.css`
- `styles/buttons.css`

---

## 🚫 WHAT NOT TO DO

❌ **DO NOT:**
- Use hardcoded white backgrounds (`bg-white`)
- Add icon badges to section headers
- Use bordered/transparent secondary buttons
- Apply page-level background colors in `<main>`
- Use full opacity icon backgrounds
- Mix different button styles
- Skip dark mode variants
- Use different gradient patterns

✅ **DO:**
- Always include both light and dark mode styles
- Use the exact gradient patterns documented here
- Keep icon backgrounds very subtle
- Use consistent button styles across all pages
- Test in both themes before committing
- Follow the spacing and layout patterns exactly

---

**END OF REFERENCE DOCUMENT**

When designing or updating any page in VI-Fleet, refer back to this document and match these exact patterns.
