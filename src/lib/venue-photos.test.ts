import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import venuesJson from '@/data/venues.json'
import type { Venue } from '@/types'

const venues = venuesJson.venues as unknown as Venue[]

describe('venue photo data', () => {
  it('points every venue photo at a public asset with visible attribution', () => {
    // Why: detail pages and bottom sheets render these JSON URLs directly, so
    // a missing public file or blank attribution would ship a broken user-facing
    // image area instead of the intended credited photo.
    const venuesWithPhotos = venues.filter((venue) => venue.photos?.length)

    expect(venuesWithPhotos).toHaveLength(47)

    for (const venue of venuesWithPhotos) {
      const photo = venue.photos?.[0]
      expect(photo, venue.slug).toBeDefined()
      expect(photo?.url, venue.slug).toMatch(/^\/patio-photos\/.+\.jpg$/)
      expect(photo?.html_attributions[0], venue.slug).toBeTruthy()
      expect(photo?.photo_reference, venue.slug).toBe(`local:${path.basename(photo?.url ?? '')}`)
      expect(
        existsSync(path.join(process.cwd(), 'public', photo?.url ?? '')),
        venue.slug
      ).toBe(true)
    }
  })

  it('leaves duplicate-brand branches without a matched local photo null-safe', () => {
    // Why: the local photo import has one McDonald's image and one Tim Hortons
    // image, but the venue list has two branches for each brand; assigning the
    // same image to both would overstate what the source file verifies.
    const bySlug = Object.fromEntries(venues.map((venue) => [venue.slug, venue]))

    expect(bySlug['mcdonalds-scotia-square'].photos?.[0]?.url).toBe(
      '/patio-photos/McDonalds.jpg'
    )
    expect(bySlug['mcdonalds-spring-garden'].photos).toBeNull()
    expect(bySlug['tim-hortons-spring-garden'].photos?.[0]?.url).toBe(
      '/patio-photos/Tim_Hortons.jpg'
    )
    expect(bySlug['tim-hortons-barrington'].photos).toBeNull()
  })
})

describe('verified patio polygon data', () => {
  it('keeps every verified polygon closed, sourced, and attached only to verified venues', () => {
    // Why: multi-point sampling implies precise patio boundaries; malformed or
    // unsourced polygons would either crash precompute or overstate confidence.
    for (const venue of venues) {
      if (!venue.patio_polygon) {
        expect(venue.data_sources?.patio_polygon_manual, venue.slug).not.toBe(true)
        continue
      }

      expect(venue.patio_confidence, venue.slug).toBe('verified')
      expect(venue.data_sources?.patio_polygon_manual, venue.slug).toBe(true)
      expect(venue.patio_polygon.type, venue.slug).toBe('Polygon')

      const ring = venue.patio_polygon.coordinates[0]
      expect(ring.length, venue.slug).toBeGreaterThanOrEqual(4)
      expect(ring[0], venue.slug).toEqual(ring[ring.length - 1])
    }
  })
})
