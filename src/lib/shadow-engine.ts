/**
 * Pure-TypeScript port of the sun/shade classification engine.
 *
 * This replaces the two Supabase PostGIS RPCs the old forecast engine used:
 *
 *   - buildings_within_radius(point, 500)  → prepareVenueContext()
 *     (geodesic point-to-footprint distance ≤ radius)
 *   - ray_intersecting_buildings(point, rayEnd, 500) → classifySlot()
 *     (planar segment/polygon intersection in degree space — the same space
 *     PostGIS used for ST_Intersects on GEOMETRY(Polygon, 4326) — plus the
 *     geodesic distance to the footprint's closest point, mirroring
 *     ST_Distance(geography, ST_ClosestPoint(footprint, point)::geography))
 *
 * Algorithm per spec (identical to the old src/lib/forecast-engine.ts):
 *   1. Get sun azimuth + altitude from SunCalc
 *   2. If sun below horizon → shade
 *   3. If <50% of buildings within 500 m have heights → unknown
 *   4. Build a 500 m sun ray from the patio point along the sun bearing
 *   5. Find obstructions whose footprint intersects the ray
 *   6. If any has atan2(height, distance) > sun altitude → shade
 *   7. Otherwise → sun
 *
 * Only 780 polygons × 49 venues — fast enough to precompute a full year.
 * Cloud cover is NOT part of this engine; the live overcast override is
 * applied client-side (see src/lib/cloud-cover.ts).
 */

import { getSunPosition, projectPoint } from './suncalc-helpers'
import { haversineDistance } from './venues'
import {
  BUILDING_QUERY_RADIUS_M,
  FULL_SUN_MIN_FRACTION,
  MIN_HEIGHT_COVERAGE,
  PATIO_MAX_SAMPLE_POINTS,
  PATIO_SAMPLE_SPACING_M,
  SHADE_MAX_FRACTION,
} from './constants'
import type { SunStatus } from '@/types'

export interface BuildingFootprint {
  id: string
  height_m: number | null
  /** Outer ring, [lng, lat] pairs, closed (first point === last point) */
  footprint: [number, number][]
  /** Absent means a normal building; tree canopy is obstruction-only. */
  kind?: 'building' | 'tree'
}

export interface Obstruction {
  id: string
  kind: 'building' | 'tree'
  height_m: number
  distance_m: number
  /** Pre-computed atan2(height_m, distance_m) in radians */
  angularElevation: number
  /** Bearing window (compass degrees) the footprint subtends from the patio */
  bearingMin: number
  bearingMax: number
  /** True when the footprint surrounds the patio point (or subtends ≥180°) */
  fullCircle: boolean
  ring: [number, number][]
}

export interface VenueObstructionContext {
  /** All buildings within BUILDING_QUERY_RADIUS_M (coverage denominator) */
  totalWithinRadius: number
  /** ...of which have a known height (coverage numerator) */
  withHeightWithinRadius: number
  /** True when height coverage < MIN_HEIGHT_COVERAGE → every daylight slot is 'unknown' */
  lowCoverage: boolean
  /** Potential blockers: height known, >5 m from the patio point */
  obstructions: Obstruction[]
}

type LngLat = [number, number]

// --- Planar geometry in degree space (matches PostGIS GEOMETRY ops on SRID 4326) ---

/** Closest point on segment AB to point P (planar). */
function closestPointOnSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number
): [number, number] {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return [ax, ay]
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq
  t = Math.max(0, Math.min(1, t))
  return [ax + t * dx, ay + t * dy]
}

