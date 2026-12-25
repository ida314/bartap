import { type CSSProperties, type ReactNode, use, useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { Spot } from '../game/score.ts'
import { prefersReducedMotion } from '../reducedMotion.ts'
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

/** The taxi and the boat, which move on their own in the full view. They would cover street names on a closer map. */
export function Traffic() {
  const isFullView = useIsFullView()
  if (!isFullView || prefersReducedMotion()) return null
  return (
    <>
      {/* Both are already on their way when the map opens. */}
      <Vehicle id="boat" route={BOAT_ROUTE} className="animate-drive" style={{ animationDuration: '70s', animationDelay: '-26s' }}>
        <svg width="28" height="10" viewBox="0 0 22 8" className="block">
          <path d="M0 0h14c4 0 7 2 8 4-1 2-4 4-8 4H0Z" fill="#fff" />
          <rect x="4" y="2.2" width="6" height="3.6" rx="1" fill="#2f5bff" />
        </svg>
      </Vehicle>
      <Vehicle id="taxi" route={TAXI_ROUTE} className="animate-drive" style={{ animationDuration: '48s', animationDelay: '-7s' }}>
        <Taxi />
      </Vehicle>
    </>
  )
}

/** The taxi's one trip from the guess to the bar, at the end of the round. */
export function RideToBar({ from, to }: { from: Spot; to: Spot }) {
  if (prefersReducedMotion()) return null
  return (
    <Vehicle id="ride" route={[from, to]} className="animate-ride animate-delay-1150">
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
  route: Spot[]
  className: string
  style?: CSSProperties
  children: ReactNode
}

/** Something that moves along a route, which follows the map. Taps go through it. */
function Vehicle({ id, route, className, style, children }: VehicleProps) {
  const map = use(MapContext)!
  const vehicle = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function draw() {
      const points = route.map(({ lat, lon }) => map.project([lon, lat])).map(({ x, y }) => `${x} ${y}`)
      vehicle.current!.style.offsetPath = `path('M${points.join('L')}')`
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
