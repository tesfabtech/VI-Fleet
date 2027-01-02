# Driver Detail Page - Master Design Reference

This document serves as the **master design template** for all detail pages in VI-Fleet. Use this as the reference standard when designing vehicle detail, trip detail, request detail, and any other entity detail pages.

## Design System Overview

### Color Palette
- **Body Background**: 
  - Light: `#c7dcdd` (light teal)
  - Dark: `#0b1120` (very dark blue)
- **Primary Actions**: Gradient `from-[#1d4ed8] to-[#0f766e]` (blue to teal)
- **Secondary Actions**: `bg-[#475569]` hover `bg-[#334155]` (slate gray)
- **Destructive Actions**: Red borders with light backgrounds
- **System Amber**: `#E6A23C` (VI-Fleet gold)

---

## Page Structure

### 1. Header Card
```tsx
<div className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-6 shadow-sm dark:shadow-lg dark:shadow-black/30 lg:p-8">
```

**Components:**
- Back navigation button (secondary style)
- Entity icon (20x20, blue in light mode `text-blue-600`, `dark:text-blue-400`)
- Title (3xl, bold)
- Registration date subtitle
- Status badges with dot indicators
- Primary action button (Edit/Manage)

**Back Button:**
```tsx
className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#475569] px-6 py-3 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
```

**Primary Action Button:**
```tsx
className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:brightness-110 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/30"
```

---

## 2. Section Cards

### Section Container
```tsx
<section className="rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 p-8 shadow-sm dark:shadow-lg dark:shadow-black/30">
```

### Section Header
```tsx
<div className="mb-6">
  <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Section Title</h2>
  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Section description</p>
</div>
```

### Status Badges
```tsx
<span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold">
  <span className="h-1.5 w-1.5 rounded-full bg-current" />
  Status Label
</span>
```

---

## 3. Info Cards (Detail Boxes)

### Standard Info Card
**Light mode uses body background color, dark mode uses brighter cards:**
```tsx
<div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-2 py-2 shadow-md dark:shadow-lg dark:shadow-black/20">
  <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
    Label
  </dt>
  <dd className="text-sm font-bold text-slate-900 dark:text-slate-50">
    Value
  </dd>
</div>
```

**Key properties:**
- Spacing: `space-y-4` between cards
- Padding: `px-2 py-2` (compact)
- Labels: `text-[10px]` uppercase, `mb-1`
- Values: `text-sm` or `text-base` bold

### Colored Info Cards (Critical Data)
For license numbers, registration numbers, or other critical identifiers:
```tsx
<div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 px-3 py-2 border border-emerald-500 dark:border-emerald-600">
  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
    License number
  </dt>
  <dd className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
    WE33435
  </dd>
</div>
```

**Color options:**
- Green/Emerald: Licenses, active status, verified
- Blue: Registration numbers, IDs
- Amber: Warnings, pending status

---

## 4. Form Elements

### Dropdown Select (with visible arrow)
```tsx
<div className="relative">
  <select
    className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-3 pr-10 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all cursor-pointer appearance-none"
  >
    <option>Option 1</option>
  </select>
  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
    <svg className="h-5 w-5 text-slate-900 dark:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  </div>
</div>
```

**Key features:**
- Height: `h-[42px]` (all form controls)
- Border: Light blue (`border-blue-400 dark:border-blue-500`)
- Background: `bg-slate-100 dark:bg-slate-800`
- Custom arrow: Black in light mode, white in dark mode
- Padding right: `pr-10` to make room for arrow
- Always add `cursor-pointer`

### Text Input
```tsx
<input
  type="text"
  className="block w-full h-[42px] rounded-lg border border-blue-400 dark:border-blue-500 bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-600 dark:focus:border-blue-400 transition-all"
/>
```

### Labels
```tsx
<label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
  Field Label *
</label>
```

---

## 5. Buttons

### Primary Button (Action/Submit)
```tsx
<button
  type="submit"
  className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-200 cursor-pointer hover:brightness-110 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/30 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:brightness-100"
>
  Button Text
</button>
```

### Secondary Button
```tsx
<button
  className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-[#475569] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-600/30 transition-all duration-200 cursor-pointer hover:bg-[#334155] hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-600/40"
>
  Secondary Action
</button>
```

### Destructive Button
```tsx
<button
  className="inline-flex h-[42px] items-center justify-center rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 px-4 py-2.5 text-sm font-semibold text-red-700 dark:text-red-400 shadow-md transition-all duration-200 cursor-pointer hover:bg-red-100 dark:hover:bg-red-900/30 hover:-translate-y-0.5 hover:shadow-lg"
>
  Delete / Remove
</button>
```

### Button Sizing
- Standard height: `h-[42px]`
- Small buttons: `h-[38px]`
- Full width: Add `w-full`
- Always include `cursor-pointer`
- Always include hover lift: `hover:-translate-y-0.5`

---

## 6. Alert Messages

### Success Message
```tsx
<div className="flex items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-800/40">
    <svg className="h-5 w-5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
    </svg>
  </div>
  <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
    Success message
  </p>
</div>
```

### Error Message
```tsx
<div className="flex items-center gap-3 rounded-xl border border-red-200 dark:border-red-700/60 bg-red-50 dark:bg-red-900/20 p-4 shadow-sm dark:shadow-lg dark:shadow-black/30">
  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800/40">
    <svg className="h-5 w-5 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  </div>
  <p className="text-sm font-semibold text-red-900 dark:text-red-100">
    Error message
  </p>
</div>
```

