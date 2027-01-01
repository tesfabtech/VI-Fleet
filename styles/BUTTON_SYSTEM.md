# VI-FLEET Button Design System

## Overview
Consistent button styling across the entire application with theme-aware designs.

## Button Types

### Primary Buttons
**Use for:** Main actions, submit buttons, important CTAs

**Classes:** `.btn-primary` or `.vf-btn-primary`

**Style (Both Themes):**
- Background: Blue gradient `linear-gradient(135deg, #1d4ed8, #0f766e)`
- Text: White `#ffffff`
- Border: None
- Height: 42px
- Shadow: `0 2px 8px rgba(29, 78, 216, 0.25)`

**Small variant:** `.btn-primary-sm` (height: 36px)

### Secondary Buttons
**Use for:** Cancel, secondary actions, less important CTAs

**Classes:** `.btn-secondary` or `.vf-btn-secondary`

**Light Mode:**
- Background: Solid gray `#475569`
- Text: White `#ffffff`
- Border: None
- Shadow: `0 2px 6px rgba(71, 85, 105, 0.3)`

**Dark Mode:**
- Background: Transparent
- Border: 2px solid `#3B82F6` (blue)
- Text: `#3B82F6` (blue)
- Hover: Light blue background + `#60A5FA` border/text

**Small variant:** `.btn-secondary-sm` (height: 36px)

## Usage

### Import the CSS
```tsx
import '@/styles/buttons.css';
```

### Primary Button Examples
```tsx
// Standard primary button
<button className="btn-primary">
  Save Changes
</button>

// Primary button with icon
<button className="btn-primary">
  <svg className="btn-icon">...</svg>
  Add New
</button>

// Small primary button
<button className="btn-primary-sm">
  Edit
</button>

// Link as primary button
<Link href="/path" className="btn-primary">
  Go to Page
</Link>
```

### Secondary Button Examples
```tsx
// Standard secondary button
<button className="btn-secondary">
  Cancel
</button>

// Secondary with icon
<button className="btn-secondary">
  <svg className="btn-icon">...</svg>
  Refresh
</button>

// Small secondary
<button className="btn-secondary-sm">
  Close
</button>
```

### Button Groups
```tsx
<div className="btn-group">
  <button className="btn-secondary">Cancel</button>
  <button className="btn-primary">Save</button>
</div>
```

## Design Rules

1. **If a button is PRIMARY in light mode → PRIMARY in dark mode**
   - Use `.btn-primary` for both themes
   - Blue gradient background always

2. **If a button is SECONDARY in light mode → SECONDARY in dark mode**
   - Use `.btn-secondary` for both themes
   - Gray solid in light, blue outlined in dark

3. **Never mix button types based on theme**
   - Don't make a button primary in light and secondary in dark
   - Keep the button's importance consistent across themes

## Height Guidelines
- **Standard buttons:** 42px (use `.btn-primary` or `.btn-secondary`)
- **Small buttons:** 36px (use `.btn-primary-sm` or `.btn-secondary-sm`)
- **Tables/toolbars:** Use small variants
- **Forms/pages:** Use standard variants

## States

### Hover
- Primary: Brightness +12%, translateY(-2px)
- Secondary Light: Darker gray
- Secondary Dark: Blue background tint + lighter border

### Active (pressed)
- Both: translateY(0) - returns to normal position

### Disabled
- Both: opacity 0.5, cursor not-allowed, no transforms

## Migration Guide

### Old style → New style

```tsx
// OLD (custom inline or class-specific)
<button style={{ background: '#3B82F6', color: 'white' }}>
  
// NEW
<button className="btn-primary">

// OLD (theme-specific classes)
<button className="light-btn dark:dark-btn">
  
// NEW (automatic theme handling)
<button className="btn-secondary">
```

## Where Applied
- ✅ Live Tracking page (all buttons)
- ✅ Device Management panel
- ✅ Approval page
- 🔄 Tables (pending)
- 🔄 Forms (pending)
- 🔄 Other pages (pending)
