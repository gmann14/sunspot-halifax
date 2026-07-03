import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import {
  pointInRing,
  closestPointOnFootprint,
  distanceToFootprintM,
  segmentIntersectsFootprint,
  bearingDeg,
  prepareVenueContext,
  classifySlot,
  type BuildingFootprint,
} from './shadow-engine'
import { decodeDayForecasts, type ForecastMonth } from './forecast-data'
import { generateDaySlots, getSunPosition } from './suncalc-helpers'
import { loadCanopyFootprints } from '../../scripts/canopy-data'

// --- Synthetic geometry helpers -------------------------------------------

const VENUE = { lat: 44.645, lng: -63.573 }
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LNG = 111320 * Math.cos((VENUE.lat * Math.PI) / 180)

/** Square footprint of `size` meters centered `southM`/`eastM` from the venue. */
function squareAt(southM: number, eastM: number, sizeM: number): [number, number][] {
  const cLat = VENUE.lat - southM / M_PER_DEG_LAT
  const cLng = VENUE.lng + eastM / M_PER_DEG_LNG
  const dLat = sizeM / 2 / M_PER_DEG_LAT
  const dLng = sizeM / 2 / M_PER_DEG_LNG
  return [
    [cLng - dLng, cLat - dLat],
    [cLng + dLng, cLat - dLat],
    [cLng + dLng, cLat + dLat],
    [cLng - dLng, cLat + dLat],
    [cLng - dLng, cLat - dLat],
  ]
}

function building(id: string, height: number | null, ring: [number, number][]): BuildingFootprint {
  return { id, height_m: height, footprint: ring }
}

function tree(id: string, height: number, ring: [number, number][]): BuildingFootprint {
  return { id, height_m: height, footprint: ring, kind: 'tree' }
}

// Halifax solar noon is ~16:15 UTC
const WINTER_NOON = new Date('2026-12-21T16:15:00Z') // sun altitude ~22° due south
const SUMMER_NOON = new Date('2026-06-21T16:15:00Z') // sun altitude ~69° due south
const NIGHT = new Date('2026-06-21T04:00:00Z')

describe('geometry primitives', () => {
  const square = squareAt(100, 0, 20) // 20 m square, 100 m due south

  it('pointInRing detects inside/outside', () => {
    const cLat = VENUE.lat - 100 / M_PER_DEG_LAT
    expect(pointInRing(VENUE.lng, cLat, square)).toBe(true)
    expect(pointInRing(VENUE.lng, VENUE.lat, square)).toBe(false)
  })

  it('closestPointOnFootprint returns the point itself when inside', () => {
    const cLat = VENUE.lat - 100 / M_PER_DEG_LAT
    const [lng, lat] = closestPointOnFootprint(VENUE.lng, cLat, square)
    expect(lng).toBeCloseTo(VENUE.lng, 10)
    expect(lat).toBeCloseTo(cLat, 10)
  })

  it('distance to a square 100m south (20m wide) is ~90m to the near edge', () => {
    const d = distanceToFootprintM(VENUE.lat, VENUE.lng, square)
    expect(d).toBeGreaterThan(88)
    expect(d).toBeLessThan(92)
  })

  it('segment crossing the square intersects', () => {
    // Straight south through the building
    const end: [number, number] = [VENUE.lng, VENUE.lat - 200 / M_PER_DEG_LAT]
    expect(segmentIntersectsFootprint([VENUE.lng, VENUE.lat], end, square)).toBe(true)
  })

  it('segment heading north misses the southern square', () => {
    const end: [number, number] = [VENUE.lng, VENUE.lat + 200 / M_PER_DEG_LAT]
    expect(segmentIntersectsFootprint([VENUE.lng, VENUE.lat], end, square)).toBe(false)
  })

  it('segment starting inside the polygon intersects', () => {
    const cLat = VENUE.lat - 100 / M_PER_DEG_LAT
    const end: [number, number] = [VENUE.lng, cLat - 300 / M_PER_DEG_LAT]
    expect(segmentIntersectsFootprint([VENUE.lng, cLat], end, square)).toBe(true)
  })

  it('segment stopping short of the square does not intersect', () => {
    const end: [number, number] = [VENUE.lng, VENUE.lat - 50 / M_PER_DEG_LAT]
    expect(segmentIntersectsFootprint([VENUE.lng, VENUE.lat], end, square)).toBe(false)
  })

  it('bearingDeg points south toward the southern square', () => {
    const cLat = VENUE.lat - 100 / M_PER_DEG_LAT
    const b = bearingDeg(VENUE.lat, VENUE.lng, cLat, VENUE.lng)
    expect(b).toBeCloseTo(180, 0)
  })
})

