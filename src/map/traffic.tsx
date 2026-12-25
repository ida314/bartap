import { type CSSProperties, type ReactNode, type Ref, type RefObject, use, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Spot } from '../game/score.ts'
import { cameraFor, isInView, type Size } from './camera.ts'
import { MapContext } from './context.ts'
import { lengthOf, restOf, roundedPath } from './route.ts'
import { findRoute, type Street } from './streets.ts'

/** Down 2nd Ave, across Houston St and up 6th Ave, along the streets in streets.json. */
const TAXI_ROUTE: Spot[] = [
  { lat: 40.7447, lon: -73.97595 },
  { lat: 40.72741, lon: -73.98853 },
  { lat: 40.72411, lon: -73.99096 },
  { lat: 40.72379, lon: -73.99124 },
  { lat: 40.72423, lon: -73.99265 },
  { lat: 40.72514, lon: -73.99525 },
  { lat: 40.72559, lon: -73.99699 },
  { lat: 40.72847, lon: -74.0028 },
  { lat: 40.7297, lon: -74.00219 },
  { lat: 40.73106, lon: -74.00141 },
  { lat: 40.74667, lon: -73.99007 },
  { lat: 40.7494, lon: -73.98804 },
]

/** Down the Hudson, clear of the piers, and out into the harbor. */
const BOAT_ROUTE: Spot[] = [
  { lat: 40.758, lon: -74.0125 },
  { lat: 40.748, lon: -74.0142 },
  { lat: 40.735, lon: -74.0162 },
  { lat: 40.725, lon: -74.0182 },
  { lat: 40.716, lon: -74.0208 },
  { lat: 40.704, lon: -74.026 },
]

/** How many meters the taxi drives in a second on its loop. */
const TAXI_SPEED = 135
/** On its way to the bar, it's in a hurry. */
const RIDE_SPEED = 2 * TAXI_SPEED
const LOOP_SECONDS = lengthOf(TAXI_ROUTE) / TAXI_SPEED
/** How long the taxi has been on its way when the map opens. */
const HEAD_START_SECONDS = 7
/** How long the map takes to move once the guess is locked in. */
const MAP_MOVE_SECONDS = 0.8

export interface Ride {
  to: Spot
  /** The spots that the map shows at the end. */
  view: Spot[]
}

interface TrafficProps {
  /** Whether the taxi and the boat are on their usual way. */
  isOut: boolean
  /** The taxi's trip at the end of the round, from wherever it is by then. */
  ride: Ride | null
}

/** The taxi and the boat. */
export function Traffic({ isOut, ride }: TrafficProps) {
  const streets = useStreets()
  const taxi = useRef<HTMLDivElement>(null)
  // Without the streets, the taxi can't find the way and stays out of the picture.
  if (ride) return streets && <RideToBar streets={streets} loopingTaxi={taxi} {...ride} />
  if (!isOut) return null
  return (
    <>
      {/* Both are already on their way when the map opens. */}
      <Vehicle id="boat" route={BOAT_ROUTE} className="animate-drive" style={{ animationDuration: '70s', animationDelay: '-26s' }}>
        <svg width="28" height="10" viewBox="0 0 22 8" className="block">
          <path d="M0 0h14c4 0 7 2 8 4-1 2-4 4-8 4H0Z" fill="#fff" />
          <rect x="4" y="2.2" width="6" height="3.6" rx="1" fill="#2f5bff" />
        </svg>
      </Vehicle>
      <Vehicle
        ref={taxi}
        id="taxi"
        route={TAXI_ROUTE}
        className="animate-drive"
        style={{ animationDuration: `${LOOP_SECONDS}s`, animationDelay: `-${HEAD_START_SECONDS}s` }}
      >
        <Taxi />
      </Vehicle>
    </>
  )
}

/** The streets load on the side. The game doesn't need them until the guess is locked in, and works without them. */
function useStreets(): Street[] | null {
  const [streets, setStreets] = useState<Street[] | null>(null)
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/streets.json`)
      .then((response) => response.json())
      .then(setStreets, () => {})
  }, [])
  return streets
}

/** The taxi's trip along the streets to the bar, where it stays. It takes over from the taxi on the loop. */
function RideToBar({ streets, loopingTaxi, to, view }: Ride & { streets: Street[]; loopingTaxi: RefObject<HTMLDivElement | null> }) {
  const map = use(MapContext)!
  const [route] = useState(() => {
    // This runs just before the looping taxi leaves the page, so it still knows how long it has driven.
    const loopTime = loopingTaxi.current?.getAnimations()[0]?.currentTime
    if (loopTime == null) return null
    const [spot, ahead] = restOf(TAXI_ROUTE, ((Number(loopTime) / 1000 + HEAD_START_SECONDS) % LOOP_SECONDS) * TAXI_SPEED)
    const route = findRoute(streets, spot, ahead, to)
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    return route && fromEdge(route, view, { width, height })
  })
  if (!route) return null
  return (
    // On top of the markers, or the bar's dot would hide it once it's there.
    <Vehicle id="ride" route={route} className="animate-ride z-1" style={{ animationDuration: `${lengthOf(route) / RIDE_SPEED}s` }}>
      <Taxi />
    </Vehicle>
  )
}

/** Leaves out the start of a route if it's outside the final view, so the taxi drives in just as the map comes to rest. */
function fromEdge(route: Spot[], view: Spot[], size: Size): Spot[] {
  const camera = cameraFor(view, size)
  const length = lengthOf(route)
  let hidden = 0
  while (hidden < length && !isInView(restOf(route, hidden)[0], camera, size)) hidden += 10
  return restOf(route, Math.max(hidden - MAP_MOVE_SECONDS * RIDE_SPEED, 0))
}

function Taxi() {
  return (
    <svg width="15" height="9" viewBox="0 0 10 6" className="block">
      <rect x=".4" y=".6" width="9.2" height="4.8" rx="1.4" fill="#ffc530" stroke="#15171e" strokeWidth=".5" />
      <rect x="6.2" y="1.3" width="1.5" height="3.4" rx=".4" fill="#15171e" />
    </svg>
  )
}

interface VehicleProps {
  id: string
  ref?: Ref<HTMLDivElement>
  route: Spot[]
  className: string
  style?: CSSProperties
  children: ReactNode
}

/** Something that moves along a route, which follows the map. Taps go through it. */
function Vehicle({ ref, id, route, className, style, children }: VehicleProps) {
  const map = use(MapContext)!
  const vehicle = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => vehicle.current!)

  useEffect(() => {
    function draw() {
      const points = route.map(({ lat, lon }) => map.project([lon, lat]))
      vehicle.current!.style.offsetPath = `path('${roundedPath(points)}')`
    }
    draw()
    const move = map.on('move', draw)
    return () => move.unsubscribe()
  }, [map, route])

  return createPortal(
    <div ref={vehicle} aria-hidden data-testid={id} className={`pointer-events-none absolute top-0 left-0 ${className}`} style={style}>
      {children}
    </div>,
    map.getCanvasContainer(),
  )
}
