'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  createAbortSignal,
  routeRequestKey,
  type Coordinate,
  type WalkingRouteDestination,
  type WalkingRouteMap,
} from './walking-routes'

interface WalkingRoutesResponse {
  routes?: WalkingRouteMap
}

export function useWalkingRoutes(
  origin: Coordinate | null,
  destinations: WalkingRouteDestination[]
): WalkingRouteMap {
  const [routes, setRoutes] = useState<WalkingRouteMap>({})
  const cache = useRef(new Map<string, WalkingRouteMap>())

  const destinationKey = useMemo(
    () =>
      destinations
        .map((destination) => `${destination.id}:${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`)
        .join('|'),
    [destinations]
  )
  const stableDestinations = useMemo(() => destinations, [destinationKey])

  useEffect(() => {
    if (!origin || stableDestinations.length === 0) {
      setRoutes({})
      return
    }

    const requestKey = routeRequestKey(origin, stableDestinations)
    const cachedRoutes = cache.current.get(requestKey)
    if (cachedRoutes) {
      setRoutes(cachedRoutes)
      return
    }

    const abort = createAbortSignal()

    async function loadRoutes() {
      try {
        const response = await fetch('/api/walking-routes', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ origin, destinations: stableDestinations }),
          signal: abort.signal,
        })
        if (!response.ok) {
          setRoutes({})
          return
        }
        const payload = (await response.json()) as WalkingRoutesResponse
        const nextRoutes = payload.routes ?? {}
        cache.current.set(requestKey, nextRoutes)
        setRoutes(nextRoutes)
      } catch {
        if (!abort.signal.aborted) setRoutes({})
      }
    }

    void loadRoutes()
    return abort.cancel
  }, [origin, stableDestinations, destinationKey])

  return routes
}
