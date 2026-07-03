/**
 * Build the static canopy obstruction dataset: data/canopy.json
 *
 * This is the pragmatic bootstrap path from the #10 spec: fetch HRM's official
 * public-tree inventory plus supplemental OSM tree / forest features for the
 * downtown bbox, then convert them into opaque leaf-on canopy polygons for the
 * existing ray-cast engine.
 *
 * Run: pnpm fetch-canopy
 * Then: pnpm precompute && pnpm validate-forecasts
 */

import { mkdirSync, writeFileSync } from 'fs'
import path from 'path'
import {
  CANOPY_CROWN_RADIUS_M,
  CANOPY_DEFAULT_HEIGHT_M,
  CANOPY_MIN_HEIGHT_M,
  HALIFAX_BOUNDS,
} from '../src/lib/constants'
import type { BuildingFootprint } from '../src/lib/shadow-engine'

const OUT_PATH = path.join(__dirname, '..', 'data', 'canopy.json')
const HRM_PUBLIC_TREES_URL =
  'https://services2.arcgis.com/11XBiaBYA9Ep0yNJ/arcgis/rest/services/Public_Trees/FeatureServer/0/query'

const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]
const OVERPASS_TIMEOUT_MS = 20_000

interface OverpassElement {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
  geometry?: Array<{ lat: number; lon: number }>
}

interface ArcGISFeature {
  attributes: {
    OBJECTID: number
    TREEID?: string | null
    SP_COMM?: string | null
    DBH?: number | null
    SIZE2UNIT?: string | null
    ASSETSTAT?: string | null
    LOCATION?: string | null
    SOURCE?: string | null
  }
  geometry?: { x: number; y: number }
}

