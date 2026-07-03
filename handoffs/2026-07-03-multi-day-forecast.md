# 2026-07-03 - Multi-day forecast UI

## Completed

- Implemented `sunspot-halifax#4`: home screen day chips for Today + next 6 forecast days, clamped to the committed forecast window.
- Added cacheable `GET /api/forecasts?day=YYYY-MM-DD` for loading future-day forecast rows from the existing static monthly forecast chunks.
- Updated the home workflow so map pins, venue list sorting/filtering, detail sheet forecasts, and time slider all follow the selected day.
- Kept live cloud-cover override and weather banner scoped to Today only; future days show a clear-sky caveat.
- Made `TimeSlider`, `ForecastBar`, venue cards/list, and detail sheet copy day-aware.

## Verification

- `npm test` passed: 17 files, 132 tests.
- `npx tsc --noEmit` passed.
- `npm run build` passed.

## Follow-ups

- No blocker for this item.
- Existing manual follow-up remains: future weather forecasts are intentionally not included; extending Open-Meteo beyond Today should be a separate product decision.
