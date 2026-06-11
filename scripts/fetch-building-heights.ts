/**
 * Build the static building dataset: data/buildings.json
 *
 * Reads the 782 raw footprints from data/halifax_buildings.csv (Overture/OSM
 * Phase-0 export) and enriches missing heights from OpenStreetMap via the
 * Overpass API, replicating the logic the old Supabase `enrich-heights.ts`
 * script used:
 *
 *   1. Keep the CSV height when present
 *   2. Else match the nearest OSM building centroid within 20 m and use:
 *        a. its explicit `height` tag, else
 *        b. `building:levels` * 3.5 m, else
 *        c. default 3 levels * 3.5 m = 10.5 m
 *   3. Buildings with no OSM match within 20 m keep height_m = null
 *      (they are excluded from shading, same as the old PostGIS query
 *      which filtered `WHERE height_m IS NOT NULL`)
 *
 * MULTIPOLYGON rows are skipped (same as the old import-buildings.ts),
 * leaving 780 polygons.
 *
 * Run: pnpm fetch-buildings   (or: npx tsx scripts/fetch-building-heights.ts)
 * Then: pnpm precompute       to regenerate the forecast JSON.
 */

import { readFileSync, writeFileSync } from 'fs'
import path from 'path'

const CSV_PATH = path.join(__dirname, '..', 'data', 'halifax_buildings.csv')
const OUT_PATH = path.join(__dirname, '..', 'data', 'buildings.json')

// Halifax downtown bounding box (same as the old enrich-heights.ts)
const BBOX = { south: 44.635, west: -63.59, north: 44.66, east: -63.56 }

const DEFAULT_LEVELS = 3
const METERS_PER_LEVEL = 3.5
const MAX_MATCH_DISTANCE_M = 20

const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

interface OSMBuilding {
  lat: number
  lng: number
  height_m: number
  explicit: boolean
}

export interface BuildingRecord {
  id: string
  name: string | null
  height_m: number | null
  height_source: 'csv' | 'osm' | null
  footprint: [number, number][] // outer ring, [lng, lat], closed
}

function parseCSVLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === ',' && !inQuotes) {
      fields.push(current)
      current = ''
    } else {
      current += char
    }
  }
  fields.push(current)
  return fields
}

/** Parse the outer ring of a WKT POLYGON into [lng, lat] pairs. */
function parsePolygonOuterRing(wkt: string): [number, number][] | null {
  const match = wkt.match(/^POLYGON\s*\(\(([^)]+)\)/)
  if (!match) return null
  const ring = match[1].split(',').map((pair) => {
    const [lng, lat] = pair.trim().split(/\s+/).map(Number)
    return [lng, lat] as [number, number]
  })
  if (ring.some(([lng, lat]) => isNaN(lng) || isNaN(lat))) return null
  return ring
}

/** Planar polygon area centroid (matches PostGIS ST_Centroid for geometry). */
export function polygonCentroid(ring: [number, number][]): [number, number] {
  let area = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[i + 1]
    const cross = x1 * y2 - x2 * y1
    area += cross
    cx += (x1 + x2) * cross
    cy += (y1 + y2) * cross
  }
  area /= 2
  if (Math.abs(area) < 1e-12) {
    // Degenerate: fall back to vertex average
    const n = ring.length - 1
    const sx = ring.slice(0, n).reduce((s, p) => s + p[0], 0)
    const sy = ring.slice(0, n).reduce((s, p) => s + p[1], 0)
    return [sx / n, sy / n]
  }
  return [cx / (6 * area), cy / (6 * area)]
}

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

