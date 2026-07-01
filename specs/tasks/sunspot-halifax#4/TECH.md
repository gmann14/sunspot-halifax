# sunspot-halifax#4 — TECH: Multi-day forecast UI

## Current state (what the code does today)
- `src/app/page.tsx` (server) calls `getVenuesWithForecasts()` which loads **only
  today's** day (`halifaxDayKey(getCurrentSlot())`) via `getForecastsForDay`,
  enriches each venue with `forecasts: VenueSunForecast[]`, and hands the array to
  `HomeClient` as `initialVenues`. Good for SSR/SEO first paint.
- `src/lib/forecast-data.ts` already decodes any requested day
  (`getForecastsForDay(dayKey, confidenceBySlug)`) from the monthly JSON chunks;
  it is **server-only** (reads `process.cwd()/src/data/forecasts/*.json`) and
  returns an empty map for out-of-window days. This is the key reuse point.
- `HomeClient.tsx` holds `selectedTime` and recomputes per-venue status against
  `venue.forecasts`. `useVenuesWithCloudCover` overlays live cloud cover.
- `TimeSlider.tsx` and `ForecastBar.tsx` hardcode `new Date()` /
  `getSunTimes()` (today) for their sunrise→sunset axis.
- `cloud-cover.ts#fetchHourlyCloudCover` fetches **today only**
  (`start_date=end_date=today`).
- Precomputed window: `2026-06-01 … 2027-06-30` (13 monthly files present).
- Route handlers already exist (`src/app/api/og/route.tsx`), so a read-only
  forecast route is consistent with the "no backend / no DB" constraint.

## Chosen design

### 1. Data delivery — a read-only forecast route handler
Add `GET src/app/api/forecasts/route.ts` accepting `?day=YYYY-MM-DD`:
- Validates the `day` param (`/^\d{4}-\d{2}-\d{2}$/`; forecast-data already guards
  month traversal).
- Calls the existing `getForecastsForDay(day, CONFIDENCE_BY_SLUG)` and returns
  `{ day, venues: Record<slug, VenueSunForecast[]> }` as JSON.
- Sets a long `Cache-Control` (forecasts are immutable per generation, e.g.
  `public, max-age=3600, s-maxage=86400`).
- Returns `{ day, venues: {} }` (200) for an in-format but out-of-window day so
  the client's "unknown" fallback engages cleanly.

**Why a route handler (not a Server Action, not preloading all days):**
- Preloading 7 days × 49 venues × ~60 slots into the initial HTML is a large,
  mostly-unused payload on every first paint — rejected.
- A Server Action would work but is less cacheable and conflates a data read with
  a mutation-style RPC; a cacheable GET matches "days are immutable static data".
- Route handler reuses the existing server-only decode path unchanged and keeps
  today's SSR path (`initialVenues`) exactly as-is (SEO unaffected).

