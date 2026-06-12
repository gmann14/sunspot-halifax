/**
 * Current weather — fetched client-side directly from Open-Meteo
 * (free, CORS-enabled, no API key; replaces the old /api/weather proxy
 * that parsed Environment Canada XML server-side).
 */

import { OPEN_METEO_LAT, OPEN_METEO_LNG } from './constants'
import type { WeatherData } from '@/types'

/**
 * Map a WMO weather code (Open-Meteo `weather_code`) to a display condition
 * and our 4-bucket condition code.
 */
export function mapWeatherCode(code: number): {
  condition: string
  condition_code: WeatherData['condition_code']
} {
  if (code === 0) return { condition: 'Clear', condition_code: 'clear' }
  if (code === 1) return { condition: 'Mainly clear', condition_code: 'clear' }
  if (code === 2) return { condition: 'Partly cloudy', condition_code: 'partly_cloudy' }
  if (code === 3) return { condition: 'Overcast', condition_code: 'overcast' }
  if (code === 45 || code === 48) return { condition: 'Fog', condition_code: 'poor' }
  if (code >= 51 && code <= 57) return { condition: 'Drizzle', condition_code: 'poor' }
  if (code >= 61 && code <= 67) return { condition: 'Rain', condition_code: 'poor' }
  if (code >= 71 && code <= 77) return { condition: 'Snow', condition_code: 'poor' }
  if (code >= 80 && code <= 82) return { condition: 'Rain showers', condition_code: 'poor' }
  if (code === 85 || code === 86) return { condition: 'Snow showers', condition_code: 'poor' }
  if (code >= 95) return { condition: 'Thunderstorm', condition_code: 'poor' }
  return { condition: 'Cloudy', condition_code: 'overcast' }
}

/**
 * Fetch current conditions for Halifax. Returns null on any failure
 * (the weather banner simply doesn't render).
 */
export async function fetchCurrentWeather(): Promise<WeatherData | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${OPEN_METEO_LAT}&longitude=${OPEN_METEO_LNG}` +
      `&current=temperature_2m,cloud_cover,weather_code&timezone=America%2FHalifax`
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) return null

    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number
        cloud_cover?: number
        weather_code?: number
      }
    }

    const temperature = data.current?.temperature_2m
    const code = data.current?.weather_code
    if (temperature == null || code == null) return null

    const { condition, condition_code } = mapWeatherCode(code)

    return {
      condition,
      condition_code,
      temperature,
      icon_code: String(code),
      cached: false,
      fetched_at: new Date().toISOString(),
      cloud_cover: data.current?.cloud_cover ?? null,
    }
  } catch {
    return null
  }
}
