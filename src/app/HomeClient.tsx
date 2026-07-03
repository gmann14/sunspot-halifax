'use client'

import { useState, useMemo, useCallback, useEffect, useRef, Suspense, lazy } from 'react'
import type { VenueWithForecast, FilterState, VenueSunForecast } from '@/types'
import { getCurrentSlot, isSunUp, isPatioSeason } from '@/lib/suncalc-helpers'
import { useVenuesWithCloudCover } from '@/lib/use-cloud-cover'
import { sortByBestMatch, haversineDistance, isVenueOpen, continuousSunMinutes, nextSunWindow, bestSunWindow } from '@/lib/venues'
import { buildDayOptions, dateFromDayKey, halifaxDayKey, noonForDayKey } from '@/lib/forecast-days'
import WeatherBanner from '@/components/WeatherBanner'
import DaySelector from '@/components/DaySelector'
import TimeSlider from '@/components/TimeSlider'
import FilterBar from '@/components/FilterBar'
import SearchBar from '@/components/SearchBar'
import VenueList from '@/components/VenueList'
import VenueDetailSheet from '@/components/VenueDetailSheet'
import SuggestPatioModal from '@/components/SuggestPatioModal'
import { MapSkeleton, VenueListSkeleton } from '@/components/LoadingSkeleton'
import { useFavorites } from '@/lib/use-favorites'
import { useRecentlyViewed } from '@/lib/use-recently-viewed'
import { useOnboarding } from '@/lib/use-onboarding'
import { useWalkingRoutes } from '@/lib/use-walking-routes'
import { formatWalkingRouteTime } from '@/lib/walking-routes'
import { trackEvent } from '@/lib/analytics'

const Map = lazy(() => import('@/components/Map'))

interface HomeClientProps {
  initialVenues: VenueWithForecast[]
}

type ForecastsBySlug = Record<string, VenueSunForecast[]>

interface ForecastApiResponse {
  day: string
  venues: ForecastsBySlug
}

function defaultTimeForForecasts(forecastsBySlug: ForecastsBySlug | undefined, dayKey: string): Date {
  if (!forecastsBySlug) return noonForDayKey(dayKey)

  let best: { start: Date; duration: number } | null = null
  for (const forecasts of Object.values(forecastsBySlug)) {
    const window = bestSunWindow(forecasts)
    if (!window) continue
    const duration = window.end.getTime() - window.start.getTime()
    if (
      !best ||
      duration > best.duration ||
      (duration === best.duration && window.start.getTime() < best.start.getTime())
    ) {
      best = { start: window.start, duration }
    }
  }

  return best?.start ?? noonForDayKey(dayKey)
}

