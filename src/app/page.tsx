import { getVenuesWithForecasts } from '@/lib/data'
import HomeClient from './HomeClient'

export const revalidate = 900 // 15 minutes — re-slices the static forecast data

export default async function HomePage() {
  const venues = await getVenuesWithForecasts()

  return <HomeClient initialVenues={venues} />
}
