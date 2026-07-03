import { describe, it, expect } from 'vitest'
import { getCloudCoverForSlot, applyCloudCoverToForecasts, type CloudCoverMap } from './cloud-cover'
import type { VenueSunForecast } from '@/types'

function row(iso: string, status: VenueSunForecast['status']): VenueSunForecast {
  return {
    id: `t-${iso}`,
    venue_id: 'test',
    slot_starts_at: iso,
    computed_at: iso,
    status,
    confidence: 'estimated',
  }
}

describe('getCloudCoverForSlot', () => {
  it('maps a UTC instant to the Halifax local hour key', () => {
    // June → ADT (UTC-3): 15:30Z = 12:30 local → key 12:00
    const map: CloudCoverMap = new Map([['2026-06-11T12:00', 85]])
    expect(getCloudCoverForSlot(map, new Date('2026-06-11T15:30:00Z'))).toBe(85)
  })

  it('returns null when the hour is missing', () => {
    const map: CloudCoverMap = new Map()
    expect(getCloudCoverForSlot(map, new Date('2026-06-11T15:30:00Z'))).toBeNull()
  })

  it('handles standard time (AST, UTC-4) in winter', () => {
    // December → AST: 16:10Z = 12:10 local → key 12:00
    const map: CloudCoverMap = new Map([['2026-12-21T12:00', 40]])
    expect(getCloudCoverForSlot(map, new Date('2026-12-21T16:10:00Z'))).toBe(40)
  })
})

describe('applyCloudCoverToForecasts', () => {
  // 15:00Z–15:45Z = 12:00–12:45 ADT on June 11
  const forecasts = [
    row('2026-06-11T15:00:00.000Z', 'sun'),
    row('2026-06-11T15:15:00.000Z', 'partial_sun'),
    row('2026-06-11T16:00:00.000Z', 'sun'), // 13:00 local
    row('2026-06-11T16:15:00.000Z', 'shade'),
    row('2026-06-11T17:00:00.000Z', 'unknown'), // 14:00 local
  ]

  it('flips sun, partial sun, and unknown slots to shade when cover ≥ 80%', () => {
    // Why: the live weather override is a whole-patio trust boundary; overcast
    // should hide clear-sky partial sun just as it hides clear-sky full sun.
    const map: CloudCoverMap = new Map([
      ['2026-06-11T12:00', 95],
      ['2026-06-11T13:00', 20],
      ['2026-06-11T14:00', 80],
    ])
    const out = applyCloudCoverToForecasts(forecasts, map)
    expect(out.map((f) => f.status)).toEqual(['shade', 'shade', 'sun', 'shade', 'shade'])
  })

  it('leaves forecasts untouched when the map is empty', () => {
    const out = applyCloudCoverToForecasts(forecasts, new Map())
    expect(out).toBe(forecasts)
  })

  it('leaves forecasts untouched below the threshold', () => {
    const map: CloudCoverMap = new Map([
      ['2026-06-11T12:00', 79],
      ['2026-06-11T13:00', 0],
    ])
    const out = applyCloudCoverToForecasts(forecasts, map)
    expect(out.map((f) => f.status)).toEqual(['sun', 'partial_sun', 'sun', 'shade', 'unknown'])
  })
})