/** Even-odd ray-crossing point-in-polygon test (boundary points may go either way). */
export function pointInRing(px: number, py: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/**
 * Closest point of a polygon (outer ring) to a point, in degree space —
 * replicates ST_ClosestPoint(footprint, point): if the point is inside the
 * polygon the closest point is the point itself (distance 0).
 * Returns [lng, lat].
 */
export function closestPointOnFootprint(
  lng: number,
  lat: number,
  ring: [number, number][]
): [number, number] {
  if (pointInRing(lng, lat, ring)) return [lng, lat]

  let best: [number, number] = ring[0]
  let bestDistSq = Infinity
  // Scale lng by cos(lat) when measuring so the "closest" vertex in degree
  // space doesn't get skewed; PostGIS picks the closest point in raw degree
  // space, but for the tiny footprint segments involved the difference is
  // sub-centimetre. We use locally-corrected space for better accuracy.
  const k = Math.cos((lat * Math.PI) / 180)
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[i + 1]
    const [cx, cy] = closestPointOnSegment(lng * k, lat, ax * k, ay, bx * k, by)
    const dSq = (cx - lng * k) ** 2 + (cy - lat) ** 2
    if (dSq < bestDistSq) {
      bestDistSq = dSq
      best = [cx / k, cy]
    }
  }
  return best
}

/** Geodesic distance (m) from a point to a building footprint. */
export function distanceToFootprintM(
  lat: number,
  lng: number,
  ring: [number, number][]
): number {
  const [clng, clat] = closestPointOnFootprint(lng, lat, ring)
  return haversineDistance(lat, lng, clat, clng)
}

/** Orientation of ordered triplet (planar). */
function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const v = (by - ay) * (cx - bx) - (bx - ax) * (cy - by)
  if (v > 0) return 1
  if (v < 0) return -1
  return 0
}

function onSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  return (
    Math.min(ax, bx) <= px && px <= Math.max(ax, bx) &&
    Math.min(ay, by) <= py && py <= Math.max(ay, by)
  )
}

/** Segment-segment intersection including touching/collinear-overlap cases. */
function segmentsIntersect(
  p1x: number, p1y: number, p2x: number, p2y: number,
  p3x: number, p3y: number, p4x: number, p4y: number
): boolean {
  const o1 = orient(p1x, p1y, p2x, p2y, p3x, p3y)
  const o2 = orient(p1x, p1y, p2x, p2y, p4x, p4y)
  const o3 = orient(p3x, p3y, p4x, p4y, p1x, p1y)
  const o4 = orient(p3x, p3y, p4x, p4y, p2x, p2y)

  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(p1x, p1y, p2x, p2y, p3x, p3y)) return true
  if (o2 === 0 && onSegment(p1x, p1y, p2x, p2y, p4x, p4y)) return true
  if (o3 === 0 && onSegment(p3x, p3y, p4x, p4y, p1x, p1y)) return true
  if (o4 === 0 && onSegment(p3x, p3y, p4x, p4y, p2x, p2y)) return true
  return false
}

/**
 * Does segment A→B intersect the polygon (boundary or interior)?
 * Replicates ST_Intersects(footprint, ray_line) in degree space.
 */
export function segmentIntersectsFootprint(
  a: [number, number],
  b: [number, number],
  ring: [number, number][]
): boolean {
  for (let i = 0; i < ring.length - 1; i++) {
    if (
      segmentsIntersect(
        a[0], a[1], b[0], b[1],
        ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1]
      )
    ) {
      return true
    }
  }
  // Segment entirely inside the polygon (no edge crossings)
  return pointInRing(a[0], a[1], ring) || pointInRing(b[0], b[1], ring)
}

/** Compass bearing (degrees clockwise from north) from point 1 to point 2. */
export function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const φ1 = (lat1 * Math.PI) / 180
  const φ2 = (lat2 * Math.PI) / 180
  const Δλ = ((lng2 - lng1) * Math.PI) / 180
  const y = Math.sin(Δλ) * Math.cos(φ2)
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ)
  const θ = Math.atan2(y, x)
  return ((θ * 180) / Math.PI + 360) % 360
}

function polygonRing(polygon: GeoJSON.Polygon): LngLat[] {
  return (polygon.coordinates[0] ?? []) as LngLat[]
}

function polygonCentroid(ring: LngLat[]): LngLat | null {
  if (ring.length < 4) return null

  let twiceArea = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i]
    const [x1, y1] = ring[i + 1]
    const cross = x0 * y1 - x1 * y0
    twiceArea += cross
    cx += (x0 + x1) * cross
    cy += (y0 + y1) * cross
  }

  if (Math.abs(twiceArea) < Number.EPSILON) return null
  return [cx / (3 * twiceArea), cy / (3 * twiceArea)]
}

