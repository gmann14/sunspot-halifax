/**
 * Validate the precomputed forecast JSON against the shadow engine, two ways:
 *
 *  1. CONSISTENCY — re-run the engine for sample venues/days and require the
 *     stored status strings to match exactly (catches encoding/grid bugs).
 *
 *  2. INDEPENDENT CROSS-CHECK — recompute sample slots with a completely
 *     different obstruction algorithm (dense point-sampling along the sun
 *     ray + point-in-polygon, instead of segment intersection) and require
 *     the same sun/shade verdicts. This guards against geometry bugs in the
 *     PostGIS → TypeScript port.
 *
 * Run: pnpm validate-forecasts [-- --days 2026-07-11,2026-12-21 --venues 5]
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'
import { generateDaySlots, getSunPosition, projectPoint } from '../src/lib/suncalc-helpers'
import {
  prepareVenueContext,
  classifySlot,
  pointInRing,
  distanceToFootprintM,
  type BuildingFootprint,
} from '../src/lib/shadow-engine'
import { BUILDING_QUERY_RADIUS_M, MIN_HEIGHT_COVERAGE } from '../src/lib/constants'
import { loadCanopyFootprints } from './canopy-data'

const ROOT = path.join(__dirname, '..')
const STATUS_CHAR: Record<string, string> = { sun: 's', shade: 'h', unknown: 'u' }

interface VenueRow {
  slug: string
  lat: number
  lng: number
  sun_query_point: { coordinates: [number, number] }
}

interface ForecastDay {
  start: number
  count: number
  venues: Record<string, string>
}

/**
 * Independent classification: sample the 500 m sun ray every 0.25 m and test
 * each sample point against every nearby footprint with point-in-polygon.
 * An obstruction blocks if any ray sample lands inside it AND its angular
 * elevation (atan2(height, closest-distance)) exceeds the sun altitude.
 */
function classifyByRaySampling(
  lat: number,
  lng: number,
  slot: Date,
  buildings: { b: BuildingFootprint; distance: number }[],
  lowCoverage: boolean
): string {
  const sun = getSunPosition(slot, lat, lng)
  if (sun.altitude <= 0) return 'h'
  if (lowCoverage) return 'u'

  const [endLng, endLat] = projectPoint(lat, lng, sun.bearing, BUILDING_QUERY_RADIUS_M)
  const STEPS = 2000 // every 0.25 m

  for (const { b, distance } of buildings) {
    const kind = b.kind ?? 'building'
    if (b.height_m == null) continue
    if (kind === 'building' && distance <= 5) continue
    if (Math.atan2(b.height_m, distance) <= sun.altitude) continue

    // bbox of the footprint for cheap rejection
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const [x, y] of b.footprint) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }

    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS
      const x = lng + (endLng - lng) * t
      const y = lat + (endLat - lat) * t
      if (x < minX || x > maxX || y < minY || y > maxY) continue
      if (pointInRing(x, y, b.footprint)) return 'h'
    }
  }
  return 's'
}

function parseArgs() {
  const argv = process.argv.slice(2)
  const get = (flag: string) => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  return {
    days: (get('--days') ?? '2026-07-11,2026-09-15,2026-12-21').split(','),
    venueCount: parseInt(get('--venues') ?? '6', 10),
  }
}

