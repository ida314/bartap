import type { Spot } from './score.ts'

/** What the browser remembers about one day. */
export interface DayRecord {
  date: string
  /** The locked guess, or null until then. */
  guess: Spot | null
  usedHint: boolean
  /** The final score, or null until the guess is locked in. */
  score: number | null
}

export function newRecord(date: string): DayRecord {
  return { date, guess: null, usedHint: false, score: null }
}

/** Reads a saved record. One from another date, or one that makes no sense, counts as nothing saved. */
export function parseRecord(saved: string | null, today: string): DayRecord {
  try {
    const { date, guess, usedHint, score } = JSON.parse(saved ?? '')
    const isOpen = guess === null && score === null
    const isOver = isSpot(guess) && Number.isFinite(score)
    if (date === today && typeof usedHint === 'boolean' && (isOpen || isOver)) return { date, guess, usedHint, score }
  } catch {
    // Not JSON, so treat it like an empty record.
  }
  return newRecord(today)
}

function isSpot(value: unknown): value is Spot {
  const { lat, lon } = Object(value)
  return Number.isFinite(lat) && Number.isFinite(lon)
}
