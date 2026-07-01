import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import ReportProblemModal from './ReportProblemModal'
import SuggestPatioModal from './SuggestPatioModal'
import type { VenueWithForecast } from '@/types'

const ORIGINAL_KEY = process.env.NEXT_PUBLIC_WEB3FORMS_KEY

afterEach(() => {
  process.env.NEXT_PUBLIC_WEB3FORMS_KEY = ORIGINAL_KEY
})

const venue: VenueWithForecast = {
  id: 'venue-1',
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
  address: null,
  neighborhood: null,
  photos: null,
  last_verified_at: null,
  data_sources: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
}

describe('submission modals without Web3Forms configuration', () => {
  it('renders Suggest Patio as coming soon instead of an active form', () => {
    // Why: the primary failure mode was an unset key allowing users to fill
    // a form that could only fail; the modal should show honest copy and no
    // submit control in that deploy state.
    delete process.env.NEXT_PUBLIC_WEB3FORMS_KEY

    const html = renderToStaticMarkup(
      <SuggestPatioModal open onClose={() => {}} />
    )

    expect(html).toContain('Submissions coming soon')
    expect(html).toContain('Got it')
    expect(html).not.toContain('Venue name')
    expect(html).not.toContain('type="submit"')
  })

  it('renders Report Problem as coming soon instead of an active form', () => {
    // Why: reporting existing venues uses a different modal and must also
    // avoid presenting controls that would submit a doomed Web3Forms request.
    process.env.NEXT_PUBLIC_WEB3FORMS_KEY = 'your-web3forms-access-key'

    const html = renderToStaticMarkup(
      <ReportProblemModal venue={venue} open onClose={() => {}} />
    )

    expect(html).toContain('Report a Problem coming soon')
    expect(html).toContain('Got it')
    expect(html).not.toContain('What&#x27;s wrong?')
    expect(html).not.toContain('Submit Report')
    expect(html).not.toContain('type="submit"')
  })
})
