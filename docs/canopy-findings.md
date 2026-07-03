# Canopy Findings — sunspot-halifax#10

Date: 2026-07-02

## Source Decision

The shipped canopy layer uses HRM's official Public Trees FeatureServer as the
primary source, with non-duplicate OpenStreetMap tree / tree-row / forest
features as a supplemental source.

- HRM source:
  `https://services2.arcgis.com/11XBiaBYA9Ep0yNJ/arcgis/rest/services/Public_Trees/FeatureServer/0`
- OSM source: Overpass API query for `natural=tree`, `natural=tree_row`,
  `natural=wood`, and `landuse=forest` inside `HALIFAX_BOUNDS`.
- Output: `data/canopy.json`
- Count: 1,896 canopy obstructions (1,807 HRM public trees + 89 supplemental
  OSM features after dedupe).

## Quality Gate

Gate result: pass for static forecast use.

The original LiDAR-derived canopy path remains the most precise long-term
source, but it requires a GIS processing chain that is not currently part of the
project. The HRM public-tree layer is official, dense across downtown, and
spatially plausible for the launch area. OSM alone was too sparse for downtown
street-tree shading, so it is only used as a supplement.

Model simplifications are deliberate:

- Point trees are buffered into conservative 4 m default crowns.
- Canopy is treated as opaque, leaf-on shade.
- Source DBH values are retained only as optional sizing input; small or absent
  DBH falls back to the default canopy height and crown radius rather than
  shrinking mature street trees out of the model.
- Trees do not count toward building-height coverage and cannot turn a low
  building coverage venue into a confident result.

## Forecast Spot Checks

Compared against the building-only forecasts from `HEAD`, the canopy-aware
precompute flips these representative patio-season slots from `sun` to `shade`:

- `the-pint-public-house`, 2026-07-21, 15:00Z and 15:15Z.
- `the-stubborn-goat-gastropub`, 2026-07-21, 15:00Z through 15:45Z.
- `listen`, 2026-07-21, 17:00Z through 17:45Z.
- `glitter-bean-cafe-co-op`, 2026-08-21, 19:00Z through 19:45Z.
- `sushi-jet`, 2026-09-15, 17:45Z through 18:30Z.

Open / tree-free controls unchanged on the same checks include:

- `black-sheep-restaurant`
- `boston-pizza`
- `cafe-du-port`
- `cafe-lunette`

Aggregate comparison samples:

- 2026-07-21: 15 venues changed, 124 `sun` to `shade` slot flips, including 88
  afternoon UTC slots.
- 2026-08-21: 15 venues changed, 106 `sun` to `shade` slot flips, including 81
  afternoon UTC slots.
- 2026-09-15: 15 venues changed, 104 `sun` to `shade` slot flips, including 86
  afternoon UTC slots.

## Verification

- `pnpm fetch-canopy`: wrote 1,896 canopy obstructions.
- `pnpm precompute -- --start 2026-07 --months 13`: regenerated the existing
  13-month window.
- `pnpm validate-forecasts`: passed with 0 stored-vs-engine mismatches and 0
  independent ray-sampling mismatches.

## Residual Risk

The layer improves tree-lined street accuracy but is still an approximation.
It does not model dappled light, leaf-off winter conditions, terrain, or exact
tree crown geometry. A future LiDAR canopy-height model would be the right next
accuracy upgrade if the project adds GIS processing tooling.
