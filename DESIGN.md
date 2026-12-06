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
- **Guest scale:** base 17px with a ratio of 1.333 (perfect fourth). The six steps are 14, 17, 22.7, 30.2, 40.3 and 53.7px. The small step is held at 14px, above the scale's 12.75px, because it carries the facts that decide a booking: deposits, minimum spends and allergens.
- **Staff scale:** base 14px with a ratio of 1.2 (minor third), chosen on purpose for density. The six steps are 13, 14, 16.8, 20.2, 24.2 and 29px; the small step is 13px for meta lines read at arm's length on a pass.
- **Small labels:** one style on the staff app, sentence case at the small step in medium weight (`muted` for column headers and figure labels, `ink` for kitchen columns). No uppercase tracking.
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
- **Scrim:** a modal sheet dims the page behind it with `scrim`, `oklch(0.2 0.01 250 / 0.35)` in light and `oklch(0 0 0 / 0.5)` in dark. Side panels are not modal and have none.
- **Focus:** a 2px shu outline, offset 2px, on `:focus-visible`. Text that focus is moved to (a page heading, a sheet's heading, a message or question after an action) is a place to read from, not a control, so it shows no ring; its outline is hidden, never removed, so Windows High Contrast still draws it.
- **Browser bar:** `theme-color` is the paper colour, `#f8f7f4` light and `#161311` dark, following a theme chosen on the page as well as the system's.
- **Motion:** `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`. Durations are 120ms (press), 180ms (popover) and 240ms (page section). Only opacity and transform are animated. `prefers-reduced-motion` replaces movement with a fade.

## Craft decisions

- **Guest layout:**
  - A 12-column grid with a 2-column left margin rail that holds vertical labels (`writing-mode: vertical-rl`).
  - Menus are laid out as menu cards: a course number in Japanese numerals, then the dish, then a quiet description and a right-aligned price.
  - The booking flow is a single column, with no cards: just rules and fields.
- **Staff layout:**
  - A left navigation rail from `lg` up; below that the rail folds into a bar whose button unfolds the screens. A top bar shows the restaurant's date (its time zone, not the browser's), and content uses the full width.
  - Today is the landing screen: the day in figures (covers by service, the waitlist, orders by stage, catering to quote or overdue) and the few lists that need someone (who is coming next, allergies, events in the next seven days), each panel with a link to the screen that deals with it. A Role sees only the panels it may open.
  - Tables:
    - Text is left-aligned and numbers right-aligned, with tabular numerals and separators at border colour.
    - Sticky headers.
  - The floor plan is an SVG of the room with Table shapes and a key beneath. Each state has its own shape, never colour alone: seated is solid ink, arrived a heavy outline with the word inside, booked next a dashed outline with the time inside, free a light outline. Tables sort dining room first in number order (T2 before T10), then the tatami rooms. A screen-reader list says the same as the drawing.
  - The Kitchen Screen is one row of stage columns in the order a ticket moves; it scrolls sideways rather than wrap.
