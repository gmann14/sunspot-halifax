'use client'

import type { KeyboardEvent } from 'react'
import type { DayOption } from '@/lib/forecast-days'

interface DaySelectorProps {
  options: DayOption[]
  selectedDay: string
  onSelectDay: (day: string) => void
  showClearSkyCaveat: boolean
  isLoading?: boolean
}

function chipId(day: string): string {
  return `forecast-day-${day}`
}

export default function DaySelector({
  options,
  selectedDay,
  onSelectDay,
  showClearSkyCaveat,
  isLoading = false,
}: DaySelectorProps) {
  const selectedIndex = Math.max(0, options.findIndex((option) => option.key === selectedDay))

  function moveSelection(nextIndex: number) {
    const option = options[nextIndex]
    if (!option) return
    onSelectDay(option.key)
    requestAnimationFrame(() => document.getElementById(chipId(option.key))?.focus())
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      moveSelection(Math.min(options.length - 1, index + 1))
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      moveSelection(Math.max(0, index - 1))
    } else if (e.key === 'Home') {
      e.preventDefault()
      moveSelection(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      moveSelection(options.length - 1)
    }
  }

  if (options.length === 0) return null

  return (
    <div className="bg-white border-t border-gray-100 px-4 pt-3 pb-2">
      <div
        className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none]"
        role="tablist"
        aria-label="Forecast day"
      >
        {options.map((option, index) => {
          const selected = option.key === selectedDay
          return (
            <button
              key={option.key}
              id={chipId(option.key)}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected || (selectedIndex === 0 && index === 0) ? 0 : -1}
              aria-label={`${option.label} forecast${selected ? ', selected' : ''}`}
              onClick={() => onSelectDay(option.key)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 ${
                selected
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-gray-200 bg-white text-gray-600 hover:border-amber-300 hover:text-amber-700'
              }`}
            >
              {option.label}
            </button>
          )
        })}
      </div>
      {showClearSkyCaveat && (
        <p className="mt-1 text-[11px] font-medium text-sky-700">
          Clear-sky forecast - weather not included for future days.
          {isLoading ? ' Loading venue forecasts...' : ''}
        </p>
      )}
    </div>
  )
}