export default function HomeClient({ initialVenues }: HomeClientProps) {
  // Live overcast override: clear-sky precomputed forecasts + client-side
  // Open-Meteo cloud cover (≥80% cover → shade), replacing the old
  // cron-baked weather adjustment.
  const todayKey = useMemo(() => halifaxDayKey(getCurrentSlot()), [])
  const dayOptions = useMemo(() => buildDayOptions(new Date()), [])
  const [selectedDay, setSelectedDay] = useState(todayKey)
  const [forecastCache, setForecastCache] = useState<Record<string, ForecastsBySlug>>({})
  const [loadingForecastDay, setLoadingForecastDay] = useState<string | null>(null)
  const pendingDefaultDayRef = useRef<string | null>(null)
  const todayVenuesWithCloudCover = useVenuesWithCloudCover(initialVenues)
  const [selectedVenue, setSelectedVenue] = useState<VenueWithForecast | null>(null)
  const [selectedTime, setSelectedTime] = useState(() => getCurrentSlot())
  const [isNow, setIsNow] = useState(true)
  const [userLocation, setUserLocation] = useState<{
    lat: number
    lng: number
  } | null>(null)
  const [filters, setFilters] = useState<FilterState>({
    sunnyNow: false,
    hideClosed: true,
    venueTypes: [],
    sortBy: 'best_match',
    searchQuery: '',
    favoritesOnly: false,
  })
  const [suggestOpen, setSuggestOpen] = useState(false)

  const { favorites, toggleFavorite, isFavorite } = useFavorites()
  const { recentIds, addRecentlyViewed } = useRecentlyViewed()
  const onboarding = useOnboarding()
  const selectedDayIsToday = selectedDay === todayKey
  const selectedDayDate = useMemo(() => dateFromDayKey(selectedDay), [selectedDay])

  useEffect(() => {
    if (selectedDayIsToday || forecastCache[selectedDay]) return

    const controller = new AbortController()
    setLoadingForecastDay(selectedDay)

    fetch(`/api/forecasts?day=${encodeURIComponent(selectedDay)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Forecast request failed: ${response.status}`)
        return (await response.json()) as ForecastApiResponse
      })
      .then((payload) => {
        const venues = payload.venues ?? {}
        setForecastCache((current) => ({ ...current, [selectedDay]: venues }))
        if (pendingDefaultDayRef.current === selectedDay) {
          setSelectedTime(defaultTimeForForecasts(venues, selectedDay))
          pendingDefaultDayRef.current = null
        }
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setForecastCache((current) => ({ ...current, [selectedDay]: {} }))
        if (pendingDefaultDayRef.current === selectedDay) {
          setSelectedTime(noonForDayKey(selectedDay))
          pendingDefaultDayRef.current = null
        }
      })
      .finally(() => {
        setLoadingForecastDay((day) => (day === selectedDay ? null : day))
      })

    return () => controller.abort()
  }, [selectedDay, selectedDayIsToday, forecastCache])

  const rawVenuesForSelectedDay = useMemo(() => {
    if (selectedDayIsToday) return initialVenues
    const forecastsBySlug = forecastCache[selectedDay] ?? {}
    return initialVenues.map((venue) => ({
      ...venue,
      forecasts: forecastsBySlug[venue.slug] ?? [],
    }))
  }, [initialVenues, selectedDay, selectedDayIsToday, forecastCache])

  const venues = selectedDayIsToday ? todayVenuesWithCloudCover : rawVenuesForSelectedDay

  const sunIsDown = !isSunUp(selectedTime)
  const offSeason = !isPatioSeason(selectedTime)

  // Recompute venue sun statuses for the selected time slot
  const venuesAtTime = useMemo(() => {
    return venues.map((venue) => {
      const forecasts = venue.forecasts ?? []
      const currentForecast = forecasts.find((f) => {
        const fSlot = new Date(f.slot_starts_at)
        return Math.abs(fSlot.getTime() - selectedTime.getTime()) < 15 * 60 * 1000
      })

      const status = currentForecast?.status ?? 'unknown'
      const sunMins = status === 'sun'
        ? continuousSunMinutes(forecasts, selectedTime)
        : 0
      const nextSun = status !== 'sun'
        ? nextSunWindow(forecasts, selectedTime)
        : null
      const best = bestSunWindow(forecasts)

      return {
        ...venue,
        current_status: status,
        current_confidence: currentForecast?.confidence ?? venue.patio_confidence,
        continuous_sun_minutes: sunMins,
        minutes_until_sun: nextSun
          ? Math.round((nextSun.getTime() - selectedTime.getTime()) / 60000)
          : null,
        best_sun_start: best?.start.toISOString() ?? null,
        best_sun_end: best?.end.toISOString() ?? null,
      }
    })
  }, [venues, selectedTime])

  const walkingDestinations = useMemo(
    () =>
      venuesAtTime.map((venue) => ({
        id: venue.id,
        lat: venue.lat,
        lng: venue.lng,
      })),
    [venuesAtTime]
  )
  const walkingRoutes = useWalkingRoutes(userLocation, walkingDestinations)
  const walkingRouteDistances = useMemo(() => {
    const distances: Record<string, number | undefined> = {}
    for (const [venueId, route] of Object.entries(walkingRoutes)) {
      distances[venueId] = route.distanceMeters
    }
    return distances
  }, [walkingRoutes])

  // Filter venues
  const filteredVenues = useMemo(() => {
    let result: VenueWithForecast[] = venuesAtTime

    // Text search
    if (filters.searchQuery) {
      const q = filters.searchQuery.toLowerCase()
      result = result.filter((v) => v.name.toLowerCase().includes(q))
    }

    // Favorites only
    if (filters.favoritesOnly) {
      result = result.filter((v) => favorites.includes(v.id))
    }

    // Sunny Now
    if (filters.sunnyNow) {
      result = result.filter((v) => v.current_status === 'sun' || v.current_status === 'partial_sun')
    }

    // Hide Closed
    if (filters.hideClosed) {
      result = result.filter((v) => isVenueOpen(v, selectedTime))
    }

    // Venue type filter
    if (filters.venueTypes.length > 0) {
      result = result.filter((v) => filters.venueTypes.includes(v.type))
    }

    // Sort
    if (filters.sortBy === 'best_match') {
      result = sortByBestMatch(result, userLocation?.lat, userLocation?.lng, walkingRouteDistances)
    } else if (filters.sortBy === 'distance' && userLocation) {
      result = [...result].sort(
        (a, b) =>
          (walkingRouteDistances[a.id] ?? haversineDistance(userLocation.lat, userLocation.lng, a.lat, a.lng)) -
          (walkingRouteDistances[b.id] ?? haversineDistance(userLocation.lat, userLocation.lng, b.lat, b.lng))
      )
    }

    return result
  }, [venuesAtTime, filters, selectedTime, userLocation, favorites, walkingRouteDistances])

  const allInShade = useMemo(
    () =>
      venuesAtTime.length > 0 &&
      venuesAtTime.every((v) => v.current_status !== 'sun' && v.current_status !== 'partial_sun') &&
      !sunIsDown,
    [venuesAtTime, sunIsDown]
  )

  const hasActiveFilters =
    filters.sunnyNow ||
    !filters.hideClosed ||
    filters.venueTypes.length > 0 ||
    filters.searchQuery.length > 0 ||
    filters.favoritesOnly

  const handleTimeChange = useCallback((time: Date) => {
    pendingDefaultDayRef.current = null
    setSelectedTime(time)
    setIsNow(false)
    trackEvent('time_slider_scrub')
    onboarding.dismiss('time_slider')
  }, [onboarding])

  const handleNowClick = useCallback(() => {
    setSelectedTime(getCurrentSlot())
    setIsNow(true)
  }, [])

  const handleDaySelect = useCallback((day: string) => {
    if (day === selectedDay) return
    setSelectedDay(day)

    if (day === todayKey) {
      pendingDefaultDayRef.current = null
      setSelectedTime(getCurrentSlot())
      setIsNow(true)
      return
    }

    setIsNow(false)
    const cached = forecastCache[day]
    pendingDefaultDayRef.current = cached ? null : day
    setSelectedTime(defaultTimeForForecasts(cached, day))
  }, [forecastCache, selectedDay, todayKey])

  const handleMapInteraction = useCallback(() => {
    if (!userLocation) {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setUserLocation({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            })
          },
          () => {
            // Permission denied — that's fine
          }
        )
      }
    }
  }, [userLocation])

  const handleClearFilters = useCallback(() => {
    setFilters({
      sunnyNow: false,
      hideClosed: true,
      venueTypes: [],
      sortBy: 'best_match',
      searchQuery: '',
      favoritesOnly: false,
    })
  }, [])

  const handleVenueClick = useCallback((venue: VenueWithForecast) => {
    setSelectedVenue(venue)
    addRecentlyViewed(venue.id)
    trackEvent('venue_tap', { venue_name: venue.name, venue_type: venue.type })
  }, [addRecentlyViewed])

  // Build recently viewed venue list
  const recentlyViewedVenues = useMemo((): VenueWithForecast[] => {
    if (recentIds.length === 0) return []
    const result: VenueWithForecast[] = []
    for (const id of recentIds) {
      const v = venuesAtTime.find((venue) => venue.id === id)
      if (v) result.push(v)
    }
    return result
  }, [recentIds, venuesAtTime])

  const selectedVenueForSheet = useMemo(() => {
    if (!selectedVenue) return null
    return venuesAtTime.find((venue) => venue.id === selectedVenue.id) ?? selectedVenue
  }, [selectedVenue, venuesAtTime])

  return (
    <div id="main-content" className="flex flex-col h-dvh overflow-hidden">
      {/* Header */}
      <header className="shrink-0">
        <div className="flex items-center justify-between px-4 py-2 bg-white border-b border-gray-100">
          <h1 className="text-lg font-bold text-amber-600">
            ☀️ SunSpot Halifax
          </h1>
          <SearchBar
            value={filters.searchQuery}
            onChange={(q) => setFilters((f) => ({ ...f, searchQuery: q }))}
          />
        </div>
        {selectedDayIsToday && <WeatherBanner />}
        {offSeason && (
          <div className="px-4 py-2 bg-blue-50 text-blue-700 text-xs text-center">
            Patio season: May–October. Some patios may be closed.
          </div>
        )}
        <FilterBar
          filters={filters}
          onChange={setFilters}
          selectedTime={selectedTime}
          isNow={isNow}
          hasLocation={!!userLocation}
          hasFavorites={favorites.length > 0}
          showSunnyTooltip={onboarding.shouldShow('sunny_now')}
          onSunnyTooltipDismiss={() => onboarding.dismiss('sunny_now')}
        />
      </header>

      {/* Map */}
      <div className="shrink-0 h-[40vh] min-h-[200px] relative">
        <Suspense fallback={<MapSkeleton />}>
          <Map
            venues={filteredVenues}
            selectedVenue={selectedVenue}
            onVenueClick={handleVenueClick}
            onMapInteraction={handleMapInteraction}
            selectedTime={selectedTime}
          />
        </Suspense>
      </div>

      {/* Time Slider */}
      <div className="shrink-0 relative">
        <DaySelector
          options={dayOptions}
          selectedDay={selectedDay}
          onSelectDay={handleDaySelect}
          showClearSkyCaveat={!selectedDayIsToday}
          isLoading={loadingForecastDay === selectedDay}
        />
        <TimeSlider
          value={selectedTime}
          onChange={handleTimeChange}
          onNowClick={handleNowClick}
          isNow={isNow}
          day={selectedDayDate}
          showNow={selectedDayIsToday}
        />
        {onboarding.shouldShow('time_slider') && (
          <div className="onboarding-tooltip" style={{ bottom: -36, left: '50%', transform: 'translateX(-50%)' }}>
            Drag to see how shadows move
          </div>
        )}
      </div>

      {/* Venue List */}
      <div className="flex-1 overflow-y-auto">
        {venues.length === 0 ? (
          <VenueListSkeleton />
        ) : (
          <>
            <VenueList
              venues={filteredVenues}
              onVenueClick={handleVenueClick}
              userLat={userLocation?.lat}
              userLng={userLocation?.lng}
              walkingRoutes={walkingRoutes}
              selectedTime={selectedTime}
              isToday={selectedDayIsToday}
              isEmpty={filteredVenues.length === 0}
              hasFilters={hasActiveFilters}
              onClearFilters={handleClearFilters}
              allInShade={allInShade}
              sunIsDown={sunIsDown}
              isFavorite={isFavorite}
              onToggleFavorite={toggleFavorite}
            />

            {/* Recently Viewed */}
            {recentlyViewedVenues.length > 0 && !hasActiveFilters && (
              <div className="border-t border-gray-100">
                <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  Recently Viewed
                </h3>
                <VenueList
                  venues={recentlyViewedVenues}
                  onVenueClick={handleVenueClick}
                  userLat={userLocation?.lat}
                  userLng={userLocation?.lng}
                  walkingRoutes={walkingRoutes}
                  selectedTime={selectedTime}
                  isToday={selectedDayIsToday}
                  isEmpty={false}
                  hasFilters={false}
                  allInShade={false}
                  sunIsDown={false}
                  isFavorite={isFavorite}
                  onToggleFavorite={toggleFavorite}
                />
              </div>
            )}

            {/* Suggest a Patio */}
            <div className="px-4 py-4 border-t border-gray-100 text-center">
              <button
                onClick={() => {
                  setSuggestOpen(true)
                  trackEvent('submission_start')
                }}
                className="text-sm text-amber-600 hover:text-amber-700 font-medium"
              >
                + Suggest a Patio
              </button>
            </div>
          </>
        )}
      </div>

      {/* Venue Detail Bottom Sheet */}
      <VenueDetailSheet
        venue={selectedVenueForSheet}
        onClose={() => setSelectedVenue(null)}
        navigationVenues={filteredVenues}
        onNavigateVenue={handleVenueClick}
        distanceMeters={
          selectedVenueForSheet && userLocation
            ? haversineDistance(
                userLocation.lat,
                userLocation.lng,
                selectedVenueForSheet.lat,
                selectedVenueForSheet.lng
              )
            : undefined
        }
        walkingTimeText={
          selectedVenueForSheet && userLocation
            ? formatWalkingRouteTime(
                walkingRoutes[selectedVenueForSheet.id],
                haversineDistance(
                  userLocation.lat,
                  userLocation.lng,
                  selectedVenueForSheet.lat,
                  selectedVenueForSheet.lng
                )
              )
            : undefined
        }
        selectedTime={selectedTime}
        isToday={selectedDayIsToday}
        isFavorite={selectedVenueForSheet ? isFavorite(selectedVenueForSheet.id) : false}
        onToggleFavorite={toggleFavorite}
      />

      {/* Suggest a Patio Modal */}
      <SuggestPatioModal
        open={suggestOpen}
        onClose={() => setSuggestOpen(false)}
      />
    </div>
  )
}