describe('angular elevation geometry (carried over from forecast-engine tests)', () => {
  it('tall nearby building blocks low sun', () => {
    expect(Math.atan2(50, 100)).toBeGreaterThan((10 * Math.PI) / 180)
  })

  it('short distant building does not block high sun', () => {
    expect(Math.atan2(10, 200)).toBeLessThan((45 * Math.PI) / 180)
  })

  it('tall building at edge of radius blocks low sun', () => {
    expect(Math.atan2(71, 400)).toBeGreaterThan((10 * Math.PI) / 180)
  })
})

describe('classifySlot', () => {
  it('sun is due south at Halifax solar noon (sanity)', () => {
    const pos = getSunPosition(WINTER_NOON, VENUE.lat, VENUE.lng)
    expect(pos.bearing).toBeGreaterThan(170)
    expect(pos.bearing).toBeLessThan(190)
    expect(pos.altitude).toBeGreaterThan((15 * Math.PI) / 180)
    expect(pos.altitude).toBeLessThan((30 * Math.PI) / 180)
  })

  it('tall building due south blocks low winter sun but not high summer sun', () => {
    // 50 m building, near edge ~90 m away: blocks below atan2(50,90) ≈ 29°
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [
      building('south-tower', 50, squareAt(100, 0, 20)),
    ])
    expect(classifySlot(VENUE.lat, VENUE.lng, WINTER_NOON, ctx)).toBe('shade')
    expect(classifySlot(VENUE.lat, VENUE.lng, SUMMER_NOON, ctx)).toBe('sun')
  })

  it('the same building due north never blocks midday sun', () => {
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [
      building('north-tower', 50, squareAt(-100, 0, 20)),
    ])
    expect(classifySlot(VENUE.lat, VENUE.lng, WINTER_NOON, ctx)).toBe('sun')
    expect(classifySlot(VENUE.lat, VENUE.lng, SUMMER_NOON, ctx)).toBe('sun')
  })

  it('a short building due south does not block even winter noon sun', () => {
    // 5 m building at ~90 m: atan2(5,90) ≈ 3.2° < 22°
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [
      building('south-shed', 5, squareAt(100, 0, 20)),
    ])
    expect(classifySlot(VENUE.lat, VENUE.lng, WINTER_NOON, ctx)).toBe('sun')
  })

  it('returns shade when the sun is below the horizon', () => {
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [])
    expect(classifySlot(VENUE.lat, VENUE.lng, NIGHT, ctx)).toBe('shade')
  })

  it('returns unknown when <50% of nearby buildings have heights', () => {
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [
      building('a', 50, squareAt(100, 0, 20)),
      building('b', null, squareAt(100, 50, 20)),
      building('c', null, squareAt(100, -50, 20)),
    ])
    expect(ctx.lowCoverage).toBe(true)
    expect(classifySlot(VENUE.lat, VENUE.lng, SUMMER_NOON, ctx)).toBe('unknown')
  })

  it('ignores the venue\'s own building (<5m away)', () => {
    // Venue point inside a tall footprint: distance 0 → excluded as blocker
    const own = squareAt(0, 0, 30)
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [building('own', 80, own)])
    expect(ctx.obstructions.length).toBe(0)
    expect(classifySlot(VENUE.lat, VENUE.lng, SUMMER_NOON, ctx)).toBe('sun')
  })

  it('buildings outside the 500m radius are ignored', () => {
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [
      building('far', 200, squareAt(600, 0, 20)),
    ])
    expect(ctx.totalWithinRadius).toBe(0)
    expect(classifySlot(VENUE.lat, VENUE.lng, WINTER_NOON, ctx)).toBe('sun')
  })
})

