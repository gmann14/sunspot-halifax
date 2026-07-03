import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import TimeSlider from './TimeSlider'

describe('TimeSlider future-day affordances', () => {
  it('hides the Now and Right now affordances when the selected day is not today', () => {
    // Why: there is no live "now" on a future forecast day, and showing that
    // control would imply the future view is weather/current-time adjusted.
    const html = renderToStaticMarkup(
      <TimeSlider
        value={new Date('2026-07-04T15:00:00.000Z')}
        day={new Date('2026-07-04T15:00:00.000Z')}
        onChange={() => {}}
        onNowClick={() => {}}
        isNow={false}
        showNow={false}
      />
    )

    expect(html).not.toContain('Right now')
    expect(html).not.toContain('Now')
    expect(html).toContain('aria-label="Time of day"')
  })
})
