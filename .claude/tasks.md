# SunSpot Halifax — Tasks


## Worktree Coordination

- Source of truth: this task file on the repo's `main` branch.
- In worktrees, update this file in the worktree you are using; do not edit another checkout's copy.
- Commit task updates with the code/docs change that changes task status.
- Pull or rebase from `origin/main` before long-running work and resolve task-file conflicts explicitly.
- For public repos, keep this file free of secrets, credentials, private customer details, and unpublished personal context.

> Source of truth for project status. Updated after every work session.
> Last updated: 2026-07-03

## Phases 0–5: ✅ ALL DONE

Phases 0 through 5 are complete. Summary:
- **Phase 0:** Building data validated (782 buildings, OSM height enrichment)
- **Phase 1:** Next.js 16 app shell, time slider, weather banner, routes, components
- **Phase 2:** Schema + 49 venues + 780 buildings imported
- **Phase 3:** SunCalc + ray-cast forecast engine, filters, sort, search, geometry tests
- **Phase 4:** Mapbox GL map with clustering + shadow overlay, venue detail sheet, OG images, share, empty states
- **Phase 5:** Community modals, toast system, favorites, recently viewed, SEO/sitemap

---

## Phase 6.5: Static Rewrite — ✅ DONE (2026-06-11)

Supabase hit the free-project cap; the app was converted to fully static:

- [x] **Venue data fixed** — canonical 49-venue list in `src/data/venues.json`, coordinates corrected from 3 satellite verification passes + Nominatim; `patio_confidence='verified'` only for 4 visually-confirmed patios; flagged venues in `NEEDS-HUMAN.md`
- [x] **Engine ported to TypeScript** — `src/lib/shadow-engine.ts` replaces PostGIS `buildings_within_radius()` / `ray_intersecting_buildings()`
- [x] **Building heights re-fetched** — `scripts/fetch-building-heights.ts` (OSM Overpass) → `data/buildings.json` (780 footprints, 87% height coverage)
- [x] **13 months of forecasts precomputed** — `scripts/precompute-forecasts.ts` → `src/data/forecasts/YYYY-MM.json` (~1.4 MB raw, ~55 KB gzipped); validated by re-run + independent ray-sampling cross-check (`pnpm validate-forecasts`)
- [x] **Cloud cover moved client-side** — Open-Meteo fetch in browser, ≥80% → shade override (`src/lib/cloud-cover.ts`)
- [x] **Weather banner client-side** — Open-Meteo current conditions, `/api/weather` + Environment Canada parser removed
- [x] **Submissions via Web3Forms** — `src/lib/submissions.ts`, no backend; needs `NEXT_PUBLIC_WEB3FORMS_KEY`
- [x] **Removed** — Supabase client/scripts/migrations, forecast+submissions+weather API routes, vercel.json crons

## Phase 6: Launch Readiness — IN PROGRESS

### 🧑 Manual Tasks (require you / human action)

- [ ] **Web3Forms key** — create a free access key at https://web3forms.com, set `NEXT_PUBLIC_WEB3FORMS_KEY` in Vercel + `.env.local`
- [ ] **Confirm flagged venues** — work through `NEEDS-HUMAN.md` (The Pint possibly closed; several patios unconfirmed)
- [ ] **Real-device testing** — test on actual iPhone/Android: map, time slider, share, filters, venue detail
- [ ] **OG image validation** — test shared links with Facebook debugger + Twitter card validator
- [ ] **Launch distribution** — post to r/halifax, Halifax Twitter/X, local Facebook groups
- [ ] **Domain setup** (optional) — register custom domain, configure in Vercel + Mapbox token restrictions

### 🔁 Recurring maintenance

- [ ] **Regenerate forecasts before the window expires** (committed window: 2026-07 → 2027-07). `pnpm precompute && pnpm validate-forecasts`, commit, deploy.

### 🤖 Automatable Tasks (Claude can do these)

- [x] **Accessibility audit + fixes** — skip-to-content link, aria-labelledby on all modals, focus-visible outlines, prefers-reduced-motion, viewport zoom fix, main-content IDs
- [x] **Analytics integration** — Vercel Analytics + SpeedInsights installed; custom events: venue_tap, filter_toggle, share_tap, time_slider_scrub, submission_start, empty_state_shown, webgl_fallback
- [x] **Inline onboarding tooltips** — first-visit-only tooltips on time slider + Sunny Now filter via useOnboarding hook + localStorage

---

## Post-MVP (Phase 7+)

- [ ] Verified patio polygons + multi-point sampling (`full_sun`/`partial_sun`)
- [ ] Finish venue metadata enrichment — OSM-backed pass populated hours for 23/49 venues and websites for 27/49; ratings remain limited to the 7 seed-backed venues until a Google Places/API-backed refresh is available
- [x] Wire `patio-photos/` into venue pages — 47 local photo assets served from `public/patio-photos/`, referenced by `src/data/venues.json`, and covered by `src/lib/venue-photos.test.ts`
- [x] Swipeable venue detail sheet — left/right swipe, arrow-key navigation, visible previous/next controls, and reduced-motion-safe transitions
- [x] Custom cluster styling by dominant sun status — Mapbox clusterProperties count sun/shade/unknown members; clusters color and label by the dominant status as the time slider updates.
- [ ] Real routing API for walking times (currently haversine)
- [x] Multi-day forecast (tomorrow, weekend planning) — day chips load cached clear-sky forecasts via `/api/forecasts`, suppress live weather on future days, and keep map/list/sheet/slider in sync
- [ ] Tree shadow accuracy upgrade (ShadeMap LiDAR data)
- [ ] Expansion to other cities

---

## Infra / Config

- Vercel project linked: `sunspot-halifax` (prj_LcsbHf8EDIBVPJBzXKVveoT7LWDY)
- GitHub: `gmann14/sunspot-halifax`
- No database. Static data: `src/data/venues.json`, `data/buildings.json`, `src/data/forecasts/`
- `.env.local`: Mapbox token set; Web3Forms key EMPTY (needs owner)
- 132 tests passing, TypeScript clean, `npm run build` green with no Supabase env vars

## Active Blocker

None for deploy. Community submission forms error until `NEXT_PUBLIC_WEB3FORMS_KEY` is set.
