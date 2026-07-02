import { haversineDistance, formatWalkingTime } from './venues'

export interface Coordinate {
  lat: number
  lng: number
}

export interface WalkingRouteDestination extends Coordinate {
  id: string
}

export interface WalkingRoute {
  venueId: string
  durationMinutes: number
  distanceMeters: number
  source: 'osrm'
}

export type WalkingRouteMap = Record<string, WalkingRoute>

export interface OsrmTableResponse {
  code?: string
  durations?: Array<Array<number | null> | null>
  distances?: Array<Array<number | null> | null>
}

const DEFAULT_ROUTE_TIMEOUT_MS = 6000

function isFiniteCoordinate(value: Coordinate): boolean {
  return (
    Number.isFinite(value.lat) &&
    Number.isFinite(value.lng) &&
    value.lat >= -90 &&
    value.lat <= 90 &&
    value.lng >= -180 &&
    value.lng <= 180
  )
}

export function validateWalkingRouteInput(
  origin: Coordinate,
  destinations: WalkingRouteDestination[]
): string | null {
  if (!isFiniteCoordinate(origin)) return 'Invalid origin coordinate'
  if (destinations.length === 0) return 'At least one destination is required'
  if (destinations.length > 50) return 'A maximum of 50 destinations is supported'
  if (destinations.some((destination) => !destination.id || !isFiniteCoordinate(destination))) {
    return 'Invalid destination coordinate'
  }
  return null
}

export function buildOsrmTableUrl(
  baseUrl: string,
  origin: Coordinate,
  destinations: WalkingRouteDestination[]
): string {
  const coordinates = [origin, ...destinations]
    .map((coordinate) => `${coordinate.lng},${coordinate.lat}`)
    .join(';')
  const destinationIndexes = destinations.map((_, index) => index + 1).join(';')
  const url = new URL(`/table/v1/foot/${coordinates}`, baseUrl)
  url.searchParams.set('sources', '0')
  url.searchParams.set('destinations', destinationIndexes)
  url.searchParams.set('annotations', 'duration,distance')
  return url.toString()
}

export function parseOsrmTableRoutes(
  response: OsrmTableResponse,
  destinations: WalkingRouteDestination[]
): WalkingRouteMap {
  if (response.code !== 'Ok') return {}

  const durationRow = response.durations?.[0]
  const distanceRow = response.distances?.[0]
  if (!durationRow || !distanceRow) return {}

  const routes: WalkingRouteMap = {}
  destinations.forEach((destination, index) => {
    const durationSeconds = durationRow[index]
    const distanceMeters = distanceRow[index]
    if (
      typeof durationSeconds !== 'number' ||
      typeof distanceMeters !== 'number' ||
      !Number.isFinite(durationSeconds) ||
      !Number.isFinite(distanceMeters)
    ) {
      return
    }

    routes[destination.id] = {
      venueId: destination.id,
      durationMinutes: Math.max(1, Math.ceil(durationSeconds / 60)),
      distanceMeters: Math.round(distanceMeters),
      source: 'osrm',
    }
  })

  return routes
}

export function formatWalkingRouteTime(
  route: WalkingRoute | undefined,
  fallbackDistanceMeters: number | undefined
): string | undefined {
  if (route) {
    return `${route.durationMinutes} min walk`
  }
  if (fallbackDistanceMeters === undefined) return undefined
  return formatWalkingTime(fallbackDistanceMeters)
}

export function fallbackWalkingDistance(
  origin: Coordinate | null | undefined,
  destination: Coordinate
): number | undefined {
  if (!origin) return undefined
  return haversineDistance(origin.lat, origin.lng, destination.lat, destination.lng)
}

export function routeRequestKey(
  origin: Coordinate,
  destinations: WalkingRouteDestination[]
): string {
  const roundedOrigin = `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}`
  const destinationKey = destinations
    .map((destination) => `${destination.id}:${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`)
    .join('|')
  return `${roundedOrigin}->${destinationKey}`
}

export function createAbortSignal(timeoutMs = DEFAULT_ROUTE_TIMEOUT_MS): {
  signal: AbortSignal
  cancel: () => void
} {
  const controller = new AbortController()
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  return {
    signal: controller.signal,
    cancel: () => {
      globalThis.clearTimeout(timeout)
      controller.abort()
    },
  }
}
