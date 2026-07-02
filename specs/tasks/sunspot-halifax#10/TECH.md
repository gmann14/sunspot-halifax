# sunspot-halifax#10 — TECH: Tree-shadow accuracy upgrade (canopy)

## Current state (what the code does today)
- **Engine** (`src/lib/shadow-engine.ts`): `prepareVenueContext(lat, lng,
  buildings, radius)` walks a `BuildingFootprint[]` (`{ id, height_m,
  footprint }`), and for each polygon within `BUILDING_QUERY_RADIUS_M` (500 m):
  counts it toward height coverage (`total` / `withHeight`), and — if it has a
  height and is `> 5 m` from the point — records an `Obstruction`
  (`angularElevation = atan2(height, distance)`, bearing window, ring).
  `classifySlot()` returns `sun` when no obstruction with
  `angularElevation > sun.altitude` in the sun's bearing intersects the 500 m sun
  ray; `shade` if one does or the sun is below the horizon; `unknown` if
  `lowCoverage` (`withHeight / total < MIN_HEIGHT_COVERAGE`, 0.5). **The
  obstruction test is already fully generic over "polygon + height" — it does not
  care whether a polygon is a building.**
- **Buildings dataset** (`data/buildings.json`): `{ generated_at, source, count,
  buildings: BuildingRecord[] }`, produced by `scripts/fetch-building-heights.ts`
  (`pnpm fetch-buildings`) from `data/halifax_buildings.csv` + OSM Overpass
  height enrichment. Rows are `{ id, name, height_m, height_source, footprint }`.
- **Precompute** (`scripts/precompute-forecasts.ts`, `pnpm precompute`): reads
  `venues.json` + `buildings.json`, builds one context per venue from
  `sun_query_point` (fallback `lat/lng`), emits per-day status strings
  (`STATUS_CHAR = { sun:'s', shade:'h', unknown:'u' }`) into
  `src/data/forecasts/YYYY-MM.json`. Warns on `lowCoverage`.
- **Validation** (`scripts/validate-forecasts.ts`, `pnpm validate-forecasts`):
  re-runs the engine against `buildings.json` and cross-checks the stored strings.
- **Types** (`src/types/index.ts`): `SunStatus = 'sun' | 'shade' | 'unknown'`.
- **Constants** (`src/lib/constants.ts`): `BUILDING_QUERY_RADIUS_M = 500`,
  `MIN_HEIGHT_COVERAGE = 0.5`.

## Chosen design

The core insight: **a tree is just another opaque, height-bearing polygon in the
ray-cast.** The engine already blocks the sun with `{ footprint, height_m }`.
So the whole feature reduces to (a) getting canopy into that same obstruction set
and (b) three small, precise engine adjustments so canopy behaves *correctly* as
canopy rather than as a building. **The output format, decode path, and UI do not
change at all** — trees only flip existing `sun` slots to `shade`.

### Decision 1 — canopy is an additional obstruction layer, not a new engine
Model each tree/canopy patch as a `BuildingFootprint`-shaped row: an approximate
crown polygon (`footprint`) + a canopy-top height (`height_m`). Feed canopy into
the *same* `prepareVenueContext` obstruction machinery as buildings, tagged with a
`kind` discriminator.

Add an optional discriminator to the engine's input type:
```ts
export interface BuildingFootprint {
  id: string
  height_m: number | null
  footprint: [number, number][]
  kind?: 'building' | 'tree'   // absent ⇒ 'building' (back-compat, see Decision 4)
}
```
`Obstruction` carries the same `kind` so per-kind rules below are cheap.

