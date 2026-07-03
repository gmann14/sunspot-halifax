import { readdirSync, readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  FORECAST_WINDOW_END,
  FORECAST_WINDOW_START,
  buildDayOptions,
  halifaxDayKey,
  noonForDayKey,
} from './forecast-days'
import { HALIFAX_TIMEZONE } from './constants'

function localHalifaxHour(date: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: HALIFAX_TIMEZONE,
      hour: '2-digit',
      hour12: false,
    }).format(date)
  )
}

describe('forecast day options', () => {
  it('builds the seven-day planning horizon with human labels', () => {
    // Why: the home workflow depends on a compact Today/Tomorrow/weekend rail,
    // and a label regression would make the future-day selector ambiguous.
    const options = buildDayOptions(new Date('2026-07-03T14:00:00.000Z'))

    expect(options.map((option) => option.label)).toEqual([
      'Today',
      'Tomorrow',
      'Sun 5',
      'Mon 6',
      'Tue 7',
      'Wed 8',
      'Thu 9',
    ])
    expect(options.map((option) => option.key)).toEqual([
      '2026-07-03',
      '2026-07-04',
      '2026-07-05',
      '2026-07-06',
      '2026-07-07',
      '2026-07-08',
      '2026-07-09',
    ])
  })

  it('clamps chips at the committed forecast window edge', () => {
    // Why: offering a chip past the precomputed data would produce a UI state
    // that can never load real venue forecasts.
    const options = buildDayOptions(new Date('2027-07-29T14:00:00.000Z'))

    expect(options.map((option) => option.key)).toEqual([
      '2027-07-29',
      '2027-07-30',
      '2027-07-31',
    ])
  })

  it('keeps the exported forecast window in sync with committed data files', () => {
    // Why: forecast regeneration replaces monthly chunks; the selector bounds
    // must move with those files or the UI will hide valid days or expose empty
    // ones.
    const forecastDir = path.join(process.cwd(), 'src', 'data', 'forecasts')
    const dayKeys = readdirSync(forecastDir)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => {
        const month = JSON.parse(readFileSync(path.join(forecastDir, file), 'utf-8')) as {
          days: Record<string, unknown>
        }
        return Object.keys(month.days)
      })
      .sort()

    expect(FORECAST_WINDOW_START).toBe(dayKeys[0])
    expect(FORECAST_WINDOW_END).toBe(dayKeys[dayKeys.length - 1])
  })

  it('creates Halifax calendar keys and local noon slots across DST', () => {
    // Why: future-day defaults and sunrise/sunset axes must use Halifax dates,
    // not the browser or server timezone.
    expect(halifaxDayKey(new Date('2026-07-03T02:30:00.000Z'))).toBe('2026-07-02')
    expect(localHalifaxHour(noonForDayKey('2026-07-03'))).toBe(12)
    expect(localHalifaxHour(noonForDayKey('2027-01-03'))).toBe(12)
  })
})
