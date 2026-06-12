# Handoff — 2026-06-11: Venue data fix + fully-static rewrite

## What changed

1. **Venue data (Job 1):** `src/data/venues.json` is now the canonical 49-venue list,
   reconciled from `patio-verification.md` + `verification/agent-pass-{1,2,3}.md` +
   Nominatim. 14 coordinates corrected, 4 patios marked `verified` (visually confirmed:
   Bicycle Thief, Stubborn Goat Gastropub, Waterfront Warehouse, Your Father's Moustache).
   Flagged venues → `NEEDS-HUMAN.md` (The Pint possibly closed; 13 old seed-only venues
   listed there too, not silently dropped).

2. **Static conversion (Job 2):** Supabase fully removed. The PostGIS ray-cast queries
   are ported to `src/lib/shadow-engine.ts`; `scripts/precompute-forecasts.ts` generates
   13 months of 15-min sun/shade slots into `src/data/forecasts/YYYY-MM.json`
   (~55 KB gzipped total). Cloud-cover override + weather banner are client-side
   Open-Meteo. Submissions go through Web3Forms (`NEXT_PUBLIC_WEB3FORMS_KEY` — not yet
   set, owner must create a free key). Deleted: all forecast/submissions/weather API
   routes, supabase/ dir, Supabase scripts, vercel.json crons.

## Verification done

- `pnpm validate-forecasts` — stored chunks == engine re-run AND == independent
  dense-ray-sampling implementation (0 mismatches over 882 sampled venue-slots)
- 86 vitest tests green, `npx tsc --noEmit` clean, `pnpm build` green with no
  Supabase env vars, `pnpm start` smoke-tested (home, venue page, sitemap, 404)

## Next steps

- Owner: create Web3Forms key; work through NEEDS-HUMAN.md; redeploy to Vercel
  (env vars to keep: NEXT_PUBLIC_MAPBOX_TOKEN, NEXT_PUBLIC_WEB3FORMS_KEY; Supabase +
  CRON_SECRET + GOOGLE_PLACES_API_KEY can be deleted from the Vercel dashboard)
- Before 2027-06: `pnpm precompute && pnpm validate-forecasts`, commit, deploy
