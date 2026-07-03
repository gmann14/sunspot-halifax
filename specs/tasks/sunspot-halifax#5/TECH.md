# sunspot-halifax#5 — TECH: Verified patio polygons + multi-point sampling

## Current state (what the code does today)
- **Engine** (`src/lib/shadow-engine.ts`): `prepareVenueContext(lat, lng,
  buildings)` builds a slot-independent obstruction context for **one point**;
  `classifySlot(lat, lng, slot, ctx)` returns `'sun' | 'shade' | 'unknown'` for
  that one point. All geometry helpers (`pointInRing`, `distanceToFootprintM`,
  `bearingDeg`, `segmentIntersectsFootprint`) are already exported and reusable.
- **Precompute** (`scripts/precompute-forecasts.ts`): for each venue builds one
  context from `sun_query_point` (fallback `lat/lng`), then per day emits a
  status string, one char per 15-min slot, via
  `STATUS_CHAR = { sun:'s', shade:'h', unknown:'u' }`. Warns on `lowCoverage`.
- **Forecast format**: `src/data/forecasts/YYYY-MM.json` →
  `days[dayKey].venues[slug] = "sshh…"`. Decoded by
  `src/lib/forecast-data.ts` with `STATUS_BY_CHAR = { s:'sun', h:'shade',
  u:'unknown' }` and `STATUS_BY_CHAR[c] ?? 'unknown'` (so **unknown chars decode
  to `'unknown'` safely** — the format is forward-compatible).
- **Validation** (`scripts/validate-forecasts.ts`): re-runs the engine and an
  independent ray-sampling cross-check; has its own
  `STATUS_CHAR = { sun:'s', shade:'h', unknown:'u' }`.
- **Types** (`src/types/index.ts`): `SunStatus = 'sun' | 'shade' | 'unknown'`;
  `Venue` has no polygon field; `VenueSunForecast.status: SunStatus`.
- **Consumers of `status === 'sun'`**: `src/lib/venues.ts`
  (`continuousSunMinutes`, `nextSunWindow`, `bestSunWindow`, `sortByBestMatch`),
  `src/lib/data.ts` (`enrichVenue`, `getSunnyNowVenues`), `src/lib/map-clusters.ts`
  (per-status counts + dominant colour), `src/lib/cloud-cover.ts` (overcast
  override), and view components (`VenueCard.tsx`, `VenueDetailSheet.tsx`,
  `ForecastBar.tsx`, `Map.tsx`, `VenueDetailPage.tsx`).

## Chosen design

### Decision 1 — model the new state as `partial_sun`; reuse `sun` for "full sun"
Extend the status union to:
```ts
export type SunStatus = 'sun' | 'partial_sun' | 'shade' | 'unknown'
```
`sun` **means "full sun"** for both single-point and polygon venues; we do
**not** add a separate `full_sun` literal.

**Why (vs. adding a distinct `full_sun`):** a single-point venue's `sun` already
denotes "the (whole, point-sized) patio is sunny", which is semantically
identical to a polygon venue's full-sun case. Adding `full_sun` would force every
existing `=== 'sun'` check across ~10 files to become `=== 'sun' || ===
'full_sun'` with no behavioural benefit, and would leave two literals meaning the
same thing. Reusing `sun` keeps the blast radius to "handle the one genuinely new
state, `partial_sun`". The product-level `full_sun` vs `partial_sun` distinction
called for in the plan is fully delivered — it's `sun` vs `partial_sun` in code.
(If a reviewer prefers an explicit `full_sun`, that is the main open call to make
at review time; everything below is written against the reuse-`sun` decision.)

### Decision 2 — polygon storage: optional `patio_polygon` on the venue
Add to `Venue` (and the venues.json rows):
```ts
patio_polygon?: GeoJSON.Polygon | null   // outer ring only; [lng,lat], closed
```
- Only populated for `patio_confidence === 'verified'` venues whose boundary was
  visually digitized (same satellite process that verified them). Recorded in
  `data_sources` (e.g. `patio_polygon_manual: true`).
- Digitize the 4 currently-verified venues where a confident boundary can be
  drawn from imagery; for any that cannot, leave `patio_polygon` null and add a
  line to `NEEDS-HUMAN.md`. **Do not fabricate polygons.**
- Reuse the existing `GeoJSON.Polygon` type (already used by `Building.footprint`
  in `src/types/index.ts`).

**Why a per-venue optional field (vs. a separate polygons file):** venues.json is
already the single canonical, hand-edited venue source that drives precompute;
co-locating the boundary with the venue keeps one edit → one `pnpm precompute`
workflow and avoids a second id-join file.

### Decision 3 — sampling + roll-up in the engine (pure, additive)
Add to `src/lib/shadow-engine.ts`:

