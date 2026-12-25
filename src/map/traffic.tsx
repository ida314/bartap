import { type CSSProperties, type ReactNode, type Ref, use, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { Spot } from '../game/score.ts'
import { prefersReducedMotion } from '../reducedMotion.ts'
import { type Point, spotAlong } from './route.ts'
import { MapContext } from './context.ts'
import { CLOSE } from './style.ts'

/** Down 2nd Ave, across Houston St and up 6th Ave, along the streets in the map files. */
const TAXI_ROUTE: Spot[] = [
  { lat: 40.7447, lon: -73.97595 },
  { lat: 40.7411, lon: -73.9786 },
  { lat: 40.73928, lon: -73.9799 },
  { lat: 40.72564, lon: -73.98982 },
  { lat: 40.72373, lon: -73.99118 },
  { lat: 40.72414, lon: -73.99286 },
  { lat: 40.72457, lon: -73.99431 },
  { lat: 40.72545, lon: -73.99684 },
  { lat: 40.7264, lon: -73.99917 },
  { lat: 40.72782, lon: -74.00132 },
  { lat: 40.7282, lon: -74.00285 },
  { lat: 40.72967, lon: -74.00235 },
  { lat: 40.73171, lon: -74.00079 },
  { lat: 40.74644, lon: -73.99024 },
  { lat: 40.7497, lon: -73.98784 },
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

const TAXI_SECONDS = 48
/** How far along its route the taxi is when the map opens. */
const TAXI_HEAD_START = 7

interface TrafficProps {
  /** Whether the taxi and the boat are out. */
  isOut: boolean
  /** Where the taxi goes at the end of the round, from wherever it was last. */
  taxiTo: Spot | null
}

/** The taxi and the boat, which move on their own in the full view. They would cover street names on a closer map. */
export function Traffic({ isOut, taxiTo }: TrafficProps) {
  const isFullView = useIsFullView()
  // How long the taxi has been driving. It stands still while it's gone.
  const [taxiTime, setTaxiTime] = useState(0)
  if (prefersReducedMotion()) return null
  if (taxiTo) return <RideToBar from={spotAlong(TAXI_ROUTE, (taxiTime / 1000 + TAXI_HEAD_START) / TAXI_SECONDS)} to={taxiTo} />
  if (!isOut || !isFullView) return null
  return (
    <>
      {/* Both are already on their way when the map opens. */}
      <Vehicle id="boat" route={BOAT_ROUTE} className="animate-drive" style={{ animationDuration: '70s', animationDelay: '-26s' }}>
        <svg width="28" height="10" viewBox="0 0 22 8" className="block">
          <path d="M0 0h14c4 0 7 2 8 4-1 2-4 4-8 4H0Z" fill="#fff" />
          <rect x="4" y="2.2" width="6" height="3.6" rx="1" fill="#2f5bff" />
        </svg>
      </Vehicle>
      <CruisingTaxi startTime={taxiTime} onLeave={setTaxiTime} />
    </>
  )
}

/** The taxi on its usual route. It says how long it has driven when it leaves the screen, and goes on from there. */
function CruisingTaxi({ startTime, onLeave }: { startTime: number; onLeave: (time: number) => void }) {
  const taxi = useRef<HTMLDivElement>(null)
  const [firstTime] = useState(startTime)

  // A layout effect, because the animation is gone once the taxi has left the page.
  useLayoutEffect(() => {
    const [animation] = taxi.current!.getAnimations()
    animation.currentTime = firstTime
    return () => onLeave(Number(animation.currentTime))
  }, [firstTime, onLeave])

  const style = { animationDuration: `${TAXI_SECONDS}s`, animationDelay: `-${TAXI_HEAD_START}s` }
  return (
    <Vehicle ref={taxi} id="taxi" route={TAXI_ROUTE} className="animate-drive" style={style}>
      <Taxi />
    </Vehicle>
  )
}

/** The taxi's trip to the bar, at the end of the round. It waits for the map to come to rest. */
function RideToBar({ from, to }: { from: Spot; to: Spot }) {
  const [route] = useState([from, to])
  return (
    <Vehicle id="ride" route={route} startsInView className="animate-ride">
      <Taxi />
    </Vehicle>
  )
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
  /** Starts at the edge of the screen if the route starts further out. */
  startsInView?: boolean
  className: string
  style?: CSSProperties
  children: ReactNode
}

/** Something that moves along a route, which follows the map. Taps go through it. */
function Vehicle({ ref, id, route, startsInView = false, className, style, children }: VehicleProps) {
  const map = use(MapContext)!
  const vehicle = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => vehicle.current!)

  useEffect(() => {
    function draw() {
      const points: Point[] = route.map(({ lat, lon }) => map.project([lon, lat]))
      if (startsInView) points[0] = enterAt(points[0], points[1], map.getContainer())
      vehicle.current!.style.offsetPath = `path('M${points.map(({ x, y }) => `${x} ${y}`).join('L')}')`
    }
    draw()
    const move = map.on('move', draw)
    return () => move.unsubscribe()
  }, [map, route, startsInView])

  return createPortal(
    <div ref={vehicle} aria-hidden data-testid={id} className={`pointer-events-none absolute top-0 left-0 ${className}`} style={style}>
      {children}
    </div>,
    map.getCanvasContainer(),
  )
}

/** Where the line from a point to a target on the screen comes into view, or the point itself if it's in view already. */
function enterAt(from: Point, target: Point, { clientWidth, clientHeight }: HTMLElement): Point {
  // How much of the way is outside the edges, in each direction.
  const outside = (start: number, end: number, size: number) =>
    start < 0 ? start / (start - end) : start > size ? (start - size) / (start - end) : 0
  const skipped = Math.max(outside(from.x, target.x, clientWidth), outside(from.y, target.y, clientHeight))
  return { x: from.x + (target.x - from.x) * skipped, y: from.y + (target.y - from.y) * skipped }
}

/** Whether the map is far enough out to name only neighborhoods. */
function useIsFullView(): boolean {
  const map = use(MapContext)!
  const subscribe = useCallback(
    (onChange: () => void) => {
      const zoom = map.on('zoom', onChange)
      return () => zoom.unsubscribe()
    },
    [map],
  )
  return useSyncExternalStore(subscribe, () => map.getZoom() < CLOSE)
}
