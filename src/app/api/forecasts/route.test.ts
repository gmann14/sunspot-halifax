import { describe, expect, it } from 'vitest'
import { GET } from './route'

describe('forecast API route', () => {
  it('returns decoded venue forecasts for a valid precomputed day', async () => {
    // Why: the multi-day UI fetches future days through this route; this proves
    // the route reuses committed forecast chunks instead of returning an empty
    // placeholder payload.
    const response = await GET(new Request('https://sunspot.test/api/forecasts?day=2026-07-04'))
    const body = (await response.json()) as { day: string; venues: Record<string, unknown[]> }

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=86400')
    expect(body.day).toBe('2026-07-04')
    expect(Object.keys(body.venues).length).toBeGreaterThan(0)
    expect(Object.values(body.venues)[0]?.length).toBeGreaterThan(0)
  })

  it('rejects malformed day parameters before touching forecast files', async () => {
    // Why: the route accepts user-controlled query strings and must not allow
    // malformed paths to reach the filesystem-backed loader.
    const response = await GET(new Request('https://sunspot.test/api/forecasts?day=../../venues'))
    const body = (await response.json()) as { error: string }

    expect(response.status).toBe(400)
    expect(body.error).toBe('day must be YYYY-MM-DD')
  })

  it('returns an empty venue map for valid days outside the window', async () => {
    // Why: the client uses the existing unknown-status rendering for edge cases,
    // so out-of-window days should be a non-throwing empty success.
    const response = await GET(new Request('https://sunspot.test/api/forecasts?day=2099-01-01'))
    const body = (await response.json()) as { day: string; venues: Record<string, unknown[]> }

    expect(response.status).toBe(200)
    expect(body).toEqual({ day: '2099-01-01', venues: {} })
  })
})
