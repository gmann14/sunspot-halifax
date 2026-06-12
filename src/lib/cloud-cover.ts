/**
 * Live cloud-cover override (client-side).
 *
 * The precomputed forecasts are clear-sky geometry only. The old cron baked
 * Open-Meteo cloud cover into the stored rows (≥80% cover → shade); now the
 * same override is applied at display time from a client-side Open-Meteo
 * fetch (free API, CORS-enabled, no key).
 */

import {
  CLOUD_COVER_SHADE_THRESHOLD,
  OPEN_METEO_LAT,
  OPEN_METEO_LNG,
  HALIFAX_TIMEZONE,
} from './constants'
import type { VenueSunForecast } from '@/types'

/** Map of Open-Meteo local-hour string ("YYYY-MM-DDTHH:00") → cloud cover %. */
export type CloudCoverMap = Map<string, number>

/**
 * Fetch today's hourly cloud cover for Halifax from Open-Meteo.
 * Returns an empty map on any failure — forecasts then show clear-sky values,
 * matching the old engine's behaviour when the weather fetch failed.
 */
export async function fetchHourlyCloudCover(): Promise<CloudCoverMap> {
  const map: CloudCoverMap = new Map()
  try {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: HALIFAX_TIMEZONE })
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${OPEN_METEO_LAT}&longitude=${OPEN_METEO_LNG}` +
      `&hourly=cloud_cover&start_date=${today}&end_date=${today}&timezone=America%2FHalifax`
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) return map

    const data = (await res.json()) as {
      hourly?: { time?: string[]; cloud_cover?: number[] }
    }
    const times = data.hourly?.time ?? []
    const covers = data.hourly?.cloud_cover ?? []
    for (let i = 0; i < times.length; i++) {
      if (covers[i] != null) map.set(times[i], covers[i])
    }
  } catch {
    // Network error — return empty map
  }
  return map
}

/**
 * Cloud cover for a given instant, from the hourly map (rounded down to the
 * hour, Halifax local time). Same key derivation the old engine used.
 */
export function getCloudCoverForSlot(
  cloudCover: CloudCoverMap,
  slot: Date
): number | null {
  const hourStr = slot
    .toLocaleString('sv-SE', {
      timeZone: HALIFAX_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    .replace(' ', 'T')
    .slice(0, 16)
  const hourKey = hourStr.slice(0, 13) + ':00'
  return cloudCover.get(hourKey) ?? null
}

/**
 * Apply the overcast override to a venue's forecast rows: any slot with
 * cloud cover ≥ threshold becomes 'shade' (the old engine returned 'shade'
 * before even running the geometry when cover ≥ 80%).
 */
export function applyCloudCoverToForecasts(
  forecasts: VenueSunForecast[],
  cloudCover: CloudCoverMap
): VenueSunForecast[] {
  if (cloudCover.size === 0 || forecasts.length === 0) return forecasts

  return forecasts.map((f) => {
    if (f.status === 'shade') return f
    const cover = getCloudCoverForSlot(cloudCover, new Date(f.slot_starts_at))
    if (cover != null && cover >= CLOUD_COVER_SHADE_THRESHOLD) {
      return { ...f, status: 'shade' as const }
    }
    return f
  })
}
