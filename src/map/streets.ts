import { distanceInMeters, type Spot } from '../game/score.ts'

/** A street between two corners. Streets that share a corner have the exact same coordinates there. */
export interface Street {
  /** If so, it goes from the start of the line to its end. */
  oneWay: boolean
  /** The latitude and longitude of its corners and the bends in between. */
  line: number[][]
}

/** One direction of a street. */
interface Lane {
  street: Street
  line: Spot[]
  start: string
  end: string
  length: number
}

/** A place on a lane. */
interface Stop {
  lane: Lane
  /** How many meters from the start of the lane it is. */
  along: number
  spot: Spot
  /** Which bend comes next. */
  next: number
}

/**
 * The shortest way to the street next to `to`, along the streets and never the wrong way. It sets off from `from` in the
 * direction of `ahead` without turning around. This is A*: it tries the corners in order of how short the trip through
 * them can be at best.
 */
export function findRoute(streets: Street[], from: Spot, ahead: Spot, to: Spot): Spot[] | null {
  const lanes = streets.flatMap(lanesOf)
  const first = closest(lanes, from, (a, b) => isSameWay(from, ahead, a, b))[0]
  // Both directions of the street, if it has two.
  const last = closest(lanes, to)
  if (!first || last.length === 0) return null

  const straightOn = last.find(({ lane, along }) => lane === first.lane && along >= first.along)
  if (straightOn) return [from, ...first.lane.line.slice(first.next, straightOn.next), straightOn.spot]

  const lanesFrom = new Map<string, Lane[]>()
  for (const lane of lanes) lanesFrom.set(lane.start, [...(lanesFrom.get(lane.start) ?? []), lane])
  const target = last[0].spot
  const cornerSpot = (lane: Lane) => lane.line.at(-1)!
  interface Trip {
    meters: number
    /** The last lane it took. */
    lane: Lane
    before: Trip | null
    /** Set once it has reached the target. */
    stop?: Stop
  }
  const estimate = ({ meters, lane, stop }: Trip) => meters + (stop ? 0 : distanceInMeters(cornerSpot(lane), target))
  const open: Trip[] = [{ meters: first.lane.length - first.along, lane: first.lane, before: null }]
  const done = new Set<string>()

  while (open.length > 0) {
    const best = open.reduce((a, b) => (estimate(b) < estimate(a) ? b : a))
    open.splice(open.indexOf(best), 1)
    if (best.stop) return [from, ...first.lane.line.slice(first.next), ...laterSpots(best), best.stop.spot]
    if (done.has(best.lane.end)) continue
    done.add(best.lane.end)
    for (const lane of lanesFrom.get(best.lane.end) ?? []) {
      if (!best.before && lane.street === first.lane.street) continue
      const stop = last.find((stop) => stop.lane === lane)
      if (stop) open.push({ meters: best.meters + stop.along, lane, before: best, stop })
      open.push({ meters: best.meters + lane.length, lane, before: best })
    }
  }
  return null

  /** The bends and corners after the first lane, up to the stop. */
  function laterSpots(trip: Trip): Spot[] {
    if (!trip.before) return []
    return [...laterSpots(trip.before), ...trip.lane.line.slice(1, trip.stop?.next)]
  }
}

function lanesOf(street: Street): Lane[] {
  const line = street.line.map(([lat, lon]) => ({ lat, lon }))
  const lane = (line: Spot[]): Lane => ({
    street,
    line,
    start: `${line[0].lat},${line[0].lon}`,
    end: `${line.at(-1)!.lat},${line.at(-1)!.lon}`,
    length: line.slice(1).reduce((sum, spot, i) => sum + distanceInMeters(line[i], spot), 0),
  })
  return street.oneWay ? [lane(line)] : [lane(line), lane(line.toReversed())]
}

/** The places on lanes that are closest to a spot. Two directions of one street are equally close. */
function closest(lanes: Lane[], to: Spot, isWanted: (a: Spot, b: Spot) => boolean = () => true): Stop[] {
  let best: Stop[] = []
  let least = Infinity
  for (const lane of lanes) {
    let along = 0
    let nearest: Stop | null = null
    let meters = Infinity
    for (let next = 1; next < lane.line.length; next++) {
      const [a, b] = [lane.line[next - 1], lane.line[next]]
      const length = distanceInMeters(a, b)
      const share = shareOf(a, b, to)
      const spot = between(a, b, share)
      const away = distanceInMeters(spot, to)
      if (away < meters && isWanted(a, b)) {
        meters = away
        nearest = { lane, along: along + share * length, spot, next }
      }
      along += length
    }
    if (!nearest || meters > least + 0.01) continue
    if (meters < least - 0.01) best = []
    least = Math.min(least, meters)
    best.push(nearest)
  }
  return best
}

/** Whether two steps go in roughly the same direction. */
function isSameWay(from: Spot, to: Spot, a: Spot, b: Spot): boolean {
  const [step, other] = [toMeters(from, to), toMeters(a, b)]
  return step.x * other.x + step.y * other.y > 0.5 * Math.hypot(step.x, step.y) * Math.hypot(other.x, other.y)
}

/** How far along the line from a to b the closest point to a spot is, from 0 to 1. */
function shareOf(a: Spot, b: Spot, spot: Spot): number {
  const [line, way] = [toMeters(a, b), toMeters(a, spot)]
  const share = (line.x * way.x + line.y * way.y) / (line.x ** 2 + line.y ** 2 || 1)
  return Math.min(Math.max(share, 0), 1)
}

const toMeters = (from: Spot, to: Spot) => ({
  x: Math.sign(to.lon - from.lon) * distanceInMeters({ ...from, lon: to.lon }, from),
  y: Math.sign(to.lat - from.lat) * distanceInMeters({ ...from, lat: to.lat }, from),
})

/** The spot this share of the way from a to b. */
export const between = (a: Spot, b: Spot, share: number): Spot => ({
  lat: a.lat + (b.lat - a.lat) * share,
  lon: a.lon + (b.lon - a.lon) * share,
})