function parseMeters(value: string | undefined): number | null {
  if (!value) return null
  const normalized = value.trim().toLowerCase()
  const feet = normalized.match(/^([0-9.]+)\s*(?:ft|feet|'|′)$/)
  if (feet) return parseFloat(feet[1]) * 0.3048

  const meters = normalized.match(/^([0-9.]+)\s*(?:m|meter|meters)?$/)
  if (!meters) return null
  const parsed = parseFloat(meters[1])
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function metersToLngDelta(meters: number, lat: number): number {
  return meters / (111_320 * Math.cos((lat * Math.PI) / 180))
}

function metersToLatDelta(meters: number): number {
  return meters / 111_320
}

function crownPolygon(lng: number, lat: number, radiusM: number): [number, number][] {
  const points: [number, number][] = []
  const sides = 12
  for (let i = 0; i < sides; i++) {
    const theta = (2 * Math.PI * i) / sides
    points.push([
      lng + metersToLngDelta(Math.sin(theta) * radiusM, lat),
      lat + metersToLatDelta(Math.cos(theta) * radiusM),
    ])
  }
  points.push(points[0])
  return points
}

function closeRing(ring: [number, number][]): [number, number][] {
  if (ring.length === 0) return ring
  const first = ring[0]
  const last = ring[ring.length - 1]
  if (first[0] === last[0] && first[1] === last[1]) return ring
  return [...ring, first]
}

function heightFromTags(tags: Record<string, string>): number {
  return (
    parseMeters(tags.height) ??
    parseMeters(tags['tree:height']) ??
    parseMeters(tags['canopy:height']) ??
    CANOPY_DEFAULT_HEIGHT_M
  )
}

function radiusFromTags(tags: Record<string, string>): number {
  const diameter = parseMeters(tags.diameter_crown ?? tags['crown:diameter'])
  if (diameter != null) return Math.max(1, diameter / 2)

  return (
    parseMeters(tags.radius_crown ?? tags['crown:radius'] ?? tags['canopy:radius']) ??
    CANOPY_CROWN_RADIUS_M
  )
}

function dbhCm(attrs: ArcGISFeature['attributes']): number | null {
  if (attrs.DBH == null || !Number.isFinite(attrs.DBH) || attrs.DBH <= 0) return null
  const unit = attrs.SIZE2UNIT?.trim().toUpperCase()
  if (unit === 'MM') return attrs.DBH / 10
  if (unit === 'IN' || unit === 'INCH' || unit === 'INCHES') return attrs.DBH * 2.54
  return attrs.DBH
}

function heightFromDbh(attrs: ArcGISFeature['attributes']): number {
  const dbh = dbhCm(attrs)
  if (dbh == null || dbh < 10) return CANOPY_DEFAULT_HEIGHT_M
  return Math.max(CANOPY_MIN_HEIGHT_M, Math.min(24, 6 + dbh * 0.35))
}

function radiusFromDbh(attrs: ArcGISFeature['attributes']): number {
  const dbh = dbhCm(attrs)
  if (dbh == null || dbh < 10) return CANOPY_CROWN_RADIUS_M
  return Math.max(CANOPY_CROWN_RADIUS_M, Math.min(9, dbh * 0.15))
}

function arcGISFeatureToCanopy(feature: ArcGISFeature): BuildingFootprint | null {
  const lng = feature.geometry?.x
  const lat = feature.geometry?.y
  if (lat == null || lng == null) return null

  const height = heightFromDbh(feature.attributes)
  if (height < CANOPY_MIN_HEIGHT_M) return null

  return {
    id: `hrm-public-tree-${feature.attributes.OBJECTID}`,
    kind: 'tree',
    height_m: height,
    footprint: crownPolygon(lng, lat, radiusFromDbh(feature.attributes)),
  }
}

function elementToCanopy(el: OverpassElement): BuildingFootprint | null {
  const tags = el.tags ?? {}
  const height = heightFromTags(tags)
  if (height < CANOPY_MIN_HEIGHT_M) return null

  if (el.type === 'node') {
    if (el.lat == null || el.lon == null) return null
    return {
      id: `osm-node-${el.id}`,
      kind: 'tree',
      height_m: height,
      footprint: crownPolygon(el.lon, el.lat, radiusFromTags(tags)),
    }
  }

  if (el.geometry && el.geometry.length >= 3) {
    return {
      id: `osm-${el.type}-${el.id}`,
      kind: 'tree',
      height_m: height,
      footprint: closeRing(el.geometry.map((p) => [p.lon, p.lat])),
    }
  }

  const lat = el.center?.lat
  const lng = el.center?.lon
  if (lat == null || lng == null) return null

  return {
    id: `osm-${el.type}-${el.id}`,
    kind: 'tree',
    height_m: height,
    footprint: crownPolygon(lng, lat, radiusFromTags(tags)),
  }
}

async function fetchOverpassTrees(): Promise<OverpassElement[]> {
  const bbox = `${HALIFAX_BOUNDS.south},${HALIFAX_BOUNDS.west},${HALIFAX_BOUNDS.north},${HALIFAX_BOUNDS.east}`
  const query = `
[out:json][timeout:120];
(
  node["natural"="tree"](${bbox});
  node["natural"="tree_row"](${bbox});
  way["natural"="tree_row"](${bbox});
  way["natural"="wood"](${bbox});
  way["landuse"="forest"](${bbox});
);
out center tags geom;
`

  console.log('Fetching downtown canopy features from Overpass API...')
  let response: Response | null = null
  for (const url of OVERPASS_URLS) {
    console.log(`  Trying ${url}...`)
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'SunSpotHalifax/1.0 (tree canopy bootstrap)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
      })
      if (response.ok) {
        console.log(`  Success from ${url}`)
        break
      }
      console.log(`  Failed (${response.status}), trying next mirror...`)
    } catch (err) {
      console.log(`  Error: ${err instanceof Error ? err.message : String(err)}, trying next mirror...`)
    }
  }

  if (!response?.ok) {
    throw new Error('All Overpass API mirrors failed')
  }

  const data = (await response.json()) as { elements: OverpassElement[] }
  return data.elements
}

