import * as maplibregl from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { type ReactNode, type Ref, use, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Neighborhood } from '../game/day.ts'
import type { Spot } from '../game/score.ts'
import { prefersReducedMotion, useReducedMotion } from '../reducedMotion.ts'
import { isInPlayArea } from './area.ts'
import { AIM_ZOOM, BEARING, type Camera, cameraFor, keepInside } from './camera.ts'
import { MapContext } from './context.ts'
import { cityStyle, pierColor } from './style.ts'
import { type Ride, Traffic } from './traffic.tsx'

maplibregl.setWorkerUrl(workerUrl)

export interface CityMapControls {
  /** Moves the camera to fit these spots, or the whole play area if there are none. */
  show(spots: Spot[]): void
  /** Zooms in on a spot and says whether it had to. If the map is already close, it stays put. */
  zoomInOn(spot: Spot): boolean
}

interface CityMapProps {
  ref: Ref<CityMapControls>
  /** What the camera shows at first. */
  start: Spot[]
  onTap: (spot: Spot) => void
  /** Whether the taxi and the boat are on their usual way. */
  hasTraffic: boolean
  /** The taxi's trip at the end of the round. */
  ride: Ride | null
  /** Markers and shading. */
  children?: ReactNode
}

export function CityMap({ ref, start, onTap, hasTraffic, ride, children }: CityMapProps) {
  const container = useRef<HTMLDivElement>(null)
  const shown = useRef(start)
  const [map, setMap] = useState<maplibregl.Map | null>(null)
  const [busy, setBusy] = useState(true)
  const [isDrawn, setIsDrawn] = useState(false)
  const isStill = useReducedMotion()
  const handleTap = useEffectEvent(onTap)

  useEffect(() => {
    const box = container.current!
    const size = () => ({ width: box.clientWidth, height: box.clientHeight })
    const map = new maplibregl.Map({
      container: box,
      style: cityStyle(new URL(`${import.meta.env.BASE_URL}map/v1/`, document.baseURI).href),
      bearing: BEARING,
      ...toMapLibre(cameraFor(shown.current, size())),
      transformConstrain: ({ lat, lng }, zoom) => toMapLibre(keepInside({ center: { lat, lon: lng }, zoom }, size())),
      dragRotate: false,
      touchPitch: false,
      doubleClickZoom: false,
      // How long names take to fade in.
      fadeDuration: prefersReducedMotion() ? 0 : 300,
      attributionControl: { compact: false },
      locale: { 'Map.Title': 'Map of lower Manhattan' },
    })
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    map.on('movestart', () => setBusy(true))
    map.on('idle', () => {
      setBusy(false)
      setIsDrawn(true)
    })
    map.on('resize', () => map.jumpTo(toMapLibre(cameraFor(shown.current, size()))))
    map.on('click', ({ lngLat, originalEvent }) => {
      const spot = { lat: lngLat.lat, lon: lngLat.lng }
      // A tap on a marker also arrives here, but it isn't meant for the map.
      if (originalEvent.target === map.getCanvas() && isInPlayArea(spot)) handleTap(spot)
    })
    setMap(map)
    return () => map.remove()
  }, [])

  useImperativeHandle(ref, () => {
    function show(spots: Spot[]) {
      shown.current = spots
      const { clientWidth: width, clientHeight: height } = container.current!
      map?.easeTo({ ...toMapLibre(cameraFor(spots, { width, height })), duration: 800, easing: easeInOut })
    }
    function zoomInOn(spot: Spot) {
      if (!map || map.getZoom() >= AIM_ZOOM) return false
      show([spot])
      return true
    }
    return { show, zoomInOn }
  }, [map])

  return (
    <div ref={container} className="h-full" aria-busy={busy}>
      <MapContext value={map}>
        {map && children}
        {/* After the line, so the taxi drives on top of it. The pin comes later and lies on top of the taxi. */}
        {isDrawn && !isStill && <Traffic isOut={hasTraffic} ride={ride} />}
      </MapContext>
    </div>
  )
}

/** Something that stays on one spot of the map while the map moves. Taps go through it unless its content takes them. */
export function Marker({ at, tip = false, children }: { at: Spot; tip?: boolean; children: ReactNode }) {
  const map = use(MapContext)!
  const { lat, lon } = at
  const [element] = useState(() => {
    const element = document.createElement('div')
    element.style.pointerEvents = 'none'
    return element
  })

  useEffect(() => {
    // The spot is under the middle of the marker, or under its bottom end if it has a tip.
    const marker = new maplibregl.Marker({ element, anchor: tip ? 'bottom' : 'center' }).setLngLat([lon, lat]).addTo(map)
    return () => {
      marker.remove()
    }
  }, [map, element, tip, lat, lon])

  return createPortal(children, element)
}

/** A straight dotted line between two spots. It follows the map, and taps go through it. */
export function DottedLine({ from, to, isNew }: { from: Spot; to: Spot; isNew: boolean }) {
  const map = use(MapContext)!
  const path = useRef<SVGPathElement>(null)

  useEffect(() => {
    function draw() {
      const [start, end] = [from, to].map(({ lat, lon }) => map.project([lon, lat]))
      path.current!.setAttribute('d', `M${start.x} ${start.y}L${end.x} ${end.y}`)
    }
    draw()
    const move = map.on('move', draw)
    return () => move.unsubscribe()
  }, [map, from, to])

  // The markers go into the same container right after it, so they lie on top.
  return createPortal(
    <svg
      aria-hidden
      data-testid="line"
      className={`pointer-events-none absolute inset-0 size-full ${isNew ? 'animate-show animate-delay-850' : ''}`}
    >
      {/* The dots are very short dashes with round ends. Safari doesn't draw dashes of length 0 properly. */}
      <path ref={path} className="stroke-ink" strokeWidth="5" strokeLinecap="round" strokeDasharray="0.1 9.9" />
    </svg>,
    map.getCanvasContainer(),
  )
}

/** Shades the blocks and piers of a neighborhood. */
export function Shade({ outline }: { outline: Neighborhood['outline'] }) {
  const map = use(MapContext)!

  useEffect(() => {
    function draw() {
      const area = { type: 'MultiPolygon' as const, coordinates: outline }
      map.getSource<maplibregl.GeoJSONSource>('shade')?.setData(area)
      if (map.getLayer('piers')) map.setPaintProperty('piers', 'fill-color', pierColor(area))
    }
    draw()
    // The map only takes it once its style has loaded, which happens again if a phone clears the map from memory.
    const styleLoad = map.on('style.load', draw)
    return () => styleLoad.unsubscribe()
  }, [map, outline])

  return null
}

function toMapLibre({ center, zoom }: Camera) {
  return { center: new maplibregl.LngLat(center.lon, center.lat), zoom }
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