- **Components:**
  - Buttons are ranked by importance:
    - *primary* is solid ink on the staff app and shu on the guest site, where it is kept for the call to action (Book a table, Place order). The split is deliberate: shu is the brand's voice to guests, while a tool's primary is neutral so it never competes with state colours;
    - *secondary* is outlined;
    - *quiet* is text only, underlined.
  - What a staff action did is said where the user is: a failed one-tap row action (Arrived, Sold out, a change of role) in a note pinned to the foot of the screen that names the row and stays until dismissed; a side panel's save, once the panel closes, in the same pinned place, announced politely and gone after a few seconds. Disabling a staff account, merging two guest profiles and anonymising a guest each ask first, in place and with focus on the question, because none can be undone lightly; a role is chosen, then saved. Every side-panel form keeps its buttons in a bar stuck to the panel's foot.
  - Two overlays on the staff app, kept apart on purpose: a *side panel* edits one row of a long table and is not modal, so the table stays usable beside it (Menu, Costing), as a column of its own from a tablet up; on a phone it covers the page, so it becomes a modal dialog and the page behind is inert until it closes; a *sheet* is a modal task that interrupts the list (the floor's phone booking, walk-in, waitlist and bill). Both slide in at the right edge, full width on a phone, close on Escape and give focus back to the button that opened them. A sheet opens with focus on its heading, so it is announced by name and the next Tab is its first field.
  - Long staff tables keep their header in view (sticky `thead`), right-align numbers that never wrap, and scroll sideways inside their frame when the screen is narrower than the table. The name column stays pinned at the left and, where rows have actions, the actions column at the right, so a row's action never needs a sideways scroll; on a phone those actions shrink to their icons (the label still names the row) and long names wrap, leaving room for the figures between. Figures passing under the held actions fade into the row's own background, and a line beneath the table says it scrolls sideways.
  - The Kitchen Screen is the exception: each ticket's next step is a filled button, because the pass is read and tapped at arm's length mid-service and every ticket has exactly one next step; Reject stays quiet text.
  - Row actions in a staff table rank the same way: the likely next step is the one outlined button, the alternatives are quiet text (Arrived, then Seated and No-show). A screen never stacks a filled button on every row.
  - Every component has default, hover, active, focus-visible, disabled and loading states.
  - Labels always sit above fields, and validation messages appear inline below them.
  - Form controls are drawn in the system's colours but stay native elements: radios and checkboxes in muted ink that fill with shu when checked, and selects with a thin drawn chevron over the browser's own option list.
  - Loading content keeps its shape: the calendar and time slots show a skeleton, not an ellipsis.
  - On a phone the guest header is one row: the wordmark, Book a table and a button that unfolds the other pages (Escape folds them away). The menu's allergen filter folds behind a button that counts what is left out. The order page keeps a bar at the bottom with the item count, the total and a link to the basket while the basket is off screen.
  - Dates are never the browser's date box, whose format follows the browser rather than the site. The guest booking page shows a month calendar inline; other date fields are a button that opens the same calendar in a popover (the staff app uses its compact size). The calendar follows the WAI-ARIA date picker pattern, starts weeks on Monday, and strikes through closed days, which stay focusable. Today carries a small shu dot and `aria-current="date"`.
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
  - Japanese display headings are set smaller than Latin ones and scale with the column, so a single-word heading (お品書き, ケータリング) never breaks inside the word.
  - A staff screen a role may not open, reached by its address, says so and leads back to Today, rather than failing to load.
  - Every page names its browser tab ("Book a table · Tōka 灯花", "Floor · Tōka staff"), in the guest's language on the guest site.
  - When something on the page replaces what the user acted on (a form opens, a question appears, a form is sent), focus moves to its heading, so nobody is left on a control that no longer exists. After a move to another page, focus goes to the new page's heading once it has loaded (not the old page's, which the router keeps on screen meanwhile). A button disabled while it sends hands focus to what happened when it is done.
  - Forms check what is missing before they send: each field says what to enter beneath it, with an icon and `aria-invalid`, a line above the button sums up, and focus moves to the first problem. Server problems are shown in the guest's language by their code; a server fault never shows its English title.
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

