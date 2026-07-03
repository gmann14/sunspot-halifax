import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { VenueWithForecast } from '@/types'
import VenueCard from './VenueCard'

function makeVenue(): VenueWithForecast {
  return {
    id: 'test-patio',
    name: 'Test Patio',
    slug: 'test-patio',
    type: 'restaurant',
    lat: 44.6488,
    lng: -63.5752,
    sun_query_point: { type: 'Point', coordinates: [-63.5752, 44.6488] },
    patio_confidence: 'estimated',
    google_place_id: null,
    website: null,
    phone: null,
    rating: null,
    price_level: null,
    hours: null,
    patio_season_only: true,
    address: '123 Test Street',
    neighborhood: null,
    photos: null,
    last_verified_at: null,
    data_sources: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    current_status: 'sun',
    continuous_sun_minutes: 60,
    minutes_until_sun: null,
  }
}

const selectedTime = new Date('2026-07-01T16:00:00.000Z')

describe('VenueCard walking time', () => {
  it('renders routed walking time when it is available', () => {
    // Why: cards are the primary browsing workflow, and they must show the real
    // route ETA instead of the shorter straight-line estimate after routing loads.
    const html = renderToStaticMarkup(
      <VenueCard
        venue={makeVenue()}
        onClick={() => {}}
        distanceMeters={80}
        walkingTimeText="7 min walk"
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('7 min walk')
    expect(html).not.toContain('1 min walk')
  })

  it('falls back to approximate walking time while routing is unavailable', () => {
    // Why: users should still see a useful ETA during provider errors, timeouts,
    // or the initial loading frame before the OSRM response returns.
    const html = renderToStaticMarkup(
      <VenueCard
        venue={makeVenue()}
        onClick={() => {}}
        distanceMeters={400}
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('5 min walk')
  })
})

describe('VenueCard partial sun status', () => {
  it('renders partial sun as a distinct browsable status', () => {
    // Why: the list is the primary workflow, so users need to distinguish
    // partial sun from full sun and shade before opening a detail sheet.
    const html = renderToStaticMarkup(
      <VenueCard
        venue={{
          ...makeVenue(),
          current_status: 'partial_sun',
          continuous_sun_minutes: 0,
          forecasts: [
            {
              id: 'test-patio-1',
              venue_id: 'test-patio',
              slot_starts_at: '2026-07-01T16:00:00.000Z',
              computed_at: '2026-07-01T00:00:00.000Z',
              status: 'partial_sun',
              confidence: 'verified',
            },
          ],
        }}
        onClick={() => {}}
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('Partial sun · part of the patio')
    expect(html).toContain('forecast-bar-partial-sun')
  })
})
