# sunspot-halifax#10 — Tree-shadow accuracy upgrade (canopy from LiDAR)

## Problem / why
The sun forecast today only knows about **buildings**. It ray-casts each patio
point against nearby building footprints + heights and asks "does a building
block the sun?". It has no idea that a tree is standing between the patio and the
sun. In downtown Halifax that is a real, common miss: tree-lined streets
(Spring Garden, Barrington), the Grand Parade, and patios beside the Public
Gardens all sit under mature canopy that shades tables for large parts of the
afternoon. The app currently calls several of those patios "Sunny" when a person
standing there is plainly in tree shade — exactly the kind of wrong answer that
erodes trust in the core promise.

This item adds **tree canopy** to the shadow model so those patios read
correctly during patio season.

## What we're building
Tree canopy becomes part of the same clear-sky shadow calculation that already
handles buildings. Where we have trustworthy canopy data for the downtown area, a
patio that sits under or behind a tree canopy tall enough to block the sun at a
given time is reported as **Shade** instead of **Sun** — just as if a building
were blocking it.

Concretely, to the user:
- A patio shaded by nearby trees at 4pm now shows **Shade** at 4pm (and, over the
  day, moves sun ↔ shade as the sun clears or drops behind the canopy), instead
  of always reading sunny.
- Nothing else about the app changes. There is **no new sun status** — trees only
  change *whether* a slot is sun or shade, using the existing
  `Sun` / `Shade` / `Unknown` vocabulary the user already sees.
- Estimated vs. verified confidence labels, filters, sorting, clustering, the
  weather banner, and the time slider all behave exactly as before; they just act
  on more accurate underlying data.

### Where the tree data comes from
- **Primary source: LiDAR-derived canopy for downtown Halifax.** Nova Scotia
  publishes open LiDAR (elevation) data for free. From it we derive a canopy
  layer — where the treetops are and how tall they are — for the downtown
  bounding box the app already covers.
- **Pragmatic bootstrap / fallback: open tree-point data** (municipal street-tree
  inventory / OpenStreetMap trees) where LiDAR processing is not yet available,
  each tree turned into an approximate crown + height.
- Which source ships is decided by a **data-quality spike** (see below); the
  engine treats canopy identically regardless of source.

### Honest scope of the tree model (important for review)
Trees are **not** modelled as perfectly opaque, year-round, physically exact
shade. We make three explicit simplifications, all documented and all defensible
for this product:
1. **Leaf-on ("summer") canopy, treated as opaque.** For the "will I be in sun on
   this patio" question during **patio season (May–October)**, a leafed-out tree
   overhead is, for practical purposes, shade. We model canopy as solid. We do
   **not** model dappled/filtered light or a "% sunlight through leaves" number.
2. **No winter leaf-off adjustment.** Deciduous canopy is thinner in winter, but
   the app's whole reason for being is patio season, so we tune for leaf-on and
   note the winter limitation rather than model seasonality.
3. **Canopy data only where it meets a quality bar.** Where we don't have
   trustworthy canopy data, behaviour is unchanged (buildings-only) — we never
   invent trees, and we never silently degrade a venue.

These are stated up front so a reviewer approves the *approximation*, not just
the feature.

### Feasibility gate (this is a "high" item for a reason)
Because this introduces a **new external data source** with real processing risk,
the work begins with a validation spike, mirroring the Phase-0 building spike:
- Pull the candidate canopy source for the downtown bbox, derive canopy
  height + extent, and write findings to `docs/canopy-findings.md`.
- Apply a coverage/quality gate (documented in TECH.md). If the canopy source
  passes, forecasts are regenerated with canopy included. If it fails, the engine
  plumbing still ships but runs with an empty/partial canopy set (behaviour
  unchanged), and the gap is recorded — no half-trusted tree data goes live.

## Out of scope (non-goals)
- Any **new sun status** (e.g. "dappled", "tree shade"). Trees only flip existing
  sun/shade results. (A per-point *partial* result is sunspot-halifax#5's job; if
  that lands, tree obstructions flow through its multi-point roll-up for free, but
  #10 does not depend on it.)
- **Client-side visual tree shadows on the map.** The optional ShadeMap overlay
  may already draw trees for display; that is cosmetic and independent. This item
  is about the **authoritative** precomputed forecast, not the map overlay.
- **Winter / leaf-off seasonality**, dappled-light transparency, or a
  sunlight-percentage readout.
- **Terrain / hill shadowing** (a separate concern from canopy).
- Real-time or per-request tree queries — everything stays precomputed static
  JSON, consistent with the current architecture.

## Acceptance criteria
1. **Canopy is part of the shadow model.** The forecast engine accounts for tree
   canopy as a sun obstruction wherever canopy data exists: a patio point under or
   behind sufficiently tall canopy in the sun's direction is classified `shade`
   for that slot, using the same angular-elevation test used for buildings.
2. **Overhead canopy is handled.** A patio point that sits *directly beneath* a
   canopy (not just behind one) is treated as shaded whenever the sun is up — the
   existing "ignore the venue's own structure within 5 m" rule must **not**
   silently discard the tree directly over the patio.
3. **No new user-facing status.** Statuses remain `sun` / `shade` / `unknown`;
   the forecast file format, decode path, and UI are unchanged in shape. Trees
   only change which slots are sun vs. shade.
4. **Buildings-only behaviour is preserved when there is no canopy.** With the
   canopy dataset empty or absent, every venue produces **byte-identical**
   forecasts to today. Canopy data never inflates or masks the existing building
   height-coverage check that produces `unknown` (trees are obstruction-only and
   do not count toward height coverage).
5. **Data source is validated, not assumed.** A canopy data-availability/quality
   spike is run and its results (source, coverage, spot-checks, gate pass/fail)
   are recorded in `docs/canopy-findings.md`. No canopy data ships that fails the
   documented quality gate; nothing is fabricated (upholds CLAUDE.md's
   "don't overstate confidence / don't silently drop venues").
6. **Accuracy is spot-checked.** At least 3 patios known to be tree-shaded in
   afternoon sun (documented with the venue + slot checked) flip from `sun` to
   `shade` at the appropriate times after the change, and at least one open,
   tree-free patio is confirmed **unchanged** — demonstrating the model didn't
   just over-shade everything.
7. **Data regenerated & validated.** Forecasts are regenerated (`pnpm precompute`)
   and pass `pnpm validate-forecasts` — validation runs against the same
   buildings **+ canopy** inputs so stored strings still match a fresh engine run.
   The committed forecast window length is unchanged.
8. **Quality gates.** `pnpm test` and `npx tsc --noEmit` pass. New engine logic
   (canopy-as-obstruction, coverage exclusion, overhead handling) has unit
   coverage including: canopy blocks / doesn't block by height, overhead canopy,
   canopy excluded from coverage denominator, and empty-canopy no-op. All external
   data reads are null-safe and degrade to buildings-only on missing/partial data.