---

## 7. Tables

### Table Container
```tsx
<section className="overflow-hidden rounded-2xl border border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-br from-slate-50/50 via-white to-blue-50/30 dark:from-slate-900/90 dark:via-slate-800 dark:to-slate-900/60 shadow-sm dark:shadow-lg dark:shadow-black/30">
  <div className="border-b border-slate-200 dark:border-slate-700 px-8 py-6">
    <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
      Table Title (Count)
    </h2>
    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
      Description
    </p>
  </div>
  
  <div className="overflow-x-auto">
    <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700 text-left text-sm">
      <thead className="bg-[#c7dcdd]/50 dark:bg-slate-700/80 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
        <tr>
          <th className="px-8 py-4">Column 1</th>
          <th className="px-8 py-4">Column 2</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
        <tr className="bg-white dark:bg-slate-900/40 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
          <td className="px-8 py-4">Cell content</td>
        </tr>
      </tbody>
    </table>
  </div>
</section>
```

**Key features:**
- Header uses body bg color: `bg-[#c7dcdd]/50 dark:bg-slate-700/80`
- Rows have hover effect
- Consistent padding: `px-8 py-4`

---

## 8. Layout Grids

### Top Detail Cards (2-3 columns)
```tsx
<div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
  {/* Section cards */}
</div>
```

### Two Column Layout
```tsx
<div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
  {/* Section cards */}
</div>
```

### Spacing
- Between sections: `space-y-6`
- Between cards in grid: `gap-6`
- Inside sections: `space-y-4`

---

## 9. Icon Usage

### Entity Icon (Header)
- Size: `h-20 w-20`
- Container: `rounded-2xl bg-slate-100/60 dark:bg-slate-800/60`
- Icon color: `text-blue-600 dark:text-blue-400`
- Style: Outline icons (not filled)

### Button Icons
- Size: `h-4 w-4`
- Stroke width: `strokeWidth={2.5}`
- Always use outline style
- Color inherits from button

---

## 10. Dark Mode Principles

### Background Hierarchy
1. **Page body**: Very dark (`#0b1120`)
2. **Section cards**: Medium dark gradient
3. **Info cards**: Brighter slate (`slate-700/80`) for contrast
4. **Form elements**: Dark gray (`slate-800`)

### Text Contrast
- Primary text: `dark:text-slate-50` or `dark:text-slate-100`
- Secondary text: `dark:text-slate-200` or `dark:text-slate-300`
- Muted text: `dark:text-slate-400`
- Labels: `dark:text-slate-300`

### Shadows
Always add dark shadows: `dark:shadow-lg dark:shadow-black/30` or `dark:shadow-black/20`

---

## 11. Form Container Patterns

### Simple Form Section
```tsx
<form className="space-y-3">
  <div>
    <label>Field Label</label>
    <input />
  </div>
  <button type="submit">Submit</button>
</form>
```

### Form with Background
```tsx
<form className="rounded-lg bg-[#c7dcdd]/30 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-700 p-5 space-y-4 shadow-md dark:shadow-lg dark:shadow-black/20">
  {/* Form fields */}
</form>
```

---

## 12. Special Patterns

### Lifecycle Progress Indicator
```tsx
<div className="rounded-lg bg-[#c7dcdd]/50 dark:bg-slate-700/80 px-4 py-3 shadow-md dark:shadow-lg dark:shadow-black/20">
  <p className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-3">
    Process Lifecycle:
  </p>
  <div className="flex items-center gap-2 flex-wrap">
    <span className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold bg-emerald-600 text-white shadow-sm">
      1
    </span>
    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Step Name</span>
    <span className="text-slate-400 dark:text-slate-500">→</span>
    {/* Repeat for other steps */}
  </div>
</div>
```

### Empty State
```tsx
<div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/50 dark:bg-slate-800/30 p-6 text-center">
  <p className="text-sm text-slate-600 dark:text-slate-400">
    No items found
  </p>
</div>
```

---

## Checklist for New Detail Pages

When creating a new detail page, ensure:

- [ ] Header card with gradient background and proper shadows
- [ ] Back button (secondary style) with icon
- [ ] Entity icon (blue, outline style, 20x20)
- [ ] Status badges with dot indicators
- [ ] Primary action button (gradient)
- [ ] All sections use the standard section container
- [ ] Info cards use body bg in light mode, brighter slate in dark mode
- [ ] Critical data uses colored backgrounds (green/blue/amber)
- [ ] All dropdowns have visible arrows (wrapper pattern)
- [ ] All form inputs are h-[42px] with light blue borders
- [ ] All buttons have cursor-pointer and hover effects
- [ ] Tables use body bg header and hover rows
- [ ] Dark mode shadows on all elevated elements
- [ ] Spacing: space-y-6 between sections, space-y-4 inside
- [ ] Text hierarchy: slate-800/100 (titles), slate-600/400 (descriptions)
- [ ] All interactive elements have transition-all duration-200

---

## Reference File
Source: `app/transport/drivers/[id]/page.tsx`
Component: `components/transport/driver-unavailability-card.tsx`

This is the master design standard for VI-Fleet detail pages. All future detail pages must follow this design system for consistency.