- 2026-12-06: review polish: a `scrim` token for the sheet backdrop; chart swatches and heatmap cells on the 2px radius and spacing tokens; focus moved to text hides its outline rather than removing it (High Contrast keeps a ring); panels and sheets contain their scroll; `theme-color` follows the paper, and a chosen theme applies before the first paint.
- 2026-11-10: critique round 15: a control tabbed to in a staff table scrolls clear of its stuck header; from lg the stuck checkout on /order keeps tabbed-to fields clear; Try again stays (busy) while it works and hands focus to the total or back to itself; the order button says "Ordering…" while sending and a refusal's focus waits for the message; the kitchen board brings a tabbed-to button wholly into view; the small staff step has a whole-pixel line, so table rows round alike; Today says when the next order is late.
- 2026-11-10: critique round 14: /order says when the total could not be worked out (with Try again) and offers no price until it has one; a refused order puts focus on the time that filled or on the message; the order bar keeps tabbed-to dishes clear of it; side panels and sheets keep anything tabbed to clear of their stuck bars; staff table cells draw their own row rules, so a held cell keeps its rule, and figures fade beside a held name as they do beside held actions; the bill's total rides on Close bill; lateness reads "Late 2 h 10" everywhere; a hold ending at midnight reads as the end of the day before; a demo order is never held past its slot; ordering says it opens tomorrow for that evening; Japanese labels are never letter-spaced.
- 2026-11-10: critique round 13: the foot bar of sheets and side panels sits on the screen's edge (Book and Close bill wholly on screen on a phone); the order basket shows its lines at once and says the total is being worked out; a refund deadline reads as the hold does (18:00 on Tue 7 Sep); Today says how late, as the floor does; an expired quote says so at the top with its way on; Back focuses what is in view; staff fields scroll into view with their labels; a failed merge names the profile's email; held table cells share the row's single rule; a phone side panel is announced as a dialog.
- 2026-11-10: critique round 12: Settings checks VAT rates and the restaurant's details before sending, names a failed save or closure removal, says what was saved and keeps focus; guest notes say they are saved; a cancelled catering event is said where focus lands, and starting another change closes the cancel question; a status move focuses the new status; role saves, resent invitations and a failed sign-out are said; a phone side panel makes the page behind inert; on a narrow phone an order line gives the dish name its own row; Japanese words that split (お一人様, もう一度) are joined; every date goes through the shared formatters (Sep); lateness past 90 minutes reads in hours (3 h 08).
- 2026-11-10: critique round 11: on a phone a floor row's several actions take their own line; a pinned note keeps tabbed-to controls clear (scroll padding); focus after a role save, a checked impact, an expired payment and a refused count; a time taken during a phone booking is said at Time; sheets keep their heading and Book in view; guest visits in a framed table; Japanese section names fit their column; tables fade under held actions only while they scroll.
- 2026-11-10: critique round 10: every staff form checks before sending (ingredient, new price); merge asks first; role changes are saved explicitly; screens closed to a role say so; panel Save bars stay in view; the kitchen's lateness has its own line and the floor plan shows late tables; focus after sign-in and after a quote change.
- 2026-11-10: critique round 9: pinned notes lift the focused control clear (their page padding now applies); focus reaches the new page's heading after navigation and the sent note after a send; anonymising asks beside its button and names a failure; the quote builder previews its total and VAT; side panels sit beside the table from a tablet; Japanese headings fit whole; a late booking says so on the floor; the header's Book a table steps back on pages with their own action.
- 2026-11-10: critique round 8: pinned actions columns on staff tables (icons on a phone), costing fits a tablet; saved notes for side panels; disabling a user asks first and failures name the person; quote lines stack on a phone; the pay page says how long a table or order is held; the waitlist button checks the name and email; calendars mark the restaurant's today; sheets open on their heading; the phone staff menu reads down its columns.
- 2026-11-09: critique rounds 2–4: translated, checked forms; closed-ordering state with a kept basket; pay pages that work from an email (paid, expired); page titles; focus after in-page changes; Japanese masthead in kana and phrase-aware headings; floor tasks in sheets; side panels beside tables; set menus editable; a 404 inside each region.
- 2026-11-09: design critique fixes: a Today landing page; floor plan key and per-state shapes; ranked row actions; one-row kitchen; collapsible staff rail below lg; one-row phone header; sticky order bar; folded allergen filter; today in the calendar and loading skeletons; small text raised to 14px (guest) and 13px (staff).
- 2026-11-09: own-drawn radios, checkboxes and select chevrons; a shared calendar replaces native date inputs on both regions.
- 2026-11-03: initial system (guest editorial on paper with a shu accent, staff dense neutral; Spectral + Shippori Mincho + IBM Plex Sans/JP; signature Micro-season masthead).