async function main() {
  const { days, venueCount } = parseArgs()

  const venues = (
    JSON.parse(readFileSync(path.join(ROOT, 'src', 'data', 'venues.json'), 'utf-8')) as {
      venues: VenueRow[]
    }
  ).venues
  const buildings = (
    JSON.parse(readFileSync(path.join(ROOT, 'data', 'buildings.json'), 'utf-8')) as {
      buildings: BuildingFootprint[]
    }
  ).buildings
  const canopy = loadCanopyFootprints()
  const obstructions = [...buildings, ...canopy]

  const forecastDir = path.join(ROOT, 'src', 'data', 'forecasts')
  const monthFiles = readdirSync(forecastDir).filter((f) => f.endsWith('.json'))
  console.log(
    `Forecast chunks: ${monthFiles.length} months in src/data/forecasts/ ` +
      `(buildings: ${buildings.length}, canopy: ${canopy.length})`
  )

  // Spread sample venues across the list
  const step = Math.max(1, Math.floor(venues.length / venueCount))
  const sampleVenues = venues.filter((_, i) => i % step === 0).slice(0, venueCount)

  let slotsChecked = 0
  let consistencyMismatches = 0
  let crossCheckMismatches = 0
  const mismatchDetails: string[] = []

  for (const venue of sampleVenues) {
    const pLng = venue.sun_query_point?.coordinates?.[0] ?? venue.lng
    const pLat = venue.sun_query_point?.coordinates?.[1] ?? venue.lat
    const ctx = prepareVenueContext(pLat, pLng, obstructions)

    // Pre-filter buildings for the sampling cross-check (independent distance pass)
    const nearby = obstructions
      .map((b) => ({ b, distance: distanceToFootprintM(pLat, pLng, b.footprint) }))
      .filter(({ distance }) => distance <= BUILDING_QUERY_RADIUS_M)
    const nearbyBuildings = nearby.filter(({ b }) => (b.kind ?? 'building') === 'building')
    const withHeight = nearbyBuildings.filter(({ b }) => b.height_m != null).length
    const lowCoverage =
      nearbyBuildings.length > 0 && withHeight / nearbyBuildings.length < MIN_HEIGHT_COVERAGE

    for (const dayKey of days) {
      const monthKey = dayKey.slice(0, 7)
      const monthPath = path.join(forecastDir, `${monthKey}.json`)
      let day: ForecastDay | undefined
      try {
        day = (JSON.parse(readFileSync(monthPath, 'utf-8')) as { days: Record<string, ForecastDay> })
          .days[dayKey]
      } catch {
        console.warn(`  (skipping ${dayKey} — month ${monthKey} not precomputed)`)
        continue
      }
      if (!day) continue

      const slots = generateDaySlots(new Date(`${dayKey}T16:00:00Z`))
      const stored = day.venues[venue.slug]

      if (day.start !== slots[0].getTime() || day.count !== slots.length) {
        consistencyMismatches++
        mismatchDetails.push(`${dayKey}: slot grid mismatch`)
        continue
      }

      for (let i = 0; i < slots.length; i++) {
        slotsChecked++
        const engine = STATUS_CHAR[classifySlot(pLat, pLng, slots[i], ctx)]
        if (engine !== stored[i]) {
          consistencyMismatches++
          mismatchDetails.push(
            `CONSISTENCY ${venue.slug} ${slots[i].toISOString()}: stored=${stored[i]} engine=${engine}`
          )
        }
        const sampled = classifyByRaySampling(pLat, pLng, slots[i], nearby, lowCoverage)
        if (sampled !== engine) {
          crossCheckMismatches++
          mismatchDetails.push(
            `CROSS-CHECK ${venue.slug} ${slots[i].toISOString()}: engine=${engine} sampled=${sampled}`
          )
        }
      }
    }
    console.log(`  ${venue.slug}: ok (${ctx.obstructions.length} potential blockers)`)
  }

  console.log(`\nChecked ${slotsChecked} venue-slots across ${sampleVenues.length} venues / ${days.length} days`)
  console.log(`Consistency mismatches (stored vs engine):     ${consistencyMismatches}`)
  console.log(`Cross-check mismatches (engine vs sampling):   ${crossCheckMismatches}`)

  for (const d of mismatchDetails.slice(0, 20)) console.log('  ' + d)

  // The sampling method can miss razor-thin corner clips (<0.25 m) — allow a
  // tiny disagreement rate there, but stored-vs-engine must match exactly.
  const crossCheckRate = slotsChecked > 0 ? crossCheckMismatches / slotsChecked : 0
  if (consistencyMismatches > 0 || crossCheckRate > 0.005) {
    console.error('\nVALIDATION FAILED')
    process.exit(1)
  }
  console.log('\nVALIDATION PASSED')
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
