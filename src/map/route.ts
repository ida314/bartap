import { distanceInMeters, type Spot } from '../game/score.ts'
import { between } from './streets.ts'

/** A point on the screen. */
export interface Point {
  x: number
  y: number
}

/** Turns are rounded this much, in pixels. */
const TURN = 6

export const lengthOf = (route: Spot[]) => route.slice(1).reduce((sum, spot, i) => sum + distanceInMeters(route[i], spot), 0)

/** What's left of a route after this many meters. It starts with the spot reached by then. */
export function restOf(route: Spot[], meters: number): Spot[] {
  const [from, to, ...others] = route
  const length = distanceInMeters(from, to)
  if (meters > length && others.length > 0) return restOf(route.slice(1), meters - length)
  return [between(from, to, length > 0 ? Math.min(meters / length, 1) : 0), to, ...others]
}

/** An SVG path along these points, with rounded turns. */
export function roundedPath(points: Point[]): string {
  /** On the way from a to b, but at most halfway. */
  const step = (a: Point, b: Point) => {
    const share = Math.min(TURN / (Math.hypot(b.x - a.x, b.y - a.y) || 1), 0.5)
    return `${a.x + (b.x - a.x) * share} ${a.y + (b.y - a.y) * share}`
  }
  const turns = points.slice(1, -1).map((point, i) => `L${step(point, points[i])}Q${point.x} ${point.y} ${step(point, points[i + 2])}`)
  const [first, last] = [points[0], points.at(-1)!]
  return `M${first.x} ${first.y}${turns.join('')}L${last.x} ${last.y}`
}
