# SunSpot Halifax

## What This Is
A mobile-first web app showing which Halifax patios are currently in sunlight, using shadow simulation from building geometry, tree canopy, and sun position. See `docs/spec.md` for the original product spec (note: the spec predates the static rewrite — there is no database anymore).

## Tech Stack
- Next.js 16 (App Router)
- Mapbox GL JS v3 + mapbox-gl-shadow-simulator
- SunCalc.js
- Tailwind CSS
- Precomputed static JSON forecasts (no database, no cron)
- Open-Meteo (client-side weather/cloud cover, free, no key)
- Web3Forms (community submissions → email, free, no backend)
- Vercel (hosting)

## Architecture (post-Supabase rewrite, 2026-06)
- Canonical venue list: `src/data/venues.json` (49 venues; edit → `pnpm precompute`)
- Building footprints+heights: `data/buildings.json` (regenerate: `pnpm fetch-buildings`)
- Tree canopy obstructions: `data/canopy.json` (regenerate: `pnpm fetch-canopy`)
- Ray-cast engine: `src/lib/shadow-engine.ts` (pure TS port of the old PostGIS RPCs)
- Forecasts: `src/data/forecasts/YYYY-MM.json`, ~13-month window — regenerate with
  `pnpm precompute`, verify with `pnpm validate-forecasts`
- Live overcast override is CLIENT-side (`src/lib/cloud-cover.ts`, ≥80% cover → shade)
- `NEEDS-HUMAN.md` lists venues needing human confirmation — don't silently drop venues

## Key Decisions
- Venue sun forecasts are precomputed clear-sky geometry; weather is a display-time override
- patio_confidence is 'verified' ONLY when a patio was visually confirmed (satellite/street)
- Weather banner is critical for trust — keep it working
- The forecast window expires ~13 months after generation; regenerating is a maintenance task

## Development Workflow
- Run `pnpm dev` for local development
- Run `npx tsc --noEmit` before committing
- Run tests with `pnpm test`
- Commit messages: `type(scope): description`
