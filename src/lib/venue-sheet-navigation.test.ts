import { describe, expect, it } from 'vitest'
import type { VenueWithForecast } from '@/types'
import {
  classifyVenueSheetGesture,
  getAdjacentVenue,
  getVenueNavigationState,
} from './venue-sheet-navigation'

function makeVenue(id: string): VenueWithForecast {
  return {
    id,
    name: id,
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
    address: null,
    neighborhood: null,
    photos: null,
    last_verified_at: null,
    data_sources: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }
}

const venues = [makeVenue('first'), makeVenue('second'), makeVenue('third')]

describe('venue detail sheet navigation', () => {
  it('moves through venues in the provided sorted and filtered order', () => {
    // Why: the sheet must advance through the same list the user is currently
    // scanning, not through raw venue data or a separately sorted collection.
    expect(getAdjacentVenue(venues, 'second', 'previous')?.id).toBe('first')
    expect(getAdjacentVenue(venues, 'second', 'next')?.id).toBe('third')
  })

  it('returns no adjacent venue at the list edges or for an off-list venue', () => {
    // Why: edge swipes and arrow keys should not wrap unexpectedly or select a
    // hidden venue after filters remove the current item from the list.
    expect(getAdjacentVenue(venues, 'first', 'previous')).toBeNull()
    expect(getAdjacentVenue(venues, 'third', 'next')).toBeNull()
    expect(getVenueNavigationState(venues, 'missing')).toMatchObject({
      currentIndex: -1,
      previousVenue: null,
      nextVenue: null,
    })
  })

  it('classifies deliberate horizontal swipes as previous and next', () => {
    // Why: the mobile happy path is a clear left/right swipe on the open
    // bottom sheet, so gesture direction must map predictably to venue order.
    expect(classifyVenueSheetGesture(96, 12)).toBe('previous')
    expect(classifyVenueSheetGesture(-96, 12)).toBe('next')
  })

  it('keeps vertical dismissal distinct from horizontal venue swipes', () => {
    // Why: the existing swipe-down-to-dismiss workflow must keep working, and
    // diagonal/short gestures should snap back instead of navigating by mistake.
    expect(classifyVenueSheetGesture(12, 130)).toBe('close')
    expect(classifyVenueSheetGesture(70, 0)).toBe('reset')
    expect(classifyVenueSheetGesture(90, 80)).toBe('reset')
  })
})
