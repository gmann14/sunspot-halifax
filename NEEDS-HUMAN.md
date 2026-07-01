# Venues Needing Human Confirmation

Generated 2026-06-11 during the venue-data reconciliation (see `verification/agent-pass-{1,2,3}.md`).
The canonical venue list is `src/data/venues.json` (49 venues). Nothing below was silently dropped —
every flagged venue is still in the app (marked `estimated`) unless listed under "Removed from the list".

## Possibly closed — confirm before launch

| Venue | Issue |
|-------|-------|
| **The Pint Public House** (1575 Argyle St) | Agent pass 1 noted the venue "may no longer be operating" (seed point was on an active construction site; Nominatim has no POI for it). Pass 3 did see street-edge patio furniture on the Argyle sidewalk at the corrected point, but couldn't confirm which business it belongs to. Confirm the pub still operates; remove it if closed. |

## Patio existence doubtful — confirm a patio actually exists

| Venue | Issue |
|-------|-------|
| McDonald's (Scotia Square) | Mall food-court location; satellite shows no outdoor seating. A patio is unlikely. |
| McDonald's (Spring Garden) | No patio furniture visible on or adjacent to the building. |
| Tim Hortons (Spring Garden) | No patio visible; "typical no-patio Tims" per pass 3. |
| The Board Room Game Cafe | Upstairs cafe; pass 2 judged a patio unlikely. |
| The Dome | Nightclub; pass 2 saw no patio (the furnished rooftop ~35 m NW is likely the Stubborn Goat's). |

## Location / ownership ambiguity — street-level check recommended

| Venue | Issue |
|-------|-------|
| The Cable Wharf | Corrected point sits on the wharf deck, but the visible furniture may be tour-operator gear (Murphy's), not restaurant seating. |
| Tim Hortons (Barrington) | Red umbrellas on a terrace ~50 m NE may belong to this Tims, but ownership is unverified. Pass 3 said "don't move without confirming" — original coordinate kept. |
| Starbucks (Spring Garden) | Entire block under high-rise shadow in imagery; location and patio status unverifiable from satellite. |
| The Old Triangle Irish Alehouse | Block unreadable due to tower shadow in all imagery; patio is street-level on Prince St. Coordinate matches the 5136 Prince St geocode but was never visually confirmed. |
| The Brown Hound Public House | Imagery unclear (deep shadow). Coordinate updated to the OSM POI at 1450 Ironstone Lane. |
| Water Polo Restaurant | Likely a seasonal waterfront operation; pass 3 couldn't confirm venue identity. Coordinate kept at the OSM/Nominatim POI (1325 Lower Water St). |
| Sip 'N' Dine | Address uncertain — pass 2 called the street Gottingen, Nominatim reverse-geocodes the point to Brunswick St. Verify storefront and address. |
| Xena's Bread and Butter | Original pin was a geocoding artifact on a road intersection. Re-geocoded via Nominatim to 1996 Brunswick St — confirm on the ground. |

## Removed from the list — old seed venues not in the canonical 49

`scripts/seed-venues.ts` (deleted; see git history) contained 20 venues, of which 13 are NOT in the
canonical 49-venue list. They were dropped because the canonical list comes from the verified Google
Places bootstrap, and the seed coordinates for these were found to be fabricated (76–945 m off, some
in harbour water). If you want any of them back, add them to `src/data/venues.json` with confirmed
coordinates and run `pnpm precompute`. Corrected coordinates proposed by agent pass 1:

| Venue | Proposed coords (pass 1) | Notes |
|-------|--------------------------|-------|
| The Stubborn Goat Beer Garden | — | Separate waterfront venue (Salt Yard, Lower Water St); NOT the Grafton St gastropub which IS in the list. |
| Lot Six Bar & Restaurant | 44.64674, -63.57438 | OSM POI match, 1685 Argyle St. |
| Good Robot Brewing Company | 44.65653, -63.59781 | OSM POI match, 2736 Robie St (outside downtown bbox — buildings data doesn't cover it). |
| Stillwell Beer Garden | — | Seed address was Stillwell's bar (1672 Barrington); the Beer Garden is on Spring Garden Rd. Resolve which venue is intended. |
| Gahan House (Upper Water) | 44.65018, -63.57289 | Seed pointed at harbour water; Historic Properties geocode. The Nova Centre Gahan IS in the list. |
| Obladee Wine Bar | 44.64612, -63.57365 | Sidewalk parklet at 1600 Barrington St. |
| Salty's on the Waterfront | 44.65018, -63.57289 | Patio is on Privateers Wharf ~30–50 m E of geocode; refine with summer imagery. |
| Propeller Brewing Gottingen | 44.65095, -63.58139 | OSM POI match, 2015 Gottingen St. |
| Two Doors Down | 44.64495, -63.57254 | 1533 Barrington St; sidewalk-level patio if any. |
| Compass Distillers | — | Seed said 1496 Lower Water St, but the distillery/bar is at 2533 Agricola St. Resolve which location is intended. |
| Wooden Monkey | 44.64708, -63.57530 | OSM POI match, 1707 Grafton St. |
| Julep Kitchen & Cocktails | — | Never verified; seed coords unreliable. |
| Peculiar Burger | — | Never verified; seed coords unreliable. |
| Agricola Street Brasserie | — | 2540 Agricola St (outside downtown buildings bbox). |

## Data still missing (nice-to-have)

- OSM-backed metadata now provides hours for 23/49 venues and websites for 27/49. Ratings and price
  levels still exist only for the 7 venues that overlapped the old seed data; re-running a Google
  Places enrichment (needs an API key) or targeted manual verification would fill those remaining
  gaps without guessing.
- Local photo assets are wired for 47 venue records. The duplicate-brand branches without unique
  source photos remain null-safe: McDonald's (Spring Garden) and Tim Hortons (Barrington).
