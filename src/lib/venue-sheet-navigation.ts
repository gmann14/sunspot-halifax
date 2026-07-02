import type { VenueWithForecast } from '@/types'

export type VenueSheetDirection = 'previous' | 'next'
export type VenueSheetGestureAction = VenueSheetDirection | 'close' | 'reset'

export interface VenueNavigationState {
  currentIndex: number
  total: number
  previousVenue: VenueWithForecast | null
  nextVenue: VenueWithForecast | null
}

const HORIZONTAL_SWIPE_THRESHOLD_PX = 72
const VERTICAL_DISMISS_THRESHOLD_PX = 100
const AXIS_DOMINANCE_RATIO = 1.2

export function getVenueNavigationState(
  venues: VenueWithForecast[],
  currentVenueId: string | null | undefined
): VenueNavigationState {
  const currentIndex = currentVenueId
    ? venues.findIndex((venue) => venue.id === currentVenueId)
    : -1

  return {
    currentIndex,
    total: venues.length,
    previousVenue: currentIndex > 0 ? venues[currentIndex - 1] : null,
    nextVenue:
      currentIndex >= 0 && currentIndex < venues.length - 1
        ? venues[currentIndex + 1]
        : null,
  }
}

export function getAdjacentVenue(
  venues: VenueWithForecast[],
  currentVenueId: string | null | undefined,
  direction: VenueSheetDirection
): VenueWithForecast | null {
  const state = getVenueNavigationState(venues, currentVenueId)
  return direction === 'previous' ? state.previousVenue : state.nextVenue
}

export function classifyVenueSheetGesture(deltaX: number, deltaY: number): VenueSheetGestureAction {
  const absX = Math.abs(deltaX)
  const absY = Math.abs(deltaY)
  const isHorizontalSwipe =
    absX >= HORIZONTAL_SWIPE_THRESHOLD_PX && absX > absY * AXIS_DOMINANCE_RATIO

  if (isHorizontalSwipe) {
    return deltaX > 0 ? 'previous' : 'next'
  }

  const isDownwardDismiss =
    deltaY >= VERTICAL_DISMISS_THRESHOLD_PX && absY > absX * AXIS_DOMINANCE_RATIO

  if (isDownwardDismiss) {
    return 'close'
  }

  return 'reset'
}
