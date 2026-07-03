import { HALIFAX_TIMEZONE } from './constants'

export interface DayOption {
  key: string
  label: string
  isToday: boolean
}

export const FORECAST_WINDOW_START = '2026-07-01'
export const FORECAST_WINDOW_END = '2027-07-31'

export function isValidDayKey(dayKey: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dayKey)
}

export function dateFromDayKey(dayKey: string): Date {
  const [year, month, day] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, 12))
}

export function halifaxDayKey(date: Date = new Date()): string {
  return date.toLocaleDateString('sv-SE', { timeZone: HALIFAX_TIMEZONE }).slice(0, 10)
}

function halifaxDateParts(date: Date): { dayKey: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: HALIFAX_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '0'
  return {
    dayKey: `${value('year')}-${value('month')}-${value('day')}`,
    hour: Number(value('hour')),
    minute: Number(value('minute')),
  }
}

function calendarDayDifference(a: string, b: string): number {
  return Math.round((dateFromDayKey(a).getTime() - dateFromDayKey(b).getTime()) / 86400000)
}

export function timeForDayKey(dayKey: string, hour: number, minute = 0): Date {
  const [year, month, day] = dayKey.split('-').map(Number)
  const candidate = new Date(Date.UTC(year, month - 1, day, hour, minute))
  const local = halifaxDateParts(candidate)
  const localMinutes = local.hour * 60 + local.minute
  const targetMinutes = hour * 60 + minute
  const dayOffsetMinutes = calendarDayDifference(local.dayKey, dayKey) * 1440
  return new Date(candidate.getTime() - (dayOffsetMinutes + localMinutes - targetMinutes) * 60000)
}

export function addDaysToDayKey(dayKey: string, days: number): string {
  const date = dateFromDayKey(dayKey)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function noonForDayKey(dayKey: string): Date {
  return timeForDayKey(dayKey, 12)
}

function formatDayChipLabel(dayKey: string): string {
  return dateFromDayKey(dayKey).toLocaleDateString('en-CA', {
    timeZone: HALIFAX_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
  })
}

export function buildDayOptions(
  today: Date,
  horizon = 7,
  windowStart = FORECAST_WINDOW_START,
  windowEnd = FORECAST_WINDOW_END
): DayOption[] {
  const todayKey = halifaxDayKey(today)
  const options: DayOption[] = []

  for (let offset = 0; offset < horizon; offset++) {
    const key = addDaysToDayKey(todayKey, offset)
    if (key < windowStart) continue
    if (key > windowEnd) break

    options.push({
      key,
      label: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : formatDayChipLabel(key),
      isToday: offset === 0,
    })
  }

  return options
}