1. `samplePatioPoints(polygon, spacingM, maxPoints): [number, number][]`
   - Build the polygon's lng/lat bounding box; step a grid at `spacingM`
     (convert metres→degrees using latitude, mirroring existing helpers), keep
     grid points that pass `pointInRing`.
   - Always include a guaranteed-interior fallback point (polygon centroid if it
     lies inside, else the first grid point, else the ring's first vertex) so a
     tiny polygon never yields zero points.
   - Deterministic order; if the grid yields more than `maxPoints`, subsample
     evenly (determinism matters for reproducible precompute + validation).

2. `classifyPatioSlot(points, slot, contexts, radiusM): SunStatus`
   - `contexts[i]` is `prepareVenueContext(points[i])` (slot-independent, built
     once per venue in precompute).
   - Per point, call the existing `classifySlot`. Count `sun` vs `shade` over the
     **known** points (points whose context is `lowCoverage` contribute
     `unknown`). If no point is known → `unknown`. If the sun is below the
     horizon every point returns `shade` → whole venue `shade` (matches today).
   - `sunnyFraction = sunPoints / knownPoints`; then:
     `>= FULL_SUN_MIN_FRACTION → 'sun'`, `<= SHADE_MAX_FRACTION → 'shade'`,
     else `'partial_sun'`.

New constants in `src/lib/constants.ts`:
```ts
export const PATIO_SAMPLE_SPACING_M = 4      // grid step inside the patio
export const PATIO_MAX_SAMPLE_POINTS = 12    // compute cap per venue
export const FULL_SUN_MIN_FRACTION = 0.8     // >= → full sun
export const SHADE_MAX_FRACTION = 0.2        // <= → shade; between → partial
```
Values chosen for a downtown patio (typically 4–15 m across → a handful of
points) and a tolerance band that ignores a single flipped edge point. All
tunable; document rationale inline.

**Why per-point contexts (vs. one context for the whole polygon):** obstruction
distance, bearing window, and the own-building >5 m guard all depend on the
sample point's location — the whole point of multi-point sampling is that these
differ across the patio. Cost is bounded: ≤4 venues × ≤12 points = ≤48 extra
contexts, negligible against 49 venues × 780 buildings already computed.

### Decision 4 — precompute branches on polygon presence
In `scripts/precompute-forecasts.ts`:
- Extend the local `VenueRow` interface with `patio_polygon?: GeoJSON.Polygon |
  null`.
- When building contexts: if `patio_polygon` is present, compute
  `points = samplePatioPoints(...)` and `contexts = points.map(prepareVenueContext)`;
  otherwise keep the single-point context (unchanged path).
- In the slot loop: polygon venues use `classifyPatioSlot`, others use
  `classifySlot`. Extend `STATUS_CHAR` with `partial_sun: 'p'`.
- The `lowCoverage` warning should report per-venue (for a polygon venue, warn if
  **all** sample points are low-coverage).

### Decision 5 — decode + validation understand `'p'`
- `src/lib/forecast-data.ts`: add `p: 'partial_sun'` to `STATUS_BY_CHAR`. The
  `?? 'unknown'` guard already makes old readers safe; this makes new readers
  correct.
- `scripts/validate-forecasts.ts`: add `partial_sun: 'p'` to its `STATUS_CHAR`,
  and make the consistency re-run use `classifyPatioSlot` for polygon venues so
  stored strings still match exactly. The independent ray cross-check remains a
  per-point sun/shade check; assert that a stored `'p'` corresponds to sample
  points that genuinely disagree (some sun, some shade).

### Decision 6 — consumers: minimal, enumerated changes
- `src/types/index.ts`: widen `SunStatus`; add `patio_polygon` to `Venue`.
- `src/lib/venues.ts`:
  - `continuousSunMinutes` / `nextSunWindow` / `bestSunWindow`: keep keying on
    full `sun` only (these describe *fully* sunny windows — honest and
    unchanged for single-point venues).
  - `sortByBestMatch`: introduce a status rank `sun(0) < partial_sun(1) <
    shade(2) < unknown(3)`; full-sun tie-break unchanged; partial-sun venues sort
    as a band between sun and shade.
- `src/lib/data.ts`:
  - `enrichVenue`: `current_status` already flows through from the forecast row —
    no change needed beyond the widened type.
  - `getSunnyNowVenues`: change predicate to
    `status === 'sun' || status === 'partial_sun'`.
- `src/lib/map-clusters.ts`: fold `partial_sun` into the `sun` count for
  dominant-colour selection (map `partial_sun → 'sun'` when projecting the
  per-feature `status`), so the existing 3-bucket cluster expression is
  untouched. (Alternative — a 4th bucket + colour — is heavier for little gain;
  documented but not chosen.)
- `src/lib/cloud-cover.ts`: the overcast override maps *any* non-shade status to
  shade under ≥threshold cloud — already correct for `partial_sun`; verify the
  early-return only short-circuits on already-`'shade'`.
- View layer:
  - `VenueCard.tsx`: currently `isSunny`/`isShade` booleans → add
    `isPartialSun`; dot colour + `sunStatusText` gain a "Partial sun" branch;
    keep null-safe.
  - `VenueDetailSheet.tsx` / `VenueDetailPage.tsx`: partial-sun label + copy.
  - `ForecastBar.tsx`: add the partial-sun colour to the per-slot legend/scale.
  - `Map.tsx`: marker style for `partial_sun` (distinct amber/grey split); ensure
    the non-clustered pin colour switch has a partial branch.
- Add a shared colour constant for partial sun (e.g. amber-grey) alongside the
  existing `CLUSTER_STATUS_COLORS` so map + list + bar stay consistent.

## Affected files
- **New:** none required (all additive to existing files); new tests
  `src/lib/shadow-engine.test.ts` cases (sampling + roll-up), and a
  `forecast-data` decode case for `'p'`.
- **Edit — data/engine:** `src/types/index.ts`, `src/lib/shadow-engine.ts`,
  `src/lib/constants.ts`, `src/lib/forecast-data.ts`,
  `scripts/precompute-forecasts.ts`, `scripts/validate-forecasts.ts`,
  `src/data/venues.json` (add polygons for digitized verified venues),
  `NEEDS-HUMAN.md` (verified venues still lacking a boundary).
- **Edit — derived/UI:** `src/lib/venues.ts`, `src/lib/data.ts`,
  `src/lib/map-clusters.ts`, `src/components/VenueCard.tsx`,
  `src/components/VenueDetailSheet.tsx`, `src/components/ForecastBar.tsx`,
  `src/components/Map.tsx`, `src/app/venue/[slug]/VenueDetailPage.tsx`.
- **Regenerate:** `src/data/forecasts/*.json` via `pnpm precompute`.
- **Unchanged:** forecast file *shape* (still per-day status strings — only a new
  char), SSR contract in `page.tsx`, weather banner, HALIFAX_TIMEZONE / day-key
  logic.

## Risks & mitigations
- **Regression for single-point venues (highest):** the new code path must not
  touch them. Mitigate by branching strictly on `patio_polygon` presence and
  adding a test/CI check that estimated-venue forecast strings are byte-identical
  to a pre-change snapshot (acceptance #3). `validate-forecasts` catches drift.
- **Polygon quality / over-claiming:** a sloppy boundary could sample points off
  the real patio and produce misleading partial calls. Mitigate: only verified
  venues, boundaries drawn conservatively (inside the true patio), null-if-unsure
  + `NEEDS-HUMAN.md`. This upholds CLAUDE.md's "verified only when visually
  confirmed" rule.
- **Threshold sensitivity:** partial vs full/shade depends on the fraction band
  and sample density. Mitigate: constants centralised + documented; unit tests
  pin the all-sun / all-shade / mixed / edge-point-flip boundaries; spot-check a
  known-half-sunny patio at a late-afternoon slot.
- **Forward/backward compatibility of the format:** the extra `'p'` char is safe
  for old readers (`?? 'unknown'`) but *must* be added to both `forecast-data.ts`
  and `validate-forecasts.ts` or validation will report false mismatches. Covered
  by acceptance #7 + a decode unit test.
- **Cluster/legend consistency:** three surfaces (map pins, list dots, forecast
  bar) must agree on the partial-sun colour — use one shared constant.
- **Compute time:** bounded (≤48 extra contexts); no window-length change; no new
  runtime dependency or external data source.

## Explicitly deferred
- Self-serve business polygon editor / "Claim Your Patio" (spec §Post-MVP).
- A continuous "% sunny" readout or directional ("north side sunny") reporting —
  only the three-way full/partial/shade distinction ships here.
- Applying multi-point sampling to estimated venues (would imply false
  precision).

## Implementation closeout — 2026-07-02
- `sun` remains the full-sun state and `partial_sun` is encoded as `p` in the
  compact forecast strings.
- The 4 verified venues now have `patio_polygon` rings in `src/data/venues.json`
  with `data_sources.patio_polygon_manual=true`; there are no verified venues
  left without a boundary.
- Forecasts were regenerated for the existing 13-month window
  (`2026-07` through `2027-07`) and include 21,477 partial-sun slots.
- Verification evidence: `npm run validate-forecasts`, `npm test`,
  `npx tsc --noEmit`, and `npm run build` passed locally.
- Residual risk: hand-digitized patio polygons are conservative first-pass
  boundaries; future on-site or higher-resolution review can refine them without
  changing the forecast format.
