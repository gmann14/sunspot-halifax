# 2026-07-01 Walking Routes

## Shipped

- Implemented `sunspot-halifax#8`: walking estimates now request OSRM foot-table routes through `POST /api/walking-routes`.
- Venue cards, recently viewed cards, distance sorting, best-match distance tie-breaks, and the venue detail sheet use routed walking distance/time when available.
- The previous haversine estimate remains the fallback during initial load, provider failure, timeout, or partial unroutable rows.

## Verification

- `npm test` passed: 13 files, 116 tests.
- `npx tsc --noEmit` passed.
- `npm run build` passed.

## Residual Risk

- The public OSRM demo service has availability and usage limits. The app degrades to the existing estimate if it fails, but production traffic may eventually need a hosted routing provider or dedicated OSRM instance.