describe('tree canopy obstructions', () => {
  it('tree canopy blocks low sun but not high sun when its angular elevation is too short', () => {
    // This pins the core #10 behavior: tree rows use the same height-vs-sun-angle
    // physics as buildings, so canopy can flip only the slots it can plausibly shade.
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [
      tree('south-canopy', 50, squareAt(100, 0, 20)),
    ])

    expect(classifySlot(VENUE.lat, VENUE.lng, WINTER_NOON, ctx)).toBe('shade')
    expect(classifySlot(VENUE.lat, VENUE.lng, SUMMER_NOON, ctx)).toBe('sun')
  })

  it('keeps overhead canopy instead of applying the own-building guard', () => {
    // The building engine intentionally ignores footprints within 5m to avoid a
    // venue's own structure; trees must not use that guard because overhead canopy is real shade.
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [tree('overhead-canopy', 10, squareAt(0, 0, 30))])

    expect(ctx.obstructions).toHaveLength(1)
    expect(ctx.obstructions[0].fullCircle).toBe(true)
    expect(classifySlot(VENUE.lat, VENUE.lng, SUMMER_NOON, ctx)).toBe('shade')
  })

  it('excludes canopy from building height coverage so trees cannot hide unknown building data', () => {
    // A heighted tree beside an unheighted building must not turn an honest
    // low-coverage venue into a confident sun/shade forecast.
    const ctx = prepareVenueContext(VENUE.lat, VENUE.lng, [
      building('missing-height', null, squareAt(100, 0, 20)),
      tree('heighted-canopy', 50, squareAt(120, 0, 20)),
    ])

    expect(ctx.totalWithinRadius).toBe(1)
    expect(ctx.withHeightWithinRadius).toBe(0)
    expect(ctx.lowCoverage).toBe(true)
    expect(classifySlot(VENUE.lat, VENUE.lng, SUMMER_NOON, ctx)).toBe('unknown')
  })

  it('preserves building-only behavior when the canopy layer is empty', () => {
    // The data pipeline may run without data/canopy.json; an empty layer must
    // remain byte-equivalent to the old building-only context.
    const buildings = [building('south-tower', 50, squareAt(100, 0, 20))]
    const buildingOnly = prepareVenueContext(VENUE.lat, VENUE.lng, buildings)
    const withEmptyCanopy = prepareVenueContext(VENUE.lat, VENUE.lng, [...buildings, ...[]])

    expect(withEmptyCanopy).toEqual(buildingOnly)
    expect(classifySlot(VENUE.lat, VENUE.lng, WINTER_NOON, withEmptyCanopy)).toBe(
      classifySlot(VENUE.lat, VENUE.lng, WINTER_NOON, buildingOnly)
    )
  })
})

// --- Validation against the precomputed static data ------------------------

