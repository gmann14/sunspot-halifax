import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { VenueSunForecast, VenueWithForecast } from '@/types'
import VenueDetailSheet from './VenueDetailSheet'

function makeVenue(id: string, name: string): VenueWithForecast {
  return {
    id,
    name,
    slug: id,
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

function makeForecast(
  venueId: string,
  slot: string,
  status: VenueSunForecast['status']
): VenueSunForecast {
  return {
    id: `${venueId}-${slot}`,
    venue_id: venueId,
    slot_starts_at: slot,
    computed_at: '2026-01-01T00:00:00.000Z',
    status,
    confidence: 'estimated' as const,
  }
}

const first = makeVenue('first', 'First Patio')
const second = makeVenue('second', 'Second Patio')
const third = makeVenue('third', 'Third Patio')
const selectedTime = new Date('2026-07-01T16:00:00.000Z')

describe('VenueDetailSheet navigation controls', () => {
  it('renders accessible previous and next controls with position context', () => {
    // Why: keyboard and assistive-technology users need an explicit equivalent
    // for the swipe gesture, and the index text confirms the controls follow
    // the current sorted/filtered venue list.
    const html = renderToStaticMarkup(
      <VenueDetailSheet
        venue={second}
        onClose={() => {}}
        navigationVenues={[first, second, third]}
        onNavigateVenue={() => {}}
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('aria-label="Previous venue"')
    expect(html).toContain('aria-label="Next venue"')
    expect(html).toContain('2 of 3')
    expect(html).not.toContain('disabled=""')
  })

  it('disables unavailable edge navigation instead of wrapping', () => {
    // Why: edge behavior should be explicit in the rendered UI so users do not
    // expect a circular carousel that can jump away from their filtered list.
    const html = renderToStaticMarkup(
      <VenueDetailSheet
        venue={first}
        onClose={() => {}}
        navigationVenues={[first, second, third]}
        onNavigateVenue={() => {}}
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('1 of 3')
    expect(html).toContain('<button type="button" disabled=""')
    expect(html).toContain('aria-label="Previous venue"')
    expect(html).toContain('aria-label="Next venue"')
  })
})

describe('VenueDetailSheet walking time', () => {
  it('renders routed walking time in the address row when available', () => {
    // Why: the detail sheet is the decision point before opening directions,
    // so it must use the same real routed ETA shown in the venue list.
    const html = renderToStaticMarkup(
      <VenueDetailSheet
        venue={first}
        onClose={() => {}}
        distanceMeters={80}
        walkingTimeText="8 min walk"
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('8 min walk')
    expect(html).not.toContain('1 min walk')
  })

  it('keeps approximate walking time as the detail fallback', () => {
    // Why: route provider failures should not remove useful walking context
    // from the sheet when a user has already shared their location.
    const html = renderToStaticMarkup(
      <VenueDetailSheet
        venue={first}
        onClose={() => {}}
        distanceMeters={400}
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('5 min walk')
  })
})

describe('VenueDetailSheet future-day forecast copy', () => {
  it('does not describe a future selected day as today', () => {
    // Why: the multi-day workflow can keep the sheet open while changing days,
    // and stale "today" copy would make a future clear-sky forecast misleading.
    const futureVenue: VenueWithForecast = {
      ...first,
      current_status: 'shade',
      continuous_sun_minutes: 0,
      minutes_until_sun: null,
      forecasts: [
        makeForecast('first', '2026-07-04T15:00:00.000Z', 'shade'),
        makeForecast('first', '2026-07-04T15:15:00.000Z', 'shade'),
      ],
    }

    const html = renderToStaticMarkup(
      <VenueDetailSheet
        venue={futureVenue}
        onClose={() => {}}
        selectedTime={new Date('2026-07-04T15:00:00.000Z')}
        isToday={false}
      />
    )

    expect(html).toContain('no more sun this day')
    expect(html).toContain('Sun Forecast Selected Day')
    expect(html).not.toContain('Sun Forecast Today')
  })
})

describe('VenueDetailSheet partial sun status', () => {
  it('explains that only part of the patio is sunny', () => {
    // Why: the detail sheet is where users decide whether the patio meets their
    // needs, so partial sun needs explanatory copy rather than just a color.
    const html = renderToStaticMarkup(
      <VenueDetailSheet
        venue={{
          ...first,
          current_status: 'partial_sun',
          continuous_sun_minutes: 0,
          forecasts: [
            makeForecast('first', '2026-07-01T16:00:00.000Z', 'partial_sun'),
          ],
        }}
        onClose={() => {}}
        selectedTime={selectedTime}
      />
    )

    expect(html).toContain('Partial sun — part of the patio is sunny')
    expect(html).toContain('forecast-bar-partial-sun')
  })
})
