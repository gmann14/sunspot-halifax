import { describe, expect, it } from 'vitest'
import type { VenueWithForecast } from '@/types'
import {
  CLUSTER_STATUS_COLORS,
  clusterColorExpression,
  clusterStatusProperties,
  clusterSummaryExpression,
  dominantClusterStatusExpression,
  venueToGeoJSON,
} from './map-clusters'

function makeVenue(id: string, status?: VenueWithForecast['current_status']): VenueWithForecast {
  return {
    id,
    name: id,
    slug: id,
    type: 'restaurant',
    lat: 44.65,
    lng: -63.57,
    sun_query_point: { type: 'Point', coordinates: [-63.57, 44.65] },
    patio_confidence: 'estimated',
    google_place_id: null,
    website: null,
    phone: null,
    rating: null,
    price_level: null,
    hours: null,
    patio_season_only: false,
    address: null,
    neighborhood: null,
    photos: null,
    last_verified_at: null,
    data_sources: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    current_status: status,
  }
}

describe('map cluster helpers', () => {
  it('keeps venue status on each GeoJSON feature so clusters can be recomputed when the time slider changes', () => {
    const geojson = venueToGeoJSON([
      makeVenue('sunny', 'sun'),
      makeVenue('mixed', 'partial_sun'),
      makeVenue('shady', 'shade'),
      makeVenue('pending'),
    ])

    expect(geojson.features.map((feature) => feature.properties.status)).toEqual([
      'sun',
      'partial_sun',
      'shade',
      'unknown',
    ])
  })

  it('builds Mapbox clusterProperties that count partial sun with sun for cluster dominance', () => {
    // Why: clusters should stay optimistic when any member has usable sun, and
    // the source-level expression is the fallback path when WebGL styling runs
    // outside React.
    // Mapbox evaluates these expressions inside its GeoJSON source; this test
    // locks the contract so cluster paint can safely rely on the count fields.
    expect(clusterStatusProperties()).toEqual({
      sun_count: ['+', ['case', ['in', ['get', 'status'], ['literal', ['sun', 'partial_sun']]], 1, 0]],
      shade_count: ['+', ['case', ['==', ['get', 'status'], 'shade'], 1, 0]],
      unknown_count: ['+', ['case', ['==', ['get', 'status'], 'unknown'], 1, 0]],
    })
  })

  it('colors and labels clusters from the dominant status count, with sun winning ties for useful optimism', () => {
    // Cluster styling has no React-visible DOM, so the expression itself is the
    // workflow surface: source updates recalculate counts, then paint/labels read them.
    const dominantStatus = dominantClusterStatusExpression()

    expect(dominantStatus).toEqual([
      'case',
      ['all', ['>=', ['get', 'sun_count'], ['get', 'shade_count']], ['>=', ['get', 'sun_count'], ['get', 'unknown_count']]],
      'sun',
      ['>=', ['get', 'shade_count'], ['get', 'unknown_count']],
      'shade',
      'unknown',
    ])
    expect(clusterColorExpression()).toEqual([
      'match',
      dominantStatus,
      'sun',
      CLUSTER_STATUS_COLORS.sun,
      'shade',
      CLUSTER_STATUS_COLORS.shade,
      CLUSTER_STATUS_COLORS.unknown,
    ])
    expect(clusterSummaryExpression()).toEqual([
      'concat',
      ['get', 'point_count_abbreviated'],
      '\n',
      dominantStatus,
    ])
  })
})
