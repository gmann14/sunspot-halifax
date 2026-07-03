import type { VenueWithForecast, SunStatus } from '@/types'
import type { ExpressionSpecification } from 'mapbox-gl'

export const CLUSTER_STATUS_COUNTS = {
  sun: 'sun_count',
  shade: 'shade_count',
  unknown: 'unknown_count',
} as const

export const CLUSTER_STATUS_COLORS: Record<SunStatus, string> = {
  sun: '#F59E0B',
  partial_sun: '#D97706',
  shade: '#6B7280',
  unknown: '#D1D5DB',
}

export type VenueFeatureProperties = {
  id: string
  name: string
  status: SunStatus
  confidence: VenueWithForecast['patio_confidence']
}

export type VenueFeature = GeoJSON.Feature<GeoJSON.Point, VenueFeatureProperties>

export function venueToGeoJSON(venues: VenueWithForecast[]): GeoJSON.FeatureCollection<GeoJSON.Point, VenueFeatureProperties> {
  return {
    type: 'FeatureCollection',
    features: venues.map((v): VenueFeature => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [v.lng, v.lat] },
      properties: {
        id: v.id,
        name: v.name,
        status: v.current_status ?? 'unknown',
        confidence: v.patio_confidence,
      },
    })),
  }
}

function statusCountExpression(status: SunStatus): ExpressionSpecification {
  if (status === 'sun') {
    return ['case', ['in', ['get', 'status'], ['literal', ['sun', 'partial_sun']]], 1, 0]
  }
  return ['case', ['==', ['get', 'status'], status], 1, 0]
}

export function clusterStatusProperties(): Record<string, ['+', ExpressionSpecification]> {
  return {
    [CLUSTER_STATUS_COUNTS.sun]: ['+', statusCountExpression('sun')],
    [CLUSTER_STATUS_COUNTS.shade]: ['+', statusCountExpression('shade')],
    [CLUSTER_STATUS_COUNTS.unknown]: ['+', statusCountExpression('unknown')],
  }
}

export function dominantClusterStatusExpression(): ExpressionSpecification {
  const sun: ExpressionSpecification = ['get', CLUSTER_STATUS_COUNTS.sun]
  const shade: ExpressionSpecification = ['get', CLUSTER_STATUS_COUNTS.shade]
  const unknown: ExpressionSpecification = ['get', CLUSTER_STATUS_COUNTS.unknown]

  return [
    'case',
    ['all', ['>=', sun, shade], ['>=', sun, unknown]],
    'sun',
    ['>=', shade, unknown],
    'shade',
    'unknown',
  ]
}

export function clusterColorExpression(): ExpressionSpecification {
  return [
    'match',
    dominantClusterStatusExpression(),
    'sun',
    CLUSTER_STATUS_COLORS.sun,
    'shade',
    CLUSTER_STATUS_COLORS.shade,
    CLUSTER_STATUS_COLORS.unknown,
  ]
}

export function clusterSummaryExpression(): ExpressionSpecification {
  return [
    'concat',
    ['get', 'point_count_abbreviated'],
    '\n',
    dominantClusterStatusExpression(),
  ]
}
