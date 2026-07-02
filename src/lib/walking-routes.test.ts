import { describe, expect, it } from 'vitest'
import {
  buildOsrmTableUrl,
  formatWalkingRouteTime,
  parseOsrmTableRoutes,
  validateWalkingRouteInput,
  type WalkingRouteDestination,
} from './walking-routes'

const origin = { lat: 44.6476, lng: -63.5728 }
const destinations: WalkingRouteDestination[] = [
  { id: 'near', lat: 44.648, lng: -63.573 },
  { id: 'far', lat: 44.66, lng: -63.57 },
]

describe('walking route OSRM helpers', () => {
  it('builds one OSRM foot table request for all destinations', () => {
    // Why: the UI renders many venue cards at once, so batching protects the
    // routing provider and prevents a slow one-request-per-card workflow.
    const url = buildOsrmTableUrl('https://router.project-osrm.org', origin, destinations)

    expect(url).toContain('/table/v1/foot/-63.5728,44.6476;-63.573,44.648;-63.57,44.66')
    expect(url).toContain('sources=0')
    expect(url).toContain('destinations=1%3B2')
    expect(url).toContain('annotations=duration%2Cdistance')
  })

  it('parses routed walking durations and ignores unroutable destinations', () => {
    // Why: route providers can return partial rows; one missing route should
    // not prevent other venues from showing real walking times.
    const routes = parseOsrmTableRoutes(
      {
        code: 'Ok',
        durations: [[180, null]],
        distances: [[245.4, null]],
      },
      destinations
    )

    expect(routes.near).toEqual({
      venueId: 'near',
      durationMinutes: 3,
      distanceMeters: 245,
      source: 'osrm',
    })
    expect(routes.far).toBeUndefined()
  })

  it('rejects invalid coordinates before making provider requests', () => {
    // Why: the API route proxies user location input, so validation must stop
    // impossible coordinates before they reach the routing service.
    expect(validateWalkingRouteInput({ lat: 144, lng: -63 }, destinations)).toBe(
      'Invalid origin coordinate'
    )
    expect(validateWalkingRouteInput(origin, [])).toBe(
      'At least one destination is required'
    )
  })
})

describe('formatWalkingRouteTime', () => {
  it('prefers routed walking minutes over the straight-line fallback', () => {
    // Why: the visible ETA should prove the real routing result wins once the
    // provider returns, even if the fallback distance is still available.
    expect(
      formatWalkingRouteTime(
        { venueId: 'near', durationMinutes: 7, distanceMeters: 500, source: 'osrm' },
        80
      )
    ).toBe('7 min walk')
  })

  it('keeps the old fallback copy when routing is unavailable', () => {
    // Why: failures and timeouts must degrade to the known haversine behavior
    // instead of hiding walking time or surfacing a provider error in the UI.
    expect(formatWalkingRouteTime(undefined, 400)).toBe('5 min walk')
  })
})
