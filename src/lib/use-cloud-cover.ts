'use client'

import { useEffect, useMemo, useState } from 'react'
import { fetchHourlyCloudCover, type CloudCoverMap } from './cloud-cover'
import { applyCloudCoverToForecasts } from './cloud-cover'
import type { VenueWithForecast } from '@/types'

/**
 * Fetch today's hourly cloud cover once on mount (client-side, Open-Meteo).
 */
export function useCloudCover(): CloudCoverMap {
  const [cloudCover, setCloudCover] = useState<CloudCoverMap>(() => new Map())

  useEffect(() => {
    let cancelled = false
    fetchHourlyCloudCover().then((map) => {
      if (!cancelled && map.size > 0) setCloudCover(map)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return cloudCover
}

/**
 * Venues with the live overcast override applied to their forecast rows.
 */
export function useVenuesWithCloudCover(
  venues: VenueWithForecast[]
): VenueWithForecast[] {
  const cloudCover = useCloudCover()

  return useMemo(() => {
    if (cloudCover.size === 0) return venues
    return venues.map((v) => ({
      ...v,
      forecasts: applyCloudCoverToForecasts(v.forecasts ?? [], cloudCover),
    }))
  }, [venues, cloudCover])
}
