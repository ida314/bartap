import { BULLSEYE_METERS } from './score.ts'

export const GUESSES_PER_ROUND = 3

/** Two guesses this close in distance count as the same. */
const SAME_METERS = 10

/** A round ends after three guesses, or right away on a bullseye. Takes each guess's distance in meters. */
export function isOver(distances: number[]): boolean {
  return distances.length >= GUESSES_PER_ROUND || distances.some((meters) => meters <= BULLSEYE_METERS)
}

/** Which guess counts. If two are equally close, the first one does. */
export function bestGuess(distances: number[]): number {
  return distances.indexOf(Math.min(...distances))
}

/** How the latest guess compares with the one before it, or null after the first guess. */
export function compareLastTwo(distances: number[]): 'hotter' | 'colder' | 'same' | null {
  if (distances.length < 2) return null
  const [before, latest] = distances.slice(-2)
  if (Math.abs(latest - before) <= SAME_METERS) return 'same'
  return latest < before ? 'hotter' : 'colder'
}
