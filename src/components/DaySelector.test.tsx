import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import DaySelector from './DaySelector'

const options = [
  { key: '2026-07-03', label: 'Today', isToday: true },
  { key: '2026-07-04', label: 'Tomorrow', isToday: false },
  { key: '2026-07-05', label: 'Sun 5', isToday: false },
]

describe('DaySelector', () => {
  it('renders accessible day chips with the selected day announced', () => {
    // Why: the day selector is the primary new workflow control, so keyboard
    // and screen-reader users need a proper tablist and selected state.
    const html = renderToStaticMarkup(
      <DaySelector
        options={options}
        selectedDay="2026-07-04"
        onSelectDay={() => {}}
        showClearSkyCaveat={false}
      />
    )

    expect(html).toContain('role="tablist"')
    expect(html).toContain('aria-label="Forecast day"')
    expect(html).toContain('aria-label="Tomorrow forecast, selected"')
    expect(html).toContain('aria-selected="true"')
  })

  it('shows the clear-sky caveat for future days', () => {
    // Why: future forecasts deliberately exclude live weather, and the UI must
    // make that trust boundary visible before users act on the forecast.
    const html = renderToStaticMarkup(
      <DaySelector
        options={options}
        selectedDay="2026-07-05"
        onSelectDay={() => {}}
        showClearSkyCaveat
        isLoading
      />
    )

    expect(html).toContain('Clear-sky forecast - weather not included for future days.')
    expect(html).toContain('Loading venue forecasts...')
  })
})