async function fetchHrmPublicTrees(): Promise<ArcGISFeature[]> {
  console.log('Fetching HRM public tree inventory...')
  const features: ArcGISFeature[] = []
  let offset = 0
  const pageSize = 2000

  while (true) {
    const params = new URLSearchParams({
      f: 'json',
      where: '1=1',
      outFields: 'OBJECTID,TREEID,SP_COMM,DBH,SIZE2UNIT,ASSETSTAT,LOCATION,SOURCE',
      returnGeometry: 'true',
      geometry: `${HALIFAX_BOUNDS.west},${HALIFAX_BOUNDS.south},${HALIFAX_BOUNDS.east},${HALIFAX_BOUNDS.north}`,
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outSR: '4326',
      resultRecordCount: String(pageSize),
      resultOffset: String(offset),
    })

    const response = await fetch(`${HRM_PUBLIC_TREES_URL}?${params}`, {
      headers: { 'User-Agent': 'SunSpotHalifax/1.0 (tree canopy bootstrap)' },
      signal: AbortSignal.timeout(120_000),
    })
    if (!response.ok) {
      throw new Error(`HRM public tree query failed: ${response.status} ${response.statusText}`)
    }

    const data = (await response.json()) as {
      features?: ArcGISFeature[]
      exceededTransferLimit?: boolean
      error?: { message?: string }
    }
    if (data.error) {
      throw new Error(`HRM public tree query failed: ${data.error.message ?? 'unknown ArcGIS error'}`)
    }

    const page = data.features ?? []
    features.push(...page)
    if (!data.exceededTransferLimit && page.length < pageSize) break
    offset += page.length
    if (page.length === 0) break
  }

  return features
}

function centroid(ring: [number, number][]): [number, number] {
  const usable = ring.slice(0, -1)
  const sum = usable.reduce(
    (acc, point) => {
      acc[0] += point[0]
      acc[1] += point[1]
      return acc
    },
    [0, 0] as [number, number]
  )
  return [sum[0] / usable.length, sum[1] / usable.length]
}

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function dedupeSupplementalCanopy(
  primary: BuildingFootprint[],
  supplemental: BuildingFootprint[]
): BuildingFootprint[] {
  const primaryCenters = primary.map((row) => centroid(row.footprint))

  return supplemental.filter((row) => {
    const [lng, lat] = centroid(row.footprint)
    return !primaryCenters.some(([pLng, pLat]) => haversineM(lat, lng, pLat, pLng) <= 3)
  })
}

async function main() {
  let hrmFeatures: ArcGISFeature[] = []
  try {
    hrmFeatures = await fetchHrmPublicTrees()
  } catch (err) {
    console.warn(`  HRM public tree fetch failed: ${err instanceof Error ? err.message : String(err)}`)
  }

  let osmElements: OverpassElement[] = []
  try {
    osmElements = await fetchOverpassTrees()
  } catch (err) {
    console.warn(`  OSM canopy fetch failed: ${err instanceof Error ? err.message : String(err)}`)
  }

  if (hrmFeatures.length === 0 && osmElements.length === 0) {
    throw new Error('No canopy source returned data')
  }
  const hrmCanopy = hrmFeatures.map(arcGISFeatureToCanopy).filter((row): row is BuildingFootprint => row != null)
  const osmCanopy = osmElements.map(elementToCanopy).filter((row): row is BuildingFootprint => row != null)
  const supplemental = dedupeSupplementalCanopy(hrmCanopy, osmCanopy)
  const canopy = [...hrmCanopy, ...supplemental]

  const skipped = hrmFeatures.length + osmElements.length - canopy.length
  const payload = {
    generated_at: new Date().toISOString(),
    source:
      'HRM Public Trees FeatureServer + supplemental OpenStreetMap natural=tree/tree_row and landuse=forest via Overpass API; point trees buffered as conservative crowns',
    count: canopy.length,
    buildings: canopy,
  }

  mkdirSync(path.dirname(OUT_PATH), { recursive: true })
  writeFileSync(OUT_PATH, JSON.stringify(payload))

  console.log(`Fetched ${hrmFeatures.length} HRM public trees`)
  console.log(`Fetched ${osmElements.length} OSM canopy elements (${supplemental.length} supplemental after dedupe)`)
  console.log(`Wrote ${canopy.length} canopy obstructions to ${OUT_PATH} (${skipped} skipped/deduped)`)
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
