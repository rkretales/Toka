# Tōka design system

This file is the single source of truth for how Tōka looks. If CSS or components drift from it, this file wins.

## Discovery

- **Artifacts.** Two regions of one app.
  - **Guest site:** a brand and booking site for a high-end kaiseki restaurant, with menus, booking, ordering and catering enquiries. The primary action is booking a table.
  - **Staff app:** a dense operational tool, with the floor plan, Kitchen Screen, menu and costing, and dashboards. The primary goal is speed and accuracy during a service.
- **Positioning.** Luxury that is quiet, not glossy. The restaurant sells seasonality and precision, not spectacle.
- **Adjectives.** Quiet, seasonal, exacting, unhurried, warm.
- **Essence.** Ink on paper.
- **Reference points.** These were transposed, not copied:
  - printed kaiseki menu cards (*oshinagaki*), with vertical headings, generous margins and one red seal;
  - Japanese book typography (*tategaki* labels);
  - airline and rail operations boards, for the Kitchen Screen.

## Aesthetic commitment

**Guest site.**
- **Layout:** an editorial page on unbleached paper, with near-black ink text and a single vermilion (*shu*) accent used the way a hanko seal is used: rarely, and for the thing that matters. Asymmetric layouts sit on a 12-column grid with a wide left margin, which holds vertical Japanese labels.
- **Imagery:** there are no photographs and no illustrations. Type, rules and white space carry the page.

**Staff app.**
- **Language:** English only, as SPEC.md states; only the guest site is bilingual.
- **Base:** the same ink and paper tokens, made cooler and more neutral.
- **Type and density:** a single sans family, tabular numerals and a tight scale. Rows are 36px.
- **Colour:** used only for state, always paired with an icon and a text label.

**Signature move: the Micro-season masthead.** The guest home page opens on the current Micro-season, one of the 72 *kō* of the traditional calendar.
- It is set vertically in Japanese, for example 「楓蔦黄」.
- It sits beside its English reading ("Maple leaves and ivy turn yellow") and the dates it covers.
- The kaiseki menu is introduced beneath it.
- It changes about every five days, so the site is visibly tied to the calendar without any imagery.

## Typography

| Role | Family | Notes |
|---|---|---|
| Guest display and long text (Latin) | Spectral | A screen-first serif with sharp, calm serifs. Weights 300, 400 and 500. |
| Guest display and long text (Japanese) | Shippori Mincho | A Mincho face with a calligraphic stroke. Paired with Spectral by `font-family` fallback order. |
| UI text on both regions (labels, forms, buttons, all staff screens) | IBM Plex Sans and IBM Plex Sans JP | Neutral and technical, with real tabular numerals. Weights 400, 500 and 600. |

- **Self-hosting:** all fonts are self-hosted through Fontsource and split by unicode range. No requests go to Google, which keeps the site GDPR-clean.
- **Guest scale:** base 17px with a ratio of 1.333 (perfect fourth). The six steps are 12.75, 17, 22.7, 30.2, 40.3 and 53.7px.
- **Staff scale:** base 14px with a ratio of 1.2 (minor third), chosen on purpose for density. The six steps are 12, 14, 16.8, 20.2, 24.2 and 29px.
- **Display tracking:** −0.01em, never tighter.
- **Japanese text:** never letter-spaced. Line height is 1.9 for Japanese body text and 1.6 for Latin.
- **Numerals:** always `font-variant-numeric: tabular-nums` for figures, prices in tables, times and covers.

## Colour (OKLCH)

**Guest site** (light is the default; dark is designed separately, not inverted):

| Role | Light | Dark |
|---|---|---|
| `bg` paper | `oklch(0.975 0.004 85)` | `oklch(0.19 0.006 60)` |
| `surface` | `oklch(0.953 0.006 85)` | `oklch(0.23 0.007 60)` |
| `fg` ink | `oklch(0.23 0.008 60)` | `oklch(0.92 0.006 85)` |
| `muted` | `oklch(0.47 0.01 60)` | `oklch(0.72 0.008 70)` |
| `border` | `oklch(0.87 0.008 80)` | `oklch(0.33 0.008 60)` |
| `accent` shu | `oklch(0.53 0.165 38)` | `oklch(0.70 0.13 42)` |
| `accent-fg` | `oklch(0.985 0.004 85)` | `oklch(0.19 0.006 60)` |
| `success` | `oklch(0.50 0.10 155)` | `oklch(0.74 0.10 155)` |
| `warning` | `oklch(0.58 0.12 75)` | `oklch(0.80 0.11 80)` |
| `error` | `oklch(0.50 0.17 22)` | `oklch(0.70 0.15 22)` |

