import type { Spot } from '../game/score.ts'

export interface Size {
  width: number
  height: number
}

export interface Camera {
  center: Spot
  zoom: number
}

/** The map is turned this many degrees, so the avenues run straight up. */
export const BEARING = 29

/** How close the first tap zooms in. About 17 blocks fit from top to bottom on a phone. */
export const AIM_ZOOM = 14.5
export const MAX_ZOOM = 18

/** The top left and bottom right of the land in the play area, as seen on the turned map. */
const CORNERS: Spot[] = [
  { lat: 40.75749, lon: -74.00605 },
  { lat: 40.7016, lon: -73.98396 },
]
const EDGE_PIXELS = 8
const PIXELS_AROUND_SPOTS = 96

/**
 * Where the camera goes to show some spots. With none it shows the whole play area, with one it
 * zooms in on it, and with more it fits them all on the screen.
 */
export function cameraFor(spots: Spot[], size: Size): Camera {
  if (spots.length === 0) return fit(CORNERS, size, EDGE_PIXELS, MAX_ZOOM)
  return keepInside(fit(spots, size, PIXELS_AROUND_SPOTS, AIM_ZOOM), size)
}

/** Stops the camera at the edges of the play area. */
export function keepInside(camera: Camera, size: Size): Camera {
  const zoom = Math.min(Math.max(camera.zoom, cameraFor([], size).zoom), MAX_ZOOM)
  const center = toScreen(camera.center)
  const [topLeft, bottomRight] = CORNERS.map(toScreen)
  const halfScreen = (pixels: number) => (pixels / 2 - EDGE_PIXELS) / 2 ** zoom
  return {
    zoom,
    center: toSpot({
      x: clamp(center.x, topLeft.x, bottomRight.x, halfScreen(size.width)),
      y: clamp(center.y, topLeft.y, bottomRight.y, halfScreen(size.height)),
    }),
  }
}

/** Whether a spot is on the screen. */
export function isInView(spot: Spot, { center, zoom }: Camera, { width, height }: Size): boolean {
  const [point, middle] = [toScreen(spot), toScreen(center)]
  const scale = 2 ** zoom
  return Math.abs(point.x - middle.x) * scale <= width / 2 && Math.abs(point.y - middle.y) * scale <= height / 2
}

function fit(spots: Spot[], size: Size, padding: number, maxZoom: number): Camera {
  const points = spots.map(toScreen)
  const [left, right] = range(points.map((p) => p.x))
  const [top, bottom] = range(points.map((p) => p.y))
  const room = (pixels: number) => Math.max(pixels - 2 * padding, 1)
  const scale = Math.min(room(size.width) / (right - left), room(size.height) / (bottom - top))
  return {
    zoom: Math.min(Math.log2(scale), maxZoom),
    center: toSpot({ x: (left + right) / 2, y: (top + bottom) / 2 }),
  }
}

const range = (values: number[]) => [Math.min(...values), Math.max(...values)]

/** Keeps `value` at least `margin` away from both ends, or in the middle if there isn't room. */
function clamp(value: number, low: number, high: number, margin: number): number {
  return high - low <= 2 * margin ? (low + high) / 2 : Math.min(Math.max(value, low + margin), high - margin)
}

// The map's own coordinates (Web Mercator) at zoom 0, where the world is 512 pixels wide, turned
// by BEARING. Each zoom level doubles them.
const WORLD_PIXELS = 512
const RADIANS = Math.PI / 180
const cos = Math.cos(BEARING * RADIANS)
const sin = Math.sin(BEARING * RADIANS)

function toScreen({ lat, lon }: Spot) {
  const x = (lon / 360) * WORLD_PIXELS
  const y = (-Math.asinh(Math.tan(lat * RADIANS)) / (2 * Math.PI)) * WORLD_PIXELS
  return { x: x * cos + y * sin, y: y * cos - x * sin }
}

function toSpot({ x, y }: { x: number; y: number }): Spot {
  const worldX = x * cos - y * sin
  const worldY = y * cos + x * sin
  return {
    lat: Math.atan(Math.sinh((-worldY / WORLD_PIXELS) * 2 * Math.PI)) / RADIANS,
    lon: (worldX / WORLD_PIXELS) * 360,
  }
}