function subsampleEvenly<T>(items: T[], maxItems: number): T[] {
  if (items.length <= maxItems) return items
  if (maxItems <= 1) return [items[0]]

  const out: T[] = []
  const last = items.length - 1
  for (let i = 0; i < maxItems; i++) {
    out.push(items[Math.round((i * last) / (maxItems - 1))])
  }
  return out
}

/**
 * Deterministically sample points inside a verified patio polygon.
 *
 * The forecast engine works in [lng, lat] point space, so returned samples use
 * the same order as GeoJSON coordinates. A centroid fallback keeps tiny patios
 * from silently yielding zero samples when their bbox is smaller than spacing.
 */
export function samplePatioPoints(
  polygon: GeoJSON.Polygon,
  spacingM: number = PATIO_SAMPLE_SPACING_M,
  maxPoints: number = PATIO_MAX_SAMPLE_POINTS
): LngLat[] {
  const ring = polygonRing(polygon)
  if (ring.length === 0) return []

  let minLng = Infinity
  let maxLng = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity
  for (const [lng, lat] of ring) {
    minLng = Math.min(minLng, lng)
    maxLng = Math.max(maxLng, lng)
    minLat = Math.min(minLat, lat)
    maxLat = Math.max(maxLat, lat)
  }

  const midLat = (minLat + maxLat) / 2
  const latStep = spacingM / 111320
  const lngStep = spacingM / (111320 * Math.max(0.01, Math.cos((midLat * Math.PI) / 180)))
  const points: LngLat[] = []

  for (let lat = minLat; lat <= maxLat + latStep / 2; lat += latStep) {
    for (let lng = minLng; lng <= maxLng + lngStep / 2; lng += lngStep) {
      if (pointInRing(lng, lat, ring)) {
        points.push([lng, lat])
      }
    }
  }

  const centroid = polygonCentroid(ring)
  if (centroid && pointInRing(centroid[0], centroid[1], ring)) {
    points.unshift(centroid)
  } else if (points.length === 0) {
    points.push(centroid ?? ring[0])
  }

  const unique = points.filter((point, index) => {
    const key = `${point[0].toFixed(10)},${point[1].toFixed(10)}`
    return points.findIndex((candidate) =>
      `${candidate[0].toFixed(10)},${candidate[1].toFixed(10)}` === key
    ) === index
  })

  return subsampleEvenly(unique, maxPoints)
}

function bearingInWindow(bearing: number, ob: Obstruction): boolean {
  if (ob.fullCircle) return true
  if (ob.bearingMin <= ob.bearingMax) {
    return bearing >= ob.bearingMin && bearing <= ob.bearingMax
  }
  // window wraps through north
  return bearing >= ob.bearingMin || bearing <= ob.bearingMax
}

/**
 * Precompute the per-venue obstruction context (slot-independent).
 * Mirrors what the old engine cached per venue:
 *   - buildings_within_radius counts → height-coverage check
 *   - candidate blockers with distance + angular elevation
 */
