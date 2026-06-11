# Agent Pass 2 — Satellite Verification of Venues 18–34

**Source list note:** The task referenced `scripts/seed-venues.ts` as the 49-venue seed list, but that file contains only 20 venues. The actual 49-venue ordered list (name + coords, alphabetical) is `patio-verification.md` at the project root; venues 18–34 below are taken from that list, which matches the described count and ordering exactly.

**Imagery note:** The Esri World Imagery `export` endpoint returned HTTP 500 ("Error: bytes") for every request, so imagery was pulled from the same `World_Imagery` service via its tile endpoint at zoom 19 (zoom 20 returns "Map data not yet available" for Halifax), stitched and cropped to the identical bboxes (±0.0006 lng / ±0.0004 lat, 640×480; wider ±0.0012/±0.0008 retries where needed). Effective resolution ~0.15 m/px. Imagery appears to be from autumn (foliage colours, low sun, long building shadows) — several downtown blocks are heavily shadowed, and seasonal patios may have been packed away.

| # | Venue | Current lat,lng | Verdict | Confidence | Proposed lat,lng | Note |
|---|-------|-----------------|---------|------------|------------------|------|
| 18 | Listen | 44.6407468, -63.5705673 | no-patio-visible | low | | Center sits on the roof of the corner commercial building at Barrington & Morris, immediately east of the street — plausibly the right building, but no furniture, decking, or railings visible anywhere adjacent. A small street patio could be hidden or out of season. |
| 19 | McDonald's | 44.6503972, -63.576298 | no-patio-visible | medium | | Center falls in the deeply shadowed area within the Scotia Square complex (mall food-court location). No outdoor seating evident; a mall McDonald's having a patio is unlikely. Rooftop garden strips on Scotia Square are landscaping, not venue seating. |
| 20 | McDonald's | 44.6426729, -63.5791451 | no-patio-visible | medium | | Center on a mid-block commercial rooftop with HVAC units (Spring Garden Rd area). No patio furniture on or adjacent to the building. Coordinate looks plausibly on the right block. |
| 21 | Pane e Circo | 44.64359, -63.57601 | patio-likely | medium | 44.64366, -63.57612 | Center is at the NW corner of a modern complex with brown-paver roof terraces. A raised plaza/terrace with a distinctive circular feature (pergola/fountain ring) sits immediately NW of center at the building frontage — consistent with a courtyard patio. Individual furniture not resolvable. Proposed point centers that plaza. |
| 22 | Ristorante a Mano | 44.6437999, -63.5692951 | wrong-location | medium | 44.64385, -63.56865 | Point lands on the roof of the building wing on the Lower Water St side, ~50 m W of the Bishop's Landing interior courtyard (fountain + tree cluster clearly visible) and harbour boardwalk where a Mano and its terrace actually front. Proposed point is the courtyard edge; exact patio extent not resolvable in autumn imagery. |
| 23 | Salt + Ash Beach House | 44.6486583, -63.5717554 | patio-likely | low | | Center on a Queen's Marque building roof. Furnished rooftop terraces visible NE (green-roof courtyard and upper deck) appear to be residential/hotel amenities, not the venue. The venue's boardwalk-level patio side (SE, harbour walk) is in deep building shadow and cannot be assessed. |
| 24 | Sip 'N' Dine | 44.6501589, -63.5784089 | no-patio-visible | medium | 44.65016, -63.57836 | Center sits on the Gottingen St roadway (bike-lane markings visible) ~10 m W of the storefront block. Proposed point nudges it onto the building's street frontage. No patio furniture visible; area behind the building is parking. |
| 25 | Starbucks Coffee Company | 44.64261, -63.57806 | image-unclear | low | | Center is inside a deep high-rise shadow covering most of the block (Spring Garden/Park Lane area). Nothing can be distinguished at or around the point — sidewalk seating, if any, is unassessable from this imagery. |
| 26 | Steve-O-Reno's Cappuccino | 44.644218, -63.5754703 | no-patio-visible | low | | Center on a dark-roofed low building near a lawn/churchyard. Furnished rooftop decks ~50 m WSW are residential. No patio visible at the venue point itself; a small sidewalk patio could be hidden by shadow/season. |
| 27 | Sushi Jet | 44.6438606, -63.5802773 | no-patio-visible | low | | Center on the west edge of a large new white-roofed building beside the tree-lined street (Public Gardens side). A row of small dark objects along the sidewalk frontage could be planters or bistro furniture but is not clearly a patio. |
| 28 | Tawa Grill | 44.6444525, -63.5702983 | no-patio-visible | low | | Center on a white commercial roof just W of Barrington St, but a heavy tower shadow crosses the frontage. A small red awning is visible at the street edge nearby; no patio furniture discernible. |
| 29 | The Bicycle Thief | 44.6435577, -63.5684516 | patio-visible | high | 44.64362, -63.56830 | Dense rows of umbrellas/tables clearly visible on the harbour boardwalk immediately NE/E of center, along the marina edge of the Bishop's Landing building — consistent with the venue's well-known waterfront patio. Current point is on the building; proposed point centers the furniture rows. |
| 30 | The Board Room Game Cafe | 44.6408522, -63.5712508 | no-patio-visible | medium | | Center mid-roof of a long commercial block with rooftop skylight strips. No outdoor seating visible on any side. Upstairs cafe; a patio is unlikely. |
| 31 | The Brown Hound Public House | 44.6438064, -63.5704774 | image-unclear | low | | Center at the heavily shadowed NW corner of a large modern terraced complex. The stepped structures SE are building balconies/terraces; a small courtyard deck S of center has indistinct objects. Cannot confirm the venue's patio or even the exact storefront from this imagery. |
| 32 | The Cable Wharf | 44.649162, -63.5710913 | patio-likely | low | 44.64928, -63.57075 | Center sits at the wharf edge, essentially on the land/water boundary S of the Cable Wharf building. Clusters of objects (tables or tour-boat queue furniture) visible on the wharf deck E/SE of the building, plus red umbrellas on the boardwalk plaza ~60 m NW. Proposed point moves onto the furnished wharf deck; could be tour-operator gear rather than restaurant seating. |
| 33 | The Dome | 44.6475977, -63.5756169 | no-patio-visible | medium | | Center on a shadowed roof mid-block between Argyle and Grafton (Scotiabank Centre and Grand Parade confirm the location). A furnished rooftop patio is visible ~35 m NW on the Grafton St side — that is most likely the Stubborn Goat rooftop, not The Dome. The Dome (nightclub) shows no patio. |
| 34 | The Five Fishermen | 44.6479, -63.575366 | no-patio-visible | low | | Center on a shadowed rooftop on the W side of Argyle St facing the Grand Parade/St Paul's area — plausibly the right building. No patio visible; the block is largely in shadow and any sidewalk patio would be obscured. |

## Verdict counts

- patio-visible: 1 (#29)
- patio-likely: 3 (#21, #23, #32)
- no-patio-visible: 10 (#18, #19, #20, #24, #26, #27, #28, #30, #33, #34)
- image-unclear: 2 (#25, #31)
- wrong-location: 1 (#22)

## Most problematic

1. **#22 Ristorante a Mano** — coordinate is ~50 m W of the Bishop's Landing courtyard/boardwalk where the restaurant and terrace actually are; sun calculations from the current point would use the wrong building face.
2. **#32 The Cable Wharf** — point sits at the wharf edge on the land/water boundary; visible furniture nearby may be tour-operator gear, so the proposed correction needs ground-truthing.
3. **#25 Starbucks (Spring Garden)** — the entire block is under a high-rise shadow in the imagery; location and patio status are unverifiable from satellite and need a street-level check.
