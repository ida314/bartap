import type { Spot } from '../game/score.ts'

/**
 * The play area, clockwise from the northwest. The north and south edges are the two lines in the
 * spec, near 34th St and Chambers St. The other edges run down the middle of the two rivers.
 * The box around it is also in data/build.py.
 */
export const OUTLINE: Spot[] = [
  { lat: 40.7615, lon: -74.015 },
  { lat: 40.7412, lon: -73.9665 },
  { lat: 40.736, lon: -73.968 },
  { lat: 40.7268, lon: -73.967 },
  { lat: 40.7138, lon: -73.9718 },
  { lat: 40.7085, lon: -73.975 },
  { lat: 40.7068, lon: -73.99 },
  { lat: 40.706, lon: -73.9945 },
  { lat: 40.7219, lon: -74.02 },
  { lat: 40.754, lon: -74.02 },
]

/** Counts how many edges lie west of the spot. An odd number means it's inside. */
export function isInPlayArea({ lat, lon }: Spot): boolean {
  return (
    OUTLINE.filter((a, i) => {
      const b = OUTLINE.at(i - 1)!
      return a.lat > lat !== b.lat > lat && lon > a.lon + ((lat - a.lat) / (b.lat - a.lat)) * (b.lon - a.lon)
    }).length %
      2 ===
    1
  )
}