export function prepareVenueContext(
  lat: number,
  lng: number,
  buildings: BuildingFootprint[],
  radiusM: number = BUILDING_QUERY_RADIUS_M
): VenueObstructionContext {
  let total = 0
  let withHeight = 0
  const obstructions: Obstruction[] = []

  for (const b of buildings) {
    const kind = b.kind ?? 'building'
    const distance = distanceToFootprintM(lat, lng, b.footprint)
    if (distance > radiusM) continue

    if (kind === 'building') {
      total++
    }
    if (b.height_m == null) continue
    if (kind === 'building') {
      withHeight++
    }

    // Same own-building guard as the SQL (> 5 m) and the old JS loop (< 5 skip).
    // Tree canopy is not skipped here: an overhead tree is real shade, not the venue's own structure.
    if (kind === 'building' && distance <= 5) continue

    // Bearing window subtended by the footprint (fast pre-filter; the exact
    // segment-polygon test still runs before declaring shade)
    const inside = pointInRing(lng, lat, b.footprint)
    let fullCircle = inside
    let minDelta = 0
    let maxDelta = 0
    if (!inside) {
      const ref = bearingDeg(lat, lng, b.footprint[0][1], b.footprint[0][0])
      for (let i = 0; i < b.footprint.length - 1; i++) {
        const [vlng, vlat] = b.footprint[i]
        const brg = bearingDeg(lat, lng, vlat, vlng)
        let delta = brg - ref
        while (delta > 180) delta -= 360
        while (delta < -180) delta += 360
        if (delta < minDelta) minDelta = delta
        if (delta > maxDelta) maxDelta = delta
      }
      if (maxDelta - minDelta >= 180) {
        fullCircle = true
      }
      minDelta = ((minDelta + ref) % 360 + 360) % 360
      maxDelta = ((maxDelta + ref) % 360 + 360) % 360
    }

    obstructions.push({
      id: b.id,
      kind,
      height_m: b.height_m,
      distance_m: distance,
      angularElevation: Math.atan2(b.height_m, distance),
      bearingMin: fullCircle ? 0 : minDelta,
      bearingMax: fullCircle ? 360 : maxDelta,
      fullCircle,
      ring: b.footprint,
    })
  }

  return {
    totalWithinRadius: total,
    withHeightWithinRadius: withHeight,
    lowCoverage: total > 0 && withHeight / total < MIN_HEIGHT_COVERAGE,
    obstructions,
  }
}

/**
 * Classify one venue at one time slot (clear-sky).
 * Returns 'sun' | 'shade' | 'unknown' with identical semantics to the old
 * forecast-engine classifyVenueAtSlot() minus the cloud-cover override,
 * which now happens client-side.
 */
export function classifySlot(
  lat: number,
  lng: number,
  slot: Date,
  ctx: VenueObstructionContext,
  radiusM: number = BUILDING_QUERY_RADIUS_M
): SunStatus {
  const sun = getSunPosition(slot, lat, lng)

  // 1. Sun below horizon → shade
  if (sun.altitude <= 0) return 'shade'

  // 2. Insufficient height coverage → unknown
  if (ctx.lowCoverage) return 'unknown'

  // 3. Project the sun ray and test obstructions
  const [rayEndLng, rayEndLat] = projectPoint(lat, lng, sun.bearing, radiusM)
  const a: [number, number] = [lng, lat]
  const b: [number, number] = [rayEndLng, rayEndLat]

  for (const ob of ctx.obstructions) {
    // Too short to block at this sun altitude — skip regardless of bearing
    if (ob.angularElevation <= sun.altitude) continue
    if (!bearingInWindow(sun.bearing, ob)) continue
    if (!segmentIntersectsFootprint(a, b, ob.ring)) continue
    return 'shade'
  }

  return 'sun'
}

/**
 * Roll multiple patio sample points up to one venue-level clear-sky status.
 * Unknown sample points are excluded from the fraction; if every sample is
 * unknown, the venue remains unknown instead of overstating precision.
 */
export function classifyPatioSlot(
  points: LngLat[],
  slot: Date,
  contexts: VenueObstructionContext[],
  radiusM: number = BUILDING_QUERY_RADIUS_M
): SunStatus {
  let sunPoints = 0
  let knownPoints = 0

  for (let i = 0; i < points.length; i++) {
    const point = points[i]
    const ctx = contexts[i]
    if (!point || !ctx) continue

    const status = classifySlot(point[1], point[0], slot, ctx, radiusM)
    if (status === 'unknown') continue
    knownPoints++
    if (status === 'sun') sunPoints++
  }

  if (knownPoints === 0) return 'unknown'

  const sunnyFraction = sunPoints / knownPoints
  if (sunnyFraction >= FULL_SUN_MIN_FRACTION) return 'sun'
  if (sunnyFraction <= SHADE_MAX_FRACTION) return 'shade'
  return 'partial_sun'
}