### 2. Day-list construction (new pure helper)
Add to `src/lib/forecast-data.ts` (or a small `src/lib/forecast-days.ts`):
- `WINDOW_START` / `WINDOW_END` — derive the available window. Prefer deriving it
  at runtime from the sorted forecast month keys rather than hardcoding, so it
  stays correct after regeneration (item #9). At minimum expose the bounds as
  constants sourced from the committed files.
- `buildDayOptions(today: Date, horizon = 7): { key: string; label: string;
  isToday: boolean }[]` — returns Today + next N-1 days **clamped to the window
  end**. Pure and unit-tested (window-edge clamping is the main risk).
- Labels: index 0 → "Today", index 1 → "Tomorrow", else weekday + day-of-month
  in Halifax time (`toLocaleDateString('en-CA', { timeZone: HALIFAX_TIMEZONE,
  weekday: 'short', day: 'numeric' })`).

### 3. Client wiring (`HomeClient.tsx`)
- New state `selectedDay: string` (Halifax `YYYY-MM-DD`), default = today's key.
- New state `dayForecasts: Record<slug, VenueSunForecast[]> | null` and a loading
  flag. On `selectedDay` change to a non-today day, `fetch('/api/forecasts?day=…')`,
  cache results in a `Map<dayKey, …>` to avoid refetching, and merge the rows into
  the venue objects (replace `initialVenues`' `forecasts` for that day).
- **Weather override gating:** apply `useVenuesWithCloudCover` **only when
  `selectedDay === todayKey`**. For future days use the raw clear-sky rows.
- When switching to a future day, set `isNow=false`, hide the "Now" affordance,
  and set `selectedTime` to that day's best-sun-window start (reuse
  `bestSunWindow`) or local noon fallback. Switching back to Today restores
  `getCurrentSlot()` and `isNow=true`.
- Off-season/sun-down banners already derive from `selectedTime`; once
  `selectedTime` moves to the chosen day they recompute correctly.

### 4. New component `DaySelector.tsx`
- Renders the chips from `buildDayOptions`, controlled via `selectedDay` /
  `onSelectDay`. ARIA: `role="tablist"` with `role="tab"` + `aria-selected`
  chips (or a radiogroup); left/right arrow-key navigation; visible focus ring.
- Placed in the header block above `<TimeSlider>` in `HomeClient`.
- Renders the clear-sky caveat line when a future day is selected.

### 5. TimeSlider & ForecastBar — parameterise the day
- `TimeSlider`: accept an optional `day?: Date` (default today) and compute
  `getSunTimes(day)` instead of `new Date()`; hide "Right now"/"Now" when the day
  is not today (drive via existing `isNow`/a new `showNow` prop).
- `ForecastBar`: accept an optional `day?: Date` and base its axis on
  `getSunTimes(day)` rather than the argument-less `getSunTimes()`. Detail sheet
  passes the selected day through.

## Affected files
- **New:** `src/app/api/forecasts/route.ts`, `src/components/DaySelector.tsx`,
  `src/lib/forecast-days.ts` (or additions to `forecast-data.ts`), plus tests
  (`forecast-days.test.ts`).
- **Edit:** `src/app/HomeClient.tsx` (day state, fetch/cache, weather gating,
  slider defaults), `src/components/TimeSlider.tsx` (day-aware axis),
  `src/components/ForecastBar.tsx` (day-aware axis), `src/components/
  VenueDetailSheet.tsx` (thread selected day into ForecastBar).
- **Unchanged:** forecast file format, `scripts/precompute-forecasts.ts`,
  `src/data/**`, `src/lib/data.ts` server SSR path, `page.tsx` SSR contract.

## Risks & mitigations
- **Trust regression (highest):** a future day looking weather-adjusted. Mitigate
  by hard-gating the cloud-cover override to `selectedDay === todayKey` and always
  rendering the clear-sky caveat on future days. Cover the gating with a test.
- **Window-edge off-by-one / stale window after regeneration:** derive bounds from
  the actual committed month files (not a hardcoded date) and unit-test
  `buildDayOptions` clamping at the last available day.
- **Timezone / DST correctness:** all day keys and sunrise/sunset must be computed
  in `America/Halifax`; reuse `halifaxDayKey` and `HALIFAX_TIMEZONE` everywhere —
  never `new Date()`-local math for day boundaries.
- **Client bundle / payload:** on-demand fetch + per-day cache keeps first paint
  and memory bounded; no preloading of all days.
- **Null-safety:** empty `venues` map for an out-of-window day must flow through
  the existing `?? []` / "unknown" paths without throwing.

## Possible later enhancement (explicitly not in this task)
Extend `fetchHourlyCloudCover` to Open-Meteo's multi-day hourly range and apply
the overcast override to near-term future days (with a reliability caveat).
Deferred because cloud forecasts degrade quickly beyond ~3 days and the weather
banner is a trust-critical surface; shipping clear-sky-only-for-future-days is the
honest, lower-risk first step.
