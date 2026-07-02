# sunspot-halifax#5 — Verified patio polygons + multi-point sampling (`partial_sun`)

## Problem / why
Every venue's sun forecast is computed from a **single representative point**. A
real patio has area: at 5pm the street-side tables can be in full sun while the
tables against the building are already in shade. Today we can only ever say
"sun", "shade", or "unknown" for the whole venue, so a half-sunny patio is
reported as one or the other — sometimes misleadingly.

For the handful of patios whose exact boundary we have **visually verified**, we
can do better: sample several points across the patio and tell the user when
only *part* of it is sunny. This makes our most trustworthy venues more useful
without changing anything for the venues we've only estimated.

## What we're building
A new **partial-sun** state for venues that have a verified patio boundary
(polygon). For those venues the forecast engine samples multiple points inside
the polygon at each time slot and reports one of:

- **Sun** (full sun) — the whole patio is in sunlight.
- **Partial sun** — part of the patio is sunny, part is shaded.
- **Shade** — the whole patio is shaded.
- **Unknown** — not enough building-height data to say (unchanged meaning).

Venues **without** a verified polygon are completely unaffected: they keep the
existing single-point `sun` / `shade` / `unknown` behaviour.

### Which venues get this
- Only venues with `patio_confidence: "verified"` **and** a digitized patio
  boundary. Today 4 venues are verified (`the-bicycle-thief`,
  `the-stubborn-goat-gastropub`, `waterfront-warehouse`,
  `your-fathers-moustache`).
- A verified venue that does **not** yet have a drawn boundary falls back to
  single-point sampling (exactly today's behaviour) and is recorded in
  `NEEDS-HUMAN.md` as needing a patio boundary — we never invent a polygon.
- Estimated venues never get polygon sampling (their location is itself
  approximate; multi-point sampling would imply false precision).

### How "partial" is decided (must be explainable)
The engine classifies each sampled point as sunny or shaded (same ray-cast test
used today), then rolls the points up:
- **Sun** when (almost) all sampled points are sunny.
- **Shade** when (almost) none are.
- **Partial sun** for anything in between.

"Almost all / almost none" uses a small tolerance band (a fixed fraction, e.g.
≥80% sunny → Sun, ≤20% sunny → Shade, otherwise Partial) so that a single
edge-of-patio point doesn't flip a clearly-sunny patio into "partial". The exact
fraction is a tunable constant, documented in TECH.md.

### How it looks to the user
- **Map marker / list dot:** partial-sun venues get a distinct treatment from
  full sun and from shade (e.g. a split/half amber-and-grey indicator), so the
  three states are visually distinguishable at a glance. Full sun stays amber,
  shade stays grey, unknown stays light grey.
- **Venue card & detail sheet:** partial-sun shows a clear label — e.g.
  **"Partial sun · part of the patio"** — instead of "Sunny" or "Shade". Full
  sun and shade copy are unchanged.
- **Forecast bar (per-venue timeline):** partial-sun slots render in their own
  colour between the sun and shade colours, so a user can see the patio move
  sun → partial → shade across the afternoon.
- **Verified badge:** unchanged; the existing "Verified patio location" cue and
  the richer partial-sun readout reinforce each other.

### Filtering, sorting, clusters
- **"Sunny Now" filter:** includes both full-sun **and** partial-sun venues — a
  patio with real sun should not disappear from a sun filter. (Shade/unknown
  still excluded.)
- **Best-match sort:** full sun ranks above partial sun, which ranks above
  shade. Within full sun, existing "longest continuous sun remaining" ordering
  is unchanged.
- **Map clusters:** a partial-sun member counts toward the cluster's "has sun"
  group when picking the dominant cluster colour (a partially sunny patio is
  still, in part, sunny). Clusters keep working with WebGL unavailable.

## Out of scope (non-goals)
- Drawing the patio-boundary editor / "Claim Your Patio" business flow (spec
  §Post-MVP) — polygons for the verified venues are digitized manually for this
  task; the self-serve editor is a separate future item.
- Changing single-point (estimated) venue behaviour in any way.
- Tree/canopy shadow accuracy (that's sunspot-halifax#10).
- Reporting *which side* of the patio is sunny, or a % sunny number — we only
  distinguish full / partial / shade.
- Extending partial-sun to the live cloud-cover override beyond the obvious rule
  (overcast still forces the whole patio to shade).

## Acceptance criteria
1. **Multi-point sampling for verified polygons:** a venue with a verified patio
   polygon has its forecast computed from multiple points inside that polygon at
   every daylight slot, and can report `partial_sun` when the points disagree.
2. **New state is exposed end-to-end:** the type system, the precomputed
   forecast data, and the UI all carry a `partial_sun` state distinct from full
   sun and shade. A non-engineer can look at the app and tell a partial-sun
   patio apart from a fully sunny one and from a shaded one.
3. **Single-point venues unchanged:** every venue without a verified polygon
   produces byte-identical forecasts and identical UI to before this change
   (verify against current output).
4. **Honest fallback:** a verified venue with no drawn polygon falls back to
   single-point sampling and is listed in `NEEDS-HUMAN.md`; no polygon is
   fabricated, and confidence copy is not overstated.
5. **Filters/sort/clusters behave as specified:** "Sunny Now" includes
   partial-sun venues; best-match orders full > partial > shade; cluster colours
   fold partial into the sun group; all degrade gracefully (no WebGL, missing
   data → unknown, no crashes).
6. **Weather override still correct:** when the live cloud-cover override marks
   an hour overcast, a partial-sun (or full-sun) patio is shown as shade for
   that hour, exactly as full-sun venues are today.
7. **Data regenerated & validated:** forecasts are regenerated with
   `pnpm precompute` and pass `pnpm validate-forecasts` (validation understands
   the new state); the committed forecast window is unchanged in length.
8. **Quality gates:** `pnpm test` and `npx tsc --noEmit` pass; new engine logic
   (sample-point generation + partial-sun roll-up) and the widened decode path
   have unit coverage, including the all-sun, all-shade, mixed, and
   low-coverage/unknown cases; venues lacking polygons remain null-safe.
