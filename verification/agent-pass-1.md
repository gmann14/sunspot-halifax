# Patio Location Verification — Pass 1 (venues 1–17)

Method: Esri World Imagery, zoom 19 tiles stitched and cropped to the requested bbox
(the `/export` endpoint returned HTTP 500 "Error: bytes" for every request, so tiles were
used instead; zoom 20 is "Map data not yet available" for Halifax). Each seed coordinate
was inspected with a center crosshair at ±0.0006/±0.0004 deg, with ±0.0012/±0.0008 retries
where context was needed. Because every seed point proved to be off its venue (none of the
true venues were inside the seed-centered frame), proposed coordinates come from
OSM/Nominatim geocoding of each seed address (many resolved to the named venue POI), each
re-verified with a second satellite image centered on the proposed point.

Imagery caveat: the Halifax imagery is clearly autumn (bare/yellow trees); seasonal patio
furniture is mostly packed away, so patio furniture is rarely visible even at correct
locations. Verdicts below describe the SEED coordinate; the note describes the proposed
location.

| # | Venue | Current lat,lng | Verdict | Confidence | Proposed lat,lng | Note |
|---|-------|-----------------|---------|------------|------------------|------|
| 1 | The Stubborn Goat Beer Garden | 44.6478, -63.5735 | wrong-location | high | 44.64546, -63.57448 | Seed point is on a rooftop ~272m N of 1579 Grafton St. Proposed = address geocode; building confirmed on Grafton St, no furniture visible (off-season). NAME/ADDRESS MISMATCH: 1579 Grafton is the Stubborn Goat Gastropub; the "Beer Garden" is a separate waterfront venue (Salt Yard, Lower Water St). |
| 2 | Lot Six Bar & Restaurant | 44.6454, -63.5694 | wrong-location | high | 44.64674, -63.57438 | Seed point is in the middle of a waterfront parking lot ~422m SE of the venue. Proposed = OSM POI "Lot Six Bar & Restaurant" at 1685 Argyle; deck/umbrella-like structures visible along the Argyle streetscape adjacent. |
| 3 | Good Robot Brewing Company | 44.6553, -63.5860 | wrong-location | high | 44.65653, -63.59781 | Seed point is on trees beside a residential street/playground ~945m E of the venue (largest offset in this batch). Proposed = OSM POI "Good Robot Brewing" at 2736 Robie St; building confirmed, beer-garden lot not distinguishable in fall imagery. |
| 4 | The Bicycle Thief | 44.6440, -63.5668 | wrong-location | high | 44.64343, -63.56892 | Seed point is in open harbour water ~179m E of shore. Proposed = OSM POI "Bishop's Landing South", 1475 Lower Water St; complex confirmed with marina/boardwalk adjacent, patio furniture not visible (shadows/off-season). |
| 5 | Stillwell Beer Garden | 44.6464, -63.5726 | wrong-location | high | 44.64687, -63.57406 | Seed point is on the edge of a vacant gravel lot ~127m SE of 1672 Barrington. Proposed = address geocode (Marble Building). NAME/ADDRESS MISMATCH: 1672 Barrington is Stillwell (bar, small sidewalk patio); the Stillwell Beer Garden is on Spring Garden Rd. |
| 6 | The Old Triangle Irish Alehouse | 44.6469, -63.5725 | wrong-location | medium | 44.64756, -63.57227 | Seed point is on a mid-block rooftop ~76m S of the venue — smallest offset in batch but still the wrong building. Proposed = OSM POI "The Old Triangle Irish Pub", 5136 Prince St; Prince St frontage heavily shadowed, no furniture visible. |
| 7 | Gahan House | 44.6444, -63.5672 | wrong-location | high | 44.65018, -63.57289 | Seed point is in open harbour water ~786m S of the venue. Proposed = Historic Properties (1869 Upper Water St) geocode; warehouse complex confirmed, courtyard/boardwalk patio not distinguishable. Shares address with #10 — distinct patio points should be refined later. |
| 8 | Durty Nellys | 44.6463, -63.5718 | wrong-location | high | 44.64622, -63.57416 | Seed point is on the roof of a large modern building (convention-centre block) ~187m E of the venue. Proposed = OSM POI "Durty Nelly's Irish Pub", 1645 Argyle (corner Argyle/Sackville); street-edge deck structures visible nearby on Argyle. |
| 9 | Obladee Wine Bar | 44.6467, -63.5724 | wrong-location | high | 44.64612, -63.57365 | Seed point is on a rooftop/alley ~118m N of 1600 Barrington. Proposed = address geocode at the rounded-corner Barrington/Blowers building; Obladee uses a small sidewalk parklet — nothing visible off-season. |
| 10 | Salty's on the Waterfront | 44.6441, -63.5659 | wrong-location | high | 44.65018, -63.57289 | Seed point is in open harbour water ~874m S of the venue. Proposed = Historic Properties geocode (same address as #7); Salty's patio is on Privateers Wharf at the water's edge, roughly 30–50m E of the proposed point — refine with summer imagery. |
| 11 | Propeller Brewing Gottingen | 44.6521, -63.5812 | wrong-location | high | 44.65095, -63.58139 | Seed point is on a neighbouring roof ~129m N of the venue. Proposed = OSM POI "Propeller Brewing Company", 2015 Gottingen St; building confirmed, no patio furniture visible (fall imagery). |
| 12 | Two Doors Down | 44.6474, -63.5734 | wrong-location | high | 44.64495, -63.57254 | Seed point is on a commercial roof ~281m N of 1533 Barrington. Proposed = address geocode (Freemasons' Hall block); proposed point lies in deep tower shadow — image-unclear there; TDD's patio (if any) is sidewalk-level. |
| 13 | Cabin Coffee | 44.6465, -63.5750 | wrong-location | high | 44.64512, -63.57169 | Seed point is on the Scotiabank Centre roof ~304m NW of the venue. Proposed = OSM POI "Cabin Coffee", 1554 Hollis St; corner building confirmed, only a small sidewalk seating area expected — none visible. |
| 14 | Compass Distillers | 44.6453, -63.5685 | wrong-location | high | 44.64461, -63.57051 | Seed point is on a grassy waterfront park lawn ~177m E of the address. Proposed = geocode of 1496 Lower Water (Keith's Brewery Market courtyard). NAME/ADDRESS MISMATCH: Compass Distillers' distillery/bar is at 2533 Agricola St — verify which location is intended. |
| 15 | Wooden Monkey | 44.6463, -63.5730 | wrong-location | high | 44.64708, -63.57530 | Seed point is on an office building ~202m SE of the venue. Proposed = OSM POI "Wooden Monkey", 1707 Grafton St; block confirmed but frontage in deep shadow — no furniture visible. |
| 16 | The Pint Public House | 44.6458, -63.5712 | wrong-location | medium | 44.64535, -63.57420 | Seed point is on an active construction site ~243m E of Argyle St. Nominatim matched only the street (no housenumber), so proposed coords are interpolated from neighbouring Argyle civic numbers (1568=44.64527, 1645=44.64622) — low precision. Venue may no longer be operating; confirm before shipping. |
| 17 | Ristorante a Mano | 44.6468, -63.5737 | wrong-location | high | 44.64527, -63.57402 | Seed point is on a downtown rooftop ~172m N of 1568 Argyle. Proposed = address geocode (matches "Kingspier" retail at 1568 Argyle). NAME/ADDRESS MISMATCH: Ristorante a Mano is at Bishop's Landing, 1477 Lower Water St (~44.6435, -63.5690) — verify intended address. |

## Summary

- wrong-location: 17/17 (patio-visible: 0, patio-likely: 0, no-patio-visible: 0, image-unclear: 0)
- Every seed coordinate is 76–945m from its geocoded address; the seed data appears fabricated/approximate, not measured. Three points (#4, #7, #10) fall in open harbour water.
- Proposed coordinates: 8 are OSM POI matches by venue name (high trust: #2, #3, #4, #6, #8, #11, #13, #15); 8 are address geocodes (good trust); #16 is street-number interpolation (low trust).
- Four name/address mismatches need product-level decisions, not just coordinate fixes: #1 (Beer Garden vs Gastropub), #5 (Beer Garden is on Spring Garden Rd), #14 (Compass Distillers is on Agricola St), #17 (a Mano is at Bishop's Landing).
- Re-verify patio visibility with summer imagery or a second source — current Esri imagery for Halifax is autumn and patios are packed away.
