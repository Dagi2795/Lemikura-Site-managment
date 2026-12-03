---
name: "EthioSiteTrack Design System"
description: "Clean, high-trust enterprise design system for Ethiopia's Site Visit Tracking & Access Management System across mobile field apps and responsive web administration."
---

## Overview

EthioSiteTrack is an enterprise field-operations and access-governance system built for organizations in Ethiopia. The interface balances authoritative clarity for administrative oversight with speed and zero-ambiguity ergonomics for field employees logging site visits on mobile devices.

The visual language is **Corporate / Modern** with **Minimalist** restraint: crisp white cards resting on a cool very-light-gray canvas, deep navy primary actions, professional blue secondary controls, and teal accents reserved for active field states and key highlights. Every screen avoids decorative clutter, excessive gradients, and ornamental charts in favor of scannable hierarchy, tabular precision, and unmistakable status indicators.

## Colors

The palette is anchored in Deep Navy (`#0F294A`) for institutional trust, Professional Blue (`#1D5B9E`) for secondary navigation and interactive links, and Teal (`#0D7A72`) for active site-visit indicators and focused highlights. Surfaces use cool light-neutral steps so white cards (`#FFFFFF`) stand out cleanly with subtle hairline borders rather than heavy shadows.

Semantic status tokens (`success`, `warning`, `error`) are strictly reserved for operational state—completed visits, pending/caution actions, and errors or cancellations—and are never used decoratively.

```yaml
colors:
  primary: "#0F294A"
  on-primary: "#FFFFFF"
  primary-container: "#EBF1FF"
  on-primary-container: "#0F294A"
  secondary: "#1D5B9E"
  on-secondary: "#FFFFFF"
  secondary-container: "#D4E3FF"
  on-secondary-container: "#00315E"
  accent: "#0D7A72"
  on-accent: "#FFFFFF"
  accent-container: "#D5F5F1"
  on-accent-container: "#003733"
  background: "#F5F7FA"
  on-background: "#181C22"
  surface: "#F5F7FA"
  surface-dim: "#E3E5EA"
  surface-bright: "#FFFFFF"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F8FAFC"
  surface-container: "#F1F4F9"
  surface-container-high: "#E6E9F0"
  surface-container-highest: "#DCE0E8"
  on-surface: "#181C22"
  on-surface-variant: "#44474E"
  outline: "#74777F"
  outline-variant: "#D0D5DD"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FEE2E2"
  on-error-container: "#7F1D1D"
  inverse-surface: "#1B1B1E"
  inverse-on-surface: "#F2F0F3"
```

## Typography

The system pairs **Albert Sans** for geometric, authoritative headings with **Commissioner** for crisp, highly legible body copy and dense table cells, and **Spline Sans Mono** for building permit numbers, woreda/sub-city codes, phone numbers, and `Africa/Addis_Ababa` timestamps.

All numeric metrics, elapsed durations, and timestamps use `tabular-nums` to prevent layout jitter and align columns cleanly. Every level above `32px` defines a `-mobile` counterpart for phone viewports.

```yaml
typography:
  display-lg:
    fontFamily: "Albert Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Albert Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Albert Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Albert Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Albert Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Albert Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The employee mobile application uses a **Fluid Single-Column Grid** (`16px` horizontal page margins, `12px–16px` vertical card gaps) optimized for `390px` viewports with generous `44px+` touch targets. The administration web dashboard uses a **Persistent Sidebar + 12-Column Fluid Grid** (`260px` fixed sidebar on desktop collapsing to a drawer on mobile/tablet, `24px` page padding, `20px` grid gutters).

All spacing adheres to a `4px` / `8px` base unit so form controls, table cells, and card headers align predictably.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface separation** and **crisp 1px hairline borders** (`outline-variant` `#D0D5DD`) rather than heavy drop shadows. White cards (`surface-container-lowest`) sit on the `#F5F7FA` canvas (`background`). Interactive overlays, dropdowns, and confirmation modals use a subtle, diffused ambient shadow (`0 8px 24px -4px rgba(15, 41, 74, 0.12)`) paired with a `1px` border so layers remain distinct without visual heaviness.

## Shapes

Corner radii are restrained and functional: `8px` (`DEFAULT`) for inputs, buttons, and inner containers; `12px` (`md`) for cards, panels, and modal dialogs; `6px` (`sm`) for checkboxes and compact badges; and `9999px` (`full`) for status pills and user avatars.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and immediate, reinforcing system reliability. Button presses, toggle switches, and row hovers respond within `120ms`. Confirmation modals and drawers enter smoothly in `200ms` with an ease-out curve. No decorative loops or idle animations are used—except a subtle, purposeful active-visit indicator on live tracking badges.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Direct, institutional, and reassuring. Say *"Start Site Visit"* rather than *"Let's get started!"* and *"Password resets are handled by your system administrator"* rather than vague errors.
- **Capitalisation:** Sentence case for body copy, form labels, and descriptions; Title Case for page titles, navigation items, and primary action buttons.
- **Terminology:** Consistently use *Site Visit* (not *Check-in*), *Building Permit Number*, *Sub-city*, *Woreda*, *Force-Close*, and *Audit Log*.
- **Button and action labels:** Verb-first phrases naming the exact outcome (*Start Site Visit*, *Confirm Finish*, *Force-Close Visit*, *Export CSV Report*).
- **Numbers, dates, and units:** Use `EAT (UTC+3)` / `Africa/Addis_Ababa` formatting (`Dec 02, 2026 · 09:45 EAT`), Ethiopian phone format (`+251 91 234 5678`), and `HH:MM:SS` or `Xh Ym` for visit durations.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