**Why (vs. a separate shadow model / ShadeMap):** the app is fully static and
precomputed with no runtime services. ShadeMap — the source the spec nominally
names for "LiDAR + trees" — is **client-side WebGL only**: per its own research
notes (`docs/research/tech-research.md` §2) it has *no* server-side "is this point
in shadow" API and *cannot run headlessly without a browser context*, plus a
commercial-tier API key of uncertain cost. Using it in precompute would mean
running a headless browser in the build (Option D in tech-research, "complex
infrastructure, rendering overhead"), forking the shadow model away from the
deterministic ray-cast that `validate-forecasts` cross-checks, and taking a
licensing dependency. Reusing the existing ray-cast keeps: static JSON output,
zero runtime deps, deterministic + independently validatable results, and one
mental model for "what blocks the sun". The client ShadeMap *overlay* (optional,
display-only) is unaffected and out of scope.

### Decision 2 — three precise engine changes in `prepareVenueContext`
1. **Exclude canopy from height coverage.** Buildings drive the `unknown`
   classification (`MIN_HEIGHT_COVERAGE`). Trees must **not** touch `total` /
   `withHeight`, or a leafy block could mask genuinely missing *building* heights
   and flip an honest `unknown` venue to sun/shade. → increment coverage counters
   only when `kind !== 'tree'`.
2. **Skip the `> 5 m` own-structure guard for trees.** The `distance <= 5`
   `continue` exists to ignore the venue's *own building*. A tree directly over
   the patio is the single most important shade case and is almost always `< 5 m`
   away. → apply the ≤5 m skip only to buildings; always keep trees as
   obstructions.
3. **Overhead canopy ⇒ shade whenever the sun is up.** When the patio point is
   *inside* a canopy footprint (`pointInRing`), the existing code already sets
   `fullCircle = true` and, with a near-zero distance, `angularElevation ≈ π/2`,
   so `classifySlot` will treat it as `shade` for any positive sun altitude — the
   behaviour we want. This "just works" **once change 2 stops dropping the
   overhead tree**; add an explicit unit test pinning it (a canopy point uses a
   small floor distance so `atan2` stays finite). No separate code path needed.

`classifySlot` itself needs **no change** — the generic obstruction loop already
does the right thing once the context contains canopy obstructions.

### Decision 3 — canopy dataset + fetch script (mirrors buildings)
- **New file `data/canopy.json`** with the same envelope as `buildings.json`:
  `{ generated_at, source, count, buildings: BuildingRecord[] }` where each row is
  `{ id, name, height_m, height_source, footprint, kind: 'tree' }`.
- **New script `scripts/fetch-canopy.ts`** (`pnpm fetch-canopy`, added to
  `package.json` scripts), structured like `fetch-building-heights.ts`:
  1. Pull the chosen canopy source for the downtown bbox (same
     `HALIFAX_BOUNDS`/bbox the building fetch uses).
  2. Produce, per tree/canopy patch: a crown polygon and a canopy-top height.
     - **Point sources** (municipal street-tree inventory / OSM `natural=tree`):
       synthesize a regular polygon (octagon) of radius `CANOPY_CROWN_RADIUS_M`
       around the tree, using per-tree crown radius/height when the source
       provides it, else defaults + a DBH→height allometry when only trunk
       diameter is given.
     - **Raster/CHM sources** (LiDAR canopy-height model): threshold the CHM to
       canopy pixels, polygonize contiguous canopy patches, and take patch-max
       height as `height_m`.
  3. Write `data/canopy.json`. Never emit a patch with unknown height (drop it
     and log) — an unheighted "tree" cannot obstruct and would only add noise.

**Data source, decided by a spike (Decision 6), preference order:**
1. **NS open LiDAR → canopy-height model** for the downtown bbox — matches the
   item title, free, most accurate; heaviest (GDAL/PDAL rasterize DSM−DTM →
   threshold → polygonize). Preferred canonical source.
2. **Open tree-point data** (HRM street-tree inventory and/or OSM trees) → crown
   octagons — far lighter, drops straight into the existing fetch pattern, good
   for street trees; weaker for park/interior canopy. Pragmatic bootstrap/fallback.

Whichever ships, the engine consumes it identically (`kind:'tree'` rows). The
source choice is a data decision, not a code fork.

### Decision 4 — precompute + validation merge buildings and canopy
- `precompute-forecasts.ts`: load `data/canopy.json` if present (guard
  missing/empty file → `[]`), tag its rows `kind:'tree'`, and pass
  `[...buildings, ...canopy]` to `prepareVenueContext`. Buildings rows have no
  `kind` field and default to `'building'` — so **when `canopy.json` is
  absent/empty the merged array equals today's array and output is byte-identical**
  (acceptance #4). No change to the slot loop, `STATUS_CHAR`, day-key logic, or
  the output file shape.
- `validate-forecasts.ts`: load and merge canopy the same way before its engine
  re-run, so stored strings still match exactly. Its independent ray cross-check
  extends to canopy obstructions (same generic test). No new status char to teach
  it — statuses are unchanged.

### Decision 5 — new constants (`src/lib/constants.ts`)
```ts
export const CANOPY_CROWN_RADIUS_M = 4        // default crown radius (point sources)
export const CANOPY_DEFAULT_HEIGHT_M = 10     // default canopy top when source lacks height
export const CANOPY_MIN_HEIGHT_M = 3          // ignore shrubs/low canopy below this
```
Downtown-street-tree scale; all tunable and documented inline. `height_m` from the
source always wins over the default. (No opacity/transparency constant — Decision:
opaque canopy, see PRODUCT §"Honest scope".)

### Decision 6 — feasibility spike first, gated like Phase 0
Because this is a new external source with real processing risk, step 1 is a
validation spike written up in **`docs/canopy-findings.md`** (new), analogous to
`docs/phase0-findings.md`:
- Pull the candidate source for the downtown bbox; report canopy patch count,
  spatial coverage of the launch zone, and height sanity spot-checks.
- **Gate:** ship canopy in the forecast only if the source is spatially plausible
  over downtown and heights spot-check as reasonable against known tree-lined
  blocks. If it fails, land the engine + precompute plumbing but run with an empty
  `canopy.json` (behaviour unchanged) and record the gap — no half-trusted tree
  data goes live.

## Affected files
- **New:**
  - `scripts/fetch-canopy.ts` — build `data/canopy.json` from the chosen source.
  - `data/canopy.json` — generated canopy obstruction dataset (may be
    empty/partial if the spike gate fails).
  - `docs/canopy-findings.md` — spike results + gate decision + accuracy
    spot-checks (acceptance #5, #6).
  - New cases in `src/lib/shadow-engine.test.ts` — canopy blocks/doesn't-block by
    height, overhead canopy ⇒ shade, canopy excluded from coverage denominator,
    empty-canopy no-op equivalence.
- **Edit — engine/data:**
  - `src/lib/shadow-engine.ts` — add `kind` to `BuildingFootprint` + `Obstruction`;
    in `prepareVenueContext` exclude `kind:'tree'` from coverage counters and from
    the ≤5 m own-structure skip. (`classifySlot` unchanged.)
  - `src/lib/constants.ts` — canopy constants (Decision 5).
  - `scripts/precompute-forecasts.ts` — load + merge `canopy.json` (null-safe).
  - `scripts/validate-forecasts.ts` — same merge before its re-run/cross-check.
  - `package.json` — add `"fetch-canopy": "tsx scripts/fetch-canopy.ts"`.
- **Regenerate:** `src/data/forecasts/*.json` via `pnpm precompute`.
- **Unchanged (deliberately):** `SunStatus` union, `src/lib/forecast-data.ts`
  decode, `STATUS_CHAR`/`STATUS_BY_CHAR`, `venues.json` schema, every UI component
  (`VenueCard`, `VenueDetailSheet`, `ForecastBar`, `Map`, `VenueDetailPage`),
  filters/sort/clusters, weather banner, SSR contract. Trees change *data*, not
  *shape*.

## Risks & mitigations
- **Over-shading (highest product risk):** modelling canopy as opaque, or a
  too-generous crown radius/height, could flip genuinely sunny patios to shade and
  make the app pessimistic. Mitigate: `CANOPY_MIN_HEIGHT_M` floor; conservative
  crown radius; the spike quality gate; and acceptance #6 requires confirming an
  open, tree-free patio stays **unchanged**, not just that shaded ones flip.
- **Masking `unknown` / corrupting coverage:** if trees counted toward height
  coverage they'd hide missing building heights. Mitigated structurally by
  Decision 2.1 (trees never touch coverage counters) + a dedicated unit test.
- **Overhead-tree dropped by the 5 m guard:** the most important case would be
  silently lost. Mitigated by Decision 2.2/2.3 + an explicit overhead unit test.
- **Data-source feasibility (LiDAR processing):** deriving a CHM is real GIS work
  and may not land cleanly. Mitigated by the spike + gate (Decision 6) and the
  lighter tree-point fallback; the empty-canopy path guarantees a safe no-op
  landing.
- **Backward-compat / byte-identical fallback:** the whole no-canopy guarantee
  rides on `kind` defaulting to `'building'` and canopy load being null-safe.
  Pinned by acceptance #4 + an equivalence test; `validate-forecasts` catches
  drift.
- **Performance:** downtown has many street trees; each adds obstruction work.
  Bounded by the existing 500 m per-venue radius filter and the early
  `angularElevation <= sun.altitude` skip in `classifySlot`; contexts are built
  once per venue. Note in findings if patch count is large; can cap by radius.
- **Client overlay vs. server forecast divergence:** the optional ShadeMap map
  overlay uses its own (possibly tree-aware) data and may disagree with the
  authoritative forecast — already an accepted, documented condition in
  `docs/spec.md` ("client overlay and server forecast may occasionally disagree").
  No action; the precomputed forecast remains the system of record.

## Interaction with sunspot-halifax#5 (partial_sun) — no dependency
#5 (multi-point polygon sampling) is independent. If #5 lands, canopy obstructions
flow through its per-point roll-up automatically (a tree shading half a verified
polygon → `partial_sun`) because both features live in the same generic
obstruction list. #10 neither requires nor blocks #5 and adds no new status of its
own. Whichever merges second rebases the merged-array plumbing in
`precompute`/`validate` around the other; the engine changes are orthogonal.

## Explicitly deferred
- Winter / leaf-off seasonal canopy; dappled-light transparency; a
  sunlight-percentage readout.
- Terrain / hill shadowing.
- Client-side visual tree shadows tied to this dataset.
- Per-request / live canopy queries (stays fully precomputed).
