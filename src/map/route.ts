import { distanceInMeters, type Spot } from '../game/score.ts'

/** A point on the screen. */
export interface Point {
  x: number
  y: number
}

/** The spot this far along a route, where 0 is its start and 1 its end. After the end it starts over. */
export function spotAlong(route: Spot[], progress: number): Spot {
  const lengths = route.slice(1).map((spot, i) => distanceInMeters(route[i], spot))
  let left = (progress % 1) * lengths.reduce((sum, length) => sum + length, 0)
  let leg = 0
  while (leg < lengths.length - 1 && left > lengths[leg]) left -= lengths[leg++]
  const [from, to] = [route[leg], route[leg + 1]]
  const share = left / lengths[leg]
  return { lat: from.lat + (to.lat - from.lat) * share, lon: from.lon + (to.lon - from.lon) * share }
}
