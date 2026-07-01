# sunspot-halifax#4 — Multi-day forecast UI (tomorrow / weekend)

## Problem / why
Today the app only ever shows **today's** sun forecast. Yet we already precompute
~13 months of per-venue, clear-sky forecasts. Users planning ahead ("Is the
Antojo patio sunny Saturday at 3pm?") have no way to see any day but today. This
item surfaces the future days we already have — nothing new is computed.

## What we're building
A **day selector** that lets the user look at a future day's sun forecast for
every venue, reusing the existing map, venue list, time slider, and detail sheet.

### The day selector (chosen UX: day chips)
- A compact horizontal row of tappable **day chips** sits directly above the
  existing time slider.
- Chips cover a short, human planning horizon: **Today + the next 6 days** (7
  chips total), clamped to the precomputed forecast window (see "Window edge").
- Chip labels:
  - First chip: **"Today"**
  - Second chip: **"Tomorrow"**
  - Remaining chips: weekday abbreviation + date, e.g. **"Sat 5"**, **"Sun 6"**.
- Exactly one chip is selected at a time; "Today" is selected on load.
- Selecting a chip re-loads every venue's forecast for that day and updates the
  map pins, venue list, "Sunny Now"/best-match sorting, the time slider, and the
  detail sheet forecast bar — all for the chosen day.

### Time slider behaviour per day
- The time slider spans **that day's** sunrise → sunset (not always today's), in
  the existing 15-minute increments.
- **Today:** unchanged. Defaults to the current slot; the "Right now" button and
  "Now" label behave exactly as today.
- **A future day:** the "Right now" button/"Now" label is **hidden** (there is no
  "now" on another day). The slider defaults to **that day's best predicted sun
  window start**, falling back to local noon if the day has no sun window.
- Returning to the "Today" chip restores the current slot and the "Now"
  affordance.

### Weather / trust (critical)
The weather override that turns overcast hours to shade is fetched live for
**today only**. We must never imply we've weather-adjusted a future day.

- **Today:** live cloud-cover override applies, exactly as now. Weather banner
  unchanged.
- **Any future day:** show the **clear-sky** forecast with an explicit, always
  visible caveat near the day selector / slider:
  > "Clear-sky forecast — weather not included for future days."
  The live weather banner is suppressed or clearly scoped to today so it is never
  read as applying to the selected future day.

### Window edge (graceful degradation)
- Only offer chips for days that actually exist in the precomputed window
  (currently up to 2027-06-30). If fewer than 6 future days remain, show fewer
  chips — never a chip for a day we can't fill.
- If a day somehow yields no forecast data, venues fall back to the existing
  **"unknown"** status rendering (no crash, no blank screen) and the list still
  shows venues with their static info.
- Off-season and after-sunset messaging recompute for the **selected** day (e.g.
  picking a November day shows the patio-season notice for that day).

## Out of scope (non-goals)
- Extending the live weather override to future days (documented as a possible
  later enhancement in TECH.md; not required here).
- Deep-linking / sharing a specific day via URL (no day/time URL param exists
  today; keep sharing behaviour unchanged).
- A full calendar / arbitrary-date picker (the horizon is deliberately short).
- Any change to how forecasts are generated or to the forecast file format.

## Acceptance criteria
1. **Pick a future day:** From the home screen the user can select any day within
   the precomputed window via the day chips and immediately sees per-venue sun
   forecasts for that day on the map, in the list, and in a venue's detail sheet.
2. **Today unchanged:** With "Today" selected, behaviour is identical to current
   production — current slot, "Right now" button, live weather override, weather
   banner.
3. **Time slider tracks the day:** The slider's sunrise/sunset range and the
   forecast bar axis match the **selected** day; on a future day there is no
   "Now" affordance and the slider opens on that day's best-sun start (or noon).
4. **Honest weather:** On a future day the UI clearly states the forecast is
   clear-sky and weather is not included; the live overcast override is applied
   only to today. A non-engineer reviewing a future day cannot mistake it for
   weather-adjusted.
5. **Window edge:** Chips never offer a day outside the precomputed window; if a
   selected day has no data, venues render as "unknown" without errors.
6. **Filters & sorting follow the day:** "Sunny Now", hide-closed, and best-match
   sorting all reflect the selected day + slider time.
7. **Accessibility:** Day chips are keyboard-operable and screen-reader labelled
   (selected day announced); respects existing reduced-motion conventions.
8. **Quality gates:** `pnpm test` and `npx tsc --noEmit` pass; new logic
   (day-list construction incl. window clamping, and future-day forecast load)
   has unit coverage; venues without forecast data still render (null-safe).
