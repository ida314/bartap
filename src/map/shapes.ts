import type { Temperature } from '../game/score.ts'

interface Look {
  word: string
  color: string
  /** The text color that can be read on top of `color`. */
  ink: string
  /** A CSS clip-path. */
  outline: string
}

/** Every outline has the same number of points, so the browser can morph one into another. */
const POINTS = 96

/** Draws a shape from its radius (0 to 1) in each direction. */
function outline(radiusAt: (angle: number, point: number) => number): string {
  const points = Array.from({ length: POINTS }, (_, point) => {
    const angle = (point / POINTS) * 2 * Math.PI - Math.PI / 2
    const radius = radiusAt(angle, point) * 50
    return `${(50 + Math.cos(angle) * radius).toFixed(1)}% ${(50 + Math.sin(angle) * radius).toFixed(1)}%`
  })
  return `polygon(${points.join(',')})`
}

const circle = outline(() => 0.92)
const roundedSquare = outline((angle) => 0.8 / (Math.abs(Math.cos(angle)) ** 5 + Math.abs(Math.sin(angle)) ** 5) ** 0.2)
const fourRoundPoints = outline((angle) => 0.84 + 0.13 * Math.cos(4 * angle))
const eightRoundPoints = outline((angle) => 0.84 + 0.14 * Math.cos(8 * angle))
const twelvePointBurst = outline((_, point) => 1 - 0.32 * (1 - Math.abs((point % 8) / 4 - 1)))

const INK = '#15171e'

export const LOOKS: Record<Temperature, Look> = {
  freezing: { word: 'Freezing', color: '#2f5bff', ink: 'white', outline: circle },
  cold: { word: 'Cold', color: '#4da8ff', ink: INK, outline: roundedSquare },
  warm: { word: 'Warm', color: '#ffc530', ink: INK, outline: fourRoundPoints },
  hot: { word: 'Hot', color: '#ff7a2e', ink: INK, outline: eightRoundPoints },
  'on fire': { word: 'On fire', color: '#de2b1f', ink: 'white', outline: twelvePointBurst },
}

/** Before the first guess. */
export const NO_GUESS_YET: Omit<Look, 'word'> = { color: '#dce2eb', ink: INK, outline: circle }
