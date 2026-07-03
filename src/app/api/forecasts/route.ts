import { CONFIDENCE_BY_SLUG } from '@/lib/data'
import { getForecastsForDay } from '@/lib/forecast-data'
import { isValidDayKey } from '@/lib/forecast-days'

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url)
  const day = searchParams.get('day') ?? ''

  if (!isValidDayKey(day)) {
    return Response.json(
      { error: 'day must be YYYY-MM-DD' },
      { status: 400 }
    )
  }

  const forecastsBySlug = await getForecastsForDay(day, CONFIDENCE_BY_SLUG)
  const venues = Object.fromEntries(forecastsBySlug)

  return Response.json(
    { day, venues },
    {
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      },
    }
  )
}