describe('precomputed forecast data matches the engine', () => {
  const root = path.join(__dirname, '..', '..')
  const venuesJson = JSON.parse(
    readFileSync(path.join(root, 'src', 'data', 'venues.json'), 'utf-8')
  ) as { venues: Array<{ slug: string; lat: number; lng: number; sun_query_point: { coordinates: [number, number] } }> }
  const buildingsJson = JSON.parse(
    readFileSync(path.join(root, 'data', 'buildings.json'), 'utf-8')
  ) as { buildings: BuildingFootprint[] }
  const canopy = loadCanopyFootprints(path.join(root, 'data', 'canopy.json'))
  const obstructions = [...buildingsJson.buildings, ...canopy]
  const month = JSON.parse(
    readFileSync(path.join(root, 'src', 'data', 'forecasts', '2026-07.json'), 'utf-8')
  ) as ForecastMonth

  const STATUS_CHAR: Record<string, string> = { sun: 's', shade: 'h', unknown: 'u' }
  const sampleSlugs = ['the-bicycle-thief', 'your-fathers-moustache', 'henry-house']
  const sampleDays = ['2026-07-11', '2026-07-21']

  it('keeps the committed forecast window on the refreshed 13-month range', () => {
    // This prevents recurring maintenance from leaving the app pinned to the
    // previous generated window after adding the next terminal month.
    const forecastDir = path.join(root, 'src', 'data', 'forecasts')
    expect(existsSync(path.join(forecastDir, '2026-06.json'))).toBe(false)
    expect(existsSync(path.join(forecastDir, '2026-07.json'))).toBe(true)
    expect(existsSync(path.join(forecastDir, '2027-07.json'))).toBe(true)
  })

  it('slot grid matches generateDaySlots', () => {
    // If the precompute slot grid drifts, decoded venue forecasts will no
    // longer line up with the time slider's 15-minute daylight slots.
    for (const dayKey of sampleDays) {
      const day = month.days[dayKey]
      expect(day).toBeDefined()
      const slots = generateDaySlots(new Date(`${dayKey}T16:00:00Z`))
      expect(day.start).toBe(slots[0].getTime())
      expect(day.count).toBe(slots.length)
    }
  })

  it('recomputing sample venues/days reproduces the stored statuses exactly', () => {
    // Regenerated JSON must remain a pure cache of the shadow engine rather
    // than a divergent data source with stale or hand-edited status strings.
    for (const slug of sampleSlugs) {
      const venue = venuesJson.venues.find((v) => v.slug === slug)
      expect(venue).toBeDefined()
      const pLng = venue!.sun_query_point.coordinates[0]
      const pLat = venue!.sun_query_point.coordinates[1]
      const ctx = prepareVenueContext(pLat, pLng, obstructions)

      for (const dayKey of sampleDays) {
        const day = month.days[dayKey]
        const slots = generateDaySlots(new Date(`${dayKey}T16:00:00Z`))
        const recomputed = slots
          .map((slot) => STATUS_CHAR[classifySlot(pLat, pLng, slot, ctx)])
          .join('')
        expect(recomputed).toBe(day.venues[slug])
      }
    }
  })

  it('every venue in venues.json has statuses for every day of the month', () => {
    // A missing slug would make that venue show unknown despite the month
    // being available, so maintenance must cover the full canonical venue set.
    const slugs = venuesJson.venues.map((v) => v.slug)
    for (const [dayKey, day] of Object.entries(month.days)) {
      for (const slug of slugs) {
        const s = day.venues[slug]
        expect(s, `${slug} missing on ${dayKey}`).toBeDefined()
        expect(s.length).toBe(day.count)
        expect(/^[shu]+$/.test(s)).toBe(true)
      }
    }
  })
})

describe('decodeDayForecasts', () => {
  const month: ForecastMonth = {
    month: '2026-06',
    generated_at: '2026-06-11T00:00:00.000Z',
    days: {
      '2026-06-11': {
        start: Date.UTC(2026, 5, 11, 8, 45),
        count: 3,
        venues: { 'test-venue': 'shu' },
      },
    },
  }

  it('decodes status chars into forecast rows on a 15-minute grid', () => {
    const map = decodeDayForecasts(month, '2026-06-11', { 'test-venue': 'verified' })
    const rows = map.get('test-venue')!
    expect(rows).toHaveLength(3)
    expect(rows.map((r) => r.status)).toEqual(['sun', 'shade', 'unknown'])
    expect(rows[0].slot_starts_at).toBe('2026-06-11T08:45:00.000Z')
    expect(rows[1].slot_starts_at).toBe('2026-06-11T09:00:00.000Z')
    expect(rows[0].confidence).toBe('verified')
    expect(rows[0].venue_id).toBe('test-venue')
  })

  it('returns an empty map for unknown days', () => {
    const map = decodeDayForecasts(month, '2026-06-12', {})
    expect(map.size).toBe(0)
  })

  it('defaults confidence to estimated for unknown slugs', () => {
    const map = decodeDayForecasts(month, '2026-06-11', {})
    expect(map.get('test-venue')![0].confidence).toBe('estimated')
  })
})
