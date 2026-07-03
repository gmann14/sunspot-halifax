/**
 * Precompute sun/shade forecasts for every venue, for every 15-minute
 * daylight slot, for a rolling window of months — and write them as static
 * JSON chunks the app serves with zero database.
 *
 * Inputs:
 *   - src/data/venues.json     (canonical venue list — edit, then re-run)
 *   - data/buildings.json      (footprints + heights — `pnpm fetch-buildings`)
 *   - data/canopy.json         (optional tree canopy obstructions — `pnpm fetch-canopy`)
 *
 * Output:
 *   - src/data/forecasts/YYYY-MM.json, one file per month:
 *       {
 *         month: "2026-06",
 *         generated_at: ISO,
 *         days: {
 *           "2026-06-11": {
 *             start: <epoch ms of first 15-min slot>,
 *             count: <number of slots>,
 *             venues: { "<slug>": "sssshhh..." }   // s=sun p=partial h=shade u=unknown
 *           }
 *         }
 *       }
 *
 *   Slots are contiguous: slot i starts at (start + i * 15 min). All venues
 *   share the same slot grid (sunrise→sunset for Halifax).
 *
 * Usage:
 *   pnpm precompute                       # default: current month + 12 months
 *   pnpm precompute -- --start 2026-06 --months 13
 *
 * Run `pnpm validate-forecasts` afterwards to cross-check the output.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import path from 'path'
import { generateDaySlots } from '../src/lib/suncalc-helpers'
import {
  prepareVenueContext,
  classifySlot,
  classifyPatioSlot,
  samplePatioPoints,
  type BuildingFootprint,
  type VenueObstructionContext,
} from '../src/lib/shadow-engine'
import { FORECAST_SLOT_MINUTES } from '../src/lib/constants'
import { loadCanopyFootprints } from './canopy-data'
import type { SunStatus } from '../src/types'

const ROOT = path.join(__dirname, '..')
const OUT_DIR = path.join(ROOT, 'src', 'data', 'forecasts')

interface VenueRow {
  slug: string
  lat: number
  lng: number
  sun_query_point: { type: string; coordinates: [number, number] }
  patio_polygon?: GeoJSON.Polygon | null
}

const STATUS_CHAR: Record<SunStatus, string> = {
  sun: 's',
  partial_sun: 'p',
  shade: 'h',
  unknown: 'u',
}

interface SinglePointContext {
  kind: 'point'
  venue: VenueRow
  pLat: number
  pLng: number
  ctx: VenueObstructionContext
}

interface PolygonContext {
  kind: 'polygon'
  venue: VenueRow
  points: [number, number][]
  contexts: VenueObstructionContext[]
}

type VenueContext = SinglePointContext | PolygonContext

function parseArgs(): { start: string; months: number } {
  const argv = process.argv.slice(2)
  const get = (flag: string): string | undefined => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const now = new Date()
  const defaultStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  const start = get('--start') ?? defaultStart
  const months = parseInt(get('--months') ?? '13', 10)
  if (!/^\d{4}-\d{2}$/.test(start) || isNaN(months) || months < 1) {
    console.error('Usage: precompute-forecasts.ts [--start YYYY-MM] [--months N]')
    process.exit(1)
  }
  return { start, months }
}

function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate()
}

async function main() {
  const { start, months } = parseArgs()

  const venuesJson = JSON.parse(
    readFileSync(path.join(ROOT, 'src', 'data', 'venues.json'), 'utf-8')
  ) as { venues: VenueRow[] }
  const buildingsJson = JSON.parse(
    readFileSync(path.join(ROOT, 'data', 'buildings.json'), 'utf-8')
  ) as { buildings: BuildingFootprint[] }

  const venues = venuesJson.venues
  const buildings = buildingsJson.buildings
  const canopy = loadCanopyFootprints()
  const obstructions = [...buildings, ...canopy]

  console.log(`Venues: ${venues.length}, buildings: ${buildings.length}, canopy: ${canopy.length}`)
  console.log(`Range: ${start} + ${months} months\n`)

  // Slot-independent obstruction context per venue (replaces buildings_within_radius)
  console.log('Preparing per-venue obstruction contexts...')
  const contexts: VenueContext[] = venues.map((v) => {
    const pLng = v.sun_query_point?.coordinates?.[0] ?? v.lng
    const pLat = v.sun_query_point?.coordinates?.[1] ?? v.lat
    if (v.patio_polygon) {
      const points = samplePatioPoints(v.patio_polygon)
      return {
        kind: 'polygon',
        venue: v,
        points,
        contexts: points.map(([lng, lat]) => prepareVenueContext(lat, lng, obstructions)),
      }
    }
    const ctx = prepareVenueContext(pLat, pLng, obstructions)
    return { kind: 'point', venue: v, pLat, pLng, ctx }
  })
  for (const context of contexts) {
    const lowCoverage = context.kind === 'polygon'
      ? context.contexts.length > 0 && context.contexts.every((ctx) => ctx.lowCoverage)
      : context.ctx.lowCoverage
    if (lowCoverage) {
      const ctx = context.kind === 'polygon' ? context.contexts[0] : context.ctx
      console.warn(
        `  WARNING: ${context.venue.slug} has <50% height coverage ` +
        `(${ctx.withHeightWithinRadius}/${ctx.totalWithinRadius}) — all slots will be 'unknown'`
      )
    }
  }

  mkdirSync(OUT_DIR, { recursive: true })

  const [startYear, startMonth] = start.split('-').map(Number)
  const generatedAt = new Date().toISOString()
  let totalSlots = 0

  for (let m = 0; m < months; m++) {
    const year = startYear + Math.floor((startMonth - 1 + m) / 12)
    const month1 = ((startMonth - 1 + m) % 12) + 1
    const monthKey = `${year}-${String(month1).padStart(2, '0')}`
    const days: Record<string, { start: number; count: number; venues: Record<string, string> }> = {}

    for (let day = 1; day <= daysInMonth(year, month1); day++) {
      const dayKey = `${monthKey}-${String(day).padStart(2, '0')}`
      // 16:00 UTC ≈ local solar noon in Halifax — unambiguous for SunCalc day selection
      const noonish = new Date(`${dayKey}T16:00:00Z`)
      const slots = generateDaySlots(noonish)
      if (slots.length === 0) continue

      const venueStatuses: Record<string, string> = {}
      for (const context of contexts) {
        let s = ''
        for (const slot of slots) {
          const status = context.kind === 'polygon'
            ? classifyPatioSlot(context.points, slot, context.contexts)
            : classifySlot(context.pLat, context.pLng, slot, context.ctx)
          s += STATUS_CHAR[status]
        }
        venueStatuses[context.venue.slug] = s
      }

      days[dayKey] = {
        start: slots[0].getTime(),
        count: slots.length,
        venues: venueStatuses,
      }
      totalSlots += slots.length * venues.length

      // Sanity: contiguous 15-min grid
      const expectedLast = slots[0].getTime() + (slots.length - 1) * FORECAST_SLOT_MINUTES * 60 * 1000
      if (slots[slots.length - 1].getTime() !== expectedLast) {
        throw new Error(`Non-contiguous slot grid on ${dayKey}`)
      }
    }

    const outPath = path.join(OUT_DIR, `${monthKey}.json`)
    writeFileSync(outPath, JSON.stringify({ month: monthKey, generated_at: generatedAt, days }))
    const sizeKb = (Buffer.byteLength(JSON.stringify({ month: monthKey, generated_at: generatedAt, days })) / 1024).toFixed(0)
    console.log(`  ${monthKey}: ${Object.keys(days).length} days → ${outPath} (${sizeKb} KB)`)
  }

  console.log(`\nDone. ${totalSlots.toLocaleString()} venue-slots computed.`)
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
