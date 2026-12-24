/** A point on the map, in degrees. */
export interface Spot {
  lat: number
  lon: number
}

export type Temperature = 'freezing' | 'cold' | 'warm' | 'hot' | 'on fire'

/** A guess this close counts as a bullseye. */
export const BULLSEYE_METERS = 40

/** How much the neighborhood hint takes off the day's score, in percent. */
export const HINT_COST = 30

const METERS_PER_DEGREE_LAT = 111132
const METERS_PER_DEGREE_LON = 84357 // in lower Manhattan
const METERS_PER_FOOT = 0.3048

/** Straight-line distance. Treats the ground as flat, which is fine over a few kilometers. */
export function distanceInMeters(a: Spot, b: Spot): number {
  return Math.hypot((a.lat - b.lat) * METERS_PER_DEGREE_LAT, (a.lon - b.lon) * METERS_PER_DEGREE_LON)
}

/** A distance the way players see it. */
export function inMetersAndFeet(meters: number): string {
  const rounded = (distance: number) => (Math.round(distance / 10) * 10).toLocaleString('en-US')
  return `${rounded(meters)} m (${rounded(meters / METERS_PER_FOOT)} ft)`
}

export function temperatureFor(meters: number): Temperature {
  if (meters < 150) return 'on fire'
  if (meters < 400) return 'hot'
  if (meters < 800) return 'warm'
  if (meters < 1500) return 'cold'
  return 'freezing'
}

/** Points for one guess, from 0 to 1000. */
export function pointsFor(meters: number): number {
  return meters <= BULLSEYE_METERS ? 1000 : Math.round(1000 * Math.exp(-meters / 500))
}

/** The day's score. Using the neighborhood hint costs part of it. */
export function dayScore(meters: number, usedHint: boolean): number {
  const points = pointsFor(meters)
  // Divides last to stay exact. 45 * 0.7 comes out just under 31.5, which would round down.
  return usedHint ? Math.round((points * (100 - HINT_COST)) / 100) : points
}
