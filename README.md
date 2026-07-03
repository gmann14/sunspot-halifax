# SunSpot Halifax

**Find sunny patios in Halifax, right now.**

SunSpot Halifax is a mobile-first web app that predicts which restaurant, bar, cafe, and brewery patios are in sunlight using shadow simulation from building geometry, tree canopy, and sun position.

**Live:** [sunspot-halifax.vercel.app](https://sunspot-halifax.vercel.app)

---

## How It Works (fully static — no database)

1. **Obstruction geometry** — 780 downtown building footprints (Overture/OSM export in `data/halifax_buildings.csv`, heights enriched into `data/buildings.json`) plus downtown public-tree canopy from HRM/OSM in `data/canopy.json`
2. **Sun position** is calculated with SunCalc.js for every 15-minute slot between sunrise and sunset
3. **Ray casting** from each patio point along the sun's bearing checks for building and tree-canopy obstructions (pure TypeScript geometry in `src/lib/shadow-engine.ts` — no PostGIS)
4. If an obstruction's angular elevation `atan2(height, distance)` exceeds the sun's altitude, the patio is in **shade**; otherwise **sun**
5. A **full year of forecasts is precomputed** into compact monthly JSON chunks (`src/data/forecasts/`, ~110 KB/month raw, ~4 KB gzipped) and served statically with 15-minute ISR
6. **Live cloud cover** is fetched client-side from Open-Meteo; ≥80% cover overrides predictions to shade

There is no database, no cron, and no server-side state. The only third-party calls at runtime are client-side Open-Meteo (weather, free, no key) and Web3Forms (community submissions → email).

## Features

- **Sun predictions** for 49 downtown Halifax patios on a 15-minute grid
- **Interactive time slider** to preview sun/shade throughout the day
- **Shadow map** using Mapbox GL + ShadeMap as a progressive enhancement
- **Smart filtering** by sun status, venue type, open/closed, favorites
- **Weather integration** with live cloud-cover override (Open-Meteo, client-side)
- **Venue detail pages** with sun forecast timeline, directions, share
- **Community features** for suggesting patios / reporting issues (Web3Forms, no backend)
- **SEO-optimized** with server-rendered venue pages, sitemap, and OG images
- **Accessible** with skip navigation, screen reader labels, keyboard support, reduced-motion

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript 6 |
| UI | React 19 + Tailwind CSS v4 |
| Map | Mapbox GL JS v3 |
| Shadow overlay | mapbox-gl-shadow-simulator (ShadeMap) |
| Sun math | SunCalc.js |
| Forecast data | Precomputed static JSON (`src/data/forecasts/`) |
| Weather | Open-Meteo API (client-side) |
| Submissions | Web3Forms (free, no backend) |
| Hosting | Vercel |
| Analytics | Vercel Analytics + Speed Insights |

## Project Structure

```
src/
  app/                       # Next.js App Router pages
    api/og/                  # Dynamic OG image generation (only remaining API route)
    venue/[slug]/            # Server-rendered venue detail pages
  components/                # React components (Map, FilterBar, VenueCard, ...)
  data/
    venues.json              # CANONICAL venue list (49 venues) — edit here
    forecasts/YYYY-MM.json   # Precomputed sun/shade slots (generated)
  lib/
    shadow-engine.ts         # Ray-cast sun/shade classification (pure TS)
    forecast-data.ts         # Static forecast chunk loader/decoder
    cloud-cover.ts           # Client-side Open-Meteo overcast override
    weather.ts               # Client-side current conditions (Open-Meteo)
    submissions.ts           # Web3Forms submission helper
    suncalc-helpers.ts       # Sun position + time slot utilities
    venues.ts                # Venue sorting, filtering, distance helpers
    data.ts                  # Data layer (static JSON, no DB)
scripts/
  fetch-building-heights.ts  # CSV footprints + OSM Overpass → data/buildings.json
  fetch-canopy.ts            # HRM/OSM public trees → data/canopy.json
  precompute-forecasts.ts    # Engine → src/data/forecasts/YYYY-MM.json
  validate-forecasts.ts      # Consistency + independent geometry cross-check
data/
  halifax_buildings.csv      # Raw 782 footprints (Overture/OSM Phase-0 export)
  buildings.json             # Footprints + enriched heights (generated)
  canopy.json                # Tree canopy obstruction layer (generated)
verification/                # Satellite verification passes for venue coords
NEEDS-HUMAN.md               # Venues that still need human confirmation
```

## Getting Started

```sh
pnpm install

# Copy env template and fill in keys
cp .env.example .env.local

pnpm dev
```

That's it — the venue and forecast data are committed, so no database or seed step is needed.

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_MAPBOX_TOKEN` | yes | Mapbox GL JS access token |
| `NEXT_PUBLIC_WEB3FORMS_KEY` | for submissions | Free access key from [web3forms.com](https://web3forms.com); submissions arrive as email. Until set to a real key, the suggest/report forms show a disabled "submissions coming soon" state. |
| `NEXT_PUBLIC_SHADEMAP_KEY` | no | ShadeMap API key (optional shadow overlay) |

### Commands

```sh
pnpm dev                 # Start dev server (Turbopack)
pnpm build               # Production build
pnpm test                # Run tests (Vitest)
pnpm lint                # Lint with ESLint
npx tsc --noEmit         # Type check

# Data pipeline (only when venue/building/canopy data changes)
pnpm fetch-buildings     # Re-fetch OSM heights → data/buildings.json
pnpm fetch-canopy        # Re-fetch HRM/OSM tree canopy → data/canopy.json
pnpm precompute          # Regenerate src/data/forecasts/ (13 months from now)
pnpm validate-forecasts  # Cross-check the generated data
```

## Regenerating Data

**Venue changed/added?** Edit `src/data/venues.json` (the canonical list — coordinates are the patio "sun query" points), then:

```sh
pnpm precompute && pnpm validate-forecasts && pnpm test
```

**Extending the forecast window** (the committed window is ~13 months from generation; regenerate before it runs out — days outside the window show "unknown"):

```sh
pnpm precompute -- --start 2027-06 --months 13
```

**Building data changed?** `pnpm fetch-buildings` re-enriches heights from OSM Overpass (rate-limited public API; takes ~1 min), then re-run `pnpm precompute`.

**Tree canopy changed?** `pnpm fetch-canopy` pulls HRM public trees plus non-duplicate OSM tree/forest features into `data/canopy.json`, then re-run `pnpm precompute`.

### Forecast Engine

```
For each venue, for each 15-min slot from sunrise to sunset:
  1. Get sun azimuth + altitude (SunCalc)
  2. If sun below horizon → shade
  3. If <50% of buildings within 500 m have heights → unknown
  4. Project a ray 500 m along sun bearing from patio point
  5. Find buildings/tree canopy whose footprint intersects the ray
  6. For each obstruction: if atan2(height, distance) > sun_altitude → shade
  7. No obstructions → sun

At display time (client): slots with Open-Meteo cloud cover ≥80% → shade
```

The engine is validated two ways (`pnpm validate-forecasts`): stored chunks must exactly match a re-run of the engine, and the engine must agree with an independent dense-ray-sampling implementation of the same physics.

## Data Quality

`src/data/venues.json` was reconciled from three satellite-imagery verification passes (`verification/agent-pass-*.md`) plus Nominatim/OSM geocoding. `patio_confidence` is `verified` only for the 4 venues whose patios were visually confirmed; the rest are `estimated`. See **NEEDS-HUMAN.md** for venues needing human confirmation (possible closures, ambiguous patio ownership, etc.).

## License

MIT
