import { NextResponse } from 'next/server'
import {
  buildOsrmTableUrl,
  parseOsrmTableRoutes,
  validateWalkingRouteInput,
  type Coordinate,
  type WalkingRouteDestination,
} from '@/lib/walking-routes'

const OSRM_BASE_URL = 'https://router.project-osrm.org'

interface WalkingRoutesRequest {
  origin?: Coordinate
  destinations?: WalkingRouteDestination[]
}

export async function POST(request: Request) {
  let payload: WalkingRoutesRequest
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const origin = payload.origin
  const destinations = payload.destinations ?? []
  if (!origin) {
    return NextResponse.json({ error: 'Origin is required' }, { status: 400 })
  }

  const validationError = validateWalkingRouteInput(origin, destinations)
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 })
  }

  const response = await fetch(buildOsrmTableUrl(OSRM_BASE_URL, origin, destinations), {
    headers: {
      accept: 'application/json',
      'user-agent': 'sunspot-halifax/1.0 walking-route lookup',
    },
    next: { revalidate: 60 * 60 * 24 },
  })

  if (!response.ok) {
    return NextResponse.json(
      { error: 'Walking route provider unavailable' },
      { status: 502 }
    )
  }

  const routes = parseOsrmTableRoutes(await response.json(), destinations)
  return NextResponse.json({ routes })
}