**Staff app:** neutrals shift to hue 250 at chroma 0.004–0.008, which reads as cool grey. The `bg`, `surface` and `border` steps follow the same lightness values as the guest site; the `accent` stays shu.

**Distribution:** about 60% paper, 30% ink and 10% shu. Shu marks only the primary call to action, the current Micro-season and the active navigation item.

**Error and accent:** the two reds sit 16° of hue apart. An error is never shown by colour alone: it always comes with an icon and a message.

**Contrast:** all text pairs meet WCAG AA, checked with the OKLCH lightness gap plus the axe tests:
- `fg` on `bg` is 14:1;
- `muted` on `bg` is 5.9:1;
- `accent` on `bg` is 5.1:1;
- `accent-fg` on `accent` is 5.0:1.

## Tokens

- **Spacing:** 4px base. The guest site uses steps of 4, 8, 12, 16, 24, 32, 48, 64, 96 and 128. The staff app uses 4–32.
- **Radius:** two values only, 2px for inputs, tags and buttons, and 6px for dialogs and popovers. Cards don't exist on the guest site, and on the staff app panels use 2px.
- **Elevation:** a defined edge (1px `border`) everywhere. Only popovers and dialogs get one soft shadow, `0 8px 24px oklch(0.2 0.01 60 / 0.12)`, and they have no border.
- **Motion:** `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`. Durations are 120ms (press), 180ms (popover) and 240ms (page section). Only opacity and transform are animated. `prefers-reduced-motion` replaces movement with a fade.

## Craft decisions

- **Guest layout:**
  - A 12-column grid with a 2-column left margin rail that holds vertical labels (`writing-mode: vertical-rl`).
  - Menus are laid out as menu cards: a course number in Japanese numerals, then the dish, then a quiet description and a right-aligned price.
  - The booking flow is a single column, with no cards: just rules and fields.
- **Staff layout:**
  - A left navigation rail, a top bar showing the date and Service, and content using the full width.
  - Tables:
    - Text is left-aligned and numbers right-aligned, with tabular numerals and separators at border colour.
    - Sticky headers.
  - The floor plan is an SVG of the room with Table shapes.
- **Components:**
  - Buttons are ranked by importance:
    - *primary* is solid ink, and on the guest site the booking call to action is shu;
    - *secondary* is outlined;
    - *quiet* is text only.
  - Every component has default, hover, active, focus-visible, disabled and loading states.
  - Labels always sit above fields, and validation messages appear inline below them.
  - Form controls are drawn in the system's colours but stay native elements: radios and checkboxes in muted ink that fill with shu when checked, and selects with a thin drawn chevron over the browser's own option list.
  - Dates are never the browser's date box, whose format follows the browser rather than the site. The guest booking page shows a month calendar inline; other date fields are a button that opens the same calendar in a popover (the staff app uses its compact size). The calendar follows the WAI-ARIA date picker pattern, starts weeks on Monday, and strikes through closed days, which stay focusable.
- **Icons:** Lucide at 1.5px stroke and 20px size. Use them sparingly on the guest site; on the staff app, use them for state and actions. Icon-only buttons always have an `aria-label`.
- **Imagery:** none. The only graphic device is a hairline rule. A red square stands in for a seal, and is used once per page at most.
- **Dark mode:** follows the system setting, with a manual toggle. Elevation is shown by lightness steps; the accent is lighter and less saturated.
- **Accessibility:**
  - WCAG 2.2 AA.
  - Focus is shown as a 2px shu outline with a 2px offset.
  - Targets are at least 24px, and staff row actions 32px.
  - The page language switches with the EN/JA choice (`<html lang>`).
  - Every chart has a table alternative.
  - Charts are the one place colour carries identity rather than state. Channels take four categorical slots in fixed order (Dine-in, Delivery, Takeaway, Catering) and magnitude takes a one-hue blue ramp, both from the dataviz reference palette and validated for colour-vision deficiency against the light and dark staff surfaces (`--series-*`, `--heat-*` in `index.css`, in hex as validated). Light slots 2–4 fall under 3:1 on paper, so every chart pairs a legend with its table view.
  - axe runs in component tests.

## Slop audit

These were checked against the brief at design time, and are re-checked after each UI slice:
- no indigo;
- no gradients;
- no glass;
- no cards on the guest site;
- no hero with three feature cards;
- no Inter;
- no blob radius;
- no cream applied by reflex: the paper has a 0.004 chroma, which is close to neutral;
- one accent.

## Changelog

- 2026-11-09: own-drawn radios, checkboxes and select chevrons; a shared calendar replaces native date inputs on both regions.
- 2026-11-03: initial system (guest editorial on paper with a shu accent, staff dense neutral; Spectral + Shippori Mincho + IBM Plex Sans/JP; signature Micro-season masthead).