async function fetchOSMBuildings(): Promise<OSMBuilding[]> {
  const query = `
[out:json][timeout:120];
(
  way["building"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  relation["building"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
);
out center;
`

  console.log('Fetching buildings from Overpass API...')
  let response: Response | null = null
  for (const url of OVERPASS_URLS) {
    console.log(`  Trying ${url}...`)
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'SunSpotHalifax/1.0 (building height enrichment)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(120_000),
      })
      if (response.ok) {
        console.log(`  Success from ${url}`)
        break
      }
      console.log(`  Failed (${response.status}), trying next mirror...`)
    } catch (err) {
      console.log(`  Error: ${err instanceof Error ? err.message : err}, trying next mirror...`)
    }
  }

  if (!response?.ok) {
    throw new Error('All Overpass API mirrors failed')
  }

  const data = (await response.json()) as {
    elements: Array<{
      id: number
      center?: { lat: number; lon: number }
      lat?: number
      lon?: number
      tags?: Record<string, string>
    }>
  }

  console.log(`  Received ${data.elements.length} building elements from OSM`)

  const buildings: OSMBuilding[] = []
  for (const el of data.elements) {
    const lat = el.center?.lat ?? el.lat
    const lng = el.center?.lon ?? el.lon
    if (lat == null || lng == null) continue

    const tags = el.tags ?? {}
    let height_m: number | null = null
    let explicit = false

    if (tags['height']) {
      const parsed = parseFloat(tags['height'].replace(/\s*m$/, ''))
      if (!isNaN(parsed) && parsed > 0) {
        height_m = parsed
        explicit = true
      }
    }
    if (height_m == null && tags['building:levels']) {
      const levels = parseFloat(tags['building:levels'])
      if (!isNaN(levels) && levels > 0) {
        height_m = levels * METERS_PER_LEVEL
        explicit = true
      }
    }
    if (height_m == null) {
      height_m = DEFAULT_LEVELS * METERS_PER_LEVEL
    }

    buildings.push({ lat, lng, height_m, explicit })
  }

  const explicitCount = buildings.filter((b) => b.explicit).length
  console.log(
    `  ${explicitCount} have explicit height/levels, ${buildings.length - explicitCount} using default ${DEFAULT_LEVELS} levels`
  )
  return buildings
}

async function main() {
  const csv = readFileSync(CSV_PATH, 'utf-8')
  const lines = csv.split('\n').filter((l) => l.trim().length > 0)
  const dataLines = lines.slice(1) // skip header

  const records: BuildingRecord[] = []
  let skipped = 0

  for (const line of dataLines) {
    const fields = parseCSVLine(line)
    if (fields.length < 5) {
      skipped++
      continue
    }
    const [id, name, heightStr, footprintWkt] = fields
    if (!footprintWkt || !footprintWkt.startsWith('POLYGON')) {
      skipped++ // MULTIPOLYGON etc. — same skip rule as old import-buildings.ts
      continue
    }
    const ring = parsePolygonOuterRing(footprintWkt)
    if (!ring || ring.length < 4) {
      skipped++
      continue
    }
    const height = heightStr && heightStr.trim() !== '' ? parseFloat(heightStr) : null

    records.push({
      id,
      name: name || null,
      height_m: height != null && !isNaN(height) ? height : null,
      height_source: height != null && !isNaN(height) ? 'csv' : null,
      footprint: ring,
    })
  }

  console.log(`Parsed ${records.length} polygon footprints (skipped ${skipped})`)

  const osmBuildings = await fetchOSMBuildings()

  let matched = 0
  let unmatched = 0
  let alreadyHadHeight = 0

  for (const rec of records) {
    if (rec.height_m != null) {
      alreadyHadHeight++
      continue
    }
    const [clng, clat] = polygonCentroid(rec.footprint)

    let bestDist = Infinity
    let bestOSM: OSMBuilding | null = null
    for (const osm of osmBuildings) {
      const d = haversineM(clat, clng, osm.lat, osm.lng)
      if (d < bestDist) {
        bestDist = d
        bestOSM = osm
      }
    }

    if (bestOSM && bestDist <= MAX_MATCH_DISTANCE_M) {
      rec.height_m = bestOSM.height_m
      rec.height_source = 'osm'
      matched++
    } else {
      unmatched++
    }
  }

  const withHeight = records.filter((r) => r.height_m != null).length
  console.log(`\nHeights: ${alreadyHadHeight} from CSV, ${matched} matched from OSM, ${unmatched} unmatched (null)`)
  console.log(`Coverage: ${withHeight}/${records.length} (${((withHeight / records.length) * 100).toFixed(1)}%)`)

  const out = {
    generated_at: new Date().toISOString(),
    source: 'data/halifax_buildings.csv (Overture/OSM Phase-0 export) + OSM Overpass height enrichment',
    count: records.length,
    buildings: records,
  }
  writeFileSync(OUT_PATH, JSON.stringify(out))
  console.log(`\nWrote ${OUT_PATH}`)
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
